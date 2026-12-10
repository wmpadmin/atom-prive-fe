import { describe, expect, it } from "vitest";
import { isIndianNumber } from "./mobile-numbers";

describe("an Indian phone number", () => {
  it("is one saved with +91, however it is spaced", () => {
    expect(isIndianNumber("+919876543210")).toBe(true);
    expect(isIndianNumber("+91 98765 43210")).toBe(true);
  });

  it("is not one from elsewhere, or none at all", () => {
    expect(isIndianNumber("+971501234567")).toBe(false);
    expect(isIndianNumber("+6591234567")).toBe(false);
    expect(isIndianNumber("")).toBe(false);
    expect(isIndianNumber(null)).toBe(false);
  });
});
