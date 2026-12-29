import type { ModelRow, RebalanceLine, ReviewAfterClass, ReviewPlan, ReviewTradeLine } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { emailText, emptyRecommendations, madeWorse, modelNote, namesOf, percentText, rangeOf, rebalancePlanQuery, rangeText, shareText, tradesOf, unitsText, withChecks, type Outside } from "./rebalance-lines";

const model = (name: string, equities: number, fixedIncome: number, more: Partial<ModelRow> = {}) =>
  ({ id: name, name, status: "LIVE", targets: { EQUITIES: equities, FIXED_INCOME: fixedIncome }, bands: {}, breachAt: 10, ...more }) as ModelRow;

const MODELS = [model("Conservative", 15, 60), model("Moderate", 40, 40), model("Aggressive", 70, 10)];
const MODERATE = { id: "Moderate", name: "Moderate" };

const equities = (now: number): Outside[] => [{ key: "EQUITIES", name: "Equities", before: null, now, range: rangeOf(40, 10) }];
const shares = (equity: number, fixedIncome: number) => [{ key: "EQUITIES", name: "Equities", share: equity }, { key: "FIXED_INCOME", name: "Fixed income", share: fixedIncome }];

const line = (side: string, name: string, subAsset: string | null, unit = "UNITS", currency = "USD") =>
  ({ side, subAsset, security: { name, isin: null, bank: "Test Bank", account: null, structured: false, unit, currency } }) as RebalanceLine;

const after = (key: string, actual: number, then: number, status: string, target = 40): ReviewAfterClass =>
  ({ key, name: key, actual, target, band: 10, deviationPoints: null, change: then - actual, after: then, status });

const plan = (allocation: ReviewAfterClass[], trades: Partial<ReviewTradeLine>[] = []) => ({ after: { allocation }, trades: { lines: trades } }) as unknown as ReviewPlan;

describe("the range a model allows", () => {
  it("is its target and as far either side as its band, within nought and a hundred", () => {
    expect(rangeText(rangeOf(40, 10))).toBe("30–50%");
    expect(rangeText(rangeOf(2, 10))).toBe("0–12%");
    expect(rangeText(rangeOf(95, 7.5))).toBe("87.5–100%");
  });
});

describe("a figure as the screen writes it", () => {
  it("says a share to one decimal and never a minus nought", () => {
    expect(percentText(60)).toBe("60.0%");
    expect(percentText(-0.01)).toBe("0.0%");
  });

  it("says a share just outside its range with the decimals that show it outside", () => {
    expect(shareText(59.98, rangeOf(70, 10))).toBe("59.98%");
    expect(shareText(80.004, rangeOf(70, 10))).toBe("80.004%");
    expect(shareText(55.83, rangeOf(70, 10))).toBe("55.8%");
    expect(shareText(60.02, rangeOf(70, 10))).toBe("60.0%");
  });

  it("says units, and a bond by its face value in its own currency", () => {
    expect(unitsText(360, { unit: "SHARES", currency: "USD" })).toBe("360 units");
    expect(unitsText(1, { unit: "UNITS", currency: "USD" })).toBe("1 unit");
    expect(unitsText(200000, { unit: "FACE_VALUE", currency: "EUR" })).toBe("EUR 200,000 face value");
  });
});

describe("a line's names", () => {
  it("say the security under its sub-asset, and once where the two are the same or it has no sub-asset", () => {
    expect(namesOf(line("BUY", "Sample ETF", "Asian Equities"))).toEqual(["Asian Equities", "Sample ETF"]);
    expect(namesOf(line("BUY", "Asian Equities", "Asian Equities"))).toEqual(["Asian Equities", null]);
    expect(namesOf(line("BUY", "Sample bond", null))).toEqual(["Sample bond", null]);
  });
});

describe("what a list makes worse", () => {
  it("is a class left outside its range and further from its target than it was", () => {
    expect(madeWorse(plan([after("EQUITIES", 48, 55, "DEVIATION"), after("FIXED_INCOME", 40, 45, "WITHIN")]), null))
      .toEqual([{ key: "EQUITIES", name: "EQUITIES", before: 48, now: 55, range: { from: 30, to: 50 } }]);
  });

  it("is not a class brought closer, though it is still outside", () => {
    expect(madeWorse(plan([after("EQUITIES", 60, 55, "DEVIATION")]), null)).toEqual([]);
  });

  it("is read against what the list had already done when one more line is added to it", () => {
    const already = plan([after("EQUITIES", 48, 58, "DEVIATION")]);
    expect(madeWorse(plan([after("EQUITIES", 48, 58, "DEVIATION")]), already)).toEqual([]);
    expect(madeWorse(plan([after("EQUITIES", 48, 61, "DEVIATION")]), already)[0]).toMatchObject({ before: 58, now: 61 });
  });
});

