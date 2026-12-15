import { ENTITY_2B, INDIVIDUAL_2B } from "./agreement-copies-2b";
import { SCHEDULE_6 } from "./agreement-copies-6";
import { ENTITY_COVER_2A, INDIVIDUAL_COVER } from "./agreement-copies-cover-2a";
import type { Copies, Copy } from "./agreement-to-onboarding";

/**
 * Each agreement's fields that fill an onboarding field (27 Nov 2026), by the kind of agreement. The three tables are
 * written field by field against the Word files and the onboarding form; what is put together here:
 *
 * - An emirate is read against the onboarding form's own list, so it is kept spelt as the form spells it.
 * - Text the agreement spreads over several lines that the onboarding form keeps as one field — the business activities,
 *   each shareholder's controllers — is joined, one line under another.
 * - Both Word files ask the entity's questionnaire. An individual's questionnaire has no beneficial owners: Beneficial
 *   Owner I's education and qualification are the client's own, II and III have nowhere to go, and neither have the
 *   entity's third question, its excluded countries and sectors, or its circumstances.
 * - An individual's sign-in email is never changed by the agreement: the cover page's email stays on the agreement.
 */
const emirates = (copy: Copy): Copy =>
  copy.as === "text" && /emirate$/i.test(copy.to) ? { key: copy.key, word: copy.word, to: copy.to, as: "label", labels: "EMIRATES" } : copy;

/** The Word file's lines under Business activity(ies), and under each shareholder, the people who control them. */
const LINES: Copy[] = [
  { key: "t45", word: "Schedule 2(A) Business activity(ies): details, line 1", to: "entity.company.activitiesDetail", as: "line" },
  { key: "t46", word: "Schedule 2(A) Business activity(ies): details, line 2", to: "entity.company.activitiesDetail", as: "line" },
  ...Array.from({ length: 6 }, (_, shareholder) => Array.from({ length: 4 }, (_, line): Copy => ({
    key: `t${72 + shareholder * 6 + line}`,
    word: `Schedule 2(A) List of Shareholders, line ${shareholder + 1}: Name of individual(s) controlling the Shareholder, line ${line + 1}`,
    to: `entity.company.shareholders[${shareholder}].controllers`,
    as: "line",
  }))).flat(),
];

const forIndividual = (copy: Copy): Copy | null => {
  if (/riskProfiles\[0\]\.owners\[[12]\]/.test(copy.to)) return null;
  if (copy.to.startsWith("riskProfiles[0].owners[0].")) return { ...copy, to: copy.to.replace("owners[0].", "") };
  if (copy.to === "riskProfiles[0].answers.q3") return null;
  if (/\.(excludedCountries|excludedSectors|circumstances)$/.test(copy.to)) return null;
  if (copy.to === "holders[0].email") return null;
  return copy;
};

export const AGREEMENT_COPIES: Copies = {
  ENTITY: [...ENTITY_COVER_2A, ...LINES, ...ENTITY_2B, ...SCHEDULE_6].map(emirates),
  INDIVIDUAL: [...INDIVIDUAL_COVER, ...INDIVIDUAL_2B, ...SCHEDULE_6].map(emirates).map(forIndividual)
    .filter((copy): copy is Copy => copy !== null),
};

/**
 * One holder's copies (14 Dec 2026, each account holder their own agreement, filled from their own onboarding details):
 * the main holder's agreement fills holders[0] and riskProfiles[0], a joint holder's their own place. An entity has one.
 */
export function copiesFor(entity: boolean, holder = 0): Copy[] {
  if (entity) return AGREEMENT_COPIES.ENTITY;
  if (holder <= 0) return AGREEMENT_COPIES.INDIVIDUAL;
  const theirs = (path: string) => path.replace(/^holders\[0\]/, `holders[${holder}]`).replace(/^riskProfiles\[0\]/, `riskProfiles[${holder}]`);
  return AGREEMENT_COPIES.INDIVIDUAL.map((copy) => (copy.as === "countries" ? { ...copy, to: theirs(copy.to), more: theirs(copy.more) } : { ...copy, to: theirs(copy.to) }));
}
