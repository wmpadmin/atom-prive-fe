import type {
  ClientProposalRow,
  KycRequirement,
  PortalFormRow,
  RequestRow,
  TicketRow,
  WealthRequestRow,
} from "@atomprive/api-client/portal";

/**
 * What is waiting on the client, counted once here, so the bell, the dashboard and the KYC screen cannot disagree
 * about what they still have to do.
 */

/** Requests to see the client's accounts or their wealth that they have still to answer. */
export function accessWaiting(accounts: RequestRow[] | undefined, wealth: WealthRequestRow[] | undefined) {
  return (accounts ?? []).filter((one) => one.status === "ASKED").length
    + (wealth ?? []).filter((one) => !one.mine && one.status === "ASKED").length;
}

/** Proposals the client has still to answer. */
export function proposalsWaiting(rows: ClientProposalRow[] | undefined) {
  return (rows ?? []).filter((one) => one.status === "PENDING").length;
}

/** Support tickets the firm has answered and is waiting to hear back on. */
export function ticketsWaiting(rows: TicketRow[] | undefined) {
  return (rows ?? []).filter((one) => one.status === "WAITING").length;
}

/** Forms ready for the client's signature, those past their due date among them: they can still be signed. */
export function formsWaiting(rows: PortalFormRow[] | undefined) {
  return (rows ?? []).filter((one) => one.canSign);
}

/**
 * The list on the Forms screen to open for these. One past its due date sits under Expired, so where that is all
 * there is, that is the one.
 */
export function formsPlace(toSign: PortalFormRow[]) {
  return toSign.some((one) => one.status === "PENDING") ? "/new/forms" : "/new/forms?tab=EXPIRED";
}

export type PaperGroup = "owed" | "waiting" | "approved";

/** Whether a KYC paper is still to come from the client, with the firm for review, or approved. */
export function groupOf(paper: KycRequirement): PaperGroup {
  if (paper.stands === "APPROVED") return "approved";
  if (paper.stands === "AWAITING_REVIEW") return "waiting";
  return "owed";
}

/** KYC papers the client has still to send. */
export function papersWaiting(papers: KycRequirement[] | undefined) {
  return (papers ?? []).filter((one) => groupOf(one) === "owed").length;
}
