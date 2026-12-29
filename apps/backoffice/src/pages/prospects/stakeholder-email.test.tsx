import { getListProspectPartiesQueryKey } from "@atomprive/api-client/backoffice";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { trustPortalKey } from "./trust-portal";
import { TrustParties } from "./trust-parties";

const party = (id: string, kind: string, roles: string[], directorOf: string | null = null) => ({ id, kind, fullName: id, trustRoles: roles,
  directorOf, email: `${id}@example.com`, phone: "", details: {}, signatory: false, director: directorOf !== null, owner: false, ubo: false });
const parties = [party("Meera", "PERSON", ["SETTLOR"]), party("Trustees", "COMPANY", ["TRUSTEE"]), party("Dina", "PERSON", [], "Trustees"),
  party("Omar", "PERSON", [], "Trustees"), party("Grandchildren", "GROUP", ["BENEFICIARY"])];

/** Whose email the tab offers to change. */
function offered(emailsOf: string | null, loginsOf: string[] | null) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(getListProspectPartiesQueryKey("p1"), { entity: true, parties, settings: { details: [], roles: [] } });
  if (loginsOf) {
    client.setQueryData(trustPortalKey("c1"), ["Meera", "Dina", "Omar"].map((id) => ({ id, login: loginsOf.includes(id) ? {} : null })));
  }
  const page = renderToStaticMarkup(
    <QueryClientProvider client={client}><TrustParties prospectId="p1" mayChange={false} emailsOf={emailsOf} /></QueryClientProvider>,
  );
  expect(page).toContain("Grandchildren");
  expect(page).not.toContain("Add stakeholder");
  return [...page.matchAll(/Edit (\w+)&#x27;s email/g)].map((one) => one[1]);
}

describe("a stakeholder's email after the agreement is signed (29 Dec 2026)", () => {
  it("is changed for a person, a company and its directors, never a group", () => {
    expect(offered("c1", [])).toEqual(["Meera", "Trustees", "Dina", "Omar"]);
  });

  it("is closed once their login is sent, and until the logins are read", () => {
    expect(offered("c1", ["Dina"])).toEqual(["Meera", "Trustees", "Omar"]);
    expect(offered("c1", null)).toEqual([]);
  });

  it("is closed to everybody else", () => {
    expect(offered(null, [])).toEqual([]);
  });
});
