import { describe, expect, it } from "vitest";
import { inSubAsset, subTarget } from "./sub-target";

const held = (assetClass: string, subClass: string | null, subSubClass: string | null = null) => ({ assetClass, subClass, subSubClass });
const japan = held("EQUITIES", "Asian Equities", "Japanese Equities");
const asia = held("EQUITIES", "Asian Equities", "Asian Equities");

describe("what a click on a sub-asset opens", () => {
  it("opens every holding of a sub-asset", () => {
    const target = subTarget({ name: "Asian Equities", parent: "EQUITIES", under: null });
    expect([japan, asia, held("EQUITIES", "Indian Equities")].map((one) => inSubAsset(target, one))).toEqual([true, true, false]);
  });

  it("opens only its own holdings for a line inside, even one named like its sub-asset", () => {
    const inner = subTarget({ name: "Japanese Equities", parent: "EQUITIES", under: "Asian Equities" });
    expect([japan, asia].map((one) => inSubAsset(inner, one))).toEqual([true, false]);
    const alike = subTarget({ name: "Asian Equities", parent: "EQUITIES", under: "Asian Equities" });
    expect([japan, asia].map((one) => inSubAsset(alike, one))).toEqual([false, true]);
  });

  it("keeps a sub-asset to the class of the row", () => {
    const shares = held("EQUITIES", "France");
    const bonds = held("FIXED_INCOME", "France");
    const under = (parent: string) => subTarget({ name: "France", parent, under: null });
    expect([shares, bonds].map((one) => inSubAsset(under("EQUITIES"), one))).toEqual([true, false]);
    expect([shares, bonds].map((one) => inSubAsset(under("FIXED_INCOME"), one))).toEqual([false, true]);
  });

  it("opens the holdings with no sub-asset from the row that stands for them", () => {
    const target = subTarget({ name: "No Country of Domicile in the Security master", parent: "CASH", under: null });
    expect([held("CASH", null), held("EQUITIES", null), held("CASH", "Current account")].map((one) => inSubAsset(target, one)))
      .toEqual([true, false, false]);
  });

  it("keeps a line inside to its own class", () => {
    const target = subTarget({ name: "Structured products", parent: "ALTERNATIVES", under: "Mixed" });
    expect(inSubAsset(target, held("ALTERNATIVES", "Mixed", "Structured products"))).toBe(true);
    expect(inSubAsset(target, held("EQUITIES", "Mixed", "Structured products"))).toBe(false);
  });
});
