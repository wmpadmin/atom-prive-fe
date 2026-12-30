import { describe, expect, it } from "vitest";
import { nextStepTab, previousStepTab } from "./next-tab";

const tab = (id: string) => ({ id });
// The RM's tabs on an individual, in the order the page shows them.
const desk = ["details", "world-check", "onboard-details", "holders", "documents", "wealth", "pricing", "call-notes",
  "forms", "agreement"].map(tab);

describe("nextStepTab", () => {
  it("goes from Details to Onboard details, passing World-Check", () => {
    expect(nextStepTab(desk, "details")?.id).toBe("onboard-details");
    expect(nextStepTab(desk, "world-check")?.id).toBe("onboard-details");
  });

  it("passes Call notes on the way to Forms, then the agreement", () => {
    expect(nextStepTab(desk, "pricing")?.id).toBe("forms");
    expect(nextStepTab(desk, "call-notes")?.id).toBe("forms");
    expect(nextStepTab(desk, "forms")?.id).toBe("agreement");
  });

  it("has nothing after the last step", () => {
    expect(nextStepTab(desk, "agreement")).toBeUndefined();
  });

  it("passes the Rating after the agreement, back and forward", () => {
    const rated = [...desk, tab("rating")];
    expect(nextStepTab(rated, "agreement")).toBeUndefined();
    expect(previousStepTab(rated, "rating")?.id).toBe("agreement");
    expect(nextStepTab([...rated, tab("accounts")], "agreement")?.id).toBe("accounts");
  });

  it("ends a trust's on Accounts and Portal access, after its agreement", () => {
    const trust = [...desk, tab("accounts"), tab("portal-access")];
    expect(nextStepTab(trust, "agreement")?.id).toBe("accounts");
    expect(nextStepTab(trust, "accounts")?.id).toBe("portal-access");
    expect(nextStepTab(trust, "portal-access")).toBeUndefined();
    expect(previousStepTab(trust, "accounts")?.id).toBe("agreement");
  });

  it("skips what the desk can't see", () => {
    const compliance = ["details", "world-check", "holders", "call-notes"].map(tab);
    expect(nextStepTab(compliance, "details")?.id).toBe("holders");
    expect(nextStepTab(compliance, "holders")).toBeUndefined();
  });
});

describe("previousStepTab", () => {
  it("goes back one step, passing tabs that are not steps", () => {
    expect(previousStepTab(desk, "pricing")?.id).toBe("wealth");
    expect(previousStepTab(desk, "forms")?.id).toBe("pricing");
    expect(previousStepTab(desk, "onboard-details")?.id).toBe("details");
    expect(previousStepTab(desk, "world-check")?.id).toBe("details");
  });

  it("has nothing before Details", () => {
    expect(previousStepTab(desk, "details")).toBeUndefined();
  });
});
