import type { CustomerNumberSaved, VerifiedAccountLine } from "@atomprive/api-client/backoffice";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HoldingsTable } from "./client-holdings-tab";
import { NumberFound } from "./customer-numbers";

const text = (markup: string) => markup.replace(/<[^>]+>/g, " ").replaceAll("&#x27;", "'").replace(/\s+/g, " ").trim();
const line: VerifiedAccountLine = {
  id: "1", bankName: "EFG Bank (Luxembourg) S.A.", maskedAccount: "••XX-1", isin: "FR001XXXXXXX", instrument: "Lyxor FTSE MIB",
  bankClass: "EQUITIES", quantity: 2000, price: 20.935, value: 41870, currency: "EUR", asOf: "2018-08-06",
};
const loan: VerifiedAccountLine = {
  ...line, id: "2", isin: null, instrument: "FIXED TERM LOAN 0.8%", bankClass: null, quantity: null, price: null, value: -410000,
};
const saved: CustomerNumberSaved = {
  id: "n", bankId: "b", bankName: "EFG", customerNumber: "72XXXX", accountsLinked: 3, holdings: 4, notes: [], problem: null,
};

describe("A client's Holdings tab (29 Dec 2026)", () => {
  it("shows each line as the bank sent it, a loan with its minus", () => {
    const shown = text(renderToStaticMarkup(
      <HoldingsTable held={{ lines: [line, loan], totals: [{ currency: "EUR", amount: -368130 }] }} />));
    expect(shown).toContain("Lyxor FTSE MIB FR001XXXXXXX · EQUITIES EFG Bank (Luxembourg) S.A. ••XX-1 2,000 20.935 EUR 41,870.00 6 Aug 2018");
    expect(shown).toContain("FIXED TERM LOAN 0.8% No ISIN or class given EFG Bank (Luxembourg) S.A. ••XX-1 — — EUR -410,000.00");
    expect(shown).toContain("Total per currency: EUR -368,130.00");
  });

  it("says there are none only once it has been read", () => {
    expect(text(renderToStaticMarkup(<HoldingsTable held={undefined} />))).toContain("Loading…");
    const none = text(renderToStaticMarkup(<HoldingsTable held={{ lines: [], totals: [] }} />));
    expect(none).toContain("No holdings yet.");
    expect(none).not.toContain("Total per currency");
  });
});

describe("A customer number found in the bank's file (29 Dec 2026)", () => {
  it("says what came in under it", () => {
    expect(text(renderToStaticMarkup(<NumberFound found={saved} />)))
      .toBe("Found in the bank's file Customer number 72XXXX Accounts linked 3 Holdings 4");
  });

  it("says what stopped an account, and a file that could not be read again", () => {
    const shown = text(renderToStaticMarkup(<NumberFound found={{
      ...saved, accountsLinked: 0, holdings: 0, notes: ["Account •••• XX-1 is on Arjun Family (C1029)"], problem: "Nothing was stored.",
    }} />));
    expect(shown).toContain("Account •••• XX-1 is on Arjun Family (C1029)");
    expect(shown).toContain("Nothing was stored.");
  });
});
