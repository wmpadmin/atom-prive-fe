import type { ClientHoldings } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { classToPickFrom, destinations, keyOf, legsFrom, sources, takesTooMuch } from "./proposal-leg-values";

const line = (subClass: string | null, subSubClass: string | null, amounts: number[], inside: unknown[] = []) => ({
  subClass, subSubClass, valueAmount: amounts.reduce((sum, one) => sum + one, 0),
  positions: amounts.map((valueAmount) => ({ valueAmount })), inside,
});

const holdings = {
  classes: [
    { assetClass: "EQUITIES", assetClassName: "Equities", valueAmount: 900,
      subClasses: [line("US Equities", null, [100.1, 200.2], [line("US Equities", "Large cap", [599.7])]), line("Asian Equities", null, [])] },
    { assetClass: "CASH", assetClassName: "Cash", valueAmount: 405014.91, subClasses: [line(null, null, [405014.91])] },
    { assetClass: "FIXED_INCOME", assetClassName: "Fixed income", valueAmount: 0, subClasses: [] },
  ],
  modelSubClasses: { FIXED_INCOME: [{ name: "Investment Grade" }], EQUITIES: [{ name: "US Equities" }] },
} as unknown as ClientHoldings;

const at = (assetClass: string, subClass: string | null, subSubClass: string | null = null) => keyOf({ assetClass, subClass, subSubClass });

describe("the lines a proposal can take money out of (22 Dec 2026)", () => {
  it("offers each line at what sits in it, never a class at its total, nor an empty line", () => {
    expect(sources(holdings)).toEqual([
      { key: at("EQUITIES", "US Equities"), said: "US Equities", held: 300.3 },
      { key: at("EQUITIES", "US Equities", "Large cap"), said: "US Equities · Large cap", held: 599.7 },
      { key: at("CASH", null), said: "Cash, not grouped", held: 405014.91 },
    ]);
    expect(sources(undefined)).toEqual([]);
  });

  it("puts money only on a line: one held, one the model names, or what a class holds outside any", () => {
    expect(destinations(holdings).map((one) => [one.key, one.said])).toEqual([
      [at("EQUITIES", "US Equities"), "US Equities"],
      [at("EQUITIES", "US Equities", "Large cap"), "US Equities · Large cap"],
      [at("EQUITIES", "Asian Equities"), "Asian Equities"],
      [at("CASH", null), "Cash, not grouped"],
      [at("FIXED_INCOME", "Investment Grade"), "Investment Grade"],
    ]);
  });

  it("names the class a saved move still has to be given a line in", () => {
    const into = destinations(holdings);
    expect(classToPickFrom(at("FIXED_INCOME", null), into, holdings)).toBe("Fixed income");
    expect(classToPickFrom(at("CASH", null), into, holdings)).toBeNull();
    expect(classToPickFrom(at("EQUITIES", "US Equities"), into, holdings)).toBeNull();
    expect(classToPickFrom("", into, holdings)).toBeNull();
  });

  it("sends what the line held as it was read", () => {
    const leg = { from: at("EQUITIES", "US Equities"), to: at("CASH", null), amount: "300" };
    expect(legsFrom([leg], sources(holdings))[0]).toMatchObject({ amount: 300, heldWhenRaised: 300.3 });
  });

  it("says when the moves together take more than the line holds, and not when they take all of it", () => {
    const cash = sources(holdings)[2];
    const out = (amount: string) => ({ from: cash.key, to: at("EQUITIES", "US Equities"), amount });
    expect(takesTooMuch([out("900000")], cash)).toBe(true);
    expect(takesTooMuch([out("405014.91")], cash)).toBe(false);
    expect(takesTooMuch([out("405014"), out("0.91")], cash)).toBe(false);
    expect(takesTooMuch([out("405014"), out("0.911")], cash)).toBe(true);
    expect(takesTooMuch([out(""), { ...out("900000"), from: at("EQUITIES", "US Equities") }], cash)).toBe(false);
  });
});
