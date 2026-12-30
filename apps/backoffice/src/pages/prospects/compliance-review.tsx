import {
  decideProspectCompliance,
  decideProspectDocument,
  getGetProspectDocumentsQueryKey,
  getGetProspectQueryKey,
  getGetProspectReviewHistoryQueryKey,
  getGetProspectWealthQueryKey,
  getListProspectsQueryKey,
  reopenProspectCompliance,
  type ApprovalDecisionRequest,
  type ApprovalDecisionRequestReason,
  type ApprovalDetail,
  type ReviewEvent,
} from "@atomprive/api-client/backoffice";
import { http, type ApiError } from "@atomprive/api-client";
import { Alert, Button, Field, SelectInput, TextArea, cn, useProtectFile } from "@atomprive/ui";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CircleX, CloudUpload, FileText, ShieldCheck, TriangleAlert, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { useStaffUser } from "../../auth/session";
import { toFormErrors } from "../../lib/api-errors";
import { hasAuthority } from "../../lib/permissions";
import { formatDateTime } from "../../lib/labels";
import { lockedPaperName, saveLockedFile } from "../../lib/download";
import { profileWord } from "./prospect-forms-api";
import { RATINGS_KEY, approveNeeds, type ComplianceRating } from "./compliance-rating";
import { historyLines, listedFromStart, sharedRemark, type PapersDecision } from "./papers-decisions";

/**
 * Compliance's part of a prospect (23 Nov 2026), on the prospect's own page rather than a list of their own: each
 * document the desk sent verified or rejected where it is listed, then the whole approved (on to the agreement), sent
 * back with documents asked for, or rejected; and the history of every send and decision.
 */

export const REJECTION_REASONS: Record<ApprovalDecisionRequestReason & string, string> = {
  NET_WORTH_MISMATCH: "Net worth does not match submitted documents",
  INCOME_NOT_EVIDENCED: "Income not evidenced",
  DOCUMENT_UNCLEAR_OR_EXPIRED: "Document unclear or expired",
  IDENTITY_OR_ADDRESS_NOT_VERIFIED: "Identity or address not verified",
  OTHER: "Other",
};

// The Admin's sign-off (4 Dec 2026) adds two kinds, read by name until the API client is regenerated.
const EVENT: Record<ReviewEvent["kind"] | "ADMIN_APPROVED" | "ADMIN_REJECTED" | "WEALTH_APPROVED" | "WEALTH_REJECTED"
  | "FORM_APPROVED" | "FORM_REJECTED" | "PAPERS_APPROVED" | "PAPERS_REJECTED",
  { label: string; tone: string }> = {
  SENT: { label: "Sent to Compliance", tone: "bg-primary-50 text-primary-700" },
  RESENT: { label: "Sent again", tone: "bg-primary-50 text-primary-700" },
  REVIEW_STARTED: { label: "Review started", tone: "bg-amber-50 text-amber-800" },
  MORE_DOCUMENTS: { label: "Documents asked", tone: "bg-orange-50 text-orange-700" },
  REJECTED: { label: "Compliance rejected", tone: "bg-red-50 text-red-700" },
  REOPENED: { label: "Reopened", tone: "bg-violet-50 text-violet-700" },
  APPROVED: { label: "Compliance approved", tone: "bg-emerald-50 text-emerald-700" },
  ADMIN_APPROVED: { label: "Admin approved", tone: "bg-emerald-50 text-emerald-700" },
  ADMIN_REJECTED: { label: "Admin rejected", tone: "bg-red-50 text-red-700" },
  // One holder's wealth table decided on its own (8 Dec 2026).
  WEALTH_APPROVED: { label: "Approved", tone: "bg-emerald-50 text-emerald-700" },
  WEALTH_REJECTED: { label: "Rejected", tone: "bg-red-50 text-red-700" },
  // Documents decided, one or several at once (21 Dec 2026).
  PAPERS_APPROVED: { label: "Approved", tone: "bg-emerald-50 text-emerald-700" },
  PAPERS_REJECTED: { label: "Rejected", tone: "bg-red-50 text-red-700" },
  // One holder's risk questionnaire or self-certification decided on its own (11 Dec 2026).
  FORM_APPROVED: { label: "Approved", tone: "bg-emerald-50 text-emerald-700" },
  FORM_REJECTED: { label: "Rejected", tone: "bg-red-50 text-red-700" },
};

