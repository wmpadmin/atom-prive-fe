import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SessionContext } from "../../auth/session";
import { trustPortalKey, type TrustPortalPerson } from "./trust-portal";
import { TrustPortalAccess } from "./trust-portal-access";

const person = (name: string, more: Partial<TrustPortalPerson> = {}): TrustPortalPerson => ({ id: name, name, role: "Trustee",
  email: "one@example.com", may: null, needsConsent: false, consent: null, login: null, ...more });
const sent = { sentAt: "2026-12-29T09:00:00Z", linkEmailed: true, canSendAgain: true };

/** One person's own row, as whoever holds these permissions sees it. */
function row(one: TrustPortalPerson, permissions = ["ONBOARD_CLIENTS:CHANGE"], customerId: string | null = "c1") {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(trustPortalKey("c1"), [one]);
  const user = { id: "me", activeRole: "OPERATIONS", roles: ["OPERATIONS"], permissions };
  const page = renderToStaticMarkup(
    <SessionContext value={{ state: { status: "signedIn", user } } as never}>
      <QueryClientProvider client={client}><TrustPortalAccess customerId={customerId} /></QueryClientProvider>
    </SessionContext>,
  );
  return customerId === null ? page : page.slice(page.indexOf("<tbody"));
}

describe("a trust's Portal access tab (29 Dec 2026)", () => {
  it("is closed until the agreement is signed", () => {
    expect(row(person("Dina Walk"), undefined, null)).toContain("Opens once the agreement is signed");
  });

  it("sends a login only to who has access, and again only until it is used", () => {
    expect(row(person("Dina Walk", { may: "ACT" }))).toMatch(/Can approve and sign.*Send login/);
    expect(row(person("Omar Walk", { may: "LOOK" }))).toMatch(/Can look.*Send login/);
    expect(row(person("Pat Protector"))).toContain("No access");
    expect(row(person("Pat Protector"))).not.toContain("Send login");
    expect(row(person("Dina Walk", { may: "ACT", login: sent }))).toMatch(/Link sent.*Send again/);
    expect(row(person("Dina Walk", { may: "ACT", login: { ...sent, canSendAgain: false } }))).not.toContain("<button");
    expect(row(person("Dina Walk", { may: "ACT", login: { ...sent, linkEmailed: false, canSendAgain: false } }))).toContain("Added to their login");
  });

  it("asks the trustee for a beneficiary, who gets a login once it is signed", () => {
    const meera = { needsConsent: true };
    expect(row(person("Meera Walk", meera))).toContain("Ask the trustee");
    expect(row(person("Meera Walk", meera))).not.toContain("Send login");
    const asked = row(person("Meera Walk", { ...meera, consent: { state: "ASKED", signedBy: null, signedAt: null } }));
    expect(asked).toContain("Waiting for a signatory");
    expect(asked).not.toContain("<button");
    const signed = row(person("Meera Walk", { ...meera, may: "LOOK_WITH_CONSENT",
      consent: { state: "SIGNED", signedBy: "Dina Walk", signedAt: "2026-12-29T09:00:00Z" } }));
    expect(signed).toMatch(/Can look.*Signed by Dina Walk.*Send login/);
  });

  it("is read only for whoever gives no client portal access", () => {
    expect(row(person("Dina Walk", { may: "ACT" }), [])).not.toContain("<button");
    expect(row(person("Meera Walk", { needsConsent: true }), [])).not.toContain("<button");
    expect(row(person("Dina Walk", { may: "ACT", login: sent }), [])).not.toContain("<button");
  });
});
