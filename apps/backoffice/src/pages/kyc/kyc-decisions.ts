import { http, type ApiError } from "@atomprive/api-client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

/**
 * Every decision Compliance has taken (12 Dec 2026, the user: "kyc doc review me sari history honge jispe decision liye
 * gye hai sare tabs k related"): KYC document review lists them by the KYC review queue's four tabs, one row a decision,
 * while the queue keeps only what still waits. Read with hand-written calls until the API client is next generated.
 */
export type DecisionTab = "WORLD_CHECK" | "PROSPECTS" | "CLIENTS" | "DUE_AGAIN";

export type DecisionTaken = "APPROVED" | "REJECTED" | "RE_UPLOAD";

/** What a decision was about: a paper, a holder's wealth table or form, the profile, World-Check or a file sent for it. */
export type DecisionSubject = "PAPER" | "WEALTH" | "FORM" | "FINAL" | "WORLD_CHECK" | "WORLD_CHECK_FILE";

export type KycDecisionRow = {
  id: string;
  subject: DecisionSubject;
  what: string;
  prospectId?: string | null;
  /** Whose KYC page opens it: the paper's holder, or the first holder for a decision on the whole profile. */
  customerId?: string | null;
  reference?: string | null;
  name: string;
  holder?: string | null;
  decision: DecisionTaken;
  remark?: string | null;
  decidedBy?: string | null;
  decidedAt: string;
  documentId?: string | null;
  fileName?: string | null;
};

export type KycDecisionHistory = {
  items: KycDecisionRow[];
  page: number;
  size: number;
  totalItems: number;
  /** The tab's counts over every decision in it, the search applied and the decision not. */
  every: number;
  approved: number;
  rejected: number;
  reUpload: number;
};

export type DecisionsAsked = {
  tab: DecisionTab;
  decision?: DecisionTaken;
  query?: string;
  newestFirst: boolean;
  page: number;
  size: number;
};

export const DECISIONS = "/api/backoffice/kyc/decisions";

function urlOf(asked: DecisionsAsked) {
  const said = new URLSearchParams({ tab: asked.tab, newestFirst: String(asked.newestFirst), page: String(asked.page),
    size: String(asked.size) });
  if (asked.decision) said.set("decision", asked.decision);
  if (asked.query) said.set("query", asked.query);
  return `${DECISIONS}?${said.toString()}`;
}

export function useKycDecisions(asked: DecisionsAsked) {
  return useQuery<KycDecisionHistory, ApiError>({
    queryKey: [DECISIONS, asked],
    queryFn: () => http<KycDecisionHistory>(urlOf(asked)),
    placeholderData: keepPreviousData,
  });
}

/** Every page of one tab as asked, for the list report. */
export async function everyDecision(asked: Omit<DecisionsAsked, "page" | "size">) {
  const rows: KycDecisionRow[] = [];
  for (let at = 0; ; at++) {
    const one = await http<KycDecisionHistory>(urlOf({ ...asked, page: at, size: 100 }));
    rows.push(...one.items);
    if (one.items.length === 0 || rows.length >= one.totalItems) break;
  }
  return rows;
}

export const decisionLabels: Record<DecisionTaken, string> = {
  APPROVED: "Approved",
  REJECTED: "Rejected",
  RE_UPLOAD: "Re-upload",
};

export const decisionTones: Record<DecisionTaken, "success" | "danger" | "warning"> = {
  APPROVED: "success",
  REJECTED: "danger",
  RE_UPLOAD: "warning",
};

/** The line under what was decided. */
export const subjectLabels: Record<DecisionSubject, string> = {
  PAPER: "Paper",
  WEALTH: "Wealth",
  FORM: "Form",
  FINAL: "Onboarding",
  WORLD_CHECK: "World-Check",
  WORLD_CHECK_FILE: "File from the desk",
};
