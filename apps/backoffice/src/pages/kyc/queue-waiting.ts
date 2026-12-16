import type { ProspectReviewRow } from "@atomprive/api-client/backoffice";
import { formsWaitingOf } from "./compliance-waiting";

/** One thing waiting on Compliance, a paper's way: its name (the holder's first on a joint account), state and send. */
export type Sent = { title: string; reviewState: string; sentAt?: string | null; customerId?: string | null };

/**
 * The wealth tables and forms waiting on Compliance, named (16 Dec 2026, round-6 walk finding 2); undefined from a server
 * from before then. Read by shape until the API client is next generated.
 */
export const alsoWaitingOf = (row: ProspectReviewRow) => (row as ProspectReviewRow & { alsoWaiting?: Sent[] }).alsoWaiting;

/** The wealth table's own state in the lists (8 Dec 2026), and forms counted from an older server: sent, not a paper awaiting review. */
export const WEALTH_SENT = "WEALTH_SENT";

/** The latest sent first. */
const newestFirst = (list: Sent[]) => [...list].sort((one, other) => (other.sentAt ?? "").localeCompare(one.sentAt ?? ""));

/**
 * What waits on Compliance's decision (16 Dec 2026, round-6 walk finding 2: the queue holds only what waits, 12 Dec 2026):
 * the papers sent and not decided, each wealth table and form sent and not decided, named (13 Dec 2026, the user: "yaha
 * forms likha kyu nhi aa rha"). The latest sent first (13 Dec 2026, the user: "uploaded col should show the recent
 * doc"), so the two names shown are what came in last; the list behind "+N more" in the same order.
 */
export function waitingOf(row: ProspectReviewRow): Sent[] {
  const papers: Sent[] = row.papers.filter((paper) => paper.reviewState === "AWAITING_REVIEW")
    .map((paper) => ({ title: paper.title, reviewState: paper.reviewState, sentAt: paper.sentAt }));
  const also = alsoWaitingOf(row);
  // A server from before 16 Dec 2026 names no table or form: the wealth table as one line, as before, and the forms by
  // their count.
  if (!also) {
    const forms = formsWaitingOf(row);
    return [...newestFirst(papers),
      ...(row.wealthWaiting ? [{ title: "Wealth table", reviewState: WEALTH_SENT, sentAt: null }] : []),
      ...(forms > 0 ? [{ title: forms === 1 ? "1 form" : `${forms} forms`, reviewState: WEALTH_SENT, sentAt: null }] : [])];
  }
  return newestFirst([...papers, ...also]);
}
