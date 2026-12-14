import { ApiError, http } from "@atomprive/api-client";
import { useQuery } from "@tanstack/react-query";
import { reviewApplication, type FormApplication } from "../onboarding/application";
import type { FirmSignature } from "../onboarding/onboarding-print";

/**
 * Each account holder's Self-Certification Form as the Admin signs it for the firm (10 Dec 2026, the user: "har form p
 * admin k apne apne sign hone"): one signature per holder's form, apart from the agreement's. Once the agreement and
 * every form are signed, the prospect is a client.
 */
export type SelfCertForm = {
  customerId: string;
  name: string;
  primary: boolean;
  signedAt: string | null;
  signedBy: string | null;
  signature: string | null;
};
/**
 * Since 11 Dec 2026 also the onboarding details as RM/Operations sent them to the Admin (the agreement's details over
 * them): what every Self-Certification Form shows from then on, signed or not; null until sent, and for clients signed
 * before then.
 */
export type SelfCertifications = { forms: SelfCertForm[]; application: Record<string, unknown> | null };

export const selfCertKey = (prospectId: string) => ["prospect-self-certifications", prospectId] as const;

export function useSelfCertifications(prospectId: string) {
  return useQuery<SelfCertifications, ApiError>({
    queryKey: selfCertKey(prospectId),
    queryFn: () => http<SelfCertifications>(`/api/backoffice/prospects/${prospectId}/agreement/self-certifications`),
    enabled: Boolean(prospectId),
    retry: false,
  });
}

const squeezed = (text: string | null | undefined) => (text ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Whose form is whose: each holder's form on the page ("h0", "h1"…, or "entity") and the account holder the server
 * signs it for. A holder is matched by name, then the rest in the account's order (the holder it is in the name of first).
 */
export function formsByKey(application: FormApplication, forms: SelfCertForm[]): Record<string, SelfCertForm> {
  if (application.clientType === "ENTITY") return forms[0] ? { entity: forms[0] } : {};
  const shown = application.holders.flatMap((holder, index) => (index === 0 || !holder.details.skipped ? [{ holder, index }] : []));
  const left = [...forms];
  const matched: Record<string, SelfCertForm> = {};
  for (const { holder, index } of shown) {
    const at = left.findIndex((form) => squeezed(form.name) === squeezed(holder.fullName));
    if (at >= 0) matched[`h${index}`] = left.splice(at, 1)[0]!;
  }
  for (const { index } of shown) {
    if (!matched[`h${index}`] && left.length > 0) matched[`h${index}`] = left.shift()!;
  }
  return matched;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The firm's signature on each form as the paper prints it, its date DD-MMM-YYYY as the paper asks. */
export function firmSignatures(byKey: Record<string, SelfCertForm>): Record<string, FirmSignature> {
  const out: Record<string, FirmSignature> = {};
  for (const [key, form] of Object.entries(byKey)) {
    if (!form.signedAt || !form.signature) continue;
    const day = new Date(form.signedAt);
    out[key] = {
      signature: form.signature,
      by: form.signedBy ?? "",
      at: `${String(day.getDate()).padStart(2, "0")}-${MONTHS[day.getMonth()]}-${day.getFullYear()}`,
    };
  }
  return out;
}

/** A field the Self-Certification Form shows: Part 1's identification, Part 2's tax residence, an entity's Parts 1 to 4. */
const HOLDER_CERT_FIELD = /^holders\[(\d+)\]\.(?:surname|forenames|dateOfBirth|countryOfBirth|residentialAddress\.|mailingAddress\.|details\.(?:title|middleNames|placeOfBirth|taxResidences|noTinExplanation))/;
const ENTITY_CERT_FIELD = /^entity\.(?:legalName|dateOfIncorporation|countryOfIncorporation|registrationNumber|registeredAddress\.|selfCertification\.|company\.(?:form|tradingNames|phone|fax|email|website|mailingAddress\.))/;

/**
 * What is still to be filled in on each Self-Certification Form ("h0", "h1"…, or "entity"), counted by the onboarding
 * form's own check of the fields the paper shows (11 Dec 2026): what RM/Operations see before sending it to the Admin.
 */
export function certBlanks(application: FormApplication): Record<string, number> {
  const counts: Record<string, number> = {};
  if (application.clientType === "ENTITY") counts.entity = 0;
  else application.holders.forEach((holder, index) => {
    if (index === 0 || !holder.details.skipped) counts[`h${index}`] = 0;
  });
  for (const field of Object.keys(reviewApplication(application, undefined).problems)) {
    const holder = application.clientType === "ENTITY" ? null : HOLDER_CERT_FIELD.exec(field);
    const key = holder ? `h${holder[1]}` : application.clientType === "ENTITY" && ENTITY_CERT_FIELD.test(field) ? "entity" : null;
    if (key && key in counts) counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}
