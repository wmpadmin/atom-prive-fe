import { describe, expect, it } from "vitest";
import { nothingLogged, whereItStands } from "./rule-log";

describe("what an IPS rule's panel says with nothing logged against it (22 Dec 2026)", () => {
  it("says the rule is past its limit now, over a ceiling or below a floor", () => {
    expect(nothingLogged({ bound: "MAX", status: "DEVIATION" })).toBe("Over its limit now. Nothing logged in the last 12 months.");
    expect(nothingLogged({ bound: "MAX", status: "WARNING" })).toBe("Over its limit now. Nothing logged in the last 12 months.");
    expect(nothingLogged({ bound: "MIN", status: "DEVIATION" })).toBe("Below its limit now. Nothing logged in the last 12 months.");
  });

  it("never claims that a rule held", () => {
    for (const status of ["COMPLIANT", "NEAR_LIMIT", "NOT_MEASURED"]) {
      expect(nothingLogged({ bound: "MAX", status })).toBe("Nothing logged in the last 12 months.");
    }
    expect(nothingLogged(undefined)).toBe("Nothing logged in the last 12 months.");
  });
});

describe("where an asset class's band stands, opened from the log (22 Dec 2026)", () => {
  const cash = { name: "Cash & cash equivalents", assetClass: true, min: 10, max: 30, actual: 30.76, status: "DEVIATION" };
  const rule = "Allocation band · Cash & cash equivalents";

  it("says whether the class is outside or within its band now", () => {
    expect(whereItStands(rule, [cash])).toBe("Outside its band now: 30.76% against 10% – 30%.");
    expect(whereItStands(rule, [{ ...cash, actual: 29.5, status: "NEAR_EDGE" }])).toBe("Within its band now: 29.5% against 10% – 30%.");
    expect(whereItStands(rule, [{ ...cash, actual: 20, status: "WITHIN" }])).toBe("Within its band now: 20% against 10% – 30%.");
  });

  it("grades nothing where nothing is held", () => {
    expect(whereItStands(rule, [{ ...cash, actual: 0, status: "NOTHING_HELD" }])).toBe("Nothing is held now.");
  });

  it("says a rule is no longer checked only when it is not", () => {
    const gone = "This rule is no longer checked; its history is below.";
    expect(whereItStands(rule, [])).toBe(gone);
    expect(whereItStands(rule, [{ ...cash, min: null, max: null, status: "NOT_SET" }])).toBe(gone);
    expect(whereItStands(rule, [{ ...cash, assetClass: false }])).toBe(gone);
    expect(whereItStands("An old rule", [cash])).toBe(gone);
  });
});
