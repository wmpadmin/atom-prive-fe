import type { ClientHoldingsBook, HoldingsPosition, RebalanceLine } from "@atomprive/api-client/backoffice";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ClientHoldingsTable } from "./client-holdings-table";
import { AddButton, RebalanceCards } from "./rebalance-cards";

vi.mock("../../auth/session", () => ({ useStaffUser: () => ({ fullName: "Test Manager", permissions: [], roles: [] }) }));

const words = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");

const line = (name: string, more: Partial<RebalanceLine> = {}) => ({ side: "BUY", assetClass: "EQUITIES", assetClassName: "Equities", subAsset: name,
  security: { name, unit: "UNITS", currency: "USD", quantity: 100 }, percent: false, boughtAt: 40, priceNow: 50, change: 25, inPortfolio: 3, model: 4.8,
  units: 36, note: null, unitValue: 50, ...more }) as RebalanceLine;

describe("the Buy and Sell tabs", () => {
  const cards = (side: "BUY" | "SELL", lines: RebalanceLine[]) => words(renderToStaticMarkup(
    <RebalanceCards side={side} lines={lines} action={(one) => <AddButton line={one} added={one.subAsset === "Listed"} disabled={false} onPick={() => undefined} />} />));

  it("say how many units on a card, with what is held against the model", () => {
    expect(cards("BUY", [line("US Equities - Nasdaq")]))
      .toContain("US Equities - Nasdaq ▲ 25.0% Buy 36 units In portfolio 3.0% Model 4.8% Bought at USD 40.000 Now USD 50.000 Buy");
  });

  it("list every one of them under the cards, those with a card too, and why where there are no units", () => {
    const page = cards("SELL", [line("Gold", { side: "SELL" }), line("Private fund", { side: "SELL", units: null, unitValue: null, note: "No units on file", change: null })]);
    const table = page.slice(page.indexOf("All above the model"));
    expect(table).toContain("Sub-asset Change In portfolio Model Bought at Now Sell Add");
    expect(table).toContain("Gold ▲ 25.0% 3.0% 4.8% USD 40.000 USD 50.000 36 units Sell");
    expect(table).toMatch(/Private fund — 3\.0% 4\.8% USD 40\.000 USD 50\.000 No units on file $/);
  });

  it("let units be typed for a holding with none suggested, where it has a price", () => {
    expect(cards("BUY", [line("Small bond", { units: null, note: "Under the minimum" })])).toMatch(/Under the minimum Buy $/);
  });

  it("say what is in the list already in place of its button", () => {
    expect(cards("BUY", [line("Listed")])).toMatch(/36 units Added $/);
  });

  it("say so where nothing is on that side of the model", () => {
    expect(cards("BUY", [])).toContain("Nothing is below the model for this client.");
  });
});

describe("the holdings tab", () => {
  const position = (name: string, assetClassName: string, more: Partial<HoldingsPosition> = {}) => ({ id: name, name, assetClassName, subClass: null, identifier: null,
    entity: "Family Trust", custodian: "Test Bank", currency: "USD", quantity: 10, price: 50, priceCurrency: "USD", value: 500, weight: 50, cost: 400, unrealised: 100,
    unrealisedPercent: 25, oneDay: -0.04, yearToDate: 4.52, ...more }) as HoldingsPosition;
  const table = (data: Partial<ClientHoldingsBook>) => words(renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ClientHoldingsTable classes={["Equities", "Cash"]} data={{ currency: "USD", bankFile: false, converted: null, groups: [], total: null, ...data } as ClientHoldingsBook} />
    </QueryClientProvider>));

  it("lists the classes in the model's order with the server's own totals", () => {
    const page = table({
      positions: [position("Deposit", "Cash"), position("Index fund", "Equities")],
      groups: [{ grouping: "ASSET_CLASS", key: "Equities", value: 500, weight: 50, cost: 400, unrealised: 100, unrealisedPercent: 25, oneDay: null, yearToDate: null }],
      total: { value: 1_000, cost: 800, unrealised: 200, unrealisedPercent: 25, oneDay: -0.04, yearToDate: 4.52 },
    });
    expect(page.indexOf("Index fund")).toBeLessThan(page.indexOf("Deposit"));
    expect(page).toContain("Equities 1 position $500.000 50.00% $400.000 +$100.000 +25.00% — —");
    expect(page).toContain("Total · 2 positions $1,000.000 100.00% $800.000 +$200.000 +25.00% -0.04% +4.52%");
  });

  it("reads a bank-file client in dollars, with the bank's own cost", () => {
    const rates = { currency: "USD", ratesOn: null, total: 1_000, missing: [], perUsd: { EUR: 0.5 } };
    const page = table({ bankFile: true, converted: { file: rates } as unknown as ClientHoldingsBook["converted"],
      positions: [position("Euro bond", "Bonds", { currency: "EUR", value: 250, bankCostTotal: 200, cost: null, weight: null, unrealised: null, unrealisedPercent: null, oneDay: null, yearToDate: null })] });
    expect(page).toContain("$500.000 50.00% $400.000 +$100.000 +25.00%");
  });
});