/** Everything a decision changes, read again: the documents, the wealth, the prospect, its history and the list. */
export function useAfterCompliance(prospectId: string) {
  const queryClient = useQueryClient();
  return (next?: ApprovalDetail) => {
    if (next) {
      queryClient.setQueryData(getGetProspectDocumentsQueryKey(prospectId), next.documents);
      // The reply doesn't say whether the reader fills the wealth sheet in: kept as the page had it (12 Dec 2026).
      const had = queryClient.getQueryData<typeof next.wealth>(getGetProspectWealthQueryKey(prospectId));
      queryClient.setQueryData(getGetProspectWealthQueryKey(prospectId), had ? { ...next.wealth, mayFill: had.mayFill } : next.wealth);
      queryClient.setQueryData(getGetProspectReviewHistoryQueryKey(prospectId), next.history);
    } else {
      void queryClient.invalidateQueries({ queryKey: getGetProspectDocumentsQueryKey(prospectId) });
      void queryClient.invalidateQueries({ queryKey: getGetProspectWealthQueryKey(prospectId) });
      void queryClient.invalidateQueries({ queryKey: getGetProspectReviewHistoryQueryKey(prospectId) });
    }
    void queryClient.invalidateQueries({ queryKey: getGetProspectQueryKey(prospectId) });
    void queryClient.invalidateQueries({ queryKey: [RATINGS_KEY] });
    void queryClient.invalidateQueries({ queryKey: getListProspectsQueryKey().slice(0, 1) });
  };
}

/** Verify or reject one document the desk sent, where it is listed. */
export function DecideDocument({ prospectId, documentId, fileName }: { prospectId: string; documentId: string; fileName: string }) {
  const after = useAfterCompliance(prospectId);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  async function decide(verified: boolean) {
    setProblem(undefined);
    setBusy(true);
    try {
      after(await decideProspectDocument(prospectId, documentId, { verified, reason: verified ? null : reason.trim() || null }));
      setRejecting(false);
    } catch (caught) {
      const said = toFormErrors(caught);
      setProblem(said.fields.reason ?? said.form ?? "That didn't go through.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {!rejecting && (
        <>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => void decide(true)}><Check aria-hidden="true" />Approve</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRejecting(true)}><X aria-hidden="true" />Reject</Button>
        </>
      )}
      {rejecting && (
        <span className="flex w-full flex-wrap items-center gap-2">
          <input aria-label={`Why ${fileName} is rejected`} value={reason} onChange={(event) => setReason(event.target.value)}
            placeholder="Why, for example a blurred scan" className="h-8 min-w-48 flex-1 rounded-lg border border-line bg-white px-2 text-xs" />
          <Button size="sm" disabled={busy} onClick={() => void decide(false)}>Reject</Button>
          <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>Cancel</Button>
        </span>
      )}
      {problem && <span className="w-full text-xs text-red-700">{problem}</span>}
    </span>
  );
}


/**
 * What Approve everything still waits for (26 Nov 2026), as the server reads it for the decision itself: each listed
 * document not yet approved ("Title for Name"; a row marked Not applicable is not listed), and whether the wealth
 * accumulation has been sent.
 */
type ApprovalReadiness = {
  toApprove: string[];
  wealthSent: boolean;
  wealthToSend?: string[];
  /** Every holder's wealth table approved by Compliance (8 Dec 2026), and whose is still to approve. */
  wealthApproved?: boolean;
  wealthToApprove?: string[];
};

/** A file Compliance attached, and their draft (8 Dec 2026), read by address until the API client is regenerated. */
type DecisionFile = { id: string; fileName: string; contentType: string; sizeBytes: number; uploadedBy: string; uploadedAt: string };
type DecisionDraft = {
  finalReason: string | null; reason: (ApprovalDecisionRequestReason & string) | null; comment: string | null;
  /** Approve chosen as the decision (8 Dec 2026); read as false from a server that doesn't say it yet. */
  approve?: boolean;
  /** Their rating of the account, and why (30 Dec 2026). */
  rating?: ComplianceRating | null; ratingReason?: string | null;
  savedAt: string | null; savedBy: string | null; files: DecisionFile[];
};

/** How many of the documents still to approve the decision box names; the rest are counted, and open on the checklist. */
const SHOWN_WAITING = 5;

/**
 * Compliance's decision on the whole: approve (on to the Admin's sign-off) or reject back to RM/Ops.
 * `onDecided` lets the KYC review queue's side panel (24 Nov 2026) read its list again and shut once it is decided.
 */
