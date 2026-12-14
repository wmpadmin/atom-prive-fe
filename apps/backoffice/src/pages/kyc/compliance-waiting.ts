import { ApiError } from "@atomprive/api-client";
import {
  useListClientsForReview,
  useListProspectsForReview,
  type ListClientsForReviewParams,
  type ProspectQueue,
  type ProspectReviewRow,
  type ReviewQueue,
} from "@atomprive/api-client/backoffice";
import type { UseQueryOptions } from "@tanstack/react-query";
import { useStaffUser } from "../../auth/session";
import { useWorldCheckDecided, useWorldCheckWaiting } from "./world-check";

/** Asked again this often as well as on focus, so the dot comes up while the menu stays open on another screen. */
const ASK_EVERY = 60_000;

/** A prospect's forms sent to Compliance and not decided yet (12 Dec 2026; the API client was built before the field). */
export function formsWaitingOf(row: ProspectReviewRow): number {
  return (row as ProspectReviewRow & { formsWaiting?: number }).formsWaiting ?? 0;
}

/**
 * A prospect waiting on Compliance's decision (12 Dec 2026): a paper to check, a wealth table or a form sent, or every
 * paper in and the profile to decide on. The queue's Prospective clients tab lists only these.
 */
export function prospectWaits(row: ProspectReviewRow): boolean {
  return row.toCheck > 0 || row.wealthWaiting || formsWaitingOf(row) > 0 || row.readyToDecide;
}

/** The clients queue as read with `waiting`: its count of clients waiting on Compliance's decision (12 Dec 2026). */
export type WaitingClients = ReviewQueue & { waiting?: number };

/**
 * The clients waiting on Compliance's decision, a paper in review or ready to decide (12 Dec 2026): the queue's All
 * clients tab. Under the queue's own key, so whatever refreshes the queue refreshes this.
 */
export function useClientsWaiting(params: ListClientsForReviewParams,
  query?: Partial<UseQueryOptions<ReviewQueue, ApiError, WaitingClients>>) {
  return useListClientsForReview<WaitingClients, ApiError>({ ...params, waiting: true } as ListClientsForReviewParams,
    { query });
}

/**
 * How many clients and prospects wait on Compliance's decision, for the red dot beside "KYC review queue" (12 Dec 2026,
 * the user chose "While anything waits": it stays until all are decided, opened or not). Read off the queue's own
 * readings, not counted afresh: World-Check waiting, or cleared with files from the desk unanswered; the prospects and
 * clients the queue's tabs list. On the Compliance desk only, whose decisions they are.
 */
export function useWaitingAtCompliance(wanted: boolean): number {
  const desk = useStaffUser().activeRole;
  const on = wanted && desk === "COMPLIANCE";
  const worldCheck = useWorldCheckWaiting(on, ASK_EVERY);
  const cleared = useWorldCheckDecided(on, ASK_EVERY);
  const prospects = useListProspectsForReview<ProspectQueue, ApiError>({
    query: { enabled: on, refetchInterval: ASK_EVERY, refetchOnWindowFocus: true },
  });
  // One row is enough: the count of those waiting is over them all.
  const clients = useClientsWaiting({ page: 0, size: 1 },
    { enabled: on, refetchInterval: ASK_EVERY, refetchOnWindowFocus: true });
  if (!on) return 0;
  return (worldCheck.data?.length ?? 0) + (cleared.data?.filter((one) => one.filesWaiting > 0).length ?? 0)
    + (prospects.data?.items ?? []).filter(prospectWaits).length + (clients.data?.waiting ?? 0);
}

/**
 * The prospects ready for Compliance's final decision, by name, for the warning sign at the top right of the KYC review
 * queue (14 Dec 2026, the user: "put this here if any review decide is pending", with a warning-sign picture; "While the
 * decision is pending"; first on the menu, then "this triangle should come here", the page only): from the moment
 * everything is approved until Compliance decide, as the queue's "Ready for your decision" card lists them. The same
 * reading of the queue as the menu's count, so no new ask.
 */
export function useDecisionsPending(wanted: boolean): string[] {
  const desk = useStaffUser().activeRole;
  const on = wanted && desk === "COMPLIANCE";
  const prospects = useListProspectsForReview<ProspectQueue, ApiError>({
    query: { enabled: on, refetchInterval: ASK_EVERY, refetchOnWindowFocus: true },
  });
  if (!on) return [];
  return (prospects.data?.items ?? []).filter((one) => one.readyToDecide).map((one) => one.fullName);
}
