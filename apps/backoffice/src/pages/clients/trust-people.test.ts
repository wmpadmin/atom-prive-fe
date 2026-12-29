import type { CustomerDetail, PartiesView } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { rolesAround, rolesOfParties, trustFileOf } from "./trust-people";

const party = (fullName: string, kind: string, trustRoles: string[], directorOf: string | null = null) => ({ id: fullName, kind, fullName,
  trustRoles, directorOf, email: null, phone: null, details: {}, signatory: trustRoles.includes("SIGNATORY"), director: false, owner: false,
  ubo: false });
const parties = [party("Holding", "PERSON", ["PROTECTOR"]), party("Meera", "PERSON", ["SETTLOR", "BENEFICIARY"]),
  party("Trustees Ltd", "COMPANY", ["TRUSTEE"]), party("Dina", "PERSON", ["SIGNATORY"], "Trustees Ltd"), party("Omar", "PERSON", [], "Trustees Ltd"),
  party("Grandchildren", "GROUP", ["BENEFICIARY"])];
const view = (trustRoles?: unknown) => ({ entity: true, parties, settings: { details: [], trustRoles } }) as unknown as PartiesView;

const HELD = [{ role: "Settlor", names: ["Meera"] }, { role: "Trustee", names: ["Trustees Ltd"] }, { role: "Director", names: ["Dina", "Omar"] },
  { role: "Beneficiary", names: ["Meera", "Grandchildren"] }, { role: "Protector", names: ["Holding"] }, { role: "Signatory", names: ["Dina"] }];

describe("each role in a trust and who holds it, on the client's Overview (29 Dec 2026)", () => {
  it("is in the roles' own order, a trustee's directors after it, a role nobody holds left out", () => {
    expect(rolesOfParties(view())).toEqual(HELD);
  });

  it("is the same for a desk that reads only their names and roles", () => {
    expect(rolesAround([{ name: "Holding", role: "Protector" }, { name: "Meera", role: "Settlor · Beneficiary" }, { name: "Trustees Ltd", role: "Trustee" },
      { name: "Dina", role: "Director of Trustees Ltd · Signatory" }, { name: "Omar", role: "Director of Trustees Ltd" },
      { name: "Grandchildren", role: "Beneficiary" }])).toEqual(HELD);
  });

  it("calls a role as the firm does now", () => {
    const roles = [["SETTLOR", "Founder"], ["TRUSTEE", "Trustee"], ["BENEFICIARY", "Beneficiary"], ["PROTECTOR", "Guardian"], ["SIGNATORY", "Signatory"]]
      .map(([code, name]) => ({ code, name, alwaysNeeded: false, retired: false }));
    expect(rolesOfParties(view(roles)).map((one) => one.role)).toEqual(["Founder", "Trustee", "Director", "Beneficiary", "Guardian", "Signatory"]);
  });

  it("is a trust's alone", () => {
    const file = (clientType: string) => trustFileOf({ client: { id: "c1", clientType }, onboardedFrom: "p1" } as unknown as CustomerDetail);
    expect(file("TRUST")).toEqual({ clientId: "c1", prospectId: "p1" });
    expect(file("ENTITY")).toBeNull();
    expect(file("INDIVIDUAL")).toBeNull();
  });
});
