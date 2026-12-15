import {
  CONTROLLER_STEPS,
  HOLDER_CERT_STEPS,
  namedControllers,
  SELF_CERT_STEPS,
  type FormApplication,
} from "../onboarding/application";

export type CertQuestion = { id: string; label: string };

/**
 * One holder's Self-Certification Form as questions (13 Dec 2026, the user: "self cer form ese nhi jaise risk quest hai
 * ya jaise onboard k time p hum quest puch rahe the us format me rkho", mockup approved): the steps the onboarding pop-up
 * asked, for "h0", "h1"… or "entity" (the entity's three parts, then each named controlling person's Annex).
 */
export function certQuestions(application: FormApplication, key: string): CertQuestion[] {
  if (key === "entity") {
    return [
      ...SELF_CERT_STEPS.map(([part, label]) => ({ id: `sc-${part}`, label })),
      ...namedControllers(application.entity.selfCertification).flatMap((place) => CONTROLLER_STEPS.map(([part, label]) =>
        ({ id: `cp-${place}-${part}`, label: `Controlling person ${place + 1} · ${label}` }))),
    ];
  }
  const index = Number(/^h(\d+)$/.exec(key)?.[1] ?? 0);
  return HOLDER_CERT_STEPS.map(([part, label]) => ({ id: `holdercert-${index}-${part}`, label }));
}

type Plain = Record<string, unknown>;
const plain = (value: unknown): value is Plain => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * What was changed on screen, carried into the form being typed: only the parts that changed, so a box the agreement
 * fills (shown, not typed here) is never copied into the onboarding details by a change beside it.
 */
export function carry<T>(target: T, before: unknown, after: unknown): T {
  if (JSON.stringify(before) === JSON.stringify(after)) return target;
  if (plain(before) && plain(after) && plain(target)) {
    const out: Plain = { ...target };
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) out[key] = carry(target[key], before[key], after[key]);
    return out as T;
  }
  return after as T;
}

const blank = (value: string | null | undefined) => !value?.trim();

/**
 * Empty Self-Certification boxes filled from what Onboard details already holds (13 Dec 2026, the user: "isme c kafi
 * details maine onboard details me dali hai toh vaha c utha lo", then picked all three and "Shown, kept on Save"):
 * - Surname, First name, Middle name(s) split from "Full name (as on passport)": first word, last word, the words between;
 *   only while First name and Surname are both empty;
 * - Title from Gender: Male Mr, Female Ms, Other none;
 * - Part 2's first tax-residence country: the country of fiscal residence, else the residence address country; only
 *   while no tax line holds anything.
 * A box already answered is never changed. City and Province/State are not asked on Onboard details. Nor is the form of a
 * holder in `locked` ("h0", "h1"…), approved by Compliance, which the server keeps as approved.
 * Since 15 Dec 2026 kept as soon as the form opens, not on Save (the user: "Yes, fix the self-cert too", then "Save them
 * on open").
 */
export function fillFromOnboardDetails(application: FormApplication, locked?: ReadonlySet<string>): FormApplication {
  const holders = application.holders.map((holder, index) => {
    if (locked?.has(`h${index}`)) return holder;
    const next = { ...holder, details: { ...holder.details } };
    const words = holder.fullName?.trim().split(/\s+/).filter(Boolean) ?? [];
    if (words.length > 0 && blank(holder.forenames) && blank(holder.surname)) {
      next.forenames = words[0]!;
      if (words.length > 1) next.surname = words[words.length - 1]!;
      if (words.length > 2 && blank(holder.details.middleNames)) next.details.middleNames = words.slice(1, -1).join(" ");
    }
    if (blank(holder.details.title)) {
      const title = holder.details.gender === "MALE" ? "Mr" : holder.details.gender === "FEMALE" ? "Ms" : null;
      if (title) next.details.title = title;
    }
    const lines = holder.details.taxResidences;
    const country = holder.details.fiscalResidence ?? holder.residentialAddress.country;
    if (country && lines.every((line) => !line.country && blank(line.tin) && !line.reason)) {
      next.details.taxResidences = lines.length > 0
        ? [{ ...lines[0]!, country }, ...lines.slice(1)]
        : [{ country, tin: null, reason: null }];
    }
    return next;
  });
  const changed = JSON.stringify(holders) !== JSON.stringify(application.holders);
  return changed ? { ...application, holders } : application;
}
