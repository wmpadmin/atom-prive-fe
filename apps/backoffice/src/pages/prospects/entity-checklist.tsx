import {
  getReadKycDocumentUrl,
  markProspectKycCheck,
  type DocumentsView,
  type HolderPapers,
  type KycCheck,
  type PaperLine,
} from "@atomprive/api-client/backoffice";
import { http } from "@atomprive/api-client";
import { Button, SelectInput, cn, useProtectFile } from "@atomprive/ui";
import { CalendarClock, ChevronDown, CircleCheck, CircleDashed, CircleMinus, ClipboardList, Clock, Download, FilePlus, FileText, Landmark, RefreshCw, Send, ShieldCheck, Trash2, Upload, type LucideIcon } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useStaffUser } from "../../auth/session";
import { toFormErrors } from "../../lib/api-errors";
import { FileViewer } from "../../components/file-viewer";
import { lockedPaperName, saveLockedUpload } from "../../lib/download";
import { DecideDocument } from "./compliance-review";
import { AddDocumentDialog, FileStatus, api } from "./prospect-documents";
import { UploadFolderButton } from "./folder-upload";
import { checksOf } from "./holder-count";
import { daysLeft, newestFile, paperDone, sectionState, type SectionStatus as Status } from "./section-status";
import { formatDate } from "../../lib/labels";

/**
 * The sections of the firm's entity sheet, in its order, each folded into one bar (24 Nov 2026). Since 24 Nov 2026 the
 * entity list is the WM_Entity Review sheet: its periodic review, its trust accounts, its system checks and the documents
 * that follow submission. On-boarding and Foundation stay for any row Compliance file under them in settings.
 */
export const SECTIONS: { id: string; title: string; icon: LucideIcon }[] = [
  { id: "REVIEW", title: "Periodic review", icon: Landmark },
  { id: "ONBOARDING", title: "On-boarding", icon: Landmark },
  { id: "TRUST", title: "Trust account with individual name", icon: ShieldCheck },
  { id: "FOUNDATION", title: "Foundation Accounts", icon: FileText },
  { id: "SYSTEM", title: "System and records update confirmation", icon: RefreshCw },
  { id: "POST", title: "Documents post submission / on-boarding", icon: FileText },
  { id: "OTHER", title: "Asked for by Compliance", icon: ClipboardList },
  // What Compliance asked for by a date (13 Dec 2026), holding nothing up.
  { id: "ASKED", title: "Asked by Compliance by a date", icon: CalendarClock },
  // What the relationship manager or Operations added beyond the list (13 Dec 2026), last.
  { id: "DESK", title: "Added by the desk", icon: FilePlus },
];

/** Asked for by Compliance, by a date, then Added by the desk: after the checklist's sections and the holder's own. */
const LAST = ["OTHER", "ASKED", "DESK"];

const AVAILABILITY: { id: string; label: string }[] = [
  { id: "OK", label: "OK" },
  { id: "PENDING", label: "Pending" },
  { id: "NOT_APPLICABLE", label: "Not applicable" },
];

/**
 * An entity's KYC checklist (23 Nov 2026), row for row the firm's WM_Entity sheet: each document with what it must
 * cover, its availability and a remark, and its files: uploaded on the row, sent to Compliance from the row, approved or
 * rejected there by Compliance. The System rows are the firm's own checks: marked, not uploaded.
 */
