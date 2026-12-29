import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { TrustListsTab } from "./trust-lists-tab";

const list = (code: string, title: string, more = {}) => ({ code, title, role: title, alwaysNeeded: false, retired: false,
  papers: [{ paperId: "p1", name: "Passport (certified copy)" }], ...more });
const lists = [
  list("TRUST", "The trust", { role: null, papers: [{ paperId: "p2", name: "Trust deed" }] }),
  list("SETTLOR", "Settlor", { alwaysNeeded: true }),
  list("PROTECTOR", "Protector"),
  list("ENFORCER", "Enforcer", { retired: true, papers: [] }),
];

function shown(code?: string) {
  const client = new QueryClient();
  client.setQueryData(["/api/backoffice/kyc/trust-lists"], { lists });
  const page = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/kyc-checklist?tab=trust${code ? `&list=${code}` : ""}`]}><TrustListsTab /></MemoryRouter>
    </QueryClientProvider>,
  );
  return page.slice(page.lastIndexOf("<section"));
}

describe("a trust's roles and documents, kept by the Admin and Compliance (28 Dec 2026)", () => {
  it("opens on the trust's own list, which is no role: no name to change, nothing to retire", () => {
    expect(shown()).toContain("Trust deed");
    expect(shown()).not.toContain("Role name");
    expect(shown()).not.toContain("Retire");
  });

  it("renames every role, and retires all but the two every trust has", () => {
    expect(shown("SETTLOR")).toContain("Always needed");
    expect(shown("SETTLOR")).not.toContain("Retire");
    expect(shown("PROTECTOR")).toContain('value="Protector"');
    expect(shown("PROTECTOR")).toContain(">Retire<");
  });

  it("brings a retired role back, and says None where nothing is asked", () => {
    expect(shown("ENFORCER")).toContain("Bring back");
    expect(shown("ENFORCER")).toContain("None");
  });
});
