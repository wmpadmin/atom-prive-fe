import type { ProposalDetail, ProposalRow, ProposalTrades } from "@atomprive/api-client/backoffice";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { tradesStanding } from "./proposal-labels";
import { TradesProposal } from "./proposal-trades";

const words = (page: string) => page.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ");

const row = (covers: { cashCovers: boolean; covered: boolean }, more: Partial<ProposalRow> = {}) => ({ id: "p", reference: "PR-2026-0010", title: "1 sell, 1 buy", customerName: "Vikram Family", customerCode: "C1",
  customerPhoto: null, advisorName: "Test Manager", status: "PENDING", mayAnswer: true, waitingOn: [], sentAt: "2026-12-29T10:00:00Z", decidedAt: null, answeredByName: null,
  trades: { sells: 1, buys: 1, sell: 90_000, buy: 50_000, ...covers }, ...more }) as unknown as ProposalRow;

const trades = (more: Partial<ProposalTrades> = {}) => ({ currency: "USD", netAum: 1_000_000, cash: 650_000, cashBefore: 650_000, cashAfter: 690_000, cashNeeded: null, lines: [
  { side: "SELL", subAsset: "US Equities - Nasdaq", name: "Tech fund", units: 180, unit: "UNITS", currency: "USD", value: 90_000, reason: "Too much of it", unitsBefore: 580, unitsAfter: 400,
    unitsCover: true, shareBefore: 29, shareAfter: 20, model: 20 },
], ...more }) as unknown as ProposalTrades;

const drawn = (summary: ProposalRow, of: ProposalTrades) => renderToStaticMarkup(
  <TradesProposal proposal={{ summary } as unknown as ProposalDetail} trades={of} deciding={false} onAnswer={() => undefined} />);

const APPROVE_OFF = /<button[^>]*disabled=""[^>]*>Approve</;

describe("a list of sells and buys, to answer", () => {
  it("says what each does to the units, the portfolio and the cash", () => {
    const page = drawn(row({ cashCovers: true, covered: true }), trades());
    expect(words(page)).toContain("Net AUM USD 1,000,000 Cash USD 650,000");
    expect(words(page)).toMatch(/Sell US Equities - Nasdaq Tech fund Reason: Too much of it 180 USD 90,000 580 → 400 29\.0% → 20\.0% 20\.0%/);
    expect(words(page)).toContain("USD 650,000 → USD 690,000");
    expect(page).not.toMatch(APPROVE_OFF);
  });

  it("cannot be approved until the cash is there, but can be rejected", () => {
    const page = drawn(row({ cashCovers: false, covered: false }), trades({ cashBefore: 0, cashAfter: -50_000, cashNeeded: 50_000 }));
    expect(words(page)).toContain("Not enough cash USD 50,000 needed, USD 0 held");
    expect(page).toMatch(APPROVE_OFF);
    expect(page).not.toMatch(/<button[^>]*disabled=""[^>]*>Reject</);
  });

  it("cannot be approved for more units than are held", () => {
    const [one] = trades().lines;
    const page = drawn(row({ cashCovers: true, covered: false }), trades({ lines: [{ ...one!, unitsBefore: 100, unitsCover: false }] }));
    expect(words(page)).toContain("Not enough units 180 units of Tech fund to sell, 100 units held");
    expect(page).toMatch(APPROVE_OFF);
  });

  it("stands as waiting, short of cash or units, or as it was answered", () => {
    expect([row({ cashCovers: true, covered: true }), row({ cashCovers: false, covered: false }), row({ cashCovers: true, covered: false }),
      row({ cashCovers: true, covered: true }, { status: "APPROVED" })].map((one) => tradesStanding(one).said))
      .toEqual(["Waiting on you", "Not enough cash", "Not enough units", "Approved"]);
  });
});
