import type { Address } from "@atomprive/api-client/backoffice";
import { countryName } from "../../lib/countries";
import * as onboarding from "../onboarding/application";
import { reviewApplication, type FormApplication } from "../onboarding/application";
import { profileNames, riskScores } from "../onboarding/risk-profiling";
import type { AgreementValues } from "./agreement-docx";
import { AGREEMENT_COPIES, copiesFor } from "./agreement-copies";
import { DAYS, MONTHS as MONTH_NAMES } from "./agreement-form-read";
import { getAt, setAt, type Copy } from "./agreement-to-onboarding";

/**
 * The agreement's empty boxes filled from Onboard details (13 Dec 2026, the user chose "Yes, fill empty ones", as the
 * Self-Certification Form is filled): every box the agreement copies into the onboarding details when the Admin signs
 * (agreement-copies.ts) is filled the other way while it is still empty, and so are the first page's client name,
 * address and country and the Notices address, which that copy leaves alone. A box holding anything is never changed; a
 * tick box is ticked only when none of its question's boxes is ticked yet. A joint holder's agreement from their own
 * details (14 Dec 2026): `holder` is their place on the onboarding details. A trust's agreement is in its trustee's name
 * (29 Dec 2026): `clientName`, "XYZ Trustees Ltd, as trustee of the Khan Family Trust", is who the first page names.
 */
export function fillFromOnboarding(application: FormApplication, values: AgreementValues, entity: boolean,
  today: Date = new Date(), holder = 0, clientName: string | null = null): AgreementValues {
  const fill: AgreementValues = {};
  const empty = (key: string) => {
    const value = values[key];
    return value === undefined || value === null || (typeof value === "string" && value.trim() === "");
  };
  const put = (key: string, value: string | null | undefined) => {
    if (value && value.trim() !== "" && empty(key) && fill[key] === undefined) fill[key] = value.trim();
  };
  const copies = copiesFor(entity, holder);

  if (clientName) put(CLIENT_NAME, clientName);

  // The ones that take a written answer.
  for (const copy of copies) {
    if (copy.as === "line" || copy.as === "pick" || copy.as === "add") continue;
    if (copy.as === "countries") {
      // Several countries in one box (15 Dec 2026): by name, in the order they were picked, with commas between.
      const more = getAt(application, copy.more);
      const codes = [getAt(application, copy.to), ...(Array.isArray(more) ? more : [])];
      put(copy.key, codes.filter((one): one is string => typeof one === "string" && one !== "").map(countryName).join(", "));
      continue;
    }
    put(copy.key, shown(getAt(application, copy.to), copy));
  }
  // Several lines that make up one field (a shareholder's controllers): line by line, when all of them are empty.
  for (const lines of groups(copies.filter((copy) => copy.as === "line"))) {
    if (!lines.every((copy) => empty(copy.key))) continue;
    const held = getAt(application, lines[0]!.to);
    const said = typeof held === "string" ? held.split("\n").map((line) => line.trim()).filter(Boolean) : [];
    lines.forEach((copy, at) => put(copy.key, said[at]));
  }
  // Tick boxes, a question at a time: only a question none of whose boxes is ticked.
  for (const boxes of groups(copies.filter((copy) => copy.as === "pick" || copy.as === "add"))) {
    if (boxes.some((copy) => values[copy.key] === true)) continue;
    const held = getAt(application, boxes[0]!.to);
    for (const copy of boxes) {
      if (copy.as !== "pick" && copy.as !== "add") continue;
      const ticked = copy.as === "pick" ? held === copy.value : Array.isArray(held) && held.includes(copy.value);
      if (ticked) fill[copy.key] = true;
    }
  }

  // "Dated this ① Day of ② 2026": today's day and month while the boxes are empty (13 Dec 2026, the user: "also auto
  // date and month shouldpopulate there based on today date"), worded as their dropdowns are.
  put("t0", DAYS[today.getDate() - 1]);
  put("t1", MONTH_NAMES[today.getMonth()]);

  // The first page ("A. ①, a ② incorporated under the laws of the ③, whose registered office is at ④, ⑤") and the
  // Notices address (t9): the client's name, address and country.
  if (entity) {
    const company = application.entity;
    put("t2", company.legalName);
    put("t3", company.company.form);
    put("t4", country(company.countryOfIncorporation));
    put("t5", street(company.registeredAddress));
    put("t6", place(company.registeredAddress));
    put("t7", company.company.form);
    put("t8", country(company.countryOfIncorporation));
    put("t9", whole(company.registeredAddress));
  } else {
    const person = application.holders[holder];
    if (person) {
      // An individual's "laws of" country is read as their nationality.
      put("t2", person.fullName);
      put("t4", country(person.nationality));
      put("t5", street(person.residentialAddress));
      put("t6", place(person.residentialAddress));
      put("t8", country(person.nationality));
      put("t9", whole(person.residentialAddress));
    }
  }
  return fill;
}