describe("the model an equity share fits", () => {
  it("names the other model that allows it, and what in the portfolio does not fit there", () => {
    expect(modelNote(equities(60), shares(60, 30), MODERATE, MODELS))
      .toEqual({ said: "60.0% equities fits Aggressive", more: "(60–80%). Fixed income 30.0% does not (0–20%). The model stays Moderate." });
  });

  it("says when it is past this model and short of the next", () => {
    expect(modelNote(equities(55), shares(55, 30), MODERATE, MODELS)).toEqual({ said: "Outside Moderate, not yet Aggressive", more: "(60–80%). The model stays Moderate." });
    expect(modelNote(equities(28), shares(28, 50), MODERATE, MODELS)).toEqual({ said: "Outside Moderate, not yet Conservative", more: "(5–25%). The model stays Moderate." });
  });

  it("does not call a share a hair short of the next model a fit", () => {
    expect(modelNote(equities(59.98), shares(59.98, 30), MODERATE, MODELS)?.said).toBe("Outside Moderate, not yet Aggressive");
  });

  it("says when no model holds as much, and never offers a draft", () => {
    expect(modelNote(equities(95), shares(95, 5), MODERATE, [...MODELS, model("All equities", 100, 0, { status: "DRAFT" })])?.said).toBe("No model holds this much.");
  });

  it("goes by a class's own band where the model sets one", () => {
    const wide = model("Aggressive", 70, 10, { bands: { EQUITIES: { basis: null, breachAt: 15 } } });
    expect(modelNote(equities(55), shares(55, 10), MODERATE, [MODELS[1], wide])?.said).toBe("55.0% equities fits Aggressive");
  });

  it("says nothing where equities are inside the model", () => {
    expect(modelNote([{ ...equities(60)[0], key: "CASH" }], shares(40, 30), MODERATE, MODELS)).toBeNull();
  });
});

describe("the email", () => {
  const lines = [
    { line: line("BUY", "Sample S&P 500 ETF", "US Equities - S&P 500"), units: 360, reason: "Agreed with the client" },
    { line: line("SELL", "Sample Asia ETF", "Asian Equities"), units: 1, reason: "" },
    { line: line("SELL", "Sample bond", null, "FACE_VALUE"), units: 1000, reason: "" },
  ];
  const checked = withChecks(lines, plan([], [
    { side: "BUY", name: "Sample S&P 500 ETF", value: 180000, status: "PASSED", findings: [] },
    { side: "SELL", name: "Sample Asia ETF", value: 40.4, status: "NOT_CHECKED", findings: [{ rule: "Issuer", status: "NOT_CHECKED", text: "No issuer on file" }] },
    { side: "SELL", name: "Sample bond", value: 990, status: "BLOCKED", findings: [{ rule: "Minimum", status: "BLOCKED", text: "Below the minimum" }] },
  ]));
  const { email } = emptyRecommendations("Sample client", "Sample manager");
  const outside: Outside[] = [{ key: "EQUITIES", name: "Equities", before: 48, now: 55, range: rangeOf(40, 10) }];
  const text = (part: Partial<typeof email>) => emailText({ client: "Sample client", currency: "USD", model: "Moderate", lines: checked, outside, email: { ...email, ...part }, from: "Sample writer" });

  it("tells the client what to sell and buy, in units, with nothing of the checks; a line with an alert only where it is not left out", () => {
    expect(text({})).toContain("- USD 1,000 face value of Sample bond, about USD 990");
    expect(text({})).not.toContain("Below the minimum");
    expect(text({ withoutAlerts: true })).toBe([
      "Dear Sample client,",
      "Sell\n- 1 unit of Sample Asia ETF (Asian Equities), about USD 40",
      "Buy\n- 360 units of Sample S&P 500 ETF (US Equities - S&P 500), about USD 180,000\n  Agreed with the client",
      "Regards,\nSample writer",
    ].join("\n\n"));
  });

  it("tells the RM or the committee the checks and what ends outside the model", () => {
    const internal = text({ audience: "INTERNAL" });
    expect(internal).toContain("Dear Sample manager,");
    expect(internal).toContain("- USD 1,000 face value of Sample bond, about USD 990\n  Below the minimum");
    expect(internal).toContain("  Not checked: No issuer on file");
    expect(internal).toContain("Outside the model after these trades\n- Equities 55.0%, Moderate allows 30–50%");
  });

  it("asks the check for alerts only, so nothing stops a line", () => {
    expect(String(rebalancePlanQuery("1", lines).queryKey[0])).toContain("/client-workspace/1/review/check?alertsOnly=true");
  });

  it("sends the check each line's units, and never the reason", () => {
    expect(tradesOf(lines)[0]).toEqual({ side: "BUY", structured: false, isin: null, name: "Sample S&P 500 ETF", bank: "Test Bank", account: null, quantity: 360, amount: null, rationale: null });
  });
});
