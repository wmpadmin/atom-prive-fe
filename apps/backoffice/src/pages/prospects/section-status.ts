import type { PaperLine } from "@atomprive/api-client/backoffice";

/**
 * A paper's newest file, whose state the paper's line shows: the server lists a paper's files newest first. Read from the
 * end until 16 Dec 2026, so a paper re-uploaded after a rejection still read "Rejected" (round-6 walk, finding 1).
 */
export function newestFile<File>(paper: { files: File[] }): File | undefined {
  return paper.files[0];
}

/**
 * A checklist paper is done as Approve everything counts it on the server (8 Dec 2026): one that takes files once
 * Compliance approved a file, one that takes none once the desk marked it OK. Not applicable skips nothing (26 Nov 2026).
 */
export function paperDone(paper: Pick<PaperLine, "uploads" | "files"> & { addedBy?: string | null },
  availability: string | null | undefined): boolean {
  // Added by the desk beyond the list (13 Dec 2026): done once sent and every copy sent decided, the server's reading.
  if (paper.addedBy) {
    return paper.files.some((file) => file.sentAt) && !paper.files.some((file) => file.sentAt && file.reviewState === "AWAITING_REVIEW");
  }
  return paper.uploads ? paper.files.some((file) => file.reviewState === "APPROVED") : availability === "OK";
}

/**
 * A paper Approve everything waits for: not one asked for only after onboarding, nor one Compliance left off the holder's
 * own list, nor (13 Dec 2026, the user: "Yes, once sent") one the desk added that has not gone to Compliance yet, nor one
 * Compliance asked for by a date, which holds nothing up (13 Dec 2026).
 */
export function owedPaper(paper: Pick<PaperLine, "afterOnboarding" | "offList" | "files"> & { addedBy?: string | null;
  section?: string | null }): boolean {
  if (paper.afterOnboarding || paper.offList || paper.section === "ASKED") return false;
  return !paper.addedBy || paper.files.some((file) => Boolean(file.sentAt));
}

export type SectionStatus = "NOT_SENT" | "NOT_STARTED" | "PENDING" | "COMPLETE";

/**
 * A checklist section's state, read from its papers (8 Dec 2026; before then from the desk's availability marks only):
 * a file not sent yet, every owed paper done, something started, or nothing on any paper. Papers asked for only after
 * onboarding are not counted, as Approve everything passes them over.
 */
export function sectionState(
  rows: (Pick<PaperLine, "uploads" | "files" | "afterOnboarding" | "offList"> & { addedBy?: string | null;
    section?: string | null })[],
  availabilityOf: (row: number) => string | null | undefined,
): { status: SectionStatus; done: number; owed: number } {
  const unsent = rows.some((paper) => paper.files.some((file) => !file.sentAt && file.reviewState === "AWAITING_REVIEW"));
  // Nor those Compliance left off the holder's own list, shown only for the file on them (10 Dec 2026). What Compliance
  // asked for by a date counts in its own section only (13 Dec 2026), pending from the day it is asked.
  const owed = rows.map((paper, i) => ({ paper, i })).filter(({ paper }) => owedPaper(paper) || paper.section === "ASKED");
  const done = owed.filter(({ paper, i }) => paperDone(paper, availabilityOf(i))).length;
  const started = rows.some((paper, i) => paper.files.length > 0 || availabilityOf(i) != null || paper.section === "ASKED");
  const status: SectionStatus = unsent ? "NOT_SENT"
    : owed.length > 0 && done === owed.length ? "COMPLETE"
      : started ? "PENDING" : "NOT_STARTED";
  return { status, done, owed: owed.length };
}

/** Whole days from today to the date a paper asked by a date is due by (13 Dec 2026): negative once it has gone by. */
export function daysLeft(dueOn: string): number {
  const today = new Date();
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const [year, month, day] = dueOn.split("-").map(Number);
  return Math.round((Date.UTC(year, month - 1, day) - start) / 86_400_000);
}
