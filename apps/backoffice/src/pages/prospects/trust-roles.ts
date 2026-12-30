import type { DetailRow, PartyRequest, PartyRow, Role, StakeholderChoice } from "@atomprive/api-client/backoffice";
import { isIndianNumber } from "../../lib/mobile-numbers";

/**
 * A trust's stakeholders (28 Dec 2026, the user: "esa bnna tha", with the firm's brief): what each may be to it, what
 * is asked of them, and the Settlor and Trustee it can't be added without. The server checks the same.
 */
export type TrustRole = string;

const role = (code: string, name: string, alwaysNeeded = false): Role => ({ code, name, alwaysNeeded, retired: false });
/** The roles a trust starts with; the Admin and Compliance add, rename and retire them on What KYC asks for's Trust tab. */
export const FIRST_ROLES = [role("SETTLOR", "Settlor", true), role("TRUSTEE", "Trustee", true), role("BENEFICIARY", "Beneficiary"),
  role("PROTECTOR", "Protector"), role("ENFORCER", "Enforcer"), role("SIGNATORY", "Signatory")];
/** The roles as they stand now; an older server sends none. */
export const rolesIn = (settings: { trustRoles?: Role[] } | undefined): Role[] => settings?.trustRoles ?? FIRST_ROLES;
export const ROLE_NOTE: Record<TrustRole, string | undefined> = { ENFORCER: "purpose trusts only" };

/** What an entity's stakeholder leaves blank: only a trust's have these. */
export const NOT_A_TRUSTS = { trustRoles: null, registrationNumber: null, directors: null, clientId: null, prospectId: null };

export const roleName = (code: TrustRole, roles: Role[]) => roles.find((one) => one.code === code)?.name ?? code;

export type TrustDirector = {
  /** Theirs on the page; `id` is the one they were saved under, or null until they are. */
  key: string;
  id: string | null;
  fullName: string;
  email: string;
  phone: string;
  details: Record<string, string>;
  signatory: boolean;
  /** Their Customer ID, once everybody around the trust is approved (29 Dec 2026). */
  customerCode?: string | null;
};

/** A stakeholder as shown and as edited: a person, a company trustee with its directors, or a group in words. */
export type TrustPerson = {
  id: string;
  roles: TrustRole[];
  /** Asked of a trustee and of a beneficiary; null until answered. */
  trusteeIs: "PERSON" | "COMPANY" | null;
  beneficiaryIs: "PERSON" | "GROUP" | null;
  fullName: string;
  email: string;
  phone: string;
  details: Record<string, string>;
  registrationNumber: string;
  directors: TrustDirector[];
  /** The roles of somebody added before a trust had its own, read until one is chosen. */
  before: string[];
  customerCode?: string | null;
  /** The client or prospective client they were picked as (30 Dec 2026); neither for somebody typed in. */
  clientId?: string | null;
  prospectId?: string | null;
  /** Somebody picked who is a company, whatever role they hold. */
  company?: boolean;
};

/** Whom somebody was picked as; null for somebody typed in. */
export const pickedAs = (one: { clientId?: string | null; prospectId?: string | null }) => one.clientId ?? one.prospectId ?? null;

let made = 0;
export const blankDirector = (): TrustDirector =>
  ({ key: `director-${++made}`, id: null, fullName: "", email: "", phone: "", details: {}, signatory: false });
export const blankPerson = (id: string): TrustPerson => ({
  id, roles: [], trusteeIs: null, beneficiaryIs: null, fullName: "", email: "", phone: "", details: {}, registrationNumber: "",
  directors: [blankDirector()], before: [],
});

/** Somebody picked from the list: only their roles, and which of a company's directors sign, are asked here. */
export const personPicked = (choice: StakeholderChoice): TrustPerson => ({
  ...blankPerson(""), fullName: choice.fullName, customerCode: choice.code, clientId: choice.clientId, prospectId: choice.prospectId,
  company: choice.company, trusteeIs: choice.company ? "COMPANY" : "PERSON", beneficiaryIs: "PERSON",
  directors: choice.directors.map((fullName) => ({ ...blankDirector(), fullName })),
});

export function kindOf(one: Pick<TrustPerson, "roles" | "trusteeIs" | "beneficiaryIs" | "company">): "PERSON" | "COMPANY" | "GROUP" {
  if (one.company) return "COMPANY";
  if (one.roles.includes("TRUSTEE") && one.trusteeIs === "COMPANY") return "COMPANY";
  return one.roles.includes("BENEFICIARY") && one.beneficiaryIs === "GROUP" ? "GROUP" : "PERSON";
}

/** Whether a role can't be held as things stand: a group is only a beneficiary, and a company signs through its directors. */
export function roleOff(role: TrustRole, one: TrustPerson) {
  const kind = kindOf(one);
  return (kind === "GROUP" && role !== "BENEFICIARY") || (kind === "COMPANY" && role === "SIGNATORY");
}

/** The answers with what no longer fits them taken off. */
export function settled(one: TrustPerson): TrustPerson {
  return { ...one, roles: one.roles.filter((code) => !roleOff(code, one)) };
}

/** Which of the roles every trust has (a Settlor and a Trustee) nobody is yet, by name. */
export function stillNeeded(people: { roles: TrustRole[] }[], roles: Role[]): string[] {
  return roles.filter((role) => role.alwaysNeeded && !people.some((one) => one.roles.includes(role.code))).map((role) => role.name);
}

/** The details asked of a person, or of a company's director; the PAN only with an Indian phone, or once it is given. */
export function askedOf(one: { phone: string; details: Record<string, string>; signatory: boolean }, director: boolean, all: DetailRow[]) {
  return all.filter((detail) => (one.details[detail.id] ?? "") !== "" || (!detail.retired
    && ((director ? detail.forDirector : detail.forOwner) || (one.signatory && detail.forSignatory))
    && (!detail.indiaOnly || isIndianNumber(one.phone))));
}