export function ComplianceDecision({ prospectId, documentsAt, onDecided }: {
  prospectId: string;
  /** The people on the prospect; no longer asked for here (8 Dec 2026), kept for the callers. */
  holders?: { id: string; name: string }[];
  /** When the documents were last read: any change to them (a file approved, a row marked) reads the readiness again. */
  documentsAt: number;
  onDecided?: () => void;
}) {
  const after = useAfterCompliance(prospectId);
  const queryClient = useQueryClient();
  const protect = useProtectFile();
  // Approve only once every listed document is approved (26 Nov 2026): greyed out until then, saying what is left, read
  // off the same rule the server refuses the approval on. Asked only of whoever decides.
  const decides = hasAuthority(useStaffUser(), "APPROVE_ONBOARDING:CHANGE");
  const readiness = useQuery<ApprovalReadiness, ApiError>({
    queryKey: ["prospect-approval-readiness", prospectId, documentsAt],
    queryFn: () => http<ApprovalReadiness>(`/api/backoffice/prospects/${prospectId}/compliance/readiness`),
    enabled: decides,
    placeholderData: keepPreviousData,
  });
  const left = readiness.data?.toApprove ?? [];
  const mayApprove = readiness.data !== undefined && left.length === 0 && readiness.data.wealthSent
    && (readiness.data.wealthApproved ?? true);
  // The user's design (8 Dec 2026): a final reason, the decision (why it goes back), comments, Compliance's own files,
  // kept as a draft until they approve or reject.
  const draftKey = ["compliance-draft", prospectId];
  const draft = useQuery<DecisionDraft, ApiError>({
    queryKey: draftKey,
    queryFn: () => http<DecisionDraft>(`/api/backoffice/prospects/${prospectId}/compliance/draft`),
    enabled: decides,
  });
  const [finalReason, setFinalReason] = useState("");
  // The decision (8 Dec 2026, the user: "why there is no option to approve?"): Approve, or why it goes back.
  const [reason, setReason] = useState<(ApprovalDecisionRequestReason & string) | "APPROVE" | "">("");
  const approving = reason === "APPROVE";
  const [comment, setComment] = useState("");
  // Compliance's rating of the account, given with the approval (30 Dec 2026).
  const [rating, setRating] = useState<ComplianceRating | "">("");
  const [ratingReason, setRatingReason] = useState("");
  const [filledFor, setFilledFor] = useState<string | null>(null);
  if (draft.data && filledFor !== prospectId) {
    setFilledFor(prospectId);
    setFinalReason(draft.data.finalReason ?? "");
    setReason(draft.data.approve ? "APPROVE" : draft.data.reason ?? "");
    setComment(draft.data.comment ?? "");
    setRating(draft.data.rating ?? "");
    setRatingReason(draft.data.ratingReason ?? "");
  }
  const files = draft.data?.files ?? [];
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  function failed(caught: unknown) {
    const said = toFormErrors(caught);
    setErrors({ ...said.fields, ...(said.form ? { form: said.form } : {}) });
  }

  async function attach(picked: FileList | null) {
    if (!picked || picked.length === 0) return;
    setErrors({});
    setBusy(true);
    try {
      for (const file of Array.from(picked)) {
        const form = new FormData();
        form.append("file", file);
        await http(`/api/backoffice/prospects/${prospectId}/compliance/files`, { method: "POST", body: form });
      }
    } catch (caught) {
      failed(caught);
    } finally {
      if (picker.current) picker.current.value = "";
      await queryClient.invalidateQueries({ queryKey: draftKey });
      setBusy(false);
    }
  }

  async function remove(fileId: string) {
    setErrors({});
    try {
      queryClient.setQueryData(draftKey, await http<DecisionDraft>(`/api/backoffice/prospects/${prospectId}/compliance/files/${fileId}`, { method: "DELETE" }));
    } catch (caught) {
      failed(caught);
    }
  }

  async function saveDraft() {
    setErrors({});
    setBusy(true);
    try {
      queryClient.setQueryData(draftKey, await http<DecisionDraft>(`/api/backoffice/prospects/${prospectId}/compliance/draft`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ finalReason: finalReason.trim() || null, reason: approving ? null : reason || null,
          approve: approving, comment: comment.trim() || null, rating: rating || null, ratingReason: ratingReason.trim() || null }),
      }));
    } catch (caught) {
      failed(caught);
    } finally {
      setBusy(false);
    }
  }

  async function decide(outcome: "APPROVE" | "REJECT") {
    setBusy(true);
    setErrors({});
    try {
      const body: ApprovalDecisionRequest & { comment: string | null; rating: ComplianceRating | null; ratingReason: string | null } = {
        outcome, reason: outcome === "APPROVE" || approving ? null : reason || null,
        note: finalReason.trim() || null, documents: null, comment: comment.trim() || null,
        // Kept with an approval only.
        rating: outcome === "APPROVE" ? rating || null : null, ratingReason: outcome === "APPROVE" ? ratingReason.trim() || null : null,
      };
      after(await decideProspectCompliance(prospectId, body));
      await queryClient.invalidateQueries({ queryKey: draftKey });
      onDecided?.();
    } catch (caught) {
      failed(caught);
    } finally {
      setBusy(false);
    }
  }

  // Each button follows the decision chosen: Approve for Record decision, a reason for Reject.
  const mayReject = Boolean(reason) && !approving && Boolean(comment.trim() || finalReason.trim());
  const needs = approveNeeds({ finalReason, rating, ratingReason });
  const readyToApprove = approving && mayApprove && !needs;
  // Save Draft only when there is something to keep and it differs from what is saved (8 Dec 2026, the user: "maine kuch
  // add hi nhi kya toh save kya kr raha hai?"); "Draft saved" only for a draft with something in it.
  const saved = draft.data;
  const savedSomething = Boolean(saved?.savedAt && (saved.finalReason || saved.reason || saved.comment || saved.rating || saved.ratingReason || files.length > 0));
  const typedSomething = Boolean(finalReason.trim() || reason || comment.trim() || rating || ratingReason.trim());
  const unchanged = (saved?.finalReason ?? "") === finalReason.trim() && (saved?.approve ? "APPROVE" : saved?.reason ?? "") === reason
    && (saved?.comment ?? "") === comment.trim() && (saved?.rating ?? "") === rating && (saved?.ratingReason ?? "") === ratingReason.trim();
  const maySave = typedSomething && !(savedSomething && unchanged);
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white" aria-labelledby="decision-title">
      <div className="flex items-center gap-4 bg-primary-50/60 px-5 pt-4 pb-3">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-100">
          <ShieldCheck className="size-6 text-primary-600" />
        </span>
        <div>
          <h3 id="decision-title" className="text-lg font-bold">Compliance decision</h3>
          <label htmlFor="decision-final" className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
            Final reason <span className="text-red-600">*</span>
          </label>
        </div>
      </div>
      <div className="px-5 pt-3 pb-5">
        {errors.form && <div className="mb-3"><Alert tone="danger">{errors.form}</Alert></div>}
        <TextArea id="decision-final" rows={3} maxLength={1000} placeholder="Enter final reason for this decision…"
          value={finalReason} onChange={(event) => setFinalReason(event.target.value)} aria-invalid={errors.note ? true : undefined} />
        {errors.note && <p className="mt-1 text-xs text-red-700">{errors.note}</p>}
        {/* Four boxes of one size (30 Dec 2026, the user: "dono ka box same size ka rkho"). */}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field id="decision-reason" label="Decision" required error={errors.reason}>
            <SelectInput id="decision-reason" value={reason} onChange={(event) => setReason(event.target.value as typeof reason)}>
              <option value="">Select decision</option>
              <option value="APPROVE">Approve</option>
              {Object.entries(REJECTION_REASONS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </SelectInput>
          </Field>
          <Field id="decision-comment" label="Comments" error={errors.comment}>
            <TextArea id="decision-comment" rows={1} className="h-10 min-h-10 resize-y py-[0.45rem]" maxLength={1000} placeholder="Add any additional comments…"
              value={comment} onChange={(event) => setComment(event.target.value)} />
          </Field>
          <Field id="decision-rating" label="Rating" required error={errors.rating}>
            <SelectInput id="decision-rating" value={rating} onChange={(event) => setRating(event.target.value as typeof rating)}>
              <option value="">Select rating</option>
              {Object.entries(profileWord).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </SelectInput>
          </Field>
          <Field id="decision-rating-reason" label="Rating reason" required error={errors.ratingReason}>
            <TextArea id="decision-rating-reason" rows={1} className="h-10 min-h-10 resize-y py-[0.45rem]" maxLength={1000} placeholder="Why this rating…"
              value={ratingReason} onChange={(event) => setRatingReason(event.target.value)} />
          </Field>
        </div>
        <p className="mt-4 text-xs font-semibold tracking-wider text-ink-muted uppercase">Documents to attach</p>
        <label htmlFor="decision-files"
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => { event.preventDefault(); setDragging(false); void attach(event.dataTransfer.files); }}
          className={cn("mt-2 flex w-full cursor-pointer items-center gap-4 rounded-xl border-2 border-dashed px-5 py-3 text-sm",
            dragging ? "border-primary-600 bg-primary-50" : "border-line bg-canvas/40 hover:border-primary-300")}>
          <CloudUpload aria-hidden="true" className="size-6 shrink-0 text-primary-600" />
          <span className="font-semibold text-ink">Add documents to attach</span>
          <span className="border-l border-line pl-4 text-ink-muted">or drag and drop files here</span>
          <input ref={picker} id="decision-files" type="file" multiple className="sr-only"
            accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx" onChange={(event) => void attach(event.target.files)} />
        </label>
        {files.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Attached files">
            {files.map((one) => (
              <li key={one.id} className="flex items-center gap-1.5 rounded-full border border-line bg-white py-1 pr-1.5 pl-3 text-xs">
                <FileText aria-hidden="true" className="size-3.5 text-ink-muted" />
                <button type="button" className="hover:underline"
                  onClick={() => protect({ name: lockedPaperName(one.fileName), of: { prospectId },
                    save: () => saveLockedFile(`/api/backoffice/prospects/${prospectId}/compliance/files/${one.id}`, lockedPaperName(one.fileName)) })}>
                  {one.fileName}
                </button>
                <button type="button" aria-label={`Take ${one.fileName} off`} onClick={() => void remove(one.id)}
                  className="rounded-full p-0.5 text-ink-muted hover:bg-canvas hover:text-ink"><X className="size-3.5" aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
        {/* What Approve still waits for, right above the buttons (26 Nov 2026). */}
        {decides && !mayApprove && (
          <div id="decision-approve-why" role="status"
            className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            {readiness.data ? (
              <>
                <p className="flex items-center gap-2 font-semibold">
                  <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
                  {left.length > 0
                    ? `Approve waits for ${left.length} document${left.length === 1 ? "" : "s"}`
                    : (readiness.data.wealthToSend ?? []).length + (readiness.data.wealthToApprove ?? []).length > 1
                      ? "Approve waits for the wealth tables" : "Approve waits for the wealth accumulation"}
                </p>
                <ul className="mt-1.5 ml-6 list-disc space-y-0.5 pl-4 text-xs">
                  {left.slice(0, SHOWN_WAITING).map((one, at) => <li key={at}>{one}</li>)}
                  {left.length > SHOWN_WAITING && <li>and {left.length - SHOWN_WAITING} more, on the checklist above</li>}
                  {!readiness.data.wealthSent && ((readiness.data.wealthToSend ?? []).length > 1
                    ? (readiness.data.wealthToSend ?? []).map(name => <li key={name}>The wealth table of {name} hasn't been sent to Compliance yet</li>)
                    : <li>The wealth accumulation hasn't been sent to Compliance yet</li>)}
                  {(readiness.data.wealthToApprove ?? []).map((name) => <li key={`approve-${name}`}>The wealth table of {name} isn't approved yet</li>)}
                </ul>
              </>
            ) : (
              <p className="text-xs">
                {readiness.isError ? "Couldn't check whether every document is approved; Approve waits until it can." : "Checking every document is approved…"}
              </p>
            )}
          </div>
        )}
        {/* At the right end of the row (8 Dec 2026, the user: "shift them to right end"), the draft's time before them. */}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          <span className="mr-auto flex flex-col gap-0.5">
            {savedSomething && saved?.savedAt && (
              <span role="status" className="flex items-center gap-1 text-xs text-emerald-700">
                <Check aria-hidden="true" className="size-3.5" />Draft saved {formatDateTime(saved.savedAt)}
              </span>
            )}
            {/* Why Approve is greyed out when the papers are all in (8 Dec 2026, the user: "why is it still not enabled?"). */}
            {decides && approving && mayApprove && needs && (
              <span role="status" className="text-xs text-amber-800">{needs}</span>
            )}
          </span>
          <Button id="decision-approve" disabled={busy || !readyToApprove} aria-describedby={mayApprove ? undefined : "decision-approve-why"}
            title={!approving ? "Choose Approve as the decision first" : mayApprove && needs ? needs : undefined}
            onClick={() => void decide("APPROVE")}>
            {/* "Record decision", not "Approve and Attach" (13 Dec 2026, the user: "button ko rename krdo record deciosn"). */}
            <Check aria-hidden="true" />Record decision</Button>
          <Button variant="secondary" className="max-w-full whitespace-normal" disabled={busy || !maySave}
            title={maySave ? undefined : typedSomething ? "Nothing changed since the draft was saved" : "Write or choose something first"}
            onClick={() => void saveDraft()}>Add for Documentation – Save Draft</Button>
          {/* Rejecting needs the decision and something saying why (8 Dec 2026): greyed out until both are there. */}
          <button type="button" id="decision-reject" disabled={busy || !mayReject}
            title={mayReject ? undefined : "Choose the decision and write why it goes back first"}
            onClick={() => void decide("REJECT")}
            className="inline-flex items-center gap-2 px-2 text-sm font-semibold text-primary-700 hover:underline disabled:cursor-not-allowed disabled:opacity-50">
            <CircleX aria-hidden="true" className="size-4" />Reject – Back to RM/Ops
          </button>
        </div>
      </div>
    </section>
  );
}

/** A rejected profile taken up again: back to the desk to put right. */
export function ReopenCompliance({ prospectId }: { prospectId: string }) {
  const after = useAfterCompliance(prospectId);
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string>();
  async function reopen() {
    setProblem(undefined);
    try {
      after(await reopenProspectCompliance(prospectId, { note: note.trim() || null }));
    } catch (caught) {
      setProblem(toFormErrors(caught).form ?? "That couldn't be reopened.");
    }
  }
  return (
    <section className="rounded-2xl border border-line bg-white px-5 py-4">
      <h3 className="text-base font-bold">Rejected by Compliance</h3>
      <p className="text-xs text-ink-muted">It stays a prospect. Reopen it to send it back to the desk to put right.</p>
      {problem && <div className="mt-2"><Alert tone="danger">{problem}</Alert></div>}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <input aria-label="Why it is reopened" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Why (optional)"
          className="h-9 min-w-64 flex-1 rounded-lg border border-line bg-white px-2 text-sm" />
        <Button variant="secondary" onClick={() => void reopen()}>Reopen</Button>
      </div>
    </section>
  );
}

/** Every send and decision, oldest first. */
export function ReviewHistory({ events: every, decisions = [], prospectId, holder, holders = [] }: {
  events: ReviewEvent[];
  /** Compliance's decisions on the documents (21 Dec 2026), shown among the sends by time. */
  decisions?: PapersDecision[];
  prospectId?: string;
  /** One holder's tab of a shared account (8 Dec 2026): only the lines about them, and those about the whole account. */
  holder?: { customerId: string; name: string; primary?: boolean };
  /** Every holder on the account, the main one marked, to name the client each line is about. */
  holders?: TabHolder[];
}) {
  const protect = useProtectFile();
  // Which lines were opened or closed from how they start (8 Dec 2026): each is one short line, its papers under Show.
  const [turned, setTurned] = useState<ReadonlySet<string>>(new Set());
  // Newest first (8 Dec 2026, the user: "last in first out"); the server sends them oldest first.
  const lines = historyLines(holder ? onHolderTab(every, holder) : every,
    holder ? decisions.filter((one) => one.holderId === holder.customerId) : decisions)
    .map((line, i) => ({ line, key: `${line.at}-${i}` })).reverse();
  if (lines.length === 0) return null;
  const toggle = (key: string) => setTurned((was) => {
    const next = new Set(was);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  const account = holders.find((one) => one.primary)?.name ?? holder?.name ?? "";
  // The client a line is about (8 Dec 2026): its holder, the holders an older send named, else the whole account.
  const clientsOf = (one: ReviewEvent) => {
    const theirs = holders.filter((each) => whoseLine(one, each) === "mine").map((each) => each.name);
    return theirs.length > 0 ? theirs : [account || "—"];
  };
  return (
    <section className="rounded-2xl border border-line bg-white px-5 py-4" aria-labelledby="review-history">
      <h3 id="review-history" className="text-base font-bold">History with Compliance{holder ? ` · ${holder.name}` : ""}</h3>
      {/* A table (8 Dec 2026, mockup approved): every column starts at the same place whatever the step says. */}
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
              <th scope="col" className="w-40 px-2.5 py-2 font-semibold">When</th>
              <th scope="col" className="w-48 px-2.5 py-2 font-semibold">Client</th>
              <th scope="col" className="w-44 px-2.5 py-2 font-semibold">Step</th>
              <th scope="col" className="px-2.5 py-2 font-semibold">Details</th>
              <th scope="col" className="w-36 px-2.5 py-2 font-semibold">By</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(({ line, key }) => {
              if (line.decision) {
                const { decision } = line;
                return (
                  <HistoryRow key={key} at={decision.at} by={decision.by} step={decision.approved ? "PAPERS_APPROVED" : "PAPERS_REJECTED"}
                    client={holders.find((each) => each.customerId === decision.holderId)?.name ?? holder?.name ?? "—"}>
                    <DecisionLine decision={decision} open={turned.has(key) !== listedFromStart(decision)} onToggle={() => toggle(key)} />
                  </HistoryRow>
                );
              }
              const one = line.event;
              // The comments and Compliance's own files go with a decision (8 Dec 2026), read by name until the API
              // client is regenerated.
              const more = one as ReviewEvent & { comment?: string | null; files?: DecisionFile[] };
              const sent = (one.kind === "SENT" || one.kind === "RESENT") && one.note ? readSent(one.note) : null;
              const clients = clientsOf(one);
              return (
                <HistoryRow key={key} at={one.at} by={one.by} step={one.kind as keyof typeof EVENT} client={clients.join(", ")}>
                    {one.reason && <span className="mr-2 font-medium">{REJECTION_REASONS[one.reason]}</span>}
                    {sent ? <SentLine sent={sent} named={clients.length > 1} open={turned.has(key)} onToggle={() => toggle(key)} />
                      : (one.kind as string).startsWith("WEALTH_") ? (
                        <span><span className="font-semibold text-ink-soft">Wealth table</span>
                          {one.note && <span className="text-ink-soft"> · "{one.note}"</span>}</span>
                      )
                      : (one.kind as string).startsWith("FORM_") && one.note ? <FormLine note={one.note} />
                      : one.note && <span className="text-ink-soft">{one.kind === "REJECTED" ? `"${one.note}"` : one.note}</span>}
                    {more.comment && <span className="mt-0.5 block text-xs text-ink-muted">Comments: {more.comment}</span>}
                    {(more.files ?? []).length > 0 && (
                      <span className="mt-1.5 flex flex-wrap gap-1.5">
                        {(more.files ?? []).map((file) => (
                          <button key={file.id} type="button" disabled={!prospectId}
                            onClick={() => prospectId && protect({ name: lockedPaperName(file.fileName), of: { prospectId },
                              save: () => saveLockedFile(`/api/backoffice/prospects/${prospectId}/compliance/files/${file.id}`, lockedPaperName(file.fileName)) })}
                            className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-0.5 text-xs hover:border-primary-300 hover:underline">
                            <FileText aria-hidden="true" className="size-3.5 text-ink-muted" />{file.fileName}
                          </button>
                        ))}
                      </span>
                    )}
                </HistoryRow>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function HistoryRow({ at, client, step, by, children }: { at: string; client: string; step: keyof typeof EVENT; by: string; children: ReactNode }) {
  return (
    <tr className="border-b border-slate-100 align-baseline last:border-b-0">
      <td className="px-2.5 py-2.5 whitespace-nowrap text-ink-soft">{formatDateTime(at)}</td>
      <td className="px-2.5 py-2.5 font-semibold">{client}</td>
      <td className="px-2.5 py-2.5">
        <span className={cn("inline-block min-w-36 rounded-full px-2 py-0.5 text-center text-xs font-semibold whitespace-nowrap",
          EVENT[step].tone)}>{EVENT[step].label}</span>
      </td>
      <td className="min-w-0 px-2.5 py-2.5">{children}</td>
      <td className="px-2.5 py-2.5 whitespace-nowrap text-ink-muted">{by}</td>
    </tr>
  );
}

/**
 * The Admin's final sign-off (4 Dec 2026, the user): Compliance's final remark, then the Admin remarks and
 * Approve (on to the agreement) or Reject (back to the relationship manager and Operations, through Compliance again).
 */
export function AdminSignOff({ prospectId, events }: { prospectId: string; events: ReviewEvent[] }) {
  const after = useAfterCompliance(prospectId);
  const remark = [...events].reverse().find((one) => one.kind === "APPROVED");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  async function decide(approve: boolean) {
    // The buttons always look clickable (8 Dec 2026, the user couldn't find a pale Approve): empty Admin remarks are
    // asked for on the click instead.
    if (!note.trim()) {
      setErrors({ note: "Write your remarks first." });
      document.getElementById("admin-signoff-note")?.focus();
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      after(await http<ApprovalDetail>(`/api/backoffice/prospects/${prospectId}/admin-decision`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ approve, note: note.trim() }),
      }));
    } catch (caught) {
      const said = toFormErrors(caught);
      setErrors({ ...said.fields, ...(said.form ? { form: said.form } : {}) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-2xl border border-primary-200 bg-primary-50/30 px-5 py-4" aria-labelledby="admin-signoff-title">
      <h3 id="admin-signoff-title" className="text-base font-bold">Admin sign-off</h3>
      {errors.form && <div className="mt-2"><Alert tone="danger">{errors.form}</Alert></div>}
      <p className="mt-3 text-2xs font-semibold tracking-wider text-ink-muted uppercase">Compliance remark</p>
      <div className="mt-1.5 rounded-xl border border-line bg-white px-4 py-3 text-sm">
        <p className="whitespace-pre-line text-ink">{remark?.note || "No remark."}</p>
        {remark && <p className="mt-1 text-xs text-ink-muted">{remark.by} · {formatDateTime(remark.at)}</p>}
      </div>
      <div className="mt-4">
        <Field id="admin-signoff-note" label="Admin remarks" required error={errors.note}>
          <TextArea id="admin-signoff-note" rows={2} maxLength={1000} value={note}
            onChange={(event) => { setNote(event.target.value); if (errors.note) setErrors({}); }} />
        </Field>
      </div>
      {/* At the right corner (13 Dec 2026, the user: "move approve and reject button to right corner"). */}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button disabled={busy} onClick={() => void decide(true)}>
          <Check aria-hidden="true" />Approve
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void decide(false)}>
          <X aria-hidden="true" />Reject · back to RM/Ops
        </Button>
      </div>
    </section>
  );
}

/**
 * A send's note read back (8 Dec 2026): "Paper — Holder (2 files); …[ and N more]." and the wealth table, written by the
 * server one holder a line. Null when the note is in another shape, which then shows as written.
 */
type SentNote = { papers: { title: string; holder: string; files: number }[]; more: number; wealth: string | null };

function readSent(note: string): SentNote | null {
  const text = note.trim();
  const wealthOnly = /^The wealth accumulation(?: — (.+))?\.$/.exec(text);
  if (wealthOnly) return { papers: [], more: 0, wealth: wealthOnly[1] ?? "" };
  let body = text;
  let wealth: string | null = null;
  if (body.endsWith(" The wealth accumulation.")) {
    wealth = "";
    body = body.slice(0, -" The wealth accumulation.".length);
  }
  body = body.replace(/\.$/, "");
  let more = 0;
  const counted = /^(.*) and (\d+) more$/s.exec(body);
  if (counted) {
    body = counted[1];
    more = Number(counted[2]);
  }
  const papers: SentNote["papers"] = [];
  for (const item of body.split("; ")) {
    const files = /\s\((\d+) files\)$/.exec(item);
    const named = files ? item.slice(0, files.index) : item;
    const at = named.lastIndexOf(" — ");
    if (at < 0) return null;
    papers.push({ title: named.slice(0, at), holder: named.slice(at + 3), files: files ? Number(files[1]) : 1 });
  }
  return { papers, more, wealth };
}

/** One send in a line (8 Dec 2026): "22 documents · Show", the papers listed underneath when opened; the wealth table by name. */
function SentLine({ sent, named, open, onToggle }: { sent: SentNote; named: boolean; open: boolean; onToggle: () => void }) {
  const count = sent.papers.length + sent.more;
  // The holder's name only where the history isn't on their own tab and the send was for more than one person.
  const several = named && new Set(sent.papers.map((one) => one.holder)).size > 1;
  const wealth = sent.wealth === null ? null : `Wealth table${named && sent.wealth ? ` · ${sent.wealth}` : ""}`;
  if (count === 0) return <span className="font-semibold text-ink-soft">{wealth}</span>;
  return (
    <>
      <span className="font-semibold text-ink-soft">
        {count} document{count === 1 ? "" : "s"}{wealth ? ` and the ${wealth.charAt(0).toLowerCase()}${wealth.slice(1)}` : ""}
      </span>
      {" · "}
      <ShowButton open={open} onToggle={onToggle} />
      {open && (
        <span className="mt-1.5 block gap-7 rounded-lg border border-line px-3 py-2 text-xs text-ink-soft sm:columns-2">
          {sent.papers.map((one, i) => (
            <span key={i} className="block break-inside-avoid border-b border-slate-100 py-1">
              {one.title}
              {one.files > 1 && <span className="text-ink-muted"> · {one.files} files</span>}
              {several && <span className="text-ink-muted"> · {one.holder}</span>}
            </span>
          ))}
          {sent.more > 0 && <span className="block py-1 text-ink-muted">and {sent.more} more</span>}
        </span>
      )}
    </>
  );
}

function ShowButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" aria-expanded={open} onClick={onToggle}
      className="font-semibold text-primary-700 underline decoration-dotted underline-offset-2 hover:text-primary-800">
      {open ? "Hide" : "Show"}
    </button>
  );
}

/**
 * Compliance's decision on one or more documents in a line (21 Dec 2026, mockup approved): the document by name, or how
 * many and Show; a remark they share said once, else each under its own document.
 */
function DecisionLine({ decision, open, onToggle }: { decision: PapersDecision; open: boolean; onToggle: () => void }) {
  const { papers } = decision;
  const remark = sharedRemark(decision);
  const files = (many: number) => many > 1 && <span className="text-ink-muted"> · {many} files</span>;
  return (
    <>
      <span className="font-semibold text-ink-soft">{papers.length === 1 ? papers[0].paper : `${papers.length} documents`}</span>
      {papers.length === 1 && files(papers[0].files)}
      {remark && <span className="text-ink-soft"> · "{remark}"</span>}
      {papers.length > 1 && <>{" · "}<ShowButton open={open} onToggle={onToggle} /></>}
      {papers.length > 1 && open && (
        <span className={cn("mt-1.5 block gap-7 rounded-lg border border-line px-3 py-2 text-xs text-ink-soft",
          !listedFromStart(decision) && "sm:columns-2")}>
          {papers.map((one, i) => (
            <span key={i} className="block break-inside-avoid border-b border-slate-100 py-1">
              {one.paper}{files(one.files)}
              {!remark && one.remark && <span className="block text-ink-muted">"{one.remark}"</span>}
            </span>
          ))}
        </span>
      )}
    </>
  );
}

type TabHolder = { customerId: string; name: string; primary?: boolean };

/**
 * Whose a history line is (8 Dec 2026): this holder's ("mine"), another holder's, or the whole account's (the review
 * and the decisions). A send names its holder; a send written before then has no holder but names its papers
 * "Title — Holder", and a wealth line from before each holder had a table of their own was the main holder's.
 */
function whoseLine(one: ReviewEvent, holder: TabHolder): "mine" | "other" | "all" {
  const whose = (one as ReviewEvent & { holder?: string | null }).holder ?? null;
  if (whose) return whose === holder.customerId ? "mine" : "other";
  const note = one.note ?? "";
  const sent = one.kind === "SENT" || one.kind === "RESENT";
  if (sent && note.startsWith("The wealth accumulation")) return holder.primary === true ? "mine" : "other";
  if (sent && note.includes(" — ")) {
    const named = [";", ".", " (", " and "].some((after) => note.includes(`— ${holder.name}${after}`)) || note.endsWith(`— ${holder.name}`);
    return named ? "mine" : "other";
  }
  return "all";
}

/**
 * One holder's tab (8 Dec 2026): their own lines, and the whole account's. On a joint holder's tab the whole account's
 * lines start from the first thing of theirs sent, so a holder who has sent nothing has no history.
 */
function onHolderTab(every: ReviewEvent[], holder: TabHolder) {
  const whose = every.map((one) => whoseLine(one, holder));
  const first = every.filter((_, i) => whose[i] === "mine").map((one) => Date.parse(one.at)).reduce((x, y) => Math.min(x, y), Infinity);
  return every.filter((one, i) => whose[i] === "mine"
    || (whose[i] === "all" && (holder.primary === true || Date.parse(one.at) >= first)));
}

/** A form decided on its own (11 Dec 2026): the form's name, then the remark or reason the server wrote after it. */
function FormLine({ note }: { note: string }) {
  const at = note.indexOf(": ");
  const title = (at < 0 ? note : note.slice(0, at)).replace(/\.$/, "");
  return (
    <span><span className="font-semibold text-ink-soft">{title}</span>
      {at >= 0 && <span className="text-ink-soft"> · "{note.slice(at + 2)}"</span>}</span>
  );
}
