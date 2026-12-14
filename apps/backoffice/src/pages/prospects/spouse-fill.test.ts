import { describe, expect, it } from "vitest";
import { emptyHolder, newApplication } from "../onboarding/application";
import { fillSpouses } from "./spouse-fill";

describe("a spouse who is a joint holder (13 Dec 2026)", () => {
  const couple = () => {
    const application = newApplication();
    application.holders[0]!.fullName = "Roger Shah";
    application.holders.push({ ...emptyHolder(), fullName: "Meera Shah", relationshipToPrimary: "SPOUSE" });
    return application;
  };

  it("names each one as the other's spouse and marks both married", () => {
    const filled = fillSpouses(couple());
    expect(filled.holders[0]!.details).toMatchObject({ maritalStatus: "MARRIED", spouseName: "Meera Shah" });
    expect(filled.holders[1]!.details).toMatchObject({ maritalStatus: "MARRIED", spouseName: "Roger Shah" });
  });

  it("keeps what was typed or chosen", () => {
    const application = couple();
    application.holders[0]!.details.spouseName = "Meera R Shah";
    application.holders[1]!.details.maritalStatus = "SINGLE";
    const filled = fillSpouses(application);
    expect(filled.holders[0]!.details.spouseName).toBe("Meera R Shah");
    expect(filled.holders[1]!.details).toMatchObject({ maritalStatus: "SINGLE", spouseName: null });
  });

  it("gives the same application back when nobody is a spouse or all is filled", () => {
    const application = couple();
    application.holders[1]!.relationshipToPrimary = "SIBLING";
    expect(fillSpouses(application)).toBe(application);
    const once = fillSpouses(couple());
    expect(fillSpouses(once)).toBe(once);
  });
});
