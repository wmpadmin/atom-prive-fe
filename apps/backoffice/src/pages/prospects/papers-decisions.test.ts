import type { ReviewEvent } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { decisionsIn, historyLines, listedFromStart, sharedRemark, type PapersDecision } from "./papers-decisions";

const event = (kind: ReviewEvent["kind"], at: string): ReviewEvent =>
  ({ kind, at, by: "Asha", reason: null, note: null, comment: null, files: [], holder: null });
const decision = (at: string, ...remarks: (string | null)[]): PapersDecision => ({
  holderId: "h1", approved: true, by: "Asha", at, papers: remarks.map((remark, i) => ({ paper: `Paper ${i + 1}`, remark, files: 1 })),
});
const said = (lines: ReturnType<typeof historyLines>) => lines.map((one) => one.event?.kind ?? "PAPERS");

describe("historyLines", () => {
  it("puts each decision among the sends by time", () => {
    const lines = historyLines([event("SENT", "2026-12-16T04:41:00Z"), event("RESENT", "2026-12-16T04:53:00Z")],
      [decision("2026-12-16T04:51:00Z", null), decision("2026-12-16T04:55:00Z", null)]);
    expect(said(lines)).toEqual(["SENT", "PAPERS", "RESENT", "PAPERS"]);
  });

  it("starts the review before the decision that started it", () => {
    const lines = historyLines([event("SENT", "2026-12-16T04:41:00Z"), event("REVIEW_STARTED", "2026-12-16T04:50:16.239Z")],
      [decision("2026-12-16T04:50:16.196Z", null)]);
    expect(said(lines)).toEqual(["SENT", "REVIEW_STARTED", "PAPERS"]);
  });

  it("leaves a review started by something else where it was", () => {
    const lines = historyLines([event("REVIEW_STARTED", "2026-12-16T04:51:00Z")], [decision("2026-12-16T04:50:00Z", null)]);
    expect(said(lines)).toEqual(["PAPERS", "REVIEW_STARTED"]);
  });
});

describe("a decision's remarks", () => {
  it("says a remark shared by all of them once", () => {
    const shared = decision("2026-12-16T04:50:00Z", "Checked.", "Checked.");
    expect(sharedRemark(shared)).toBe("Checked.");
    expect(listedFromStart(shared)).toBe(false);
  });

  it("lists the documents from the start where each was told something else", () => {
    const own = decision("2026-12-16T04:50:00Z", "Blurred.", null);
    expect(sharedRemark(own)).toBeNull();
    expect(listedFromStart(own)).toBe(true);
  });

  it("stays closed where nothing was said", () => {
    expect(listedFromStart(decision("2026-12-16T04:50:00Z", null, null))).toBe(false);
  });
});

it("reads no decisions from a server that doesn't send them yet", () => {
  expect(decisionsIn(undefined)).toEqual([]);
  expect(decisionsIn({} as Parameters<typeof decisionsIn>[0])).toEqual([]);
});
