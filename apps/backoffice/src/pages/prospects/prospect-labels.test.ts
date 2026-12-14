import { describe, expect, it } from "vitest";
import { shownStatus } from "./prospect-labels";

// 11 Dec 2026, the user: "instead of new make it world check approved / rejected / pending".
describe("shownStatus", () => {
  it("shows New as the World-Check result", () => {
    expect(shownStatus("NEW", "PENDING").label).toBe("World-Check pending");
    expect(shownStatus("NEW", "CLEARED").label).toBe("World-Check approved");
    expect(shownStatus("LOST", "STOPPED").label).toBe("World-Check rejected");
  });

  it("counts a prospect added before World-Check began as approved", () => {
    expect(shownStatus("NEW", null).label).toBe("World-Check approved");
    expect(shownStatus("NEW").label).toBe("World-Check approved");
  });

  it("leaves every later step as it was", () => {
    expect(shownStatus("IN_DISCUSSION", "CLEARED").label).toBe("In Discussion");
    expect(shownStatus("QUALIFIED", null).label).toBe("Qualified");
    expect(shownStatus("LOST", null).label).toBe("Inactive");
    expect(shownStatus("DRAFT", null).label).toBe("Draft");
  });
});
