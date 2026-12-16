import type { ProspectReviewRow } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { waitingOf } from "./queue-waiting";

const paper = (title: string, reviewState: string, sentAt: string) => ({ title, reviewState, sentAt });
const row = (papers: ReturnType<typeof paper>[], more: Record<string, unknown> = {}) =>
  ({ papers, wealthWaiting: false, ...more }) as unknown as ProspectReviewRow;

describe("The queue row lists only what waits on Compliance (16 Dec 2026, round-6 walk finding 2)", () => {
  it("leaves out approved and rejected papers, and names the waiting forms and wealth tables, newest first", () => {
    const listed = waitingOf(row([
      paper("Walk Test Sixteen: Identification Documents", "APPROVED", "2026-12-16T04:10:00Z"),
      paper("Walk Spouse Sixteen: Proof of Address", "REJECTED", "2026-12-16T04:12:00Z"),
      paper("Walk Spouse Sixteen: Proof of Address", "AWAITING_REVIEW", "2026-12-16T04:53:00Z"),
    ], {
      alsoWaiting: [
        { title: "Walk Sibling Sixteen: Self-Certification Form", reviewState: "AWAITING_REVIEW", sentAt: "2026-12-16T04:55:00Z", customerId: "c3" },
        { title: "Walk Spouse Sixteen: Wealth table", reviewState: "AWAITING_REVIEW", sentAt: "2026-12-16T04:20:00Z", customerId: "c2" },
      ],
    }));
    expect(listed.map((one) => one.title)).toEqual([
      "Walk Sibling Sixteen: Self-Certification Form",
      "Walk Spouse Sixteen: Proof of Address",
      "Walk Spouse Sixteen: Wealth table",
    ]);
  });

  it("with a server from before then, keeps the one Wealth table line after the waiting papers, and counts the forms", () => {
    const listed = waitingOf(row([
      paper("Passport", "APPROVED", "2026-12-16T04:10:00Z"),
      paper("Proof of address", "AWAITING_REVIEW", "2026-12-16T04:12:00Z"),
    ], { wealthWaiting: true, formsWaiting: 2 }));
    expect(listed.map((one) => one.title)).toEqual(["Proof of address", "Wealth table", "2 forms"]);
  });
});
