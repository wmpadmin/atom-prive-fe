import type { WealthPeriod } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { incomeOf, savedTyped } from "./wealth-work-out-api";

const period: WealthPeriod = {
  id: "1", fromYear: 2010, toYear: 2020, years: 10, employmentDetails: null, country: null, turnover: 266756,
  expensePercent: 10, equity: 124, realEstate: 123, earnings: 2667560, expenses: 266756, savings: 2400804,
};

describe("business turnover / salary", () => {
  it("is the one figure the server sends", () => {
    expect(incomeOf(period)).toBe(266756);
    expect(savedTyped(period).turnover).toBe(266756);
  });

  it("adds in a salary an older server still sends apart", () => {
    const apart = { ...period, turnover: 234324, salary: 32432 };
    expect(incomeOf(apart)).toBe(266756);
    expect(savedTyped(apart)).toMatchObject({ turnover: 266756 });
    expect(savedTyped(apart)).not.toHaveProperty("salary");
  });
});
