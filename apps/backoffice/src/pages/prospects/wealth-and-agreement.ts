import type { ApiError } from "@atomprive/api-client";
import {
  useGetOnboardingCase,
  useGetProspect,
  useGetProspectAgreement,
  useGetProspectWealth,
  type AgreementView,
  type CaseDetail,
  type OnboardingApplication,
  type ProspectDetail,
  type WealthView,
} from "@atomprive/api-client/backoffice";
import { useMemo } from "react";
import { toForm } from "../onboarding/application";
import type { HolderAgreement } from "./agreement-holders";
import { useSelfCertifications } from "./self-cert-forms";
import { approvedOf, decisionOf, standsOf } from "./wealth-stands";

/**
 * The wealth accumulation sheet and the Investment Advisory Agreement as two more documents (8 Dec 2026, the user:
 * "jaise doc me sare doc list hai viase aggrement bhi aye doc k ander and wealth wali sheet bhi"): listed on the
 * prospect's Documents tab and on the client file's, each read from its own tab's data, never kept twice.
 */

type Holder = WealthView["holders"][number];

/** The wealth table of the holder whose documents are open: theirs by their record, the main holder's for the main holder. */
export function wealthOf(view: WealthView, holder: { customerId: string; primary: boolean }): Holder | undefined {
  // customerId is read by shape until the API client is next generated.
  const theirs = view.holders.find((one) => (one as { customerId?: string | null }).customerId === holder.customerId);
  return theirs ?? (holder.primary ? view.holders.find((one) => one.primary) : undefined);
}

/** One of the two rows: where it stands, whether it counts as done, and whether anything has been started on it. */
export type ExtraRow = { label: string; tone: string; done: boolean; started: boolean };

/** The wealth row (8 Dec 2026): as the holder's Wealth tab says it, Approved said as approved by Compliance. */
export function wealthRow(holder: Holder, view: WealthView): ExtraRow & { at: string | null; by: string | null; reason: string | null; filled: boolean } {
  const stands = standsOf(holder, approvedOf(view));
  const decided = decisionOf(holder);
  const done = stands.label === "Approved";
  return {
    label: done ? "Approved by Compliance" : stands.label,
    tone: stands.tone,
    done,
    started: holder.periods.length > 0,
    at: decided.decidedAt ?? null,
    by: decided.decidedBy ?? null,
    reason: decided.reason ?? null,
    filled: holder.periods.length > 0,
  };
}

/** The agreement row (8 Dec 2026): one for the whole account, done once the Admin has signed it. */
export function agreementRow(view: AgreementView): ExtraRow & { at: string | null; by: string | null } {
  const signed = Boolean(view.adminSignedAt);
  return {
    label: signed ? "Signed by the Admin" : "Not signed yet",
    tone: signed ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800",
    done: signed,
    started: signed,
    at: view.adminSignedAt,
    by: view.adminSignedBy,
  };
}

/** A holder's own agreement's row (14 Dec 2026, one per account holder), as the account's was said. */
export function holderAgreementRow(one: HolderAgreement): ExtraRow & { at: string | null; by: string | null } {
  const signed = one.state === "SIGNED";
  return {
    label: signed ? "Signed by the Admin" : "Not signed yet",
    tone: signed ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800",
    done: signed,
    started: signed,
    at: one.adminSignedAt ?? null,
    by: one.adminSignedBy ?? null,
  };
}

/**
 * The prospect's wealth tables and agreement, from the queries their own tabs use; null while loading, when there is no
 * prospect, or when the reader may not open them.
 */
export function useWealthAndAgreement(prospectId: string | null | undefined) {
  const on = Boolean(prospectId);
  const wealth = useGetProspectWealth<WealthView, ApiError>(prospectId ?? "", { query: { enabled: on, retry: false } });
  const agreement = useGetProspectAgreement<AgreementView, ApiError>(prospectId ?? "", { query: { enabled: on, retry: false } });
  // A role the permission matrix keeps off the wealth sheet (8 Dec 2026) still sees the agreement.
  const wealthDone = Boolean(wealth.data) || wealth.isError;
  if (!on || !wealthDone || !agreement.data) return null;
  return { wealth: wealth.data ?? null, agreement: agreement.data };
}

/** The permission matrix's Wealth accumulation sheet line (8 Dec 2026), by the address the matrix gives it. */
export const WEALTH_SHEET = "/prospective-clients/wealth-sheet";

/** The permission matrix's Pricing line (9 Dec 2026): who sees a prospect's Pricing tab. */
export const PRICING = "/prospective-clients/pricing";

/**
 * The self-certification as filled in at onboarding (8 Dec 2026), for its line beside the agreement: the onboarding
 * details of the prospect's case. Where it stands follows the agreement, not the forms' Submit, which nobody presses
 * since 23 Nov. Null until the case has started, or when the reader may not open it. Once sent to the Admin (11 Dec 2026),
 * the details as they were sent and signed, however the onboarding forms change later; for a client signed before then,
 * the onboarding details still.
 */
export function useSelfCertification(prospectId: string | null | undefined) {
  const prospect = useGetProspect<ProspectDetail, ApiError>(prospectId ?? "", { query: { enabled: Boolean(prospectId), retry: false } });
  const caseId = prospect.data?.onboardingCaseId ?? null;
  const onboarding = useGetOnboardingCase<CaseDetail, ApiError>(caseId ?? "", { query: { enabled: Boolean(caseId), retry: false } });
  const sent = useSelfCertifications(prospectId ?? "").data?.application ?? null;
  const data = onboarding.data;
  return useMemo(() => (sent ? { application: toForm(sent as unknown as OnboardingApplication) }
    : data ? { application: toForm(data.application) } : null), [sent, data]);
}
