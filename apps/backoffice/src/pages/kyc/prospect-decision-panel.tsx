import type { ApiError } from "@atomprive/api-client";
import {
  getListProspectsForReviewQueryKey,
  useGetProspectDocuments,
  useGetProspectWealth,
  type DocumentsView,
  type HolderPapers,
  type HolderWealth,
  type KycCheck,
  type PaperLine,
  type ProspectReviewRow,
  type WealthView,
} from "@atomprive/api-client/backoffice";
import { Badge } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useEffect } from "react";
import { formatDateTime } from "../../lib/labels";
import { ComplianceDecision } from "../prospects/compliance-review";
import { checksOf } from "../prospects/holder-count";
import { profileWord, useProspectForms, type FormsView, type HolderForm } from "../prospects/prospect-forms-api";
import { newestFile, owedPaper, paperDone } from "../prospects/section-status";
import { reviewStateLabels, reviewStateTones } from "./kyc-labels";

const state = (value: string) => value as keyof typeof reviewStateTones;

/**
 * Compliance's final decision on a prospective client (24 Nov 2026), opened from the KYC review queue's "Review and
 * decide". Each paper and wealth table is decided on the KYC page, so this is a short summary per holder, full width
 * (10 Dec 2026, the user chose it over the whole list shown again, side by side even for one holder): how many papers
 * are approved, the wealth table's state, each form's state (14 Dec 2026, the user: "Yes, list them", after the full walk
 * found the two forms missing here), and by name only what is not approved yet. Then the decision box.
 */
