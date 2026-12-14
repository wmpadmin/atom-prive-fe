import { describe, expect, it } from "vitest";
import { readyMoment } from "./ready-moment";

describe("readyMoment", () => {
  it("opens when the last approval on the page leaves nothing to approve", () => {
    expect(readyMoment(false, true, false)).toBe(true);
  });

  it("opens on coming back from a paper's own screen with everything approved", () => {
    expect(readyMoment(undefined, true, true)).toBe(true);
  });

  it("stays shut on opening a page that was ready already", () => {
    expect(readyMoment(undefined, true, false)).toBe(false);
  });

  it("stays shut while it stays ready", () => {
    expect(readyMoment(true, true, true)).toBe(false);
  });

  it("stays shut while something is left to approve", () => {
    expect(readyMoment(undefined, false, true)).toBe(false);
    expect(readyMoment(false, false, false)).toBe(false);
    expect(readyMoment(true, false, false)).toBe(false);
  });
});
