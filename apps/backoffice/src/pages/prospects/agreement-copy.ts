import { ApiError, http } from "@atomprive/api-client";
import { getOnboardingCase, getProspect, saveOnboardingDraft } from "@atomprive/api-client/backoffice";
import { toForm } from "../onboarding/application";
import { prepared, type AgreementValues } from "./agreement-docx";
import { AGREEMENT_COPIES } from "./agreement-copies";
import entityFile from "./agreement-files/Investment_Advisory_Agreement_Entity.docx?url";
import individualFile from "./agreement-files/Investment_Advisory_Agreement_Individual.docx?url";
import { copyIntoOnboarding } from "./agreement-to-onboarding";

type AgreementFieldsView = { values: AgreementValues };

/** What copying the agreement into the onboarding forms came to. */
export type CopyOutcome =
  | { kind: "copied"; caseId: string; copied: number; unread: string[] }
  | { kind: "submitted" }
  | { kind: "no-case" }
  | { kind: "failed"; reason: string };

/**
 * What the agreement holds, copied into the client's onboarding forms (27 Nov 2026): run when the Admin signs. The
 * agreement holds what the Word file starts with and what was typed over it; each value fills the onboarding field it
 * matches, a blank leaves that field as it was, and the onboarding details are saved as a draft, still open to change.
 * Nothing is copied into onboarding details already submitted.
 */
export async function copyAgreementIntoOnboarding(prospectId: string, entity: boolean): Promise<CopyOutcome> {
  try {
    const caseId = (await getProspect(prospectId)).onboardingCaseId;
    if (!caseId) return { kind: "no-case" };
    const kind = entity ? "ENTITY" : "INDIVIDUAL";
    const kept = await http<AgreementFieldsView>(`/api/backoffice/prospects/${prospectId}/agreement/fields?kind=${kind}`);
    const { start } = await prepared(await (await fetch(entity ? entityFile : individualFile)).blob());
    const detail = await getOnboardingCase(caseId);
    if (detail.submittedAt) return { kind: "submitted" };
    const result = copyIntoOnboarding(toForm(detail.application), { ...start, ...kept.values }, AGREEMENT_COPIES[kind]);
    if (result.copied > 0) await saveOnboardingDraft(caseId, result.application);
    return { kind: "copied", caseId, copied: result.copied, unread: result.unread };
  } catch (caught) {
    return { kind: "failed", reason: caught instanceof ApiError ? caught.message : "something went wrong." };
  }
}
