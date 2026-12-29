import { describe, expect, it } from "vitest";
import { choiceBefore } from "./override-choice";

describe("what a choice held before it was ticked, for Override what was saved? (29 Dec 2026)", () => {
  it("is what was noted as the key went down, not what the click finds", () => {
    const before = choiceBefore();
    before.note("group:gender", false);
    expect(before.take("group:gender")).toBe(false);
    before.note("group:gender", true);
    expect(before.take("group:gender")).toBe(true);
  });

  it("is used once, so a later click is read afresh", () => {
    const before = choiceBefore();
    before.note("group:gender", false);
    before.take("group:gender");
    expect(before.take("group:gender")).toBeUndefined();
  });

  it("is not another choice's", () => {
    const before = choiceBefore();
    before.note("group:gender", false);
    expect(before.take("group:married")).toBeUndefined();
    expect(before.take("group:gender")).toBeUndefined();
  });
});
