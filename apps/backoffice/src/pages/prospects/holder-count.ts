import type { HolderPapers, KycCheck, PaperLine } from "@atomprive/api-client/backoffice";
import { owedPaper, paperDone } from "./section-status";

/** What somebody on the account is: around a trust their role in it (28 Dec 2026), else the main or a joint holder. */
export const holderWord = (one: { primary: boolean; role?: string | null }) =>
  one.role ?? (one.primary ? "main holder" : "joint holder");

/** The marks on this person's rows: on a trust each has their own (28 Dec 2026), else the holders share one. */
export const checksOf = (checks: KycCheck[], one: Pick<HolderPapers, "customerId">) =>
  checks.filter((check) => !check.customerId || check.customerId === one.customerId);

export type HolderCount = {
  /** Papers on the holder's own list (not those asked for after onboarding or by a date, nor the desk's own). */
  listed: number;
  /** Of those, how many have a file that wasn't rejected. */
  uploaded: number;
  /** The papers Approve everything waits for, as the server reads them. */
  owed: number;
  /** Of those, how many are done: approved by Compliance, or marked OK where nothing is uploaded. */
  approved: number;
  /** Of those, how many Compliance rejected with no new copy since. */
  rejected: number;
  /** Compliance have decided at least one of them. */
  decided: boolean;
  /** Every paper on the list is in: approved once anything is decided, else uploaded. */
  complete: boolean;
};

/**
 * One holder's count on the Documents tab's holder tabs. Before Compliance decide anything, how many of the holder's papers
 * have a file; once they have, how many they approved and rejected, by the rule Approve everything counts papers with (15
 * Dec 2026, the user: "how many are approved/rejected by comp if all then show that 26/26 approved").
 */
export function holderCount(papers: PaperLine[], checks: KycCheck[]): HolderCount {
  const availability = new Map(checks.map((one) => [one.paperId, one.availability]));
  const listed = papers.filter((paper) => !paper.afterOnboarding && !paper.offList && !paper.addedBy
    && paper.section !== "ASKED");
  const uploaded = listed.filter((paper) => paper.files.some((file) => file.reviewState !== "REJECTED")).length;
  const owed = papers.filter((paper) => owedPaper(paper));
  const done = (paper: PaperLine) => paperDone(paper, paper.paperId ? availability.get(paper.paperId) : undefined);
  const approved = owed.filter(done).length;
  const rejected = owed.filter((paper) => !done(paper) && paper.files.some((file) => file.reviewState === "REJECTED")
    && !paper.files.some((file) => file.reviewState === "AWAITING_REVIEW")).length;
  const decided = owed.some((paper) => paper.files.some((file) => file.reviewState === "APPROVED" || file.reviewState === "REJECTED"));
  return {
    listed: listed.length,
    uploaded,
    owed: owed.length,
    approved,
    rejected,
    decided,
    complete: decided ? owed.length > 0 && approved === owed.length : uploaded === listed.length,
  };
}
