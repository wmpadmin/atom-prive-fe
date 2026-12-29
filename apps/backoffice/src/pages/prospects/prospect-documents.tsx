import { ApiError } from "@atomprive/api-client";
import {
  getGetProspectDocumentsQueryKey,
  getGetProspectReviewHistoryQueryKey,
  sendProspectToCompliance,
  uploadKycDocument,
  useGetProspectDocuments,
  type DocumentsView,
  type HolderPapers,
  type KycCheck,
  type PaperLine,
  type UploadKycDocumentKind,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog, Field, SelectInput, TextInput, cn, useProtectFile } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Download, Plus, Send } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { useStaffUser } from "../../auth/session";
import { toFormErrors } from "../../lib/api-errors";
import { documentsZipName, saveLockedFile } from "../../lib/download";
import { FileViewer } from "../../components/file-viewer";
import { useAfterCompliance } from "./compliance-review";
import { DeskPaperDialog } from "./desk-paper-dialog";
import { EntityChecklist } from "./entity-checklist";
import { checksOf, holderCount, holderWord, type HolderCount } from "./holder-count";

export const api = (url: string) => `/api${url.replace("/api", "")}`;

/**
 * A prospect's documents (23 Nov 2026), from the day they are added: each person's KYC and income papers uploaded by the
 * desk, then sent to Compliance with Send to Compliance, and approved or rejected one by one by Compliance right here.
 * Each file says where it stands: not sent yet, with Compliance, approved, or rejected and why. Documents are added one at a time
 * with Add a document.
 */
