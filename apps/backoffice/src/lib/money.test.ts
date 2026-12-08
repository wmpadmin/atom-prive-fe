import { describe, expect, it } from "vitest";
import { fullMoney, fullNumber, priceText, shortMoney, shortNumber, tick } from "./money";

describe("a market value", () => {
  it("is written in full to three decimals, never as K or M", () => {
    expect(fullMoney(1480730.022, "USD")).toBe("$1,480,730.022");
    expect(fullMoney(881530, "USD")).toBe("$881,530.000");
    expect(fullMoney(-154980.5, "USD")).toBe("-$154,980.500");
    expect(fullNumber(45667.609)).toBe("45,667.609");
  });
});

describe("a price", () => {
  it("keeps every decimal its source gives, and never fewer than three", () => {
    expect(priceText(744.5666)).toBe("744.5666");
    expect(priceText(228.52, "USD")).toBe("USD 228.520");
    expect(priceText(101.42)).toBe("101.420");
    expect(priceText(20.935, "EUR")).toBe("EUR 20.935");
  });
});

describe("a chart's axis tick", () => {
  it("is the one place a figure is shortened", () => {
    expect(tick("$1,480,730.022")).toBe("$1.5M");
    expect(tick("-$154,980.500")).toBe("-$155K");
    expect(tick("12.5%")).toBe("12.5%");
  });
});

describe("a ring's centre total", () => {
  it("is short, one decimal", () => {
    expect(shortMoney(126355568.239, "USD")).toBe("$126.4M");
    expect(shortNumber(12555000)).toBe("12.6M");
  });
});
