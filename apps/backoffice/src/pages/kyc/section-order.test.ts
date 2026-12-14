import { describe, expect, it } from "vitest";
import { formsStanding, papersStanding, placesOf, wealthStanding } from "./section-order";

const paper = (uploadedAt: string, decidedAt: string | null) => ({ uploadedAt, decidedAt }) as never;
const table = (sentAt: string | null, decision: string | null = null, decidedAt: string | null = null) =>
  ({ sentAt, decision, decidedAt }) as never;
const form = (state: string, sentAt: string | null, decidedAt: string | null = null) => ({ state, sentAt, decidedAt }) as never;

describe("the parts of a holder's file on Compliance's screen", () => {
  it("puts the one sent last on top while both wait", () => {
    const places = placesOf({
      papers: papersStanding([paper("2026-12-12T08:00:00Z", null)], [paper("2026-12-12T08:00:00Z", null)]),
      wealth: wealthStanding(table("2026-12-12T09:00:00Z")),
      forms: formsStanding([]),
    });
    expect(places).toEqual({ wealth: 0, papers: 1, forms: 2 });
  });

  it("moves the papers below the wealth table once they are approved", () => {
    const approved = paper("2026-12-12T08:00:00Z", "2026-12-12T10:00:00Z");
    const places = placesOf({
      papers: papersStanding([approved], []),
      wealth: wealthStanding(table("2026-12-12T09:00:00Z")),
      forms: formsStanding([form("NOT_SENT", null)]),
    });
    expect(places).toEqual({ wealth: 0, papers: 1, forms: 2 });
  });

  it("keeps the latest decision first among the decided, and the usual order for what was never sent", () => {
    const places = placesOf({
      papers: papersStanding([paper("2026-12-12T08:00:00Z", "2026-12-12T10:00:00Z")], []),
      wealth: wealthStanding(table("2026-12-12T09:00:00Z", "APPROVED", "2026-12-12T11:00:00Z")),
      forms: formsStanding([form("WAITING", "2026-12-12T07:00:00Z")]),
    });
    expect(places).toEqual({ forms: 0, wealth: 1, papers: 2 });
    expect(placesOf({ papers: papersStanding([], []), wealth: wealthStanding(undefined), forms: formsStanding([]) }))
      .toEqual({ papers: 0, wealth: 1, forms: 2 });
  });
});
