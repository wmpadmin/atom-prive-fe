import type { DetailRow, PartyRow } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { askedOf, blankDirector, blankPerson, checkPerson, FIRST_ROLES, kindOf, peopleOf, requestOf, roleName, roleOff, rolesIn, settled, stillNeeded, type TrustPerson } from "./trust-roles";

const detail = (id: string, name: string, more: Partial<DetailRow> = {}) => ({
  id, name, retired: false, required: true, indiaOnly: false, forDirector: true, forOwner: true, forSignatory: false, forHolding: false, ...more,
}) as DetailRow;
const DETAILS = [detail("passport", "Passport number"), detail("pan", "PAN", { indiaOnly: true }),
  detail("deed", "Trust deed date", { forDirector: false, forOwner: false, forHolding: true, required: false })];

const person = (more: Partial<TrustPerson> = {}): TrustPerson => ({
  ...blankPerson("1"), roles: ["SETTLOR"], fullName: "Mr A", email: "a@example.com", phone: "+971501234567", details: { passport: "P1" }, ...more,
});
const director = (more = {}) => ({
  ...blankDirector(), fullName: "Director One", email: "d@example.com", phone: "+971501234568", details: { passport: "P2" }, ...more,
});
const company = (more: Partial<TrustPerson> = {}) => person({
  roles: ["TRUSTEE"], trusteeIs: "COMPANY", fullName: "XYZ Trustees Ltd", registrationNumber: "REG-1", directors: [director({ signatory: true })], ...more,
});

describe("a trust's stakeholders", () => {
  it("needs a Settlor and a Trustee, who may be one person", () => {
    expect(stillNeeded([], FIRST_ROLES)).toEqual(["Settlor", "Trustee"]);
    expect(stillNeeded([person()], FIRST_ROLES)).toEqual(["Trustee"]);
    expect(stillNeeded([person({ roles: ["SETTLOR", "TRUSTEE"] })], FIRST_ROLES)).toEqual([]);
  });

  it("reads the roles as the Admin and Compliance keep them", () => {
    const kept = [...FIRST_ROLES.map((one) => (one.code === "SETTLOR" ? { ...one, name: "Founder" } : one)),
      { code: "ROLE_1", name: "Guardian", alwaysNeeded: false, retired: false }];
    expect(rolesIn({ trustRoles: kept })).toBe(kept);
    expect(rolesIn({})).toBe(FIRST_ROLES);
    expect(roleName("ROLE_1", kept)).toBe("Guardian");
    expect(stillNeeded([], kept)).toEqual(["Founder", "Trustee"]);
  });

  it("asks a role first, then what a trustee and a beneficiary are", () => {
    expect(checkPerson(blankPerson(""), DETAILS)).toEqual({ trustRoles: "Choose at least one role." });
    expect(checkPerson(person({ roles: ["TRUSTEE", "BENEFICIARY"] }), DETAILS)).toEqual({
      trusteeIs: "Choose Individual or Company.", beneficiaryIs: "Choose Named person or Group." });
    expect(checkPerson(person(), DETAILS)).toEqual({});
  });

  it("asks a person's name, how to reach them, passport number, and PAN only with an Indian phone", () => {
    expect(checkPerson(person({ fullName: " ", email: "a@b", phone: "+9715", details: {} }), DETAILS)).toEqual({
      fullName: "Enter their name.", email: "Enter a valid email.", phone: "Enter a valid phone number.", passport: "Enter the passport number." });
    expect(checkPerson(person({ phone: "+919876543210" }), DETAILS)).toEqual({ pan: "Enter the PAN." });
    expect(askedOf({ phone: "+971501234567", details: {}, signatory: false }, false, DETAILS).map((one) => one.id)).toEqual(["passport"]);
  });

  it("takes a company as trustee, with its registration number and directors", () => {
    expect(checkPerson(company(), DETAILS)).toEqual({});
    expect(checkPerson(company({ registrationNumber: "", directors: [director(), director({ email: "", details: {} })] }), DETAILS)).toEqual({
      registrationNumber: "Enter the registration number.", "directors[1].email": "Enter a valid email.",
      "directors[1].passport": "Enter the passport number." });
    expect(roleOff("SIGNATORY", company())).toBe(true);
    const sent = requestOf(company());
    expect(sent).toMatchObject({ kind: "COMPANY", trustRoles: ["TRUSTEE"], registrationNumber: "REG-1", details: null, owner: false });
    expect(sent.directors).toEqual([{ id: null, fullName: "Director One", email: "d@example.com", phone: "+971501234568", details: { passport: "P2" }, signatory: true }]);
  });

  it("keeps a group to its words and to Beneficiary alone", () => {
    const group = settled(person({ roles: ["SETTLOR", "TRUSTEE", "BENEFICIARY"], trusteeIs: "PERSON", beneficiaryIs: "GROUP", fullName: "Grandchildren" }));
    expect(group.roles).toEqual(["BENEFICIARY"]);
    expect(kindOf(group)).toBe("GROUP");
    expect(checkPerson(group, DETAILS)).toEqual({});
    expect(checkPerson({ ...group, fullName: "" }, DETAILS)).toEqual({ fullName: "Describe the group." });
    expect(requestOf(group)).toMatchObject({ kind: "GROUP", fullName: "Grandchildren", email: null, phone: null, details: null, directors: null });
  });

  const row = (more: Partial<PartyRow>) => ({
    id: "x", kind: "PERSON", fullName: "X", director: false, owner: false, ubo: false, signatory: false, email: null, phone: null,
    details: {}, trustRoles: [], registrationNumber: null, directorOf: null, ...more }) as PartyRow;

  it("reads the server's rows with directors inside their company, and old roles until one is chosen", () => {
    const people = peopleOf([
      row({ id: "c", kind: "COMPANY", fullName: "XYZ Trustees Ltd", trustRoles: ["TRUSTEE"], registrationNumber: "REG-1" }),
      row({ id: "d", fullName: "Director One", director: true, signatory: true, trustRoles: ["SIGNATORY"], directorOf: "c" }),
      row({ id: "old", fullName: "Old One", director: true, ubo: true, trustRoles: undefined }),
    ]);
    expect(people.map((one) => one.fullName)).toEqual(["XYZ Trustees Ltd", "Old One"]);
    expect(people[0]).toMatchObject({ trusteeIs: "COMPANY", registrationNumber: "REG-1" });
    expect(people[0].directors).toMatchObject([{ id: "d", fullName: "Director One", signatory: true }]);
    expect(people[1]).toMatchObject({ roles: [], before: ["UBO", "Director"] });
    expect(stillNeeded(people, FIRST_ROLES)).toEqual(["Settlor"]);
  });

  it("carries each one's Customer ID once given, a company's directors too", () => {
    const [company] = peopleOf([
      row({ id: "c", kind: "COMPANY", fullName: "XYZ Trustees Ltd", trustRoles: ["TRUSTEE"], customerCode: "C1090" }),
      row({ id: "d", fullName: "Director One", trustRoles: ["SIGNATORY"], directorOf: "c", customerCode: "C1091" }),
    ]);
    expect(company.customerCode).toBe("C1090");
    expect(company.directors[0].customerCode).toBe("C1091");
  });
});
