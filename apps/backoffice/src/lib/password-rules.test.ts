import { isStrongPassword, passwordRules } from "@atomprive/ui";
import { describe, expect, it } from "vitest";

const missing = (password: string) => passwordRules.filter((rule) => !rule.isMet(password)).map((rule) => rule.label);

describe("the password rule (29 Dec 2026), the same as StrongPassword.java", () => {
  it("counts characters of any kind towards the 8, not letters alone", () => {
    expect(isStrongPassword("Ab1@2345")).toBe(true);
    expect(missing("Ab1@234")).toEqual(["At least 8 characters"]);
  });

  it("asks for one of each: a capital, a small letter, a number and a symbol", () => {
    expect(missing("abcdefg1!")).toEqual(["One capital letter (A–Z)"]);
    expect(missing("ABCDEFG1!")).toEqual(["One small letter (a–z)"]);
    expect(missing("Abcdefgh!")).toEqual(["One number (0–9)"]);
    expect(missing("Abcdefgh1")).toEqual(["One symbol, such as @ # ! $"]);
  });
});