export function ProspectDocuments({ prospectId, mayChange, mayDecide, startAdding = false, holderAt: chosenAt, onHolder }: {
  prospectId: string;
  mayChange: boolean;
  mayDecide: boolean;
  /** Opens Add a document straight away: the first one was asked for before the documents were set up. */
  startAdding?: boolean;
  /** The holder's tab chosen, kept by the page when the history below follows it (8 Dec 2026); -1 is nobody around a trust. */
  holderAt?: number;
  onHolder?: (index: number) => void;
}) {
  const documents = useGetProspectDocuments<DocumentsView, ApiError>(prospectId);
  const protect = useProtectFile();
  const queryClient = useQueryClient();
  const after = useAfterCompliance(prospectId);
  const [ownAt, setOwnAt] = useState(0);
  const holderAt = chosenAt ?? ownAt;
  const setHolderAt = onHolder ?? setOwnAt;
  const [adding, setAdding] = useState(startAdding);
  const [sending, setSending] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ url: string; fileName: string } | null>(null);
  const [problem, setProblem] = useState<string>();
  const [addingPaper, setAddingPaper] = useState(false);
  const role = useStaffUser().activeRole;
  const view = documents.data;
  if (documents.isError) return <p className="text-sm text-red-700">The documents couldn't be loaded.</p>;
  if (!view) return <p className="text-sm text-ink-muted">Loading the documents…</p>;
  const refresh = (next?: DocumentsView) => {
    if (next) queryClient.setQueryData(getGetProspectDocumentsQueryKey(prospectId), next);
    else {
      void queryClient.invalidateQueries({ queryKey: getGetProspectDocumentsQueryKey(prospectId) });
      // A file on a paper Compliance asked for by a date goes to them as it is uploaded (13 Dec 2026): in the history too.
      void queryClient.invalidateQueries({ queryKey: getGetProspectReviewHistoryQueryKey(prospectId) });
    }
  };
  // Around a trust, everybody is a line of their own that opens to their documents (28 Dec 2026, mockup approved).
  const trust = view.holders.some((one) => one.role);
  const holder = view.holders[Math.min(holderAt, view.holders.length - 1)];
  // Open until Compliance approve everything, or reject it (23 Nov 2026).
  const closed = view.stage === "AGREEMENT_PENDING" || view.stage === "REJECTED" || view.stage === "ONBOARDED"
    || (view.stage as string) === "ADMIN_REVIEW";
  // Nothing more on a holder's tab once Compliance approved every paper on their list (12 Dec 2026, the user: "if
  // somehting is pporved by comp after that it shoulfd not let me edit or upload any doc in doc tab"; 13 Dec: "Yes, lock
  // per holder"): no upload, folder upload, mark or remark, the server's reading; another holder's tab stays open until
  // theirs are, and it opens again when a paper is asked for again.
  const holderApproved = Boolean(holder && view.approvedHolders.includes(holder.customerId));
  const open = mayChange && !closed && !view.allApproved;
  const editable = open && !holderApproved;
  // A paper Compliance asked for by a date (13 Dec 2026) holds nothing up, so no lock holds it back: uploaded and decided
  // until they are a client, whatever stage the profile is at.
  const stillProspect = view.stage !== "ONBOARDED" && view.stage !== "REJECTED";
  // Each document goes to Compliance on its own, from its row (23 Nov 2026).
  async function send(documentId: string) {
    setProblem(undefined);
    setSending(documentId);
    try {
      after(await sendProspectToCompliance(prospectId, { documentId }));
    } catch (caught) {
      setProblem(toFormErrors(caught).form ?? "That couldn't be sent.");
    } finally {
      setSending(null);
    }
  }

  // Every uploaded file not sent yet (4 Dec 2026): Send all to Compliance sends them in one go, the wealth table staying
  // on its own tab. With several holders, only the chosen tab's holder's (8 Dec 2026).
  // A trust's go together, everybody's (28 Dec 2026).
  const several = view.holders.length > 1 && !trust;
  const unsent = (several && holder ? [holder] : view.holders).flatMap((one) => one.papers.flatMap((paper) => paper.files))
    .filter((file) => !file.sentAt && file.reviewState === "AWAITING_REVIEW").length;
  async function sendAll() {
    setProblem(undefined);
    setSending("ALL");
    try {
      // documentsOnly and holderId are read by cast until the API client is next generated.
      const only = several && holder ? { documentsOnly: true, holderId: holder.customerId } : { documentsOnly: true };
      after(await sendProspectToCompliance(prospectId, only as Parameters<typeof sendProspectToCompliance>[1]));
    } catch (caught) {
      setProblem(toFormErrors(caught).form ?? "They couldn't be sent.");
    } finally {
      setSending(null);
    }
  }

  // A file on this holder's tab that Compliance haven't turned down: what Download all puts in its zip (9 Dec 2026).
  const zipHolds = Boolean(holder?.papers.some((paper) => paper.files.some((file) => file.reviewState !== "REJECTED")));

  // In the holder tabs' row when there are several holders (8 Dec 2026), beside the heading when there is one; Download
  // all right after it (12 Dec 2026, the user: "downlaod all ka button send to comp k baad rkho upar").
  const sendAllButton = (trust ? open : editable) && unsent > 0 && (
    <Button size="sm" disabled={sending !== null} onClick={() => void sendAll()}>
      <Send aria-hidden="true" />
      {sending === "ALL" ? "Sending…" : several && holder ? `Send ${holder.name}'s to Compliance (${unsent})` : `Send all to Compliance (${unsent})`}
    </Button>
  );
  // Every paper on this holder's tab as one locked zip (9 Dec 2026): the latest copy of each, by section.
  const zipButton = holder && (
    <Button size="sm" variant="secondary" disabled={!zipHolds}
      onClick={() => {
        const name = documentsZipName(holder.name);
        protect({ name, of: { customerId: holder.customerId },
          save: () => saveLockedFile(`/api/backoffice/prospects/${prospectId}/documents/zip?holder=${holder.customerId}`, name) });
      }}>
      <Download aria-hidden="true" />Download all (.zip)
    </Button>
  );
  // A paper beyond the list for Compliance (13 Dec 2026, the user: "give option to rm and op to add any mis doc if they
  // want comp to review"): the relationship manager and Operations, while this holder's papers take files.
  const addPaperButton = editable && holder && (role === "ADVISOR" || role === "OPERATIONS") && (
    <Button size="sm" variant="secondary" onClick={() => setAddingPaper(true)}><Plus aria-hidden="true" />Add a document</Button>
  );
  // One more paper by a date (13 Dec 2026, the user: "comp can also ask any additon doc with btheir deadline"): Compliance,
  // at any stage until they are a client.
  const topButtons = <div className="flex flex-wrap items-center gap-2">{addPaperButton}{!trust && sendAllButton}{zipButton}</div>;
  // Compliance's own list for this holder (10 Dec 2026) in place of the firm's default one.
  const ownListPill = holder?.ownList && (
    <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700">Compliance's list</span>
  );
  const checklist = (title: ReactNode, actions: ReactNode) => holder && (
    <EntityChecklist key={trust ? holder.customerId : undefined} prospectId={prospectId} holder={holder} checks={view.checks} editable={editable}
      mayDecide={mayDecide && !closed} mayDecideAsked={mayDecide && stillProspect}
      mayUploadAsked={mayChange && stillProspect} sending={sending} onSend={(id) => void send(id)} onChanged={refresh}
      actions={actions} title={title} />
  );
  const toUpload = view.holders.map((one) => holderCount(one.papers, checksOf(view.checks, one)))
    .reduce((sum, count) => sum + count.listed - count.uploaded, 0);

  return (
    <div className="space-y-4">
      {trust && (
        <section className="space-y-3" aria-label="Documents">
          {open && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Pill done={toUpload === 0}>
                {toUpload === 0 ? "All documents uploaded" : `${toUpload} ${toUpload === 1 ? "document" : "documents"} to upload`}
              </Pill>
              {sendAllButton}
            </div>
          )}
          {view.holders.map((one, i) => {
            const shown = one.customerId === holder?.customerId;
            return (
              <div key={one.customerId} className="rounded-2xl border border-line bg-white">
                <button type="button" aria-expanded={shown} onClick={() => setHolderAt(shown ? -1 : i)}
                  className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl px-5 py-3.5 text-left hover:bg-canvas">
                  <span className="min-w-48 flex-1 font-bold break-words">
                    {one.name} <span className="text-sm font-medium text-ink-muted">{one.role}</span>
                  </span>
                  <HolderCountPill count={holderCount(one.papers, checksOf(view.checks, one))} />
                  <ChevronDown aria-hidden="true" className={cn("size-5 shrink-0 text-ink-muted transition-transform", shown && "rotate-180")} />
                </button>
                {shown && <div className="border-t border-line px-5 py-4">{checklist(ownListPill, topButtons)}</div>}
              </div>
            );
          })}
        </section>
      )}
      {holder && !trust && (
        <section className="rounded-2xl border border-line bg-white px-5 py-4" aria-labelledby="kyc-papers-title">
          {/* One tab per account holder (8 Dec 2026): the main holder first, then each joint holder, every one with the
              whole checklist of their own, uploaded and sent from their own tab. */}
          {view.holders.length > 1 && <HolderTabs holders={view.holders} checks={view.checks} chosen={holder} onChoose={setHolderAt} action={topButtons} />}
          {/* A person's documents in the same design as an entity's (24 Nov 2026): the firm's sheet row by row, by
              section, each row with its availability, remark and files, uploaded and decided on the row. The heading
              shares its line with Total sections (12 Dec 2026). */}
          {checklist(
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="kyc-papers-title" className="text-base font-bold">
                Documents · {holder.name}
                {!holder.entity && view.holders.length > 1 && (
                  <span className="ml-1 text-xs font-normal text-ink-muted">{holderWord(holder)}</span>
                )}
              </h3>
              {ownListPill}
            </div>,
            view.holders.length <= 1 ? topButtons : undefined)}
        </section>
      )}
      {addingPaper && editable && holder && (
        <DeskPaperDialog holder={holder} onClose={() => setAddingPaper(false)} onDone={() => { setAddingPaper(false); refresh(); }} />
      )}
      {adding && editable && holder && (
        <AddDocumentDialog holder={holder} onClose={() => setAdding(false)} onDone={() => { setAdding(false); refresh(); }} />
      )}

      {problem && <Alert tone="danger">{problem}</Alert>}
      {viewing && <FileViewer url={viewing.url} fileName={viewing.fileName} of={{ prospectId }} onClose={() => setViewing(null)} />}
    </div>
  );
}

