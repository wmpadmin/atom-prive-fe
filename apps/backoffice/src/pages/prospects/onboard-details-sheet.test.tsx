import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { newApplication } from "../onboarding/application";
import { OnboardDetailsSheet } from "./onboard-details-sheet";

describe("the saved Onboard details page (14 Dec 2026, point 9: no Edit, a click on an answer)", () => {
  const application = () => {
    const one = newApplication();
    one.holders[0]!.fullName = "Roger Shah";
    return one;
  };

  it("makes every answer a button to change it where the details may be changed", () => {
    const html = renderToStaticMarkup(
      <OnboardDetailsSheet application={application()} parts={new Set(["holder-0"])} title="Client 1" onPick={() => undefined} />);
    expect(html).toContain('aria-label="Change Full name');
    expect(html).not.toContain(">Edit<");
  });

  it("draws no buttons for whoever only reads them", () => {
    const html = renderToStaticMarkup(<OnboardDetailsSheet application={application()} parts={new Set(["holder-0"])} title="Client 1" />);
    expect(html).toContain("Roger Shah");
    expect(html).not.toContain("<button");
  });
});
