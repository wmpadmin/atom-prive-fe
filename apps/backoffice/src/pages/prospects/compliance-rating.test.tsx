import { FilePasswordProvider } from "@atomprive/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SessionContext } from "../../auth/session";
import { RATINGS_KEY, approveNeeds, type GivenRating } from "./compliance-rating";
import { ComplianceRatings } from "./compliance-ratings";
import { ComplianceDecision } from "./compliance-review";

const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const onProspect = "/api/backoffice/prospects/p1/compliance/ratings";
const onClient = "/api/backoffice/customers/c1/compliance-ratings";

function drawn(at: string, given: GivenRating[] | undefined, of: Parameters<typeof ComplianceRatings>[0]) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  if (given) client.setQueryData([RATINGS_KEY, at], given);
  return words(renderToStaticMarkup(<QueryClientProvider client={client}><ComplianceRatings {...of} /></QueryClientProvider>));
}

describe("the Rating tab (30 Dec 2026)", () => {
  const first: GivenRating = { id: "1", rating: "BALANCED", reason: "Regular income.", givenBy: "Cara", givenAt: "2026-12-30T12:35:00Z" };
  const second: GivenRating = { ...first, id: "2", rating: "AGGRESSIVE", reason: "Long horizon.", givenAt: "2026-12-31T09:00:00Z" };

  it("lists each rating as the server sends them, on the prospect and on the client alike", () => {
    for (const shown of [drawn(onProspect, [second, first], { prospectId: "p1" }), drawn(onClient, [second, first], { customerId: "c1" })]) {
      expect(shown).toContain("Rating Reason Given by Date");
      expect(shown).toMatch(/Aggressive Long horizon\. Cara .*Balanced Regular income\. Cara 30 Dec 2026/);
    }
  });

  it("says so while there is none, and Loading till it is read", () => {
    expect(drawn(onClient, [], { customerId: "c1" })).toContain("Not rated yet.");
    expect(drawn(onClient, undefined, { customerId: "c1" })).toContain("Loading…");
  });
});

describe("what Record decision waits for", () => {
  it("asks for the final reason, then the rating, then its reason", () => {
    expect(approveNeeds({ finalReason: " ", rating: "", ratingReason: "" })).toContain("final reason");
    expect(approveNeeds({ finalReason: "Fine.", rating: "", ratingReason: "Steady." })).toContain("Choose a rating");
    expect(approveNeeds({ finalReason: "Fine.", rating: "BALANCED", ratingReason: "  " })).toContain("rating reason");
    expect(approveNeeds({ finalReason: "Fine.", rating: "BALANCED", ratingReason: "Steady." })).toBeNull();
  });
});

describe("the Compliance decision box", () => {
  const draft = { finalReason: "All in order.", reason: null, approve: true, comment: null, rating: "CONSERVATIVE", ratingReason: "Close to retiring.",
    savedAt: "2026-12-30T12:35:00Z", savedBy: "Cara", files: [] };

  // The boxes fill from the draft as they are first drawn; the buttons follow them.
  function box(kept: Partial<typeof draft> = {}) {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
    client.setQueryData(["compliance-draft", "p1"], { ...draft, ...kept });
    client.setQueryData(["prospect-approval-readiness", "p1", 1], { toApprove: [], wealthSent: true, wealthApproved: true });
    const user = { id: "me", activeRole: "COMPLIANCE", roles: ["COMPLIANCE"], permissions: ["APPROVE_ONBOARDING:CHANGE"] };
    return renderToStaticMarkup(
      <SessionContext value={{ state: { status: "signedIn", user } } as never}>
        <QueryClientProvider client={client}>
          <FilePasswordProvider choices={async () => ({}) as never} withPassword={async () => undefined as never}>
            <ComplianceDecision prospectId="p1" documentsAt={1} />
          </FilePasswordProvider>
        </QueryClientProvider>
      </SessionContext>,
    );
  }
  const button = (html: string, id: string) => html.match(new RegExp(`<button[^>]*id="${id}"[^>]*>`))?.[0] ?? "";

  it("opens on the rating and reason kept in the draft, and may approve with them", () => {
    const html = box();
    expect(html).toMatch(/<option value="CONSERVATIVE" selected="">Conservative<\/option>/);
    expect(html).toContain("Close to retiring.</textarea>");
    expect(button(html, "decision-approve")).not.toMatch(/ disabled=""/);
    // Kept as it is, there is nothing to save again.
    expect(html).toContain("Nothing changed since the draft was saved");
  });

  it("keeps Record decision off, saying why, until both are given", () => {
    const unrated = box({ rating: null as never });
    expect(button(unrated, "decision-approve")).toContain(' disabled=""');
    expect(unrated).toContain("Choose a rating to approve.");
    expect(box({ ratingReason: null as never })).toContain("Write the rating reason to approve.");
  });

  it("asks no rating to send it back", () => {
    const back = box({ approve: false, reason: "INCOME_NOT_EVIDENCED" as never, rating: null as never, ratingReason: null as never });
    expect(button(back, "decision-reject")).not.toMatch(/ disabled=""/);
    expect(back).not.toContain("Choose a rating to approve.");
  });
});
