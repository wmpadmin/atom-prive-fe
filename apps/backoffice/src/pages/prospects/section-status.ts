import type { PaperLine } from "@atomprive/api-client/backoffice";

/**
 * A checklist paper is done as Approve everything counts it on the server (8 Dec 2026): one that takes files once
 * Compliance approved a file, one that takes none once the desk marked it OK. Not applicable skips nothing (26 Nov 2026).
 */
export function paperDone(paper: Pick<PaperLine, "uploads" | "files">, availability: string | null | undefined): boolean {
  return paper.uploads ? paper.files.some((file) => file.reviewState === "APPROVED") : availability === "OK";
}

export type SectionStatus = "NOT_SENT" | "NOT_STARTED" | "PENDING" | "COMPLETE";

/**
 * A checklist section's state, read from its papers (8 Dec 2026; before then from the desk's availability marks only):
 * a file not sent yet, every owed paper done, something started, or nothing on any paper. Papers asked for only after
 * onboarding are not counted, as Approve everything passes them over.
 */
export function sectionState(
  rows: Pick<PaperLine, "uploads" | "files" | "afterOnboarding" | "offList">[],
  availabilityOf: (row: number) => string | null | undefined,
): { status: SectionStatus; done: number; owed: number } {
  const unsent = rows.some((paper) => paper.files.some((file) => !file.sentAt && file.reviewState === "AWAITING_REVIEW"));
  // Nor those Compliance left off the holder's own list, shown only for the file on them (10 Dec 2026).
  const owed = rows.map((paper, i) => ({ paper, i })).filter(({ paper }) => !paper.afterOnboarding && !paper.offList);
  const done = owed.filter(({ paper, i }) => paperDone(paper, availabilityOf(i))).length;
  const started = rows.some((paper, i) => paper.files.length > 0 || availabilityOf(i) != null);
  const status: SectionStatus = unsent ? "NOT_SENT"
    : owed.length > 0 && done === owed.length ? "COMPLETE"
      : started ? "PENDING" : "NOT_STARTED";
  return { status, done, owed: owed.length };
}
