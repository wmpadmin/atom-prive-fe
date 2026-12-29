import { getGetClientDriftQueryKey, getListClientDriftsQueryKey, type ClientDrift, type DriftLine } from "@atomprive/api-client/backoffice";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";
import { ClientDriftPage } from "./client-drift-page";
import { DriftPage } from "./drift-page";

const line = (name: string | null, more: Partial<DriftLine> = {}): DriftLine => ({ assetClass: "EQUITIES", name, value: 4_000, share: 40, targetValue: 4_000,
  targetShare: 40, lowestShare: 30, highestShare: 50, out: false, mustBuy: 0, mustSell: 0, roomToBuy: 1_000, roomToSell: 1_000, insideCount: 0, insideOut: 0, inside: [], ...more });
const client = (customerId: string, clientName: string, mark: ClientDrift["mark"], lines: DriftLine[]): ClientDrift =>
  ({ customerId, clientName, clientCode: `C-${customerId}`, clientPhoto: null, modelName: "Moderate", currency: "USD", underManagement: 10_000, mark, lines });

const cash = (more: Partial<DriftLine>) => line("Cash", { assetClass: "CASH", ...more });
const board = {
  classes: [{ assetClass: "EQUITIES", name: "Equities" }, { assetClass: "CASH", name: "Cash" }],
  clients: [
    client("1", "Out Family", "DEVIATING", [line("Equities", { share: 55, value: 5_500, out: true, mustSell: 500, roomToBuy: 0, roomToSell: 2_500 }), cash({ roomToSell: 640 })]),
    client("2", "Inside Family", "SUB_ASSET_OUT", [line("Equities", { insideCount: 2, insideOut: 1 })]),
    client("3", "Fine Family", "IN_RANGE", [line("Equities")]),
  ],
};
const opened = client("1", "Out Family", "SUB_ASSET_OUT", [line("Equities", { insideCount: 3, insideOut: 1, inside: [
  line("US large-cap", { share: 25, value: 2_500, targetShare: 20, lowestShare: 17.5, highestShare: 22.5, out: true, mustSell: 250, roomToBuy: 0, roomToSell: 750 }),
  line("Europe developed", { share: 0, value: 0, targetShare: 20, lowestShare: 17.5, highestShare: 22.5, roomToBuy: 2_250, roomToSell: 0 }),
  line(null, { share: 1.5, value: 150 }),
] })]);

function shown(address: string) {
  const queries = new QueryClient();
  queries.setQueryData(getListClientDriftsQueryKey(), board);
  queries.setQueryData(getGetClientDriftQueryKey("1"), opened);
  return renderToStaticMarkup(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[address]}>
        <Routes><Route path="/drift" element={<DriftPage />} /><Route path="/drift/:customerId" element={<ClientDriftPage />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
const words = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("Drift & deviations, every client", () => {
  it("counts the clients under each mark and lists them all", () => {
    expect(words(shown("/drift"))).toContain("All clients 3 Deviating 1 Sub-asset out 1 In range 1");
    expect(shown("/drift")).toContain('href="/drift/2"');
  });

  it("says what a class out of its range must do, and the room of one inside it", () => {
    const page = words(shown("/drift"));
    expect(page).toContain("55.0% Must sell 500 up to 2.5K");
    expect(page).toContain("40.0% Buy 1.0K Sell 1.0K");
    expect(page).toContain("Add 1.0K Use 640");
  });

  it("narrows to one mark from the address, and draws a dash where a client has no such class", () => {
    const page = words(shown("/drift?show=SUB_ASSET_OUT"));
    expect(page).toContain("Inside Family");
    expect(page).not.toContain("Out Family");
    expect(page).toContain("—");
  });
});

describe("Drift & deviations, one client", () => {
  it("lists the sub-assets inside each class with what each may still take and give", () => {
    const page = words(shown("/drift/1"));
    expect(page).toContain("1 of 3 sub-assets out");
    expect(page).toContain("US large-cap 25.00% 2,500 20% 4,000 17.5–22.5% None 750 7.50% at least 250");
    expect(page).toContain("Europe developed Not held 20% 4,000 17.5–22.5% 2,250 22.50% None");
    expect(page).toContain("Not grouped 1.50%");
  });

  it("leads back to the list", () => {
    expect(shown("/drift/1")).toContain('href="/drift"');
  });
});
