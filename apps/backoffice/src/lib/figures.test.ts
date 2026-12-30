import { describe, expect, it } from "vitest";
import { addUp } from "./figures";

describe("addUp", () => {
  it("comes to exactly 100 for a split that is 100", () => {
    // The fixed income lines of a real model: the browser's own sum of them is 99.99999999999999.
    expect(47.73 + 36.66 + 9.83 + 5.78).not.toBe(100);
    expect(addUp([47.73, 36.66, 9.83, 5.78])).toBe(100);
    expect(addUp([83.14, 16.27, 0.35, 0.24])).toBe(100);
  });

  it("does so for splits in three, all the way from 0 to 100", () => {
    for (let one = 0; one <= 10000; one += 7) {
      const rest = 10000 - one;
      const part = Math.floor(rest / 3);
      expect(addUp([one / 100, part / 100, (rest - part) / 100])).toBe(100);
    }
  });

  it("still says so when a split is a hundredth short or over", () => {
    expect(addUp([47.73, 36.66, 9.83, 5.77])).toBe(99.99);
    expect(addUp([47.73, 36.66, 9.83, 5.79])).toBe(100.01);
    expect(addUp([33.333, 33.333, 33.333])).toBe(99.999);
  });

  it("is nothing where nothing is typed", () => {
    expect(addUp([])).toBe(0);
  });
});
