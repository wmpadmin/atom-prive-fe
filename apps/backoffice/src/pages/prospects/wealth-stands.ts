import type { WealthView } from "@atomprive/api-client/backoffice";

type Holder = WealthView["holders"][number];

/**
 * Where a holder's wealth table stands (8 Dec 2026), one reading for the Wealth tab and for the Documents lists, which
 * show it as a document too (8 Dec 2026, the user: "aggrement bhi aye doc k ander and wealth wali sheet bhi").
 */

/** When a holder's table last went to Compliance (8 Dec 2026). Read by shape until the API client is next generated. */
export const sentAtOf = (holder: Holder) => (holder as { sentAt?: string | null }).sentAt ?? null;

/** Compliance's decision on a holder's table since it was last sent (8 Dec 2026). Read by shape, as above. */
export type WealthDecision = { decision?: "APPROVED" | "REJECTED" | null; decidedAt?: string | null; decidedBy?: string | null; reason?: string | null };
export const decisionOf = (holder: Holder) => holder as Holder & WealthDecision;

/** Where one holder's table stands (8 Dec 2026), for their tab and the send. */
export function standsOf(holder: Holder, approved: boolean): { label: string; tone: string } {
  const decided = decisionOf(holder).decision;
  if (approved || decided === "APPROVED") return { label: "Approved", tone: "bg-emerald-50 text-emerald-700" };
  if (decided === "REJECTED") return { label: "Rejected", tone: "bg-red-50 text-red-700" };
  if (sentAtOf(holder)) return { label: "With Compliance", tone: "bg-primary-50 text-primary-700" };
  return { label: holder.periods.length > 0 ? "Not sent" : "Not filled", tone: "bg-amber-50 text-amber-800" };
}

/** Compliance have approved the tables: the agreement stages and the Admin's sign-off. */
export const approvedOf = (view: WealthView) =>
  view.stage === "AGREEMENT_PENDING" || view.stage === "ONBOARDED" || (view.stage as string) === "ADMIN_REVIEW";
