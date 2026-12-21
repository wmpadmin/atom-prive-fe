import type { DocumentsView, ReviewEvent } from "@atomprive/api-client/backoffice";

/**
 * Compliance deciding on one holder's documents, one or several at once (21 Dec 2026): a line of the history. Sent with
 * the Documents tab, read by name until the API client is regenerated.
 */
export type PapersDecision = {
  holderId: string;
  approved: boolean;
  by: string;
  at: string;
  papers: { paper: string; remark: string | null; files: number }[];
};

export type HistoryLine = { at: string; event: ReviewEvent; decision?: undefined } | { at: string; decision: PapersDecision; event?: undefined };

export const decisionsIn = (view: DocumentsView | undefined): PapersDecision[] =>
  (view as (DocumentsView & { decisions?: PapersDecision[] }) | undefined)?.decisions ?? [];

/** The first decision starts the review, which the server writes down just after it. */
const JUST_AFTER = 2000;

/** The sends and decisions with the documents' own decisions among them, oldest first. */
export function historyLines(events: ReviewEvent[], decisions: PapersDecision[]): HistoryLine[] {
  const when = (at: string, starts: boolean) => {
    const time = Date.parse(at);
    const first = starts ? decisions.map((one) => Date.parse(one.at)).filter((each) => each <= time && time - each <= JUST_AFTER) : [];
    return first.length > 0 ? Math.min(...first) - 1 : time;
  };
  return [
    ...events.map((event) => ({ line: { at: event.at, event } as HistoryLine, time: when(event.at, event.kind === "REVIEW_STARTED") })),
    ...decisions.map((decision) => ({ line: { at: decision.at, decision } as HistoryLine, time: when(decision.at, false) })),
  ].sort((a, b) => a.time - b.time).map((one) => one.line);
}

/** What was said of every document of the decision alike, said once on its line; null where they differ or nothing was. */
export function sharedRemark({ papers }: PapersDecision): string | null {
  return papers.every((one) => one.remark === papers[0]?.remark) ? (papers[0]?.remark ?? null) : null;
}

/** Whether a decision's documents each have something of their own to read, so are listed from the start. */
export const listedFromStart = (decision: PapersDecision): boolean =>
  decision.papers.length > 1 && sharedRemark(decision) === null && decision.papers.some((one) => one.remark !== null);