/** The first page's "BETWEEN A.": who the agreement is with. */
export const CLIENT_NAME = "t2";

/** Schedule 6's boxes the questionnaire answers that no onboarding field holds; both Word files number them alike. */
const ABILITY_TOTAL = "t218";
const TOLERANCE_TOTAL = "t219";
/** "I/We agree with the Risk Profile/ Suitability Assessment assigned as [to insert risk profile]". */
const ASSIGNED_PROFILE = "t223";
const BANDS = ["LOW", "MODERATE", "MEDIUM", "ENHANCED", "HIGH"] as const;
const ABILITY_BANDS = ["c219", "c220", "c221", "c222", "c223"];
const TOLERANCE_BANDS = ["c249", "c250", "c251", "c252", "c253"];
const PROFILE_BOXES = { CONSERVATIVE: "c254", BALANCED: "c255", AGGRESSIVE: "c256" } as const;

/**
 * The agreement's risk profile (Schedule 6) as the Forms tab's Risk Profiling Questionnaire answers it, which Compliance
 * approve (15 Dec 2026, the user: "riskabilit should come from forms only as it is approved by comp and also not allowed
 * to change" and "if any details is comig from forms dont let the rm /op change it"): every box the agreement copies into
 * the questionnaire (education, knowledge, the eleven answers, exclusions, the declaration, leverage), each part's total
 * score and band, the profile the firm's matrix gives, and the profile the client agrees to. Every box is given, ticked
 * or not, so the agreement holds exactly what the Forms tab says; the keys are the boxes RM and Operations can't change.
 */
export function fromForms(application: FormApplication, entity: boolean, holder = 0): AgreementValues {
  const copies = copiesFor(entity, holder).filter((copy) => /^riskProfiles\[\d+\]/.test(copy.to));
  const place = Number(/^riskProfiles\[(\d+)\]/.exec(copies[0]?.to ?? "")?.[1] ?? 0);
  const profile = application.riskProfiles[place];
  const values: AgreementValues = {};
  for (const copy of copies) {
    const held = profile ? getAt(application, copy.to) : undefined;
    if (copy.as === "pick") values[copy.key] = held === copy.value;
    else if (copy.as === "add") values[copy.key] = Array.isArray(held) && held.includes(copy.value);
    else if (copy.as !== "line" && copy.as !== "countries") values[copy.key] = shown(held, copy) ?? "";
  }
  const scores = profile ? riskScores(profile) : null;
  values[ABILITY_TOTAL] = scores?.abilityBand ? String(scores.ability) : "";
  values[TOLERANCE_TOTAL] = scores?.toleranceBand ? String(scores.tolerance) : "";
  BANDS.forEach((band, at) => {
    values[ABILITY_BANDS[at]!] = scores?.abilityBand === band;
    values[TOLERANCE_BANDS[at]!] = scores?.toleranceBand === band;
  });
  for (const [name, key] of Object.entries(PROFILE_BOXES)) values[key] = scores?.profile === name;
  const preferred = profile?.agrees === false ? profile.preferredProfile?.trim() || null : null;
  values[ASSIGNED_PROFILE] = preferred ?? (scores?.profile ? profileNames[scores.profile] : "");
  return values;
}

/**
 * The agreement's country boxes, picked from the country list (13 Dec 2026, the user: "country bhi dropdown do"; chose
 * "Every country box"): every box either agreement copies into onboarding as a country, page 1's two "laws of" boxes,
 * and Schedule 2(B)'s second lines under "Country of legal domicile" (t145) and "Country of fiscal residence" (t147),
 * which the copy leaves out as onboarding keeps one of each. Both Word files number their 238 boxes alike, so one list
 * serves both.
 */
export const COUNTRY_BOXES: ReadonlySet<string> = new Set([
  "t4", "t8", "t145", "t147",
  ...[...AGREEMENT_COPIES.ENTITY, ...AGREEMENT_COPIES.INDIVIDUAL].filter((copy) => copy.as === "country").map((copy) => copy.key),
]);

/**
 * The agreement's boxes that take several countries (15 Dec 2026, "country of business can be multiple"): picked from
 * the country list one after another, and kept by their names with commas between.
 */
