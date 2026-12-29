import { ApiError, http } from "@atomprive/api-client";
import { getGetProspectAgreementQueryKey, type AgreementView } from "@atomprive/api-client/backoffice";
import { useQuery } from "@tanstack/react-query";

/**
 * Where the agreement stands since 11 Dec 2026 (the user: RM/Operations fill it in and send it to the Admin, who signs
 * each form or rejects it all back to them): sent, and by whom; the last rejection and its reason; and whether the reader
 * may send it now, or reject what was sent.
 */
export type AgreementState = AgreementView & {
  sentAt?: string | null;
  sentBy?: string | null;
  rejectedAt?: string | null;
  rejectedBy?: string | null;
  rejectReason?: string | null;
  maySend?: boolean;
  mayReject?: boolean;
  /** Whose agreement this is (14 Dec 2026, each account holder their own): their record, and their name. */
  holderId?: string | null;
  holderName?: string | null;
  /** Where every holder's agreement stands, the main holder first. */
  holders?: HolderAgreement[];
  /**
   * What Compliance haven't approved yet (15 Dec 2026): the agreement opens to be filled in only once this is empty;
   * always empty for a client.
   */
  waitingOnCompliance?: string[];
  /** A trust's (29 Dec 2026): whose name its one agreement is in, and the Atom Account ID it opened once signed. */
  inTheNameOf?: string | null;
  atomAccountId?: string | null;
};

/** Where one holder's agreement stands (14 Dec 2026): being filled, with the Admin, signed, or sent back. */
export type HolderAgreement = {
  holderId: string;
  name: string;
  primary: boolean;
  /** Their place on the onboarding details (holders[index]), which their agreement fills; -1 an entity. */
  index: number;
  state: "FILLING" | "SENT" | "SIGNED" | "REJECTED";
  sentAt?: string | null;
  adminSignedAt?: string | null;
  adminSignedBy?: string | null;
  rejectedAt?: string | null;
};

/** Each state as the holder's button and the Signatures card say it (the mockup, 14 Dec 2026). */
export const HOLDER_STATE: Record<HolderAgreement["state"], string> = {
  FILLING: "Being filled",
  SENT: "With the Admin",
  SIGNED: "Signed",
  REJECTED: "Rejected",
};

/** A holder's agreement's address; the main holder's when none is named. */
export const agreementUrl = (prospectId: string, holderId: string | null | undefined, action = "") =>
  `/api/backoffice/prospects/${prospectId}/agreement${action}${holderId ? `?holder=${holderId}` : ""}`;

/** A holder's agreement as the tab keeps it: under the prospect's own, so whatever refreshes that refreshes it too. */
export const holderAgreementKey = (prospectId: string, holderId: string | null) =>
  [...getGetProspectAgreementQueryKey(prospectId), { holder: holderId }] as const;

/** A holder's agreement, the main holder's when none is named (14 Dec 2026). */
export function useHolderAgreement(prospectId: string, holderId: string | null) {
  return useQuery<AgreementState, ApiError>({
    queryKey: holderAgreementKey(prospectId, holderId),
    queryFn: () => http<AgreementState>(agreementUrl(prospectId, holderId)),
  });
}

/**
 * Whose agreement it is in a joint account's buttons, by the full name as on Documents and Wealth (16 Dec 2026: holders
 * sharing a first name read alike): "Priya Mehta's"; an account of one says none.
 */
export const possessive = (name: string) => `${name.trim()}'s`;

/**
 * Where the whole account's agreements stand (14 Dec 2026), for the next step and the steps bar: every holder's signed,
 * every one sent or signed (nothing left for RM/Operations to send), one sent back, and one with the Admin to sign.
 */
export function signingOf(view: AgreementState) {
  const states = view.holders?.length ? view.holders.map((one) => one.state)
    : [view.adminSignedAt ? "SIGNED" : view.sentAt ? "SENT" : view.rejectedAt ? "REJECTED" : "FILLING"];
  return {
    agreementSigned: states.every((one) => one === "SIGNED"),
    sent: states.every((one) => one === "SENT" || one === "SIGNED"),
    rejected: states.some((one) => one === "REJECTED"),
    toSign: states.some((one) => one === "SENT"),
    anySent: states.some((one) => one === "SENT" || one === "SIGNED"),
  };
}
