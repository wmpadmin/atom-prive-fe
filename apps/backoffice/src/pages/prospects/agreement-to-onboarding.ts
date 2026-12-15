import { countries } from "../../lib/countries";
import * as onboarding from "../onboarding/application";
import { emptyHolder, type FormApplication } from "../onboarding/application";
import { emptyRiskProfile } from "../onboarding/risk-profiling";
import type { AgreementValues } from "./agreement-docx";

/**
 * One field of the firm's Word agreement and the field of the client's onboarding details it fills (27 Nov 2026). When
 * the Admin signs, what the agreement holds is copied into the onboarding forms; the two stay separate after that, so
 * the onboarding forms can still be changed without touching the signed agreement.
 *
 * - `key`: the agreement's field as agreement-docx.ts numbers it: t a content control, c a tick box, f a text form field.
 * - `word`: the agreement's own wording for it, so a reader can check each match against the Word file.
 * - `to`: where it goes in the onboarding details, dotted, with [n] for an item of a list.
 * - `as`: how it is read. Text as it is; a date into YYYY-MM-DD; a country's name into its code; a number; text matched
 *   against one of the onboarding form's own label maps (its key is kept); a tick box that sets a value when ticked, or
 *   that adds a value to a list when ticked.
 */
export type Copy =
  | { key: string; word: string; to: string; as: "text" | "date" | "country" | "number" }
  /** One of several lines that make up one field (a shareholder's controllers, one name a line): joined in order. */
  | { key: string; word: string; to: string; as: "line" }
  | { key: string; word: string; to: string; as: "label"; labels: string }
  /**
   * Several countries in one box, by name, one after another with commas (15 Dec 2026, several countries of business):
   * the first goes to `to`, the rest to the list at `more`.
   */
  | { key: string; word: string; to: string; as: "countries"; more: string }
  | { key: string; word: string; to: string; as: "pick"; value: string | boolean }
  | { key: string; word: string; to: string; as: "add"; value: string };

type Step = string | number;

function steps(path: string): Step[] {
  return path.split(".").flatMap((part) => {
    const [name, ...indexes] = part.split(/[[\]]/).filter((one) => one !== "");
    return [name!, ...indexes.map(Number)];
  });
}

/** A new item for a list the onboarding details grow: a person, a questionnaire, or a beneficial owner's Part A. */
function newItem(list: string): unknown {
  if (list === "holders" || list === "beneficialOwners") return emptyHolder();
  if (list === "riskProfiles") return emptyRiskProfile();
  if (list === "owners") return { owner: null, education: null, qualification: null };
  return null;
}

/** Sets the value at a path, growing a list of people or questionnaires to reach it. Says whether it could. */
export function setAt(root: object, path: string, value: unknown): boolean {
  const way = steps(path);
  let at: Record<string | number, unknown> = root as Record<string, unknown>;
  for (let n = 0; n < way.length - 1; n += 1) {
    const step = way[n]!;
    let next = at[step];
    if (next === undefined || next === null) {
      if (Array.isArray(at) && typeof step === "number") {
        const list = String(way[n - 1]);
        while (at.length <= step) at.push(newItem(list) ?? (typeof way[n + 1] === "number" ? [] : {}));
        next = at[step];
      } else {
        next = typeof way[n + 1] === "number" ? [] : {};
        at[step] = next;
      }
    }
    if (typeof next !== "object" || next === null) return false;
    at = next as Record<string | number, unknown>;
  }
  const last = way[way.length - 1]!;
  if (Array.isArray(at) && typeof last === "number") {
    while (at.length < last) at.push(null);
  }
  at[last] = value;
  return true;
}