export const COUNTRIES_BOXES: ReadonlySet<string> = new Set(
  [...AGREEMENT_COPIES.ENTITY, ...AGREEMENT_COPIES.INDIVIDUAL].filter((copy) => copy.as === "countries").map((copy) => copy.key),
);

/** Page 1's boxes that are always a must: the date, the client's name, address and country (13 Dec 2026). */
const FIRST_PAGE_MUST = ["t0", "t1", "t2", "t4", "t5", "t6", "t8"];

/**
 * The agreement's boxes that must be filled, marked * (13 Dec 2026, the user: "make asterik sgin so i know what is
 * must"; chose "Same as Onboard details"): a box is a must when the onboarding field it fills is one Onboard details
 * insists on, read from the onboarding rules themselves (`reviewApplication`) with every such field emptied, so what
 * depends on another answer follows the client's own answers. Page 1's date, name, address and country too. A question
 * answered by ticks is marked on its title when Onboard details insists on an answer (13 Dec 2026, "Yes, star the
 * question"), found by emptying that one answer, so a question that hangs on another follows the client's answers. A box whose person the details don't hold is emptied only where its parent is there, so the rules
 * decide (a company's first beneficial owner is asked for even before one is added, as on Onboard details).
 */
export function mustBoxes(application: FormApplication, entity: boolean, holder = 0): Set<string> {
  const all = copiesFor(entity, holder);
  const copies = all.filter((copy) => copy.as !== "pick" && copy.as !== "add");
  const emptied = structuredClone(application);
  const there = (root: object, path: string) => {
    const parent = path.replace(/(\.[^.[\]]+|\[\d+\])$/, "");
    return parent === path || getAt(root, parent) !== undefined;
  };
  for (const copy of copies) {
    if (there(emptied, copy.to)) setAt(emptied, copy.to, copy.as === "line" ? "" : null);
  }
  const { problems } = reviewApplication(emptied, undefined);
  const must = new Set(FIRST_PAGE_MUST);
  const lined = new Set<string>();
  for (const copy of copies) {
    if (!problems[copy.to]) continue;
    // A field written over several lines needs only its first.
    if (copy.as === "line") {
      if (lined.has(copy.to)) continue;
      lined.add(copy.to);
    }
    must.add(copy.key);
  }
  const questions = new Map<string, Copy[]>();
  for (const copy of all) {
    if (copy.as === "pick" || copy.as === "add") questions.set(copy.to, [...(questions.get(copy.to) ?? []), copy]);
  }
  for (const [to, boxes] of questions) {
    const without = structuredClone(application);
    if (there(without, to)) setAt(without, to, boxes[0]!.as === "add" ? [] : null);
    if (reviewApplication(without, undefined).problems[to]) for (const box of boxes) must.add(box.key);
  }
  return must;
}

/** Copies that make up one field or one question, by where they go, in the file's order. */
function groups(copies: Copy[]): Copy[][] {
  const by = new Map<string, Copy[]>();
  for (const copy of copies) by.set(copy.to, [...(by.get(copy.to) ?? []), copy]);
  return [...by.values()];
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** An onboarding value as the agreement writes it: a country by its name, a date as 12-Mar-2020, a label by its words. */
function shown(value: unknown, copy: Copy): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (copy.as === "country") return typeof value === "string" ? country(value) : null;
  if (copy.as === "date") {
    const date = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
    return date ? `${date[3]}-${MONTHS[Number(date[2]) - 1]}-${date[1]}` : null;
  }
  if (copy.as === "number") return typeof value === "number" && Number.isFinite(value) ? String(value) : null;
  if (copy.as === "label") {
    const map = (onboarding as unknown as Record<string, unknown>)[copy.labels];
    if (Array.isArray(map)) return typeof value === "string" && map.includes(value) ? value : null;
    const said = map && typeof map === "object" ? (map as Record<string, unknown>)[String(value)] : null;
    return typeof said === "string" ? said : null;
  }
  return typeof value === "string" ? value : null;
}

const country = (code: string | null | undefined) => (code ? countryName(code) : null);
const joined = (parts: (string | null | undefined)[]) => parts.map((part) => part?.trim()).filter(Boolean).join(", ") || null;
const street = (address: Address) => joined([address.line1, address.line2]);
const place = (address: Address) => joined([address.city, country(address.country)]);
const whole = (address: Address) => joined([address.line1, address.line2, address.city, address.state, address.postalCode, country(address.country)]);
