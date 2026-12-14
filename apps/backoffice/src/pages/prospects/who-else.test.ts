import { describe, expect, it } from "vitest";
import { lineOf, namesIn } from "./who-else";

describe("namesIn", () => {
  it("reads a note's line of names, without blanks or repeats", () => {
    expect(namesIn("Charlotte Webb,  Mr Shah (their CA) , ,charlotte webb")).toEqual(["Charlotte Webb", "Mr Shah (their CA)"]);
    expect(namesIn(null)).toEqual([]);
  });

  it("writes them back as one line", () => {
    expect(lineOf(["Charlotte Webb", "Mr Shah (their CA)"])).toBe("Charlotte Webb, Mr Shah (their CA)");
  });
});
