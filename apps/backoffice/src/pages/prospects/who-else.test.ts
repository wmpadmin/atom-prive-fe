import { describe, expect, it } from "vitest";
import { addedBefore, lineOf, namesIn } from "./who-else";

describe("namesIn", () => {
  it("reads a note's line of names, without blanks or repeats", () => {
    expect(namesIn("Charlotte Webb,  Mr Shah (their CA) , ,charlotte webb")).toEqual(["Charlotte Webb", "Mr Shah (their CA)"]);
    expect(namesIn(null)).toEqual([]);
  });

  it("writes them back as one line", () => {
    expect(lineOf(["Charlotte Webb", "Mr Shah (their CA)"])).toBe("Charlotte Webb, Mr Shah (their CA)");
  });
});

describe("addedBefore", () => {
  const staff = ["Charlotte Webb", "Rahul Menon"];

  it("lists the names added on earlier notes that are not staff, the newest last", () => {
    const notes = [
      { attendees: "Priya (their daughter)", writtenAt: "2026-12-08T09:00:00Z" },
      { attendees: "charlotte webb, Mr Shah (their CA)", writtenAt: "2026-12-01T09:00:00Z" },
      { attendees: "Mr Shah (their CA), Rahul Menon", writtenAt: "2026-12-05T09:00:00Z" },
      { attendees: null, writtenAt: "2026-12-06T09:00:00Z" },
    ];
    expect(addedBefore(notes, staff)).toEqual(["Mr Shah (their CA)", "Priya (their daughter)"]);
  });

  it("is empty with no earlier names", () => {
    expect(addedBefore([], staff)).toEqual([]);
  });
});