/**
 * The holders of a shared account as tabs (8 Dec 2026), each with how many of the papers on their own list have a file:
 * every paper but those asked for only after onboarding, a rejected file not counting. Once Compliance have decided any
 * of a holder's papers, how many they approved and rejected instead (15 Dec 2026, the user: "how many are approved/
 * rejected by comp if all then show that 26/26 approved"; chose "Approved count").
 */
function HolderTabs({ holders, checks, chosen, onChoose, action }: {
  holders: HolderPapers[];
  checks: KycCheck[];
  chosen: HolderPapers;
  onChoose: (index: number) => void;
  /** On the right of the tabs' row (8 Dec 2026): Send all to Compliance, then Download all (12 Dec 2026). */
  action?: ReactNode;
}) {
  return (
    <div className="-mx-5 -mt-4 mb-4 flex flex-wrap items-center gap-2 border-b border-line px-5">
      <div role="tablist" aria-label="Whose documents" className="flex flex-wrap">
        {holders.map((one, i) => {
          const on = one.customerId === chosen.customerId;
          return (
            <button key={one.customerId} type="button" role="tab" aria-selected={on} onClick={() => onChoose(i)}
              className={cn("-mb-px border-b-[3px] px-4 pt-3 pb-2.5 text-left",
                on ? "border-primary-600" : "border-transparent hover:border-line")}>
              <span className={cn("block text-sm font-bold", on ? "text-primary-700" : "text-ink-soft")}>{one.name}</span>
              <span className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted">
                {!one.entity && <span>{holderWord(one)} ·</span>}
                <HolderCountPill count={holderCount(one.papers, checks)} />
              </span>
            </button>
          );
        })}
      </div>
      {action && <div className="ml-auto py-2">{action}</div>}
    </div>
  );
}

