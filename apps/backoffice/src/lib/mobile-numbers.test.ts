import { describe, expect, it } from "vitest";
import { isIndianNumber, mobileNumberMessage } from "./mobile-numbers";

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

describe("a saved mobile number (14 Dec 2026)", () => {
  it("takes a valid mobile and any ten Indian digits", () => {
    expect(mobileNumberMessage("+61412345678")).toBeUndefined();
    expect(mobileNumberMessage("+919876543210")).toBeUndefined();
    expect(mobileNumberMessage("+914123456789")).toBeUndefined();
  });

  it("refuses a landline, such as an Australian one", () => {
    expect(mobileNumberMessage("+61867543324")).toBeDefined();
    expect(mobileNumberMessage("+91412345")).toBeDefined();
  });

  it("says a landline won't do, as a Singapore one has the right 8 digits (15 Dec 2026)", () => {
    expect(mobileNumberMessage("+6565743224")).toBe("Enter a valid +65 mobile number, not a landline: 8 digits, for example 8123 4567.");
    expect(mobileNumberMessage("+6581234567")).toBeUndefined();
  });

  it("doesn't speak of landlines for India, which takes any ten digits", () => {
    expect(mobileNumberMessage("+91412345")).toBe("Enter a valid +91 mobile number: 10 digits, for example 81234 56789.");
  });
});
