import { ApiError } from "@atomprive/api-client";
import type { PartyRequest, PartyRow } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { checkStaged } from "./staged-shares";

const owner = (id: string, sharePercent: number | null, ownedThrough: string | null = null) =>
  ({ id, kind: "COMPANY", fullName: id, sharePercent, ownedThrough }) as PartyRow;

/** What the form says to an owner of this share, beside the ones already there. */
function saidTo(sharePercent: number, rows: PartyRow[], { id = "new", ownedThrough = null as string | null } = {}) {
  try {
    checkStaged({ kind: "COMPANY", fullName: "New", sharePercent, ownedThrough } as PartyRequest, id, rows);
    return null;
  } catch (caught) {
    return (caught as ApiError).problem?.errors?.sharePercent;
  }
}

describe("the share of a stakeholder added before the prospect is saved", () => {
  const rows = [owner("A", 0.01), owner("B", 70.68)];

  it("may be all that is left, whatever the browser makes of the decimals", () => {
    // The browser's own sum of these three is 100.00000000000001.
    expect(0.01 + 70.68 + 29.31).toBeGreaterThan(100);
    expect(saidTo(29.31, rows)).toBeNull();
    expect(saidTo(29.3, rows)).toBeNull();
  });

  it("is still refused a hundredth over, with what is left", () => {
    expect(saidTo(29.32, rows)).toBe("Only 29.31% of the entity is left to own.");
    expect(saidTo(0.01, [...rows, owner("C", 29.31)])).toBe("Only 0% of the entity is left to own.");
  });

  it("is added up apart for each trust or company it is held through, and never counts the one being changed", () => {
    const layered = [...rows, owner("C", 29.31), owner("D", 60, "A")];
    expect(saidTo(40, layered, { ownedThrough: "A" })).toBeNull();
    expect(saidTo(40.01, layered, { ownedThrough: "A" })).toBe("Only 40% of A is left to own.");
    expect(saidTo(29.31, layered, { id: "C" })).toBeNull();
  });
});
