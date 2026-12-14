import { describe, expect, it } from "vitest";
import { rings } from "./chime";

describe("rings", () => {
  const compliance = (count: number) => ({ desk: "REAL:COMPLIANCE", count });

  it("rings when the count on the same desk goes up, not when it stays or falls", () => {
    expect(rings(compliance(2), compliance(3), "REAL:COMPLIANCE")).toBe(true);
    expect(rings(compliance(3), compliance(3), "REAL:COMPLIANCE")).toBe(false);
    expect(rings(compliance(3), compliance(1), "REAL:COMPLIANCE")).toBe(false);
  });

  it("rings on a switch into a desk or workspace with anything unread", () => {
    expect(rings(null, compliance(1), "REAL:OPERATIONS")).toBe(true);
    expect(rings(null, compliance(4), "DEMO:COMPLIANCE")).toBe(true);
    expect(rings(null, compliance(0), "REAL:OPERATIONS")).toBe(false);
  });

  it("stays quiet when the page opens, and when the same desk is read afresh", () => {
    expect(rings(null, compliance(5), null)).toBe(false);
    expect(rings(null, compliance(5), "REAL:COMPLIANCE")).toBe(false);
  });
});
