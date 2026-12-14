import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DecisionsPending } from "./kyc-news-marks";

describe("the warning sign at the top right of the KYC review queue (14 Dec 2026)", () => {
  it("says how many wait for the final decision and names whose when pointed at", () => {
    const shown = renderToStaticMarkup(<DecisionsPending names={["Janey", "Roger"]} onOpen={() => {}} />);
    expect(shown).toContain("2 ready for your final decision");
    expect(shown).toContain('title="Ready for your final decision: Janey, Roger"');
    expect(shown).toContain("#fcd34d");
  });

  it("shows nothing while no decision waits", () => {
    expect(renderToStaticMarkup(<DecisionsPending names={[]} onOpen={() => {}} />)).toBe("");
  });
});
