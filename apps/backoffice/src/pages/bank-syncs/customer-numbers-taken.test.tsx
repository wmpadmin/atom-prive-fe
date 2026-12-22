import type { CustomerNumberTaken } from "@atomprive/api-client/backoffice";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { CustomerNumbersTaken } from "./customer-numbers-taken";

const nobody = (customerNumber: string, lines: number): CustomerNumberTaken => ({
  customerNumber, customerId: null, clientName: null, clientCode: null, lines, accountsLinked: 0, holdings: 0, waiting: 0,
  compared: 0, notes: [],
});
const shown = (one: CustomerNumberTaken) => renderToStaticMarkup(
  <MemoryRouter><CustomerNumbersTaken numbers={[one]} /></MemoryRouter>,
).replace(/<\/?(b|span)[^>]*>|<[^>]+>/g, " ").replace(/\s+/g, " ").replace(/^.*Result /, "").trim();
const theirs = { customerId: "c1", clientName: "New Client", clientCode: "C1090" };

describe("What an uploaded file held under each customer number (22 Dec 2026)", () => {
  it("names the client and what came in", () => {
    expect(shown({ ...nobody("71XXXX", 2), ...theirs, accountsLinked: 1, holdings: 2 }))
      .toBe("71XXXX New Client C1090 2 1 account linked, 2 holdings");
  });

  it("says what waits for Operations apart from what came in", () => {
    expect(shown({ ...nobody("72XXXX", 5), ...theirs, accountsLinked: 3, holdings: 2, waiting: 2 }))
      .toBe("72XXXX New Client C1090 5 3 accounts linked, 2 holdings 2 wait for Operations");
  });

  it("says when no client has the number, and nothing of an account", () => {
    expect(shown(nobody("59XXXX", 2))).toBe("59XXXX — 2 No client has this number");
  });

  it("says why an account did not come with its number", () => {
    const text = shown({ ...nobody("71XXXX", 2), ...theirs, notes: ["Account •••• XX-1 is on Arjun Family (C1029)"] });
    expect(text).toContain("Account •••• XX-1 is on Arjun Family (C1029)");
    expect(text).not.toContain("linked");
  });

  it("does not call a holding in when the bank is only compared", () => {
    expect(shown({ ...nobody("71XXXX", 2), ...theirs, accountsLinked: 1, compared: 2 }))
      .toBe("71XXXX New Client C1090 2 1 account linked, no holdings 2 compared only");
  });
});