export const mustGive = (detail: DetailRow, phone: string) => !detail.retired && detail.required && (!detail.indiaOnly || isIndianNumber(phone));

const inWords = (name: string) => (/^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name);

function wrongToReach(one: { email: string; phone: string }, at: string) {
  const wrong: Record<string, string> = {};
  if (!/^\S+@\S+\.\S+$/.test(one.email.trim())) wrong[`${at}email`] = "Enter a valid email.";
  const digits = one.phone.replace(/\D/g, "").length;
  if (digits < 7 || digits > 15) wrong[`${at}phone`] = "Enter a valid phone number.";
  return wrong;
}

function wrongDetails(one: { phone: string; details: Record<string, string>; signatory: boolean }, director: boolean, all: DetailRow[], at: string) {
  return Object.fromEntries(askedOf(one, director, all)
    .filter((detail) => mustGive(detail, one.phone) && !(one.details[detail.id] ?? "").trim())
    .map((detail) => [`${at}${detail.id}`, `Enter the ${inWords(detail.name)}.`]));
}

/** What is missing or wrong, by the box it belongs under; a director's as "directors[0].email", as the server names it. */
export function checkPerson(one: TrustPerson, all: DetailRow[]): Record<string, string> {
  const kind = kindOf(one);
  const wrong: Record<string, string> = {};
  if (one.roles.length === 0) return { trustRoles: "Choose at least one role." };
  if (pickedAs(one)) {
    if (kind !== "COMPANY") return {};
    if (!one.roles.includes("TRUSTEE")) return { trustRoles: "Only a trustee can be a company." };
    return one.directors.length > 0 ? {} : { trustRoles: "No directors on its file. Add them there first, or add it as somebody new." };
  }
  if (one.roles.includes("TRUSTEE") && !one.trusteeIs) wrong.trusteeIs = "Choose Individual or Company.";
  if (one.roles.includes("BENEFICIARY") && kind !== "COMPANY" && !one.beneficiaryIs) wrong.beneficiaryIs = "Choose Named person or Group.";
  if (!one.fullName.trim()) {
    wrong.fullName = kind === "GROUP" ? "Describe the group." : kind === "COMPANY" ? "Enter the company name." : "Enter their name.";
  }
  if (kind === "GROUP") return wrong;
  Object.assign(wrong, wrongToReach(one, ""));
  if (kind === "PERSON") return { ...wrong, ...wrongDetails({ ...one, signatory: one.roles.includes("SIGNATORY") }, false, all, "") };
  if (!one.registrationNumber.trim()) wrong.registrationNumber = "Enter the registration number.";
  one.directors.forEach((director, i) => {
    const at = `directors[${i}].`;
    if (!director.fullName.trim()) wrong[`${at}fullName`] = "Enter their name.";
    Object.assign(wrong, wrongToReach(director, at), wrongDetails(director, true, all, at));
  });
  return wrong;
}

const given = (details: Record<string, string>) =>
  Object.fromEntries(Object.entries(details).map(([id, value]) => [id, value.trim()]).filter(([, value]) => value));

export function requestOf(one: TrustPerson): PartyRequest {
  const kind = kindOf(one);
  const group = kind === "GROUP";
  return {
    kind, fullName: one.fullName.trim(), trustRoles: one.roles, director: false, owner: false, ubo: false, signatory: false,
    ownedThrough: null, sharePercent: null, contactMethodId: null,
    email: group ? null : one.email.trim(), phone: group ? null : one.phone.trim(), details: kind === "PERSON" ? given(one.details) : null,
    registrationNumber: kind === "COMPANY" ? one.registrationNumber.trim() : null,
    directors: kind !== "COMPANY" ? null : one.directors.map((director) => ({
      id: director.id, fullName: director.fullName.trim(), email: director.email.trim(), phone: director.phone.trim(),
      details: given(director.details), signatory: director.signatory,
    })),
    clientId: one.clientId ?? null, prospectId: one.prospectId ?? null,
  };
}

/** The rows the server keeps, each company with its directors inside it. */
export function peopleOf(rows: PartyRow[]): TrustPerson[] {
  return rows.filter((row) => !row.directorOf).map((row) => {
    const roles = row.trustRoles ?? [];
    const directors = rows.filter((one) => one.directorOf === row.id).map((one) => ({
      key: one.id, id: one.id, fullName: one.fullName, email: one.email ?? "", phone: one.phone ?? "", details: { ...one.details },
      signatory: one.signatory, customerCode: one.customerCode,
    }));
    return {
      id: row.id, roles,
      trusteeIs: row.kind === "COMPANY" ? "COMPANY" : roles.includes("TRUSTEE") ? "PERSON" : null,
      beneficiaryIs: row.kind === "GROUP" ? "GROUP" : roles.includes("BENEFICIARY") ? "PERSON" : null,
      fullName: row.fullName, email: row.email ?? "", phone: row.phone ?? "", details: { ...row.details },
      registrationNumber: row.registrationNumber ?? "", directors: directors.length ? directors : [blankDirector()],
      customerCode: row.customerCode, clientId: row.clientId, prospectId: row.prospectId,
      company: row.kind === "COMPANY" && pickedAs(row) !== null,
      before: roles.length ? [] : [
        row.kind === "TRUST" ? "Trust" : row.kind === "COMPANY" ? "Company" : "",
        row.ubo ? "UBO" : row.owner && row.kind === "PERSON" ? "Owner" : "", row.director ? "Director" : "",
        row.signatory ? "Authorised signatory" : "",
      ].filter(Boolean),
    } satisfies TrustPerson;
  });
}
