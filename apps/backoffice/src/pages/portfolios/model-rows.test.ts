import { describe, expect, it } from "vitest";
import { rowKeys, subAssetsOf } from "./model-rows";

const row = (assetClass: string, subClass: string | null, depth: number) => ({ assetClass, subClass, depth });

describe("a plan's rows", () => {
  it("each have a key of their own where a line is named after the one it sits in", () => {
    const keys = rowKeys([
      row("EQUITIES", null, 0),
      row("EQUITIES", "Other Equities", 1),
      row("EQUITIES", "Structured products (Participation)", 2),
      row("EQUITIES", "Other Equities", 2),
      row("EQUITIES", "Asian Equities", 1),
      row("EQUITIES", "Japanese Equities", 2),
      row("EQUITIES", "Asian Equities", 2),
      row("CASH", null, 0),
      row("CASH", "Current Account / Deposit", 1),
      row("CASH", "Current Account / Deposit", 2),
    ]);
    expect(new Set(keys).size).toBe(10);
  });

  it("tell apart two lines of the same name inside two others, and in two classes", () => {
    const keys = rowKeys([
      row("EQUITIES", null, 0), row("EQUITIES", "One", 1), row("EQUITIES", "Same", 2), row("EQUITIES", "Two", 1), row("EQUITIES", "Same", 2),
      row("CASH", null, 0), row("CASH", "One", 1), row("CASH", "Same", 2),
    ]);
    expect(new Set(keys).size).toBe(8);
  });

  it("keep their key when a line is added above them", () => {
    const lines = [row("CASH", null, 0), row("CASH", "Deposit", 1), row("CASH", "Deposit", 2)];
    expect(rowKeys([lines[0]!, row("CASH", "New", 1), ...lines.slice(1)]).slice(2)).toEqual(rowKeys(lines).slice(1));
  });
});

describe("what a class is made of", () => {
  const sized = (assetClass: string, subClass: string | null, depth: number, target: number) => ({ ...row(assetClass, subClass, depth), target });
  const rows = [
    sized("CASH", null, 0, 37.76), sized("CASH", "Current Account / Deposit", 1, 37.76),
    sized("CASH", "Current Account", 2, 37.6543), sized("CASH", "Current Account / Deposit", 2, 0.1057),
    sized("TACTICAL", null, 0, 0.6), sized("TACTICAL", "Tactical Forex", 1, 0.5951), sized("TACTICAL", "Tactical Equity", 1, 0.0049),
    sized("TACTICAL", "Tactical Gold", 1, 0),
  ];

  it("is its sub-assets, each once, coming to the class", () => {
    const cash = subAssetsOf("CASH", rows);
    expect(cash.map((one) => one.subClass)).toEqual(["Current Account / Deposit"]);
    expect(cash[0]!.target).toBe(37.76);
  });

  it("leaves out one that asks for nothing, and every other class's", () => {
    expect(subAssetsOf("TACTICAL", rows).map((one) => one.subClass)).toEqual(["Tactical Forex", "Tactical Equity"]);
    expect(subAssetsOf("EQUITIES", rows)).toEqual([]);
  });
});
