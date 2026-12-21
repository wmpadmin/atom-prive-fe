import { describe, expect, it } from "vitest";
import { menuMark, newsLine, waitingLine, type News } from "./prospect-news";

describe("what Compliance said, beside the warning sign (14 Dec 2026)", () => {
  it("names the paper and whose it is, then what was said", () => {
    expect(waitingLine({ prospectId: "p", kind: "REJECTED", holder: "Raj K Mehta", paper: "Passport", note: "Blurred scan." }))
      .toEqual({ lead: "Passport, Raj K Mehta", rest: "rejected: Blurred scan." });
    expect(waitingLine({ prospectId: "p", kind: "RE_UPLOAD", holder: "Raj", paper: "Proof of Address", note: null }))
      .toEqual({ lead: "Proof of Address, Raj", rest: "a better copy asked for" });
  });

  it("gives the date a paper asked for is due by", () => {
    const { rest } = waitingLine({ prospectId: "p", kind: "ASKED_BY_DATE", holder: "Priya", paper: "Bank reference letter",
      dueOn: "2026-12-20", note: "On the bank's letterhead" });
    expect(rest).toMatch(/^asked by Compliance, upload by .*20.*: On the bank's letterhead$/);
  });
});

describe("the marks on Prospective Clients (19 Dec 2026)", () => {
  const news = (over: Partial<News>): News => ({ prospectId: "p", kind: "WORLD_CHECK_APPROVED", goAhead: true, count: 1,
    at: new Date().toISOString(), ...over });

  it("says what needs doing, and who turned it down", () => {
    const said = (kind: Parameters<typeof waitingLine>[0]["kind"], note?: string) =>
      waitingLine({ prospectId: "p", kind, holder: "Sample", paper: "Agreement", note }).rest;
    expect(said("AGREEMENT_TO_SEND")).toBe("to fill in and send to the Admin");
    expect(said("AGREEMENT_REJECTED", "Schedule 6 is blank.")).toBe("rejected by the Admin: Schedule 6 is blank.");
    expect(said("SIGN_OFF_REJECTED", "Check the address.")).toBe("rejected by the Admin: Check the address.");
    expect(said("PROFILE_REJECTED", "Net worth.")).toBe("rejected by Compliance: Net worth.");
    expect(said("WORLD_CHECK_REJECTED", "A match.")).toBe("rejected: A match.");
  });

  it("says what is new, how many and when", () => {
    expect(newsLine(news({})).rest).toMatch(/^· today, /);
    expect(newsLine(news({ kind: "DOCUMENTS_APPROVED", count: 3 })).lead).toBe("3 documents approved by Compliance");
    expect(newsLine(news({ kind: "DOCUMENTS_APPROVED" })).lead).toBe("1 document approved by Compliance");
    expect(newsLine(news({ kind: "WEALTH_APPROVED" })).lead).toBe("Wealth table approved by Compliance");
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    expect(newsLine(news({ kind: "ASSIGNED", goAhead: false, at: yesterday.toISOString() })).rest).toMatch(/^· yesterday, /);
    expect(newsLine(news({ kind: "FOLLOW_UP_DUE", goAhead: false, dueOn: "2026-12-18" })).rest).toMatch(/18.*2026$/);
  });

  it("lights the menu green only while everything is a go-ahead from Compliance", () => {
    expect(menuMark(undefined).count).toBe(0);
    expect(menuMark({ prospects: [], news: [news({}), news({ kind: "ALL_APPROVED" })] })).toEqual({ count: 1, tone: "green" });
    expect(menuMark({ prospects: [], news: [news({}), news({ prospectId: "q", kind: "ASSIGNED", goAhead: false })] }))
      .toEqual({ count: 2, tone: "red" });
    expect(menuMark({ prospects: ["p"], news: [news({})] })).toEqual({ count: 1, tone: "red" });
    // A server from before this still lights it as it did.
    expect(menuMark({ prospects: ["p"] })).toEqual({ count: 1, tone: "red" });
  });
});
