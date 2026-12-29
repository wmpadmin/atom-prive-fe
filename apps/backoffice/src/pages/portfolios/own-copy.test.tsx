import { getGetClientHoldingsBookQueryKey, getGetClientOwnModelQueryKey, getGetClientRebalanceLinesQueryKey, type ClientRebalance, type OwnModelView, type SentList } from "@atomprive/api-client/backoffice";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { complete, draftOf, shareOf, toSave } from "./own-copy";
import { CopyForm } from "./own-copy-page";
import { OwnCopyStrip } from "./own-copy-strip";
import { Holdings } from "./pick-categories-page";
import { RebalancePanel } from "./rebalance-panel";

vi.mock("../../auth/session", () => ({ useStaffUser: () => ({ fullName: "Test Manager", permissions: [], roles: [] }) }));

const view = (more: Partial<OwnModelView> = {}): OwnModelView => ({
  customerId: "1", clientName: "Rohan Family", clientCode: "C1", clientPhoto: null, modelName: "Moderate", copyName: "Rohan's copy", ownCopy: false, currency: "USD", underManagement: 1_000_000,
  classes: [
    { assetClass: "EQUITIES", assetClassName: "Equities", model: 60, share: 60, inPortfolio: 60, lines: [
      { name: "Nasdaq", model: 100, share: 100, inPortfolio: 45 }, { name: "Switzerland", model: null, share: null, inPortfolio: 15 }] },
    { assetClass: "CASH", assetClassName: "Cash", model: 40, share: 40, inPortfolio: 40, lines: [] },
  ],
  newCategories: [{ assetClass: "EQUITIES", assetClassName: "Equities", name: "Switzerland", holdings: ["Swiss fund"], value: 150_000, inPortfolio: 15 }],
  withoutCategory: [], ...more,
});

const words = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
function drawn(what: ReactNode, seed: (queries: QueryClient) => void = () => undefined) {
  const queries = new QueryClient();
  seed(queries);
  return renderToStaticMarkup(<QueryClientProvider client={queries}><MemoryRouter>{what}</MemoryRouter></QueryClientProvider>);
}
const strip = (more?: Partial<OwnModelView>) => drawn(<OwnCopyStrip customerId="1" />, (queries) => queries.setQueryData(getGetClientOwnModelQueryKey("1"), view(more)));

describe("the strip over a client's Bulk rebalancing screen", () => {
  it("names a category their model does not have, and leads to their own copy", () => {
    const page = strip();
    expect(words(page)).toContain("Switzerland is not in Moderate Equities · Swiss fund · USD 150,000 · 15.0% Add to Rohan's copy");
    expect(page).toContain('href="/bulk-rebalancing/1/own-copy"');
  });

  it("puts several in one, and reads against the copy once there is one", () => {
    const [one] = view().newCategories;
    expect(words(strip({ ownCopy: true, newCategories: [one!, { ...one!, name: "Japan" }] }))).toContain("2 categories are not in Rohan's copy Switzerland, Japan");
  });

  it("counts the holdings nobody names a category for, and is not there when all is placed", () => {
    const holding = { id: "h", name: "Lyxor fund", assetClass: "EQUITIES", assetClassName: "Equities", value: 5_000, categories: ["Nasdaq"] };
    const page = strip({ newCategories: [], withoutCategory: [holding, { ...holding, id: "i", value: 2_000 }] });
    expect(words(page)).toContain("2 holdings have no category USD 7,000 Pick categories");
    expect(page).toContain('href="/bulk-rebalancing/1/categories"');
    expect(strip({ newCategories: [] })).toBe("");
  });
});

describe("a client's own copy", () => {
  it("opens on today's shares, with the new category empty and marked", () => {
    const page = drawn(<CopyForm view={view()} />);
    expect(words(page)).toContain("Sub-asset Moderate Rohan's copy Model, of portfolio In portfolio Equities 60% % 60.0% 60.0% Nasdaq 100% % 60.0% 45.0% Switzerland New — % — 15.0% Cash 40% % 40.0% 40.0%");
    expect(words(page)).toContain("Classes 100% · Equities 100%");
    expect(page).toMatch(/<button[^>]*disabled=""[^>]*>Save copy/);
  });

  it("is saved only once every box is filled and it all comes to 100%", () => {
    const draft = draftOf(view());
    expect(complete(view(), draft)).toBe(false);
    expect(complete(view(), { ...draft, "EQUITIES/Nasdaq": "75", "EQUITIES/Switzerland": "20" })).toBe(false);
    expect(complete(view(), { ...draft, EQUITIES: "50", "EQUITIES/Nasdaq": "75", "EQUITIES/Switzerland": "25" })).toBe(false);
    const whole = { ...draft, "EQUITIES/Nasdaq": "66.67", "EQUITIES/Switzerland": "33.33" };
    expect(complete(view(), whole)).toBe(true);
    expect(toSave(view(), whole).classes[0]).toEqual({ assetClass: "EQUITIES", share: 60, lines: [{ name: "Nasdaq", share: 66.67 }, { name: "Switzerland", share: 33.33 }] });
  });

  it("takes a share of two decimals at most, up to 100", () => {
    expect(["12.5", "0", "100", "100.01", "1.234", "-1", "", "x"].map(shareOf)).toEqual([12.5, 0, 100, null, null, null, null, null]);
  });
});

describe("the holdings with no category", () => {
  it("each offer the categories of their own class", () => {
    const page = drawn(<Holdings view={view({ withoutCategory: [{ id: "h", name: "Lyxor fund", assetClass: "EQUITIES", assetClassName: "Equities", value: 5_000, categories: ["Nasdaq", "Switzerland"] }] })} />);
    expect(words(page)).toContain("Lyxor fund Equities USD 5,000");
    expect(page).toContain("Category for Lyxor fund");
    expect(page).toMatch(/<option value="Nasdaq"[^>]*>Nasdaq<\/option><option value="Switzerland"/);
    expect(page).toMatch(/<button[^>]*disabled=""[^>]*>Save</);
  });
});

describe("a list sent to the relationship manager", () => {
  const client = { customerId: "1", clientName: "Rohan Family", advisors: [], classes: [] } as unknown as ClientRebalance;
  const panel = (waiting: SentList[], kept?: Parameters<typeof RebalancePanel>[0]["kept"]) => words(drawn(
    <RebalancePanel client={client} model={{ id: "m", name: "Moderate" }} models={[]} mayRecommend kept={kept} onKeep={() => undefined} />,
    (queries) => {
      queries.setQueryData(getGetClientRebalanceLinesQueryKey("1"), { customerId: "1", name: "Rohan Family", currency: "USD", netAum: 1_000_000, cash: 0, lines: [], waiting, managers: [] });
      queries.setQueryData(getGetClientHoldingsBookQueryKey("1"), { customerId: "1", currency: "USD", bankFile: false, converted: null, groups: [], total: null, positions: [] });
    }));

  it("stays on the client's screen until they answer it", () => {
    const page = panel([{ proposalId: "p", reference: "PR-2026-0010", answeredBy: ["Jane Miller"],
      lines: [{ side: "SELL", subAsset: "US Equities - Nasdaq", name: "Tech fund", units: 180, unit: "UNITS", currency: "USD", value: 90_000, reason: "Too much of it" }] }]);
    expect(page).toContain("PR-2026-0010");
    expect(page).toContain("Waiting for Jane Miller");
    expect(page).toContain("180 units");
    expect(page).toContain("USD 90,000");
  });
});
