import { getListProspectPartiesQueryKey } from "@atomprive/api-client/backoffice";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SessionContext } from "../../auth/session";
import { trustPortalKey } from "../prospects/trust-portal";
import { TrustStakeholders } from "./trust-stakeholders";

const party = (id: string, kind: string, roles: string[], directorOf: string | null = null, signatory = false) => ({ id, kind, fullName: id,
  trustRoles: signatory ? ["SIGNATORY"] : roles, directorOf, email: `${id}@example.com`, phone: "+971501112233", details: {}, signatory,
  director: directorOf !== null, owner: false, ubo: false });
const parties = [party("Meera", "PERSON", ["SETTLOR"]), party("Trustees", "COMPANY", ["TRUSTEE"]), party("Dina", "PERSON", [], "Trustees", true)];
const around = [{ id: "Meera", name: "Meera", role: "Settlor · Beneficiary", email: "Meera@example.com" },
  { id: "Dina", name: "Dina", role: "Director of Trustees · Signatory", email: null }];

function tab(permissions: string[], { prospectId = "p1" as string | null, people = around } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(getListProspectPartiesQueryKey("p1"), { entity: true, parties, settings: { details: [], roles: [] } });
  client.setQueryData(trustPortalKey("c1"), people);
  const user = { id: "me", activeRole: "OPERATIONS", roles: ["OPERATIONS"], permissions };
  return renderToStaticMarkup(
    <SessionContext value={{ state: { status: "signedIn", user } } as never}>
      <QueryClientProvider client={client}><TrustStakeholders trust={{ clientId: "c1", prospectId }} /></QueryClientProvider>
    </SessionContext>,
  );
}

describe("a trust client's Stakeholders tab (29 Dec 2026)", () => {
  it("lists everybody around the trust, a company's directors under it, and changes nobody", () => {
    for (const reads of ["PROSPECTIVE_CLIENTS:VIEW", "PROSPECTIVE_CLIENTS:OWN_CLIENTS"]) {
      const page = tab([reads]);
      expect(page).toMatch(/Meera.*Settlor.*Trustees.*Trustee.*Company.*Dina.*Director.*Signatory/);
      expect(page).toContain("+971501112233");
      expect(page).not.toMatch(/Add stakeholder|Edit|Remove|family/i);
    }
  });

  it("gives a desk that reads no prospects their names, roles and emails alone", () => {
    const page = tab(["VIEW_ALL_CLIENTS:VIEW"]);
    expect(page).toMatch(/Meera.*Settlor.*Beneficiary.*Meera@example.com.*Dina.*Director of Trustees.*Signatory/);
    expect(page).not.toContain("+971501112233");
    expect(tab(["PROSPECTIVE_CLIENTS:VIEW"], { prospectId: null })).toContain("Director of Trustees");
  });

  it("says when that opens, before the agreement is signed", () => {
    expect(tab([], { people: [] })).toContain("Opens once the agreement is signed");
  });
});
