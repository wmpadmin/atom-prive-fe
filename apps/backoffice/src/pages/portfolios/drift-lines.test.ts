import type { ClientDrift, DriftLine } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { allowedText, barTop, heldText, mustDo, roomShare, shortMoney, targetText } from "./drift-lines";

const line = (more: Partial<DriftLine> = {}) => ({ assetClass: "EQUITIES", name: "Equities", value: 4_000, share: 40, targetValue: 4_000, targetShare: 40,
  lowestShare: 30, highestShare: 50, out: false, mustBuy: 0, mustSell: 0, roomToBuy: 1_000, roomToSell: 1_000, insideCount: 0, insideOut: 0, inside: [], ...more }) as DriftLine;

describe("how Drift & deviations writes its figures (29 Dec 2026)", () => {
  it("writes a class to one decimal, and to two where one would put it on the edge of its range", () => {
    expect(heldText(line({ share: 55.84 }))).toBe("55.8%");
    expect(heldText(line({ share: 1.65 }))).toBe("1.7%");
    expect(heldText(line({ share: 50.02 }))).toBe("50.02%");
    expect(heldText(line({ share: 29.98 }))).toBe("29.98%");
    expect(heldText(line({ share: 50 }))).toBe("50.0%");
  });

  it("writes a sub-asset to two, with its range as exact as it is", () => {
    const small = line({ share: 1.76, targetShare: 2, lowestShare: 1.8, highestShare: 2.25 });
    expect(heldText(small, true)).toBe("1.76%");
    expect(allowedText(small)).toBe("1.8–2.25%");
    expect(targetText(small)).toBe("2%");
  });

  it("keeps money short, and never says a thousand thousand", () => {
    expect([2_940_000, 999_700, 575_200, 99_960, 94_200, 640, 0].map(shortMoney)).toEqual(["2.94M", "1.00M", "575K", "100K", "94.2K", "640", "0"]);
  });

  it("asks a class out of its range to come back, and says how far it may go", () => {
    expect(mustDo(line({ out: true, mustSell: 500, roomToSell: 2_500 }))).toEqual({ action: "Sell", least: 500, most: 2_500 });
    expect(mustDo(line({ out: true, mustBuy: 500, roomToBuy: 2_500 }))).toEqual({ action: "Buy", least: 500, most: 2_500 });
    expect(mustDo(line())).toBeNull();
    expect(mustDo(line({ out: true }))).toBeNull();
  });

  it("adds and uses cash rather than buying and selling it", () => {
    expect(mustDo(line({ assetClass: "CASH", out: true, mustSell: 1 }))?.action).toBe("Use");
    expect(mustDo(line({ assetClass: "CASH", out: true, mustBuy: 1 }))?.action).toBe("Add");
  });

  it("reads room as a share of the whole portfolio", () => {
    const client = { underManagement: 10_000 } as ClientDrift;
    expect(roomShare(1_000, client)).toBe("10.0%");
    expect(roomShare(225, client, true)).toBe("2.25%");
  });

  it("ends a class's sub-asset bars just past the furthest of them", () => {
    expect(barTop([line({ highestShare: 7, share: 9 }), line({ highestShare: 8, share: 3 })])).toBeCloseTo(10.08);
  });
});