export function getAt(root: object, path: string): unknown {
  return steps(path).reduce<unknown>((at, step) => (at && typeof at === "object" ? (at as Record<Step, unknown>)[step] : undefined), root);
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** A date as typed into the agreement — 12/03/2020, 12-03-2020, 12-Mar-2020, 12 March 2020, 2020-03-12 — as YYYY-MM-DD. */
export function asDate(text: string): string | null {
  const typed = text.trim();
  const pad = (value: number) => String(value).padStart(2, "0");
  const valid = (year: number, month: number, day: number) => {
    const date = new Date(Date.UTC(year, month - 1, day));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
      ? `${year}-${pad(month)}-${pad(day)}` : null;
  };
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(typed);
  if (match) return valid(Number(match[1]), Number(match[2]), Number(match[3]));
  match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(typed);
  if (match) return valid(Number(match[3]), Number(match[2]), Number(match[1]));
  match = /^(\d{1,2})[\s/.-]+([A-Za-z]{3,})[\s/.,-]+(\d{4})$/.exec(typed);
  if (match) {
    const month = MONTHS.indexOf(match[2]!.slice(0, 3).toLowerCase());
    return month < 0 ? null : valid(Number(match[3]), month + 1, Number(match[1]));
  }
  return null;
}

const COUNTRY_SAYINGS: Record<string, string> = {
  uae: "AE", "u.a.e.": "AE", "united arab emirates": "AE", uk: "GB", "u.k.": "GB", "great britain": "GB", england: "GB",
  usa: "US", "u.s.a.": "US", us: "US", "united states of america": "US", ksa: "SA",
  // A nationality is often written as the people are called rather than as the country is.
  indian: "IN", emirati: "AE", british: "GB", american: "US", pakistani: "PK", bangladeshi: "BD", "sri lankan": "LK",
  nepali: "NP", nepalese: "NP", singaporean: "SG", canadian: "CA", australian: "AU", "new zealander": "NZ", saudi: "SA",
  omani: "OM", qatari: "QA", kuwaiti: "KW", bahraini: "BH", egyptian: "EG", lebanese: "LB", jordanian: "JO", syrian: "SY",
  iraqi: "IQ", iranian: "IR", turkish: "TR", french: "FR", german: "DE", italian: "IT", spanish: "ES", portuguese: "PT",
  swiss: "CH", dutch: "NL", belgian: "BE", irish: "IE", swedish: "SE", norwegian: "NO", danish: "DK", finnish: "FI",
  russian: "RU", ukrainian: "UA", polish: "PL", greek: "GR", chinese: "CN", japanese: "JP", korean: "KR", filipino: "PH",
  indonesian: "ID", malaysian: "MY", thai: "TH", vietnamese: "VN", "south african": "ZA", nigerian: "NG", kenyan: "KE",
  ethiopian: "ET", moroccan: "MA", brazilian: "BR", mexican: "MX", argentinian: "AR", argentine: "AR",
};

/** A country as typed into the agreement — its name, its code, or what its people are called — as its code. */
export function asCountry(text: string): string | null {
  const typed = text.trim().toLowerCase().replace(/^the\s+/, "");
  if (COUNTRY_SAYINGS[typed]) return COUNTRY_SAYINGS[typed]!;
  const found = countries.find((one) => one.name.toLowerCase() === typed || one.code.toLowerCase() === typed);
  return found?.code ?? null;
}

/** Countries written one after another, by name or code, with commas (or a new line) between: their codes, once each. */
export function asCountries(text: string): string[] | null {
  const codes = text.split(/[,;\n]/).map((part) => part.trim()).filter((part) => part !== "").map(asCountry);
  return codes.every((code) => code !== null) ? [...new Set(codes as string[])] : null;
}

const plain = (text: string) => text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();

/**
 * Text matched against one of the onboarding form's own label maps, by its wording: the map's key for it. A list of
 * choices (the emirates) gives the choice itself, spelt as the form spells it.
 */
function asLabel(text: string, labels: string): string | null {
  const map = (onboarding as unknown as Record<string, unknown>)[labels];
  if (!map || typeof map !== "object") return null;
  const typed = plain(text);
  if (Array.isArray(map)) return (map as unknown[]).find((one) => typeof one === "string" && plain(one) === typed) as string ?? null;
  const hit = Object.entries(map as Record<string, unknown>).find(([key, label]) =>
    (typeof label === "string" && plain(label) === typed) || plain(key) === typed);
  return hit?.[0] ?? null;
}

/**
 * The onboarding details with what the agreement holds copied in: each field the agreement has a value for fills the
 * field it matches; a blank one leaves the onboarding field as it was. Says how many were copied, and which could not be
 * read (a date or a country typed so that it cannot be told), so they can be filled in on the onboarding form.
 */
export function copyIntoOnboarding(application: FormApplication, values: AgreementValues, copies: Copy[]) {
  const draft = structuredClone(application);
  let copied = 0;
  const unread: string[] = [];
  // Each field the agreement holds a value for (11 Dec 2026): the Self-Certification Form shows these as the agreement's.
  const written = new Set<string>();
  // A field made of several lines takes the agreement's first line in place of what it held, and the rest after it.
  const begun = new Set<string>();
  for (const copy of copies) {
    const value = values[copy.key];
    if (copy.as === "pick" || copy.as === "add") {
      if (value !== true) continue;
      if (copy.as === "pick") {
        if (setAt(draft, copy.to, copy.value)) copied += 1;
      } else {
        const list = getAt(draft, copy.to);
        const kept = Array.isArray(list) ? list : [];
        if (!kept.includes(copy.value)) {
          if (setAt(draft, copy.to, [...kept, copy.value])) copied += 1;
        }
      }
      continue;
    }
    if (typeof value !== "string" || value.trim() === "") continue;
    if (copy.as === "countries") {
      const codes = asCountries(value);
      if (codes === null) {
        unread.push(copy.word);
        continue;
      }
      written.add(copy.to);
      if (setAt(draft, copy.to, codes[0] ?? null) && setAt(draft, copy.more, codes.slice(1))) copied += 1;
      continue;
    }
    if (copy.as === "line") {
      const held = getAt(draft, copy.to);
      const joined = begun.has(copy.to) && typeof held === "string" && held !== "" ? `${held}\n${value.trim()}` : value.trim();
      begun.add(copy.to);
      written.add(copy.to);
      if (setAt(draft, copy.to, joined)) copied += 1;
      continue;
    }
    const number = Number(value.replace(/[,%\s]/g, ""));
    // A telephone number is kept as the onboarding form keeps it: + and digits, without the spaces and dashes typed.
    const phone = /(phone|mobile|fax)$/i.test(copy.to);
    const read = copy.as === "label" ? asLabel(value, copy.labels)
      : copy.as === "text" ? (phone ? value.replace(/[\s().-]/g, "") : value.trim())
      : copy.as === "date" ? asDate(value)
      : copy.as === "country" ? asCountry(value)
      : Number.isFinite(number) ? number : null;
    if (read === null) {
      unread.push(copy.word);
      continue;
    }
    written.add(copy.to);
    if (setAt(draft, copy.to, read)) copied += 1;
  }
  // A list filled line by line (nationalities, countries of wealth) keeps no gap for a blank line, and no country twice.
  for (const list of new Set(copies.filter((copy) => /\[\d+\]$/.test(copy.to)).map((copy) => copy.to.replace(/\[\d+\]$/, "")))) {
    const held = getAt(draft, list);
    if (Array.isArray(held) && held.every((one) => one === null || typeof one === "string")) {
      setAt(draft, list, [...new Set(held.filter((one): one is string => typeof one === "string" && one !== ""))]);
    }
  }
  // An entity questionnaire's Part A names each beneficial owner as the onboarding form does: by their name in 2(B).
  for (const profile of draft.riskProfiles) {
    profile.owners.forEach((one, at) => {
      if (!one.owner) one.owner = draft.beneficialOwners[at]?.fullName ?? null;
    });
  }
  return { application: draft, copied, unread, written };
}

/** Every field of each agreement that fills an onboarding field, filled in from agreement-copies.ts. */
export type Copies = { ENTITY: Copy[]; INDIVIDUAL: Copy[] };
