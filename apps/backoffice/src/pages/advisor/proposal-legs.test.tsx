import type { PlannedLeg } from "@atomprive/api-client/backoffice";
import { carriedOut } from "@atomprive/support/money-words";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProposalMoves } from "./proposal-legs";

const leg = (from: string, to: string, amount: number, heldWhenRaised: number | null, heldNow: number): PlannedLeg => ({
  fromAssetClass: "CASH", fromSubClass: from, fromSubSubClass: null, toAssetClass: "FIXED_INCOME", toSubClass: to,
  toSubSubClass: null, amount, heldWhenRaised, heldNow, figuresMoved: heldWhenRaised !== heldNow, landsOnHeldNow: 524449.73,
  landsOnMayHold: 500000, landsOnAskedByOthers: 7000, landingExclusion: null,
});

/** The table's words, without the phone's cards, which say the same. */
const read = (legs: PlannedLeg[], moved: boolean) =>
  renderToStaticMarkup(<ProposalMoves legs={legs} currency="USD" moved={moved} />)
    .replace(/<ul.*?<\/ul>/s, "").replace(/<caption.*?<\/caption>/s, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

describe("the figures of a proposal that has been carried out (22 Dec 2026)", () => {
  it("says what the line held before and after, never the amount taken off today's figure again", () => {
    const words = read([leg("Current Account", "Investment Grade", 50000, 405014.91, 355014.91)], true);
    expect(words).toContain("|Held before|Amount|Held after|");
    expect(words).toContain("|405,014.91|USD 50,000.00|355,014.91|");
    expect(words).not.toContain("305,014.91");
    expect(words).not.toMatch(/allowed|another waiting ask|when this was written/);
  });

  it("counts every move out of a line and into it", () => {
    const first = leg("Current Account", "Investment Grade", 100.1, 1000, 0);
    const second = leg("Current Account", "High Yield", 200.2, 1000, 0);
    const back = { ...leg("Current Account", "Current Account", 50, 300, 0), fromAssetClass: "FIXED_INCOME", fromSubClass: "High Yield", toAssetClass: "CASH" };
    expect(carriedOut([first, second, back])).toEqual([
      { before: 1000, after: 749.7 }, { before: 1000, after: 749.7 }, { before: 300, after: 450.2 },
    ]);
  });

  it("says only what moved where nobody wrote down what the line held", () => {
    const words = read([leg("Current Account", "High Yield", 70000, null, 584183.58)], true);
    expect(words).toContain("|USD 70,000.00|");
    expect(words).not.toMatch(/Held|Would hold|584,183.58|514,183.58/);
  });

  it("still weighs one that is waiting against what the line holds today", () => {
    const words = read([leg("Current Account", "Investment Grade", 50000, 405014.91, 405014.91)], false);
    expect(words).toContain("|Holds now|Amount|Would hold|");
    expect(words).toContain("|405,014.91|USD 50,000.00|355,014.91|");
    expect(words).toContain("allowed");
  });
});
