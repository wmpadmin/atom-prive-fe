import { describe, expect, it } from "vitest";
import { inCapitals } from "./capitals";

describe("stakeholder details typed in capitals (15 Dec 2026)", () => {
  it("takes a PAN or a passport number, and nothing else", () => {
    expect(inCapitals("PAN")).toBe(true);
    expect(inCapitals("pan")).toBe(true);
    expect(inCapitals("Passport number")).toBe(true);
    expect(inCapitals("Company name")).toBe(false);
    expect(inCapitals("Nationality")).toBe(false);
  });
});
