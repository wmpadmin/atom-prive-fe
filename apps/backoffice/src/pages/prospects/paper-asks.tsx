import type { ApiError } from "@atomprive/api-client";
import {
  askForPaperByADate,
  getGetClientKycFileQueryKey,
  getGetProspectDocumentsQueryKey,
  getListOpenPaperAsksQueryKey,
  useGetProspectDocuments,
  useListOpenPaperAsks,
  type DocumentsView,
  type HolderPapers,
  type PaperAsk,
  type PaperLine,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog, Field, SelectInput, TextArea, TextInput, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, CircleAlert, Clock, Upload } from "lucide-react";
import { useState } from "react";
import { toFormErrors } from "../../lib/api-errors";
import { formatDate } from "../../lib/labels";
import { holderWord } from "./holder-count";
import { AddDocumentDialog } from "./prospect-documents";
import { daysLeft } from "./section-status";
import { useAfterCompliance } from "./compliance-review";
import { PROSPECT_NEWS_KEY } from "./prospect-news";

/**
 * Ask for a paper by a date (13 Dec 2026, the user: "comp can also ask any additon doc with btheir deadline"; mockup
 * approved): Compliance choose whose paper, name it, say what it must cover and the date it is due by. It holds nothing
 * up; a line on the prospect, and on the client file once they are a client, shows it until a file is on it.
 */
