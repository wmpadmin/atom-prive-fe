import { type ApiError, http } from "@atomprive/api-client";
import { listProspectsForReview, type ProspectQueue, type ProspectReviewRow } from "@atomprive/api-client/backoffice";
import { Avatar, Button } from "@atomprive/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useStaffUser } from "../../auth/session";
import { hasAuthority } from "../../lib/permissions";
import { ProspectDecisionPanel } from "./prospect-decision-panel";
import { readyMoment } from "./ready-moment";

/** What the final approval still waits for, as the server reads it; only the lists this pop-up looks at. */
type Readiness = {
  toApprove: string[];
  wealthApproved?: boolean;
  formsToSend?: string[];
  formsToApprove?: string[];
};

const allApproved = (left: Readiness) => left.toApprove.length === 0 && (left.wealthApproved ?? true)
  && (left.formsToSend ?? []).length === 0 && (left.formsToApprove ?? []).length === 0;

/**
 * "Ready for your decision" (13 Dec 2026, the user: "whenever everything that comp need to approve is done this should
 * come right after the last approveal a pop up kind of", mockup approved): on a prospect's KYC review page, the moment
 * an approval there (a paper, a wealth table or a form) leaves nothing else to approve, or on coming back from a paper's
 * own screen with it so. Whether the prospect is ready is the queue's own reading (`readyToDecide`), asked afresh then;
 * Review and decide opens the queue's Final decision panel. Not on opening a page that was ready already.
 */
export function ReadyForDecision({ prospectId, cameBack }: { prospectId: string; cameBack: boolean }) {
  const decides = hasAuthority(useStaffUser(), "APPROVE_ONBOARDING:CHANGE");
  const queryClient = useQueryClient();
  // The approvals on this page read this again (their cards invalidate it by its first two parts).
  const readiness = useQuery<Readiness, ApiError>({
    queryKey: ["prospect-approval-readiness", prospectId, "ready-for-decision"],
    queryFn: () => http<Readiness>(`/api/backoffice/prospects/${prospectId}/compliance/readiness`),
    enabled: decides && Boolean(prospectId),
  });
  const now = readiness.data ? allApproved(readiness.data) : undefined;
  const [seen, setSeen] = useState<{ prospectId: string; ready: boolean } | null>(null);
  const [asking, setAsking] = useState(false);
  if (now !== undefined && (seen?.prospectId !== prospectId || seen.ready !== now)) {
    const was = seen?.prospectId === prospectId ? seen.ready : undefined;
    setSeen({ prospectId, ready: now });
    setAsking(readyMoment(was, now, cameBack));
  }
  // The queue asked afresh for each new reading while asking, so the pop-up follows the server's rule, not this one.
  const queue = useQuery<ProspectQueue, ApiError>({
    queryKey: ["ready-for-decision", prospectId, readiness.dataUpdatedAt],
    queryFn: () => listProspectsForReview(),
    enabled: asking,
  });
  const row = queue.data?.items.find((one) => one.prospectId === prospectId && one.readyToDecide);
  const [deciding, setDeciding] = useState<ProspectReviewRow | null>(null);

  return (
    <>
      {asking && row && (
        <Popup onClose={() => setAsking(false)}>
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-line px-4 py-3">
            <Avatar name={row.fullName} />
            <div className="min-w-0">
              <span className="block truncate font-semibold">{row.fullName}</span>
              <span className="block text-xs text-ink-muted">
                {row.reference} · {row.papersIn} of {row.papersRequired} papers approved
              </span>
            </div>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setAsking(false)}>Later</Button>
            <Button onClick={() => { setAsking(false); setDeciding(row); }}>Review and decide</Button>
          </div>
        </Popup>
      )}
      {deciding && (
        <ProspectDecisionPanel row={deciding} onClose={() => {
          setDeciding(null);
          // Decided or not, the page reads where the prospect stands again.
          void queryClient.invalidateQueries();
        }} />
      )}
    </>
  );
}

/** The pop-up itself, laid out as the mockup: a green tick over the heading, on the native dialog like the shared Dialog. */
function Popup({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    // The pop-up itself takes the focus, so the × shows no blue box on opening, only once tabbed to (14 Dec 2026).
    dialog?.focus();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="ready-for-decision" tabIndex={-1}
      className="m-auto w-full max-w-lg rounded-2xl bg-white p-0 font-sans text-ink shadow-2xl outline-none backdrop:bg-slate-900/40 backdrop:backdrop-blur-[2px]">
      <div className="relative px-6 pt-6 pb-6">
        {/* The × in line with the tick and inside the card's right edge (14 Dec 2026, the user: "fix the alignment here",
            chosen "The × and its blue box"). */}
        <button type="button" onClick={onClose} aria-label="Close"
          className="absolute top-8 right-6 grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-slate-100 hover:text-ink focus-visible:outline-2 focus-visible:outline-primary-500">
          <X className="size-4" />
        </button>
        <span className="grid size-12 place-items-center rounded-full bg-emerald-50 text-emerald-700">
          <Check aria-hidden="true" className="size-6" />
        </span>
        <h2 id="ready-for-decision" className="mt-4 text-lg font-bold">Ready for your decision</h2>
        {children}
      </div>
    </dialog>
  );
}
