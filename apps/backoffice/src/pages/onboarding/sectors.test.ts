import { describe, expect, it } from "vitest";
import { suggestMatches } from "../../components/suggest-match";
import { SECTORS } from "./sectors";

const names = SECTORS.map((one) => one.value);

describe("SECTORS", () => {
  it("offers each sector once, in alphabetical order", () => {
    expect(names).toHaveLength(27);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it("is listed whole until something is typed, then narrowed", () => {
    expect(suggestMatches(SECTORS, "", 50)).toHaveLength(27);
    expect(suggestMatches(SECTORS, "real", 50).map((one) => one.value)).toEqual(["Real estate"]);
    expect(suggestMatches(SECTORS, "Film production", 50)).toEqual([]);
  });
});
