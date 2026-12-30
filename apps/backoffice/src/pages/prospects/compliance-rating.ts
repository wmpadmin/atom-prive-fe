import type { profileWord } from "./prospect-forms-api";

/**
 * Compliance's rating of an account (30 Dec 2026, the user: "give one more option where they can give their rating …
 * dropdown having cons bala and agg in list and then give reason and that should store in new tab"): given with their
 * final approval, one for the whole account. A record only: the risk profile and the model come from the questionnaire.
 */
export type ComplianceRating = keyof typeof profileWord;

/** One rating given, read by address until the API client is regenerated. */
export type GivenRating = { id: string; rating: ComplianceRating; reason: string; givenBy: string; givenAt: string };

/** What every Rating tab is kept under, so a decision reads them again. */
export const RATINGS_KEY = "compliance-ratings";

/** What Record decision still waits for once every paper is approved, one at a time; null when it may go. */
export function approveNeeds({ finalReason, rating, ratingReason }: { finalReason: string; rating: string; ratingReason: string }): string | null {
  if (!finalReason.trim()) return "Write the final reason at the top to approve.";
  if (!rating) return "Choose a rating to approve.";
  if (!ratingReason.trim()) return "Write the rating reason to approve.";
  return null;
}
