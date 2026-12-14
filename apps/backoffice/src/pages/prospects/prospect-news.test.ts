import { describe, expect, it } from "vitest";
import { waitingLine } from "./prospect-news";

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
