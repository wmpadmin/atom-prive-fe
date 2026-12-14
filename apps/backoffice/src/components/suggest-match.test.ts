import { describe, expect, it } from "vitest";
import { suggestMatches } from "./suggest-match";

const towns = ["Achalpur", "Ahilyanagar", "Ambegaon Pune", "Pimpri", "Pune", "Pune Cantonment"].map((value) => ({ value }));

describe("suggestMatches", () => {
  it("lists everything when nothing is typed", () => {
    expect(suggestMatches(towns, "", 50)).toHaveLength(6);
    expect(suggestMatches(towns, "  ", 2).map((one) => one.value)).toEqual(["Achalpur", "Ahilyanagar"]);
  });

  it("lists a town typed in full first, not the whole list", () => {
    expect(suggestMatches(towns, "Pune", 50).map((one) => one.value)).toEqual(["Pune", "Pune Cantonment", "Ambegaon Pune"]);
    expect(suggestMatches(towns, "pune ", 50)[0].value).toBe("Pune");
  });

  it("matches part of a name and the detail beside it", () => {
    expect(suggestMatches(towns, "pim", 50).map((one) => one.value)).toEqual(["Pimpri"]);
    const codes = [{ value: "411001", detail: "Pune" }, { value: "410512", detail: "Pethi (Pune)" }];
    expect(suggestMatches(codes, "pethi", 50).map((one) => one.value)).toEqual(["410512"]);
  });
});
