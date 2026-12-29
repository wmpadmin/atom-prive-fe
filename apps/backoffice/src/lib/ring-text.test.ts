import { describe, expect, it } from "vitest";
import { ringTextShare, ringTextSize } from "./ring-text";

describe("a ring's total (29 Dec 2026)", () => {
  it("is never larger than the card's own size, and follows the ring's width", () => {
    expect(ringTextSize("$126,355,256.117", 200, "1.25rem")).toBe("min(1.25rem, min(100cqw, 200px) * 0.0612)");
  });

  it("stays inside the ring, however long and whatever the ring's size", () => {
    for (const text of ["$0.000", "$126,355,256.117", "AED 126,355,256.117", "CHF 11,126,355,256.117"]) {
      // Its width as a share of the ring's, drawn at 0.57 of its size a character at most, against the hole's 62%.
      expect(ringTextShare(text) * 0.57 * text.length).toBeLessThan(0.62 * 0.92);
    }
  });
});