export function AskPaperDialog({ holders, chosen, onClose, onDone, screen }: {
  holders: HolderPapers[];
  chosen: HolderPapers;
  onClose: () => void;
  onDone: () => void;
  /** The screen the ask is sent as, where it is not the page's own: see AskPaperButton. */
  screen?: string;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [whose, setWhose] = useState(chosen.customerId);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [dueOn, setDueOn] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const holder = holders.find((one) => one.customerId === whose) ?? chosen;
  async function save() {
    const missing: Record<string, string> = {};
    if (!name.trim()) missing.paperName = "Say what the document is.";
    if (!dueOn) missing.dueOn = "Choose the date it is due by.";
    if (Object.keys(missing).length > 0) {
      setErrors(missing);
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      await askForPaperByADate(holder.customerId, { paperName: name.trim(), note: note.trim() || null, dueOn },
        screen ? { headers: { "X-Atom-Screen": screen } } : undefined);
      onDone();
    } catch (caught) {
      const said = toFormErrors(caught);
      setErrors({ ...said.fields, ...(said.form ? { form: said.form } : {}) });
    } finally {
      setBusy(false);
    }
  }
  // "Document", not "paper" (15 Dec 2026, the user: "Yes, change it", after "Add a paper" became "Add a document").
  return (
    <Dialog open onClose={onClose} title="Ask for a document by a date" description={chosen.name}>
      <div className="space-y-4">
        {errors.form && <Alert tone="danger">{errors.form}</Alert>}
        <Field id="ask-paper-whose" label="Whose document" required>
          <SelectInput id="ask-paper-whose" value={whose} onChange={(event) => setWhose(event.target.value)}>
            {holders.map((one) => (
              <option key={one.customerId} value={one.customerId}>
                {one.name} · {holderWord(one)}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field id="ask-paper-name" label="Document name" required error={errors.paperName}>
          <TextInput id="ask-paper-name" maxLength={200} value={name}
            onChange={(event) => { setName(event.target.value); setErrors(({ paperName: _gone, ...rest }) => rest); }} />
        </Field>
        <Field id="ask-paper-note" label="What it must cover" error={errors.note}>
          <TextArea id="ask-paper-note" rows={2} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <Field id="ask-paper-due" label="Upload by" required error={errors.dueOn}>
          <TextInput id="ask-paper-due" type="date" min={today} value={dueOn}
            onChange={(event) => { setDueOn(event.target.value); setErrors(({ dueOn: _gone, ...rest }) => rest); }} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={busy} onClick={() => void save()}>{busy ? "Asking…" : "Ask"}</Button>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * Compliance's "Ask for a paper by a date" at the top of the prospect page (14 Dec 2026, the user: "comp k pc wale tab p
 * button dedo"; mockup approved): the same pop-up as on the KYC review page, with every holder of the prospect, so a
 * prospect not waiting in the KYC review queue can be asked too.
 */
export function AskPaperButton({ prospectId }: { prospectId: string }) {
  const queryClient = useQueryClient();
  const documents = useGetProspectDocuments<DocumentsView, ApiError>(prospectId, { query: { retry: false } });
  const [asking, setAsking] = useState(false);
  const holders = documents.data?.holders ?? [];
  if (holders.length === 0) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setAsking(true)}>
        <CalendarClock aria-hidden="true" />Ask for a document by a date
      </Button>
      {asking && (
        <AskPaperDialog holders={holders} chosen={holders.find((one) => one.primary) ?? holders[0]}
          // Sent as the KYC review queue's work, where the ask belongs: Prospective Clients is View only for Compliance,
          // so the server refused it from the prospect page (14 Dec 2026, the user: "also why is this coming?"). Held to
          // Compliance's level on the KYC review queue, and the endpoint's own check, as on the KYC review page.
          screen="/kyc" onClose={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            void queryClient.invalidateQueries({ queryKey: getGetProspectDocumentsQueryKey(prospectId) });
            void queryClient.invalidateQueries({ queryKey: PROSPECT_NEWS_KEY });
          }} />
      )}
    </>
  );
}

/**
 * One paper asked by a date with no file yet, as a line on top of the page (13 Dec 2026, mockup approved): amber while
 * days are left, red from the day it is due.
 */
function DueLine({ lead, what, dueOn, onUpload }: {
  lead: string;
  what: string;
  dueOn: string;
  onUpload?: () => void;
}) {
  const left = daysLeft(dueOn);
  const late = left <= 0;
  const when = left > 0 ? `Upload by ${formatDate(dueOn)} · ${left} ${left === 1 ? "day" : "days"} left`
    : left === 0 ? `Due today, ${formatDate(dueOn)}`
      : `Was due ${formatDate(dueOn)} · ${-left} ${left === -1 ? "day" : "days"} late`;
  const Icon = late ? CircleAlert : Clock;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border px-4 py-2.5 text-sm",
      late ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-800")}>
      <Icon aria-hidden="true" className="size-[1.125rem] shrink-0" />
      <span className="min-w-0"><b className="font-semibold">{lead}</b> {what}</span>
      <span className="ml-auto font-semibold whitespace-nowrap">{when}</span>
      {onUpload && (
        <Button size="sm" variant="secondary" onClick={onUpload}><Upload aria-hidden="true" />Upload</Button>
      )}
    </div>
  );
}

/** The upload box takes a holder and a row of their list: an asked paper put in that shape. */
function asLine(ask: Pick<PaperAsk, "kind" | "paper" | "paperId" | "note" | "dueOn">): PaperLine {
  return {
    kind: ask.kind, title: ask.paper, required: false, files: [], instructions: ask.note, dueOn: ask.dueOn,
    requested: false, expiryRequired: false, multipleFiles: false, paperId: ask.paperId, section: "ASKED", serial: null,
    uploads: true, serialLabel: null, afterOnboarding: false, offList: false, ownSection: null, addedBy: null, remark: null,
  } as PaperLine;
}

/**
 * Every paper Compliance asked of the prospect's holders by a date with no file yet, under the heading on every tab
 * (13 Dec 2026). Uploaded here, it goes to Compliance at once, whatever locks the Documents tab.
 */
export function ProspectAskedLines({ prospectId, mayUpload, enabled }: { prospectId: string; mayUpload: boolean;
  /** Once their onboarding has started: before then there are no papers to read. */
  enabled: boolean }) {
  // Its file goes to Compliance as it is uploaded: the papers, the history with Compliance and the prospect read again.
  const after = useAfterCompliance(prospectId);
  const documents = useGetProspectDocuments<DocumentsView, ApiError>(prospectId, { query: { enabled, retry: false } });
  const [uploading, setUploading] = useState<{ holder: HolderPapers; paper: PaperLine } | null>(null);
  const open = (documents.data?.holders ?? []).flatMap((holder) => holder.papers
    .filter((paper) => paper.section === "ASKED" && paper.dueOn)
    .map((paper) => ({ holder, paper })));
  if (open.length === 0) return null;
  return (
    <div className="space-y-2">
      {open.map(({ holder, paper }) => (
        <DueLine key={`${holder.customerId}-${paper.paperId ?? paper.title}`} lead="Asked by Compliance:"
          what={`${paper.title} for ${holder.name}`} dueOn={paper.dueOn as string}
          onUpload={mayUpload ? () => setUploading({ holder, paper }) : undefined} />
      ))}
      {uploading && (
        <AddDocumentDialog holder={uploading.holder} only={uploading.paper} onClose={() => setUploading(null)}
          onDone={() => {
            setUploading(null);
            after();
          }} />
      )}
    </div>
  );
}

/**
 * What Compliance asked of a client by a date while they were a prospect and still has no file, on top of their client
 * file (13 Dec 2026, the user: "agar un duran client all client me convert ho toh bs ek upar yaha aa jaye k yed pending
 * hai"). Uploaded here, it goes to Compliance's KYC review queue as any client paper does.
 */
export function ClientAskedLines({ clientId, mayUpload }: { clientId: string; mayUpload: boolean }) {
  const queryClient = useQueryClient();
  // What Compliance asked of this client by a date that has no file yet, soonest due first.
  const open = useListOpenPaperAsks<PaperAsk[], ApiError>(clientId, { query: { retry: false } });
  const [uploading, setUploading] = useState<PaperAsk | null>(null);
  if (!open.data || open.data.length === 0) return null;
  return (
    <div className="space-y-2">
      {open.data.map((ask) => (
        <DueLine key={ask.id} lead="Pending since onboarding:" what={`${ask.paper} for ${ask.holderName}, asked by Compliance`}
          dueOn={ask.dueOn} onUpload={mayUpload ? () => setUploading(ask) : undefined} />
      ))}
      {uploading && (
        <AddDocumentDialog
          holder={{ customerId: clientId, name: uploading.holderName, primary: true, entity: false, papers: [asLine(uploading)],
            missing: 0, ownList: null } as HolderPapers}
          only={asLine(uploading)} onClose={() => setUploading(null)}
          onDone={() => {
            setUploading(null);
            void queryClient.invalidateQueries({ queryKey: getListOpenPaperAsksQueryKey(clientId) });
            void queryClient.invalidateQueries({ queryKey: getGetClientKycFileQueryKey(clientId) });
          }} />
      )}
    </div>
  );
}
