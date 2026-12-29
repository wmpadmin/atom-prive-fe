import { describe, expect, it } from "vitest";
import { plainWhenEmpty } from "./empty-ring";

const health = (onPlan: number, offPlan: number, noModel: number) => ({
  series: [{ type: "pie", radius: ["62%", "88%"], data: [
    { name: "On plan", value: onPlan }, { name: "Off plan", value: offPlan }, { name: "No model", value: noModel },
  ] }],
});

describe("a ring with nothing in it", () => {
  it("is one plain ring when every part is 0", () => {
    const [ring] = plainWhenEmpty(health(0, 0, 0), "#e3e9f1").series as Record<string, unknown>[];
    expect(ring).toMatchObject({ type: "pie", radius: ["62%", "88%"], data: [], showEmptyCircle: true, emptyCircleStyle: { color: "#e3e9f1" } });
  });

  it("keeps its parts as soon as one of them has something", () => {
    expect(plainWhenEmpty(health(0, 1, 0), "#e3e9f1")).toEqual(health(0, 1, 0));
  });

  it("leaves bars, lines and charts without a series alone", () => {
    const bars = { series: [{ type: "bar", data: [0, 0, 0] }] };
    expect(plainWhenEmpty(bars, "#e3e9f1")).toEqual(bars);
    expect(plainWhenEmpty({ tooltip: {} }, "#e3e9f1")).toEqual({ tooltip: {} });
  });

  it("keeps the total written in the middle of a ring", () => {
    const middle = { type: "pie", radius: ["0%", "0%"], data: [{ name: "", value: 1 }] };
    const both = plainWhenEmpty({ series: [...health(0, 0, 0).series, middle] }, "#e3e9f1").series as unknown[];
    expect(both[1]).toEqual(middle);
  });
});