export function EntityChecklist({ prospectId, holder, checks, editable, mayDecide, mayDecideAsked = false,
  mayUploadAsked = false, sending, onSend, onChanged, title, actions }: {
  prospectId: string;
  holder: HolderPapers;
  checks: KycCheck[];
  editable: boolean;
  mayDecide: boolean;
  /** A paper Compliance asked for by a date (13 Dec 2026) is decided at any stage until they are a client. */
  mayDecideAsked?: boolean;
  /** And takes its files whatever locks the tab. */
  mayUploadAsked?: boolean;
  sending: string | null;
  onSend: (documentId: string) => void;
  onChanged: (next?: DocumentsView) => void;
  /** The tab's heading, on the line of Total sections (12 Dec 2026, the user: "total sections ko bhi roger wali line me"). */
  title?: ReactNode;
  /** After Total sections on that line: the tab's buttons when there is one holder. */
  actions?: ReactNode;
}) {
  const [uploading, setUploading] = useState<PaperLine | null>(null);
  const byPaper = new Map(checksOf(checks, holder).map((one) => [one.paperId, one]));
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // One document open at a time (24 Nov 2026), anywhere in the list.
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string>();
  const role = useStaffUser().activeRole;
  // A paper the desk added, taken off again by the relationship manager or Operations until it is sent (13 Dec 2026, the
  // user: "Until it's sent").
  const removable = (paper: PaperLine) => editable && Boolean(paper.addedBy && paper.paperId)
    && (role === "ADVISOR" || role === "OPERATIONS") && !paper.files.some((file) => file.sentAt);
  async function remove(paper: PaperLine) {
    setProblem(undefined);
    try {
      await http(`/api/backoffice/kyc/clients/${holder.customerId}/desk-papers/${paper.paperId}`, { method: "DELETE" });
      onChanged();
    } catch (caught) {
      setProblem(toFormErrors(caught).form ?? `${paper.title} couldn't be taken off.`);
    }
  }
  // A section Compliance made for this holder on their own list (10 Dec 2026) comes after the checklist's own, before
  // Asked for by Compliance.
  const ownSections = [...new Set(holder.papers.flatMap((paper) => (paper.ownSection ? [paper.ownSection] : [])))];
  const inSection = (id: string) => holder.papers
    .filter((paper) => !paper.ownSection && (paper.section ?? "OTHER") === id)
    .sort((x, y) => (x.serial ?? 999) - (y.serial ?? 999));
  const sections = [
    ...SECTIONS.filter((section) => !LAST.includes(section.id)).map((section) => ({ ...section, rows: inSection(section.id) })),
    ...ownSections.map((name, i) => ({ id: `own-${i}`, title: name, icon: FileText,
      rows: holder.papers.filter((paper) => paper.ownSection === name) })),
    ...SECTIONS.filter((section) => LAST.includes(section.id)).map((section) => ({ ...section, rows: inSection(section.id) })),
  ].filter((section) => section.rows.length > 0);
  return (
    <div className="space-y-3">
      {/* The line explaining the rows taken away (8 Dec 2026, the user: "remove this line"). */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {title}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-primary-50 px-3 py-1 text-sm font-semibold text-primary-700">Total sections: {sections.length}</span>
          {actions}
        </div>
      </div>
      {problem && <p className="text-sm text-red-700">{problem}</p>}
      {sections.map((section) => {
        const Icon = section.icon;
        // Somebody around a trust with one section (28 Dec 2026): it opens with them.
        const shown = open[section.id] ?? Boolean(holder.role && sections.length === 1);
        // Read from the papers, as Approve everything counts them (8 Dec 2026), not from the availability marks alone.
        const state = sectionState(section.rows,
          (i) => { const id = section.rows[i].paperId; return id ? byPaper.get(id)?.availability : undefined; });
        return (
          <section key={section.id} className="rounded-xl border border-line bg-white">
            {/* The section's name opens and closes it; Upload folder sits beside the name (4 Dec 2026). */}
            <div className="flex w-full flex-wrap items-center gap-3 rounded-xl px-4 py-2.5 hover:bg-canvas">
              <button type="button" aria-expanded={shown} aria-controls={`kyc-${section.id}`}
                onClick={() => setOpen((was) => ({ ...was, [section.id]: !shown }))}
                className="flex items-center gap-3 py-1 text-left">
                <Icon aria-hidden="true" className="size-5 shrink-0 text-primary-600" />
                <span className="text-base font-semibold">{section.title}</span>
                <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700">
                  {section.rows.length} {section.rows.length === 1 ? "item" : "items"}
                </span>
              </button>
              {editable && section.id !== "DESK" && section.id !== "ASKED" && (
                <UploadFolderButton holder={holder} rows={section.rows} sectionTitle={section.title}
                  sectionTitleOf={(id) => SECTIONS.find((one) => one.id === (id ?? "OTHER"))?.title ?? id ?? "another section"}
                  onDone={() => onChanged()} />
              )}
              <button type="button" aria-expanded={shown} aria-controls={`kyc-${section.id}`}
                aria-label={shown ? `Close ${section.title}` : `Open ${section.title}`}
                onClick={() => setOpen((was) => ({ ...was, [section.id]: !shown }))}
                className="ml-auto flex flex-1 items-center justify-end gap-3 self-stretch">
                <SectionStatus {...state} />
                <ChevronDown aria-hidden="true" className={cn("size-5 shrink-0 text-ink-muted transition-transform", shown && "rotate-180")} />
              </button>
            </div>
            {shown && (
              <ul id={`kyc-${section.id}`} className="divide-y divide-line border-t border-line px-4">
                {section.rows.map((paper, i) => {
                  const key = paper.paperId ?? paper.title;
                  return (
                    <Item key={`${holder.customerId} ${key}`} prospectId={prospectId} customerId={holder.customerId} paper={paper} index={i + 1}
                      check={paper.paperId ? byPaper.get(paper.paperId) : undefined}
                      editable={editable || (paper.section === "ASKED" && mayUploadAsked)}
                      mayDecide={mayDecide || (paper.section === "ASKED" && mayDecideAsked)} sending={sending} onSend={onSend} onChanged={onChanged}
                      onUpload={() => setUploading(paper)} withFiles={paper.uploads}
                      onRemove={removable(paper) ? () => void remove(paper) : undefined}
                      opened={openItem === key} onToggle={() => setOpenItem((was) => (was === key ? null : key))} />
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
      {uploading && (
        <AddDocumentDialog holder={holder} only={uploading} onClose={() => setUploading(null)}
          onDone={() => { setUploading(null); onChanged(); }} />
      )}
    </div>
  );
}

/** A section's state (8 Dec 2026): a file not sent yet, every paper done, how many are done so far, or nothing started. */
export function SectionStatus({ status, done, owed }: { status: Status; done: number; owed: number }) {
  if (status === "NOT_SENT") {
    return <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-ink-soft"><Send aria-hidden="true" className="size-4" />Not sent yet</span>;
  }
  if (status === "COMPLETE") {
    return <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700"><CircleCheck aria-hidden="true" className="size-5 fill-emerald-600 text-white" />Complete</span>;
  }
  if (status === "PENDING") {
    return <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-amber-700"><Clock aria-hidden="true" className="size-5 fill-amber-500 text-white" />Pending{owed > 0 && ` · ${done} of ${owed} approved`}</span>;
  }
  return <span className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted"><CircleMinus aria-hidden="true" className="size-5" />Not started</span>;
}

/**
 * One document as a line of the checklist (24 Nov 2026): its state at a glance, opened in place to show what it must
 * cover, its availability and remark, and its files with Upload and Send to Compliance.
 */
function Item({ prospectId, customerId, paper, index, check, editable, mayDecide, sending, onSend, onChanged, onUpload, onRemove, withFiles, opened, onToggle }: {
  prospectId: string;
  customerId: string;
  paper: PaperLine;
  index: number;
  check?: KycCheck;
  editable: boolean;
  mayDecide: boolean;
  sending: string | null;
  onSend: (documentId: string) => void;
  onChanged: (next?: DocumentsView) => void;
  onUpload: () => void;
  /** Takes a paper the desk added off again (13 Dec 2026); only while it is theirs to take off. */
  onRemove?: () => void;
  withFiles: boolean;
  opened: boolean;
  onToggle: () => void;
}) {
  const protect = useProtectFile();
  // A paper the desk added, or one Compliance asked for by a date, keeps a remark of its own for this holder (19 Dec 2026,
  // the user: "add remark section to new doc"); a checklist row's goes with its availability, shared by the holders.
  const beyondList = Boolean(paper.addedBy) || paper.section === "ASKED";
  const kept = (beyondList ? paper.remark : check?.remark) ?? "";
  const [remark, setRemark] = useState(kept);
  const [problem, setProblem] = useState<string>();
  const [viewing, setViewing] = useState<{ url: string; fileName: string } | null>(null);
  useEffect(() => setRemark(kept), [kept]);
  const held = paper.files.some((file) => file.reviewState !== "REJECTED");
  // An approved paper takes no more files (10 Dec 2026, the user: "doc also should not be allowed to upload after approval").
  const approved = paper.files.some((file) => file.reviewState === "APPROVED");
  const mayAddMore = !approved && (paper.multipleFiles || !held);
  // No uploading on the Admin desk (8 Dec 2026, the user: "yeh option bhi hta do na fr desk me c"), as Upload folder.
  const role = useStaffUser().activeRole;
  const admin = role === "ADMIN";
  const mayUpload = editable && withFiles && paper.uploads && mayAddMore && !admin;
  const unsent = paper.files.filter((file) => editable && !file.sentAt && file.reviewState === "AWAITING_REVIEW");
  const latest = newestFile(paper);
  const availability = check?.availability ?? null;
  // Approved, its availability and remarks stay as they were (13 Dec 2026, the user: "ek baar comp ne kuch app kiya to
  // dubara upload ya change nhi hoga kuch"); the server refuses once every holder's is approved.
  const marksOpen = editable && !approved;
  const remarkOpen = marksOpen && (!beyondList || role === "ADVISOR" || role === "OPERATIONS");
  // The same rule as its section and Approve everything (8 Dec 2026): Not applicable no longer ticks a paper with no file.
  const done = paperDone(paper, availability);
  const started = paper.files.length > 0 || availability != null;
  async function mark(next: string | null, nextRemark: string) {
    if (!paper.paperId) return;
    setProblem(undefined);
    const written = nextRemark.trim() || null;
    try {
      onChanged(beyondList
        ? await http<DocumentsView>(`/api/backoffice/prospects/${prospectId}/documents/holders/${customerId}/remarks/${paper.paperId}`, {
          method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ remark: written }) })
        : await markProspectKycCheck(prospectId, paper.paperId, { availability: next, remark: written, customerId }));
    } catch (caught) {
      const said = toFormErrors(caught);
      setProblem(said.form ?? Object.values(said.fields).join(" "));
    }
  }
  const StateIcon = done ? CircleCheck : started ? Clock : CircleDashed;
  return (
    <li className={cn(opened && "-mx-4 my-2 rounded-xl border border-primary-100 bg-primary-50/30 px-4")}>
      {/* The whole line opens the document (24 Nov 2026); its own buttons, such as Upload, do their own thing. */}
      <div className="flex cursor-pointer items-center gap-3 py-3.5"
        onClick={(event) => { if (!(event.target as HTMLElement).closest("[data-own-click]")) onToggle(); }}>
        <button type="button" aria-expanded={opened} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <StateIcon aria-hidden="true" className={cn("size-5 shrink-0", done ? "text-emerald-600" : started ? "text-amber-600" : "text-slate-400")} />
          <span className="w-7 shrink-0 text-sm text-ink-muted tabular-nums">{paper.serialLabel ?? paper.serial ?? index}</span>
          <span className="min-w-0 text-base font-semibold">
            {paper.title}{paper.required && <span className="text-red-600"> *</span>}
          </span>
        </button>
        {/* Asked once the client is onboarded, not of a prospect (26 Nov 2026): listed, not counted by Approve everything. */}
        {paper.afterOnboarding && (
          <span className="shrink-0 rounded-full bg-primary-50 px-2 py-0.5 text-2xs font-bold text-primary-700">
            After onboarding · not needed now
          </span>
        )}
        {/* Left off this holder's own list by Compliance (10 Dec 2026), kept here only for the file on it. */}
        {paper.offList && (
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-2xs font-bold text-ink-soft">
            Not on Compliance's list · not needed
          </span>
        )}
        {/* Asked for by Compliance by a date (13 Dec 2026): the date, while no file is on it; red from the day it is due. */}
        {paper.section === "ASKED" && paper.dueOn && (
          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-2xs font-bold",
            daysLeft(paper.dueOn) <= 0 ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800")}>
            Upload by {formatDate(paper.dueOn)}
          </span>
        )}
        {/* Added by the desk beyond the list (13 Dec 2026): who added it, from which desk. */}
        {paper.addedBy && (
          <span className="shrink-0 rounded-full bg-primary-50 px-2 py-0.5 text-2xs font-bold text-primary-700">Added by {paper.addedBy}</span>
        )}
        {withFiles && (
          <span className="shrink-0 text-sm text-ink-muted">
            {paper.files.length === 0 ? "No file" : paper.files.length === 1 ? "1 file" : `${paper.files.length} files`}
          </span>
        )}
        {latest && <FileStatus file={latest} />}
        {availability && (
          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-2xs font-semibold text-ink-soft">
            {AVAILABILITY.find((one) => one.id === availability)?.label}
          </span>
        )}
        {!opened && paper.files.length === 0 && mayUpload && (
          <span data-own-click><Button size="sm" variant="secondary" onClick={onUpload}><Upload aria-hidden="true" />Upload</Button></span>
        )}
        {onRemove && (
          <span data-own-click>
            <button type="button" aria-label={`Take off ${paper.title}`} title="Take off" onClick={onRemove}
              className="rounded p-1 text-ink-muted hover:bg-canvas hover:text-red-700"><Trash2 aria-hidden="true" className="size-4" /></button>
          </span>
        )}
        <button type="button" aria-label={opened ? `Close ${paper.title}` : `Open ${paper.title}`}
          className="shrink-0 rounded p-1 text-ink-muted hover:bg-canvas">
          <ChevronDown aria-hidden="true" className={cn("size-5 transition-transform", opened && "rotate-180")} />
        </button>
      </div>
      {opened && (
        <div className="space-y-4 pb-4 pl-[3.75rem]">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <div>
              <p className="mb-1.5 text-xs font-semibold tracking-wider text-ink-muted uppercase">{paper.addedBy ? "Note from the desk" : "What it must cover"}</p>
              {paper.instructions
                ? <p className="text-sm leading-6 whitespace-pre-line text-ink-soft">{paper.instructions}</p>
                : <p className="text-sm text-ink-muted">Nothing more said.</p>}
              {paper.requested && paper.dueOn && <p className="mt-1 text-xs text-orange-700">Asked for by Compliance · due {paper.dueOn}</p>}
            </div>
            {/* A paper the desk added, or one Compliance asked for by a date, has its note and Remarks, no availability
                (19 Dec 2026, mockup approved). */}
            <div className="space-y-3">
              {!beyondList && <div>
                <label htmlFor={`kyc-availability-${key(paper)}`} className="mb-1.5 block text-xs font-semibold tracking-wider text-ink-muted uppercase">Availability</label>
                {marksOpen && paper.paperId ? (
                  <SelectInput id={`kyc-availability-${key(paper)}`} value={availability ?? ""}
                    onChange={(event) => void mark(event.target.value || null, remark)} className="h-10 text-sm">
                    <option value="">Not said</option>
                    {AVAILABILITY.map((one) => <option key={one.id} value={one.id}>{one.label}</option>)}
                  </SelectInput>
                ) : (
                  <p className="text-sm">{AVAILABILITY.find((one) => one.id === availability)?.label ?? "Not said"}</p>
                )}
              </div>}
              <div>
                <label htmlFor={`kyc-remark-${key(paper)}`} className="mb-1.5 block text-xs font-semibold tracking-wider text-ink-muted uppercase">Remarks</label>
                {remarkOpen && paper.paperId ? (
                  <textarea id={`kyc-remark-${key(paper)}`} rows={2} maxLength={1000} value={remark}
                    onChange={(event) => setRemark(event.target.value)}
                    onBlur={() => { if (kept !== remark.trim()) void mark(availability, remark); }}
                    className="block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm leading-6 outline-none focus:ring-2 focus:ring-primary-600" />
                ) : (
                  <p className="text-sm whitespace-pre-line text-ink-soft">{kept || "None"}</p>
                )}
              </div>
              {problem && <p className="text-xs text-red-700">{problem}</p>}
            </div>
          </div>
          {withFiles && (
            <div>
              <p className="mb-1.5 text-xs font-semibold tracking-wider text-ink-muted uppercase">Files</p>
              {paper.files.length === 0 && <p className="text-sm text-ink-muted">No file uploaded yet.</p>}
              <div className="space-y-2">
                {paper.files.map((file) => (
                  <div key={file.id} className="rounded-lg border border-line bg-white px-3 py-2.5">
                    <div className="flex flex-wrap items-center gap-3 text-sm">
                      <button type="button" onClick={() => setViewing({ url: api(getReadKycDocumentUrl(file.id)), fileName: file.fileName })}
                        className="inline-flex min-w-0 items-center gap-1.5 text-primary-700 hover:underline">
                        <FileText aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{file.fileName}</span>
                      </button>
                      <FileStatus file={file} />
                      {file.expiresOn && <span className="text-xs text-ink-muted">Expires {file.expiresOn}</span>}
                      <span className="ml-auto flex items-center gap-2">
                        {unsent.length > 1 && unsent.includes(file) && (
                          <Button size="sm" disabled={sending === file.id} onClick={() => onSend(file.id)}>
                            <Send aria-hidden="true" />{sending === file.id ? "Sending…" : "Send"}
                          </Button>
                        )}
                        {mayDecide && file.sentAt && file.reviewState === "AWAITING_REVIEW" && (
                          <DecideDocument prospectId={prospectId} documentId={file.id} fileName={file.fileName} />
                        )}
                        <button type="button" aria-label={`Download ${file.fileName}`} title="Download"
                          onClick={() => protect({ name: lockedPaperName(file.fileName), of: { prospectId }, save: () => saveLockedUpload(api(getReadKycDocumentUrl(file.id)), file.fileName) })}
                          className="rounded p-1 text-ink-muted hover:bg-canvas hover:text-ink">
                          <Download aria-hidden="true" className="size-4" />
                        </button>
                      </span>
                    </div>
                    {file.reviewState === "REJECTED" && file.decisionReason && (
                      <p className="mt-1 text-xs text-red-700">{file.decisionReason}: upload a new one</p>
                    )}
                  </div>
                ))}
              </div>
              {(mayUpload || unsent.length === 1) && (
                <div className="mt-3 flex flex-wrap justify-end gap-2">
                  {mayUpload && (
                    <Button variant="secondary" onClick={onUpload}>
                      <Upload aria-hidden="true" />{paper.files.length ? "Upload another" : "Upload"}
                    </Button>
                  )}
                  {unsent.length === 1 && (
                    <Button disabled={sending === unsent[0].id} onClick={() => onSend(unsent[0].id)}>
                      <Send aria-hidden="true" />{sending === unsent[0].id ? "Sending…" : "Send to Compliance"}
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {viewing && <FileViewer url={viewing.url} fileName={viewing.fileName} of={{ prospectId }} onClose={() => setViewing(null)} />}
    </li>
  );
}

const key = (paper: PaperLine) => (paper.paperId ?? paper.title).replace(/[^a-zA-Z0-9-]/g, "-");
