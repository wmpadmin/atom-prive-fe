import { getGetClientHoldingsBookQueryKey, getGetClientPortfolioQueryKey, getGetClientRebalanceLinesQueryKey, getListModelPortfoliosQueryKey, getListRebalancingQueryKey, type ClassStanding, type ClientRebalance } from "@atomprive/api-client/backoffice";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { BulkRebalancingPage } from "./bulk-rebalancing-page";

vi.mock("../../auth/session", () => ({ useStaffUser: () => ({ fullName: "Test Manager", permissions: [], roles: [] }) }));

const equities: ClassStanding = { assetClass: "EQUITIES", assetClassName: "Equities", targetShare: 70, targetValue: 7_000, actualShare: 55, actualValue: 5_500, filled: 79, suggestion: 1_500,
  drift: 15, standing: "BREACHED", band: { basis: null, breachAt: 10 }, subAssetBreached: null, allowance: 10 };
const client = (customerId: string, clientName: string, requestStanding: ClientRebalance["requestStanding"] = "NONE"): ClientRebalance =>
  ({ customerId, clientName, clientCode: `C-${customerId}`, clientPhoto: null, advisors: [], currency: "USD", underManagement: 10_000, drift: 15, standing: "BREACHED",
    lastRebalancedOn: null, requestStanding, classes: [equities], ownCopy: false });
const book = (modelPortfolioId: string, modelName: string, clients: ClientRebalance[]) =>
  ({ modelPortfolioId, modelName, clients, underManagement: 10_000, currency: "USD", unconverted: 0, toBuy: 1_500, toSell: 0, breached: clients.length });

const model = (id: string, name: string, share: number) => ({ id, name, status: "LIVE", targets: { EQUITIES: share }, bands: {}, breachAt: 10 });

function shown(address: string) {
  const queries = new QueryClient();
  queries.setQueryData(getListModelPortfoliosQueryKey(), { items: [model("first", "Moderate", 40), model("second", "Aggressive", 70)] });
  queries.setQueryData(getListRebalancingQueryKey("first"), book("first", "Moderate", [client("1", "First Family"), client("2", "Second Family")]));
  queries.setQueryData(getListRebalancingQueryKey("second"), book("second", "Aggressive", [client("3", "Third Family", "WAITING")]));
  queries.setQueryData(getGetClientPortfolioQueryKey("3"), { modelPortfolioId: "second", classes: [equities] });
  queries.setQueryData(getGetClientPortfolioQueryKey("4"), { modelPortfolioId: null, classes: [] });
  queries.setQueryData(getGetClientRebalanceLinesQueryKey("3"), { customerId: "3", name: "Third Family", currency: "USD", netAum: 9_500, cash: 0, lines: [], waiting: [], managers: [] });
  queries.setQueryData(getGetClientHoldingsBookQueryKey("3"), { customerId: "3", currency: "USD", bankFile: false, converted: null, groups: [], total: null,
    positions: [{ id: "p", name: "Index fund", assetClassName: "Equities", value: 5_500 }] });
  return renderToStaticMarkup(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[address]}>
        <Routes><Route path="/bulk-rebalancing/:customerId?" element={<BulkRebalancingPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const words = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("Bulk rebalancing, the list", () => {
  it("leads each client to a screen of their own, and opens nothing inside the table", () => {
    const page = shown("/bulk-rebalancing");
    expect(page).toContain('href="/bulk-rebalancing/1"');
    expect(page).toContain('href="/bulk-rebalancing/2"');
    expect(page).not.toContain("aria-expanded=\"true\"");
    expect(words(page)).not.toContain("Held against the allowed range");
  });
});

describe("Bulk rebalancing, one client", () => {
  it("opens on the client's own model, not the first on the list, with where they stand", () => {
    const page = words(shown("/bulk-rebalancing/3"));
    expect(page).toContain("Third Family Deviation Waiting on their manager C-3 · Aggressive ·");
    expect(page).toContain("Consolidated holdings 1 position 1 Buy 0 below model, 0 to buy 0 Sell 0 above model, 0 to sell 0");
    expect(page).toContain("Index fund");
    expect(page).not.toContain("First Family");
  });

  it("starts with the holdings, with nothing above the tabs", () => {
    const page = words(shown("/bulk-rebalancing/3"));
    expect(page).not.toContain("Portfolio deviates");
    expect(page).not.toContain("Held against the allowed range");
  });

  it("says the client's Net AUM at the top", () => {
    expect(words(shown("/bulk-rebalancing/3"))).toContain("Net AUM USD 9,500");
  });

  it("leads back to the list", () => {
    expect(shown("/bulk-rebalancing/3")).toContain('href="/bulk-rebalancing"');
  });

  it("says so for a client on no model", () => {
    expect(words(shown("/bulk-rebalancing/4"))).toContain("This client is not on a model.");
  });
});
