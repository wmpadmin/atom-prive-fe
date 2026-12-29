import { http } from "@atomprive/api-client";
import { getOnboardingCase, getProspect } from "@atomprive/api-client/backoffice";
import { useQuery } from "@tanstack/react-query";
import { isTrust } from "../../lib/client-kind";
import { toForm, type FormApplication } from "../onboarding/application";
import { prepared, type AgreementValues } from "./agreement-docx";
import { copiesFor } from "./agreement-copies";
import { CLIENT_NAME } from "./agreement-fill";
import entityFile from "./agreement-files/Investment_Advisory_Agreement_Entity.docx?url";
import individualFile from "./agreement-files/Investment_Advisory_Agreement_Individual.docx?url";
import { copyIntoOnboarding } from "./agreement-to-onboarding";

type AgreementFieldsView = { values: AgreementValues };

/** The onboarding details as the agreement fills them, which fields it filled, and what it holds that couldn't be read. */
export type AgreementFill = { application: FormApplication; written: Set<string>; unread: string[] };

/** What the Word file starts with: the same for every client, so read once. */
const starts = new Map<string, Promise<AgreementValues>>();
function startOf(entity: boolean): Promise<AgreementValues> {
  const kind = entity ? "ENTITY" : "INDIVIDUAL";
  let start = starts.get(kind);
  if (!start) {
    start = fetch(entity ? entityFile : individualFile).then((response) => response.blob())
      .then((file) => prepared(file)).then((one) => one.start);
    starts.set(kind, start);
  }
  return start;
}

/** Where a holder's agreement's fields are kept (14 Dec 2026, one each); the main holder's when none is named. */
export const agreementFieldsUrl = (prospectId: string, entity: boolean, holderId?: string | null) =>
  `/api/backoffice/prospects/${prospectId}/agreement/fields?kind=${entity ? "ENTITY" : "INDIVIDUAL"}`
  + (holderId ? `&holder=${holderId}` : "");

/** What a holder's agreement holds: what the Word file starts with and what was typed over it. */
export async function agreementValues(prospectId: string, entity: boolean, holderId?: string | null): Promise<AgreementValues> {
  const [start, kept] = await Promise.all([startOf(entity),
    http<AgreementFieldsView>(agreementFieldsUrl(prospectId, entity, holderId))]);
  return { ...start, ...kept.values };
}

/**
 * The onboarding details with what the agreement holds over them (27 Nov 2026): each value fills the onboarding field it
 * matches, a blank leaves that field as it was. Since 11 Dec 2026 this is what RM/Operations send the Admin, which the
 * server writes into the onboarding forms once everything is signed; and the Self-Certification Form shows the fields the
 * agreement filled as the agreement's, so each detail is typed once. A joint holder's agreement fills their own place
 * (`holder`, 14 Dec 2026). A trust's agreement names its trustee on the first page (29 Dec 2026), which is not the
 * trust's own name, so it is left out.
 */
export function fillFromAgreement(application: FormApplication, values: AgreementValues, entity: boolean, holder = 0, trust = false): AgreementFill {
  const result = copyIntoOnboarding(application, values, copiesFor(entity, holder).filter((copy) => !trust || copy.key !== CLIENT_NAME));
  return { application: result.application, written: result.written, unread: result.unread };
}

/** The onboarding details with every holder's agreement over their own place (14 Dec 2026). */
export function fillFromAgreements(application: FormApplication, all: HolderValues[], entity: boolean, trust = false): AgreementFill {
  let now = application;
  const written = new Set<string>();
  const unread: string[] = [];
  for (const one of all) {
    const fill = fillFromAgreement(now, one.values, entity, one.index, trust);
    now = fill.application;
    fill.written.forEach((path) => written.add(path));
    unread.push(...fill.unread);
  }
  return { application: now, written, unread };
}

/** The prospect's onboarding details, filled from a holder's agreement, as they are sent to the Admin. */
export async function filledForSending(prospectId: string, entity: boolean, holderId?: string | null, holder = 0): Promise<AgreementFill> {
  const { onboardingCaseId: caseId, prospect } = await getProspect(prospectId);
  if (!caseId) throw new Error("There are no onboarding details for them yet.");
  const [detail, values] = await Promise.all([getOnboardingCase(caseId), agreementValues(prospectId, entity, holderId)]);
  return fillFromAgreement(toForm(detail.application), values, entity, holder, isTrust(prospect));
}

/** One holder's agreement's values, with their place on the onboarding details. */
export type HolderValues = { index: number; values: AgreementValues };

/**
 * What every holder's agreement holds now (14 Dec 2026, one per holder), each with their place on the onboarding details,
 * read again each time a tab that shows it opens, since the other tab may have changed it. Without the holders, the main
 * holder's alone.
 */
export function useAllAgreementValues(prospectId: string, entity: boolean,
  holders: { holderId: string; index: number }[] | null | undefined, enabled = true) {
  const list = holders?.length ? holders : [{ holderId: null, index: 0 }];
  return useQuery<HolderValues[]>({
    queryKey: ["agreement-values", prospectId, entity, list.map((one) => one.holderId ?? "main").join(",")],
    queryFn: () => Promise.all(list.map(async (one) => ({ index: Math.max(0, one.index),
      values: await agreementValues(prospectId, entity, one.holderId) }))),
    enabled: enabled && Boolean(prospectId),
    refetchOnMount: "always",
    retry: false,
  });
}