function Pill({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <span className={cn("rounded-md px-1.5 py-px text-xs font-semibold tabular-nums", done ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800")}>
      {children}
    </span>
  );
}

function HolderCountPill({ count }: { count: HolderCount }) {
  return (
    <Pill done={count.complete}>
      {count.decided ? `${count.approved} of ${count.owed} approved` : `${count.uploaded} of ${count.listed} uploaded`}
      {count.decided && count.rejected > 0 && <span className="text-red-700"> · {count.rejected} rejected</span>}
    </Pill>
  );
}

/** Where one file stands with Compliance (23 Nov 2026). */
export function FileStatus({ file }: { file: PaperLine["files"][number] }) {
  const state = file.reviewState === "APPROVED" ? { label: "Approved", tone: "bg-emerald-50 text-emerald-700" }
    : file.reviewState === "REJECTED" ? { label: "Rejected", tone: "bg-red-50 text-red-700" }
    : file.sentAt ? { label: "With Compliance", tone: "bg-amber-50 text-amber-800" }
    : { label: "Not sent yet", tone: "bg-slate-100 text-ink-soft" };
  return <span className={cn("rounded-full px-2 py-0.5 text-2xs font-semibold", state.tone)}>{state.label}</span>;
}

/**
 * Add a document (23 Nov 2026): choose which one from the holder's list, add the file, then its expiry date. A document
 * that takes one copy and already has one is left out of the list; a rejected copy does not count, so it can be added again.
 */
export function AddDocumentDialog({ holder, only, onClose, onDone }: {
  holder: HolderPapers;
  /** Uploading onto one row of the checklist (23 Nov 2026): no choosing, the row is the document. */
  only?: PaperLine;
  onClose: () => void;
  onDone: () => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const input = useRef<HTMLInputElement>(null);
  const choices = only ? [only]
    : holder.papers.filter((paper) => paper.multipleFiles || !paper.files.some((file) => file.reviewState !== "REJECTED"));
  const [title, setTitle] = useState(only?.title ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [expiresOn, setExpiresOn] = useState("");
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const paper = choices.find((one) => one.title === title);
  const take = (list: FileList | null) => {
    const chosen = Array.from(list ?? []);
    setFiles(paper?.multipleFiles ? chosen : chosen.slice(0, 1));
    setErrors(({ file: _gone, ...rest }) => rest);
  };
  async function save() {
    const missing: Record<string, string> = {};
    if (!paper) missing.title = "Choose which document.";
    if (files.length === 0) missing.file = "Choose a file to upload.";
    if (paper?.expiryRequired && !expiresOn) missing.expiresOn = "This document needs its expiry date.";
    if (!paper || Object.keys(missing).length > 0) {
      setErrors(missing);
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      // A document the firm named goes up as OTHER under its own name, which files it under that document.
      for (const file of files) {
        await uploadKycDocument(holder.customerId, {
          ...(paper.kind ? { kind: paper.kind as UploadKycDocumentKind } : { kind: "OTHER" as const, otherName: paper.title }),
          expiresOn: expiresOn || undefined,
        }, { file });
      }
      onDone();
    } catch (caught) {
      const said = toFormErrors(caught);
      setErrors({ ...said.fields, ...(said.form ? { form: said.form } : {}) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={only ? `Upload: ${only.title}` : "Add a document"} description={`For ${holder.name}. PDF, JPEG or PNG, up to 10 MB.`}>
      <div className="space-y-4">
        {errors.form && <Alert tone="danger">{errors.form}</Alert>}
        {!only && (
        <Field id="paper-title" label="Which document" required error={errors.title}>
          <SelectInput id="paper-title" value={title} onChange={(event) => { setTitle(event.target.value); setErrors(({ title: _gone, ...rest }) => rest); }}>
            <option value="">Choose…</option>
            {choices.map((one) => <option key={one.title} value={one.title}>{one.title}{one.required ? " *" : ""}</option>)}
          </SelectInput>
        </Field>
        )}
        <div
          onDragOver={(event) => { event.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => { event.preventDefault(); setOver(false); take(event.dataTransfer.files); }}
          className={cn("rounded-xl border-2 border-dashed px-4 py-6 text-center text-sm",
            over ? "border-primary-600 bg-primary-50" : errors.file ? "border-red-300" : "border-line")}>
          <input ref={input} id="paper-file" type="file" multiple={paper?.multipleFiles} accept="application/pdf,image/jpeg,image/png"
            className="sr-only" onChange={(event) => take(event.target.files)} />
          <p className="text-ink-soft">
            Drop the file here, or{" "}
            <button type="button" className="font-semibold text-primary-700 hover:underline" onClick={() => input.current?.click()}>choose</button>
          </p>
          {files.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs">
              {files.map((file) => <li key={file.name} className="truncate">{file.name}</li>)}
            </ul>
          )}
          {errors.file && <p className="mt-2 text-xs text-red-700">{errors.file}</p>}
        </div>
        <Field id="paper-expiry" label="Expiry date" required={paper?.expiryRequired} error={errors.expiresOn}>
          <TextInput id="paper-expiry" type="date" min={today} value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={busy} onClick={() => void save()}>{busy ? "Uploading…" : "Upload"}</Button>
        </div>
      </div>
    </Dialog>
  );
}