export function ProspectDecisionPanel({ row, onClose }: { row: ProspectReviewRow; onClose: () => void }) {
  const queryClient = useQueryClient();
  const documents = useGetProspectDocuments<DocumentsView, ApiError>(row.prospectId);
  const wealth = useGetProspectWealth<WealthView, ApiError>(row.prospectId);
  const forms = useProspectForms(row.prospectId);
  const holders = (documents.data?.holders ?? []).map((one) => ({ id: one.customerId, name: one.name }));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const decided = () => {
    void queryClient.invalidateQueries({ queryKey: getListProspectsForReviewQueryKey() });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <section role="dialog" aria-modal="true" aria-label={`Final decision on ${row.fullName}`}
        className="absolute inset-y-0 right-0 flex w-full max-w-5xl flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-line px-6 pt-5 pb-4">
          <div className="min-w-0">
            <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Final decision</p>
            <h2 className="mt-1 truncate text-xl font-bold">{row.fullName}</h2>
            <p className="text-xs text-ink-muted">{row.reference}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-ink-muted hover:bg-canvas hover:text-ink" aria-label="Close">
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <section aria-labelledby="decision-papers">
            <h3 id="decision-papers" className="text-base font-bold">Papers, wealth table and forms</h3>
            {documents.isError && <p className="mt-1 text-sm text-red-700">The papers couldn't be loaded.</p>}
            {wealth.isError && <p className="mt-1 text-sm text-red-700">The wealth table couldn't be loaded.</p>}
            {forms.isError && <p className="mt-1 text-sm text-red-700">The forms couldn't be loaded.</p>}
            {!documents.data && !documents.isError && <p className="mt-1 text-sm text-ink-muted">Loading the papers…</p>}
            <div className="mt-2 space-y-3">
              {(documents.data?.holders ?? []).map((holder) => (
                <HolderSummary key={holder.customerId} holder={holder} checks={documents.data?.checks ?? []}
                  wealth={wealthOf(wealth.data, holder)} wealthLoaded={Boolean(wealth.data)}
                  forms={formsOf(forms.data, holder)} formsLoaded={Boolean(forms.data) || forms.isError} />
              ))}
            </div>
          </section>

          {documents.data && <ComplianceDecision prospectId={row.prospectId} holders={holders} documentsAt={documents.dataUpdatedAt}
            onDecided={decided} />}
        </div>
      </section>
    </div>
  );
}

/** A holder's own wealth table: matched by the holder's customer, the main holder's by being the main one. */
function wealthOf(view: WealthView | undefined, holder: HolderPapers): HolderWealth | undefined {
  const tables = view?.holders ?? [];
  return tables.find((one) => one.customerId === holder.customerId)
    ?? (holder.primary ? tables.find((one) => one.primary) : undefined);
}

/** Somebody around a trust (28 Dec 2026): they have documents only, the wealth table and the forms being the trust's. */
const aroundATrust = (holder: HolderPapers) => Boolean(holder.role) && !holder.primary;

/** A holder's own forms, as the KYC page's Forms card finds them: by customer, or the only holder's (an entity's). */
function formsOf(view: FormsView | undefined, holder: HolderPapers): HolderForm[] {
  const own = view?.holders.find((one) => one.customerId === holder.customerId)
    ?? (!aroundATrust(holder) && (view?.entity || view?.holders.length === 1) ? view?.holders[0] : undefined);
  return (own?.forms ?? []).filter((form) => form.asked);
}

/** Where a paper not approved yet stands: its newest file's review, a file the desk has not sent, or no file. */
function standing(paper: PaperLine) {
  const latest = newestFile(paper);
  if (!latest) return <span className="shrink-0 text-xs text-ink-muted">No file</span>;
  if (!latest.sentAt && latest.reviewState === "AWAITING_REVIEW") return <Badge tone="warning">Not sent</Badge>;
  return <Badge tone={reviewStateTones[state(latest.reviewState)] ?? "info"}>{reviewStateLabels[state(latest.reviewState)] ?? latest.reviewState}</Badge>;
}

/**
 * One holder in a line or two: papers approved out of those owed, counted as the Documents sections and Approve
 * everything count them (papers asked for after onboarding, or left off Compliance's own list, are not owed), the
 * wealth table's state, and the papers still not approved.
 */
export function HolderSummary({ holder, checks, wealth, wealthLoaded, forms, formsLoaded }: {
  holder: HolderPapers;
  checks: KycCheck[];
  wealth: HolderWealth | undefined;
  wealthLoaded: boolean;
  forms: HolderForm[];
  formsLoaded: boolean;
}) {
  const availability = new Map(checksOf(checks, holder).map((one) => [one.paperId, one.availability]));
  const owed = holder.papers.filter(owedPaper);
  const left = owed.filter((paper) => !paperDone(paper, paper.paperId ? availability.get(paper.paperId) : null));
  const done = owed.length - left.length;
  return (
    // Lined up with the decision box below it (13 Dec 2026, the user: "fix align of review and decide of comp"): the same
    // inset, each label on the first line of its value, nothing running past the card on a narrow screen.
    <div className="rounded-xl border border-line px-5 py-3">
      <p className="text-sm font-semibold">{holder.name}
        <span className="font-normal text-ink-muted"> · {holder.role ?? (holder.primary ? "primary holder" : "joint holder")}</span></p>
      {/* The label column fits the longest form name on one line (14 Dec 2026). */}
      <dl className="mt-2 grid grid-cols-[max-content_minmax(0,1fr)] items-start gap-x-6 gap-y-1.5 text-sm">
        <dt className="py-px text-ink-muted">Papers</dt>
        <dd className="flex flex-wrap items-center gap-2"><Badge tone={left.length === 0 ? "success" : "warning"}>{done} of {owed.length} approved</Badge></dd>
        {!aroundATrust(holder) && (
          <>
            <dt className="py-px text-ink-muted">Wealth table</dt>
            <dd className="flex flex-wrap items-center gap-x-2 gap-y-1">{wealthLoaded ? <WealthState wealth={wealth} /> : <span className="text-ink-muted">Loading…</span>}</dd>
          </>
        )}
        {!formsLoaded && <><dt className="py-px text-ink-muted">Forms</dt><dd className="text-ink-muted">Loading…</dd></>}
        {forms.map((form) => (
          <FormRow key={form.form} form={form} />
        ))}
      </dl>
      {left.length > 0 && (
        <div className="mt-3 border-t border-line pt-2">
          <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Not approved yet</p>
          <ul className="mt-1 space-y-1.5 text-sm">
            {left.map((paper) => (
              <li key={paper.paperId ?? paper.title} className="flex items-start justify-between gap-3">
                <span className="min-w-0">{paper.title}</span>
                {standing(paper)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** A form's state, as the wealth table's: Compliance's decision with who and when (the risk form's profile beside it),
 * with Compliance since it was sent, or where the desk left it. */
function FormRow({ form }: { form: HolderForm }) {
  const by = [form.decidedBy, form.decidedAt && formatDateTime(form.decidedAt)].filter(Boolean).join(" · ");
  const profile = form.form === "RISK_PROFILE" && form.profile ? profileWord[form.profile] : null;
  let state;
  if (form.state === "APPROVED") {
    state = <><Badge tone="success">Approved</Badge>{profile && <span>{profile}</span>}{by && <span className="text-ink-muted">{by}</span>}</>;
  } else if (form.state === "REJECTED") {
    state = <><Badge tone="danger">Rejected</Badge>{by && <span className="text-ink-muted">{by}</span>}</>;
  } else if (form.state === "WAITING") {
    state = <><Badge tone="info">With Compliance</Badge>{form.sentAt && <span className="text-ink-muted">sent {formatDateTime(form.sentAt)}</span>}</>;
  } else if (form.state === "CHANGED") {
    state = <Badge tone="warning">Changed · not sent again</Badge>;
  } else {
    state = <Badge tone="warning">{form.started ? "Not sent yet" : "Not filled"}</Badge>;
  }
  return (
    <>
      <dt className="py-px text-ink-muted">{form.title}</dt>
      <dd className="flex flex-wrap items-center gap-x-2 gap-y-1">{state}</dd>
    </>
  );
}

/** The wealth table's state: Compliance's decision with who and when, with Compliance since it was sent, or not sent. */
function WealthState({ wealth }: { wealth: HolderWealth | undefined }) {
  if (!wealth || !wealth.sentAt) {
    return <Badge tone="warning">{wealth && wealth.periods.length > 0 ? "Not sent yet" : "Not filled"}</Badge>;
  }
  const by = [wealth.decidedBy, wealth.decidedAt && formatDateTime(wealth.decidedAt)].filter(Boolean).join(" · ");
  if (wealth.decision === "APPROVED") {
    return <><Badge tone="success">Approved</Badge>{by && <span className="text-ink-muted">{by}</span>}</>;
  }
  if (wealth.decision === "REJECTED") {
    return <><Badge tone="danger">Rejected</Badge>{by && <span className="text-ink-muted">{by}</span>}</>;
  }
  return <><Badge tone="info">With Compliance</Badge><span className="text-ink-muted">sent {formatDateTime(wealth.sentAt)}</span></>;
}
