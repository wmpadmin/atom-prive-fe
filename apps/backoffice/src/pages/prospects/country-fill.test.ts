import { describe, expect, it } from "vitest";
import { emptyHolder, newApplication } from "../onboarding/application";
import { fillProspectCountry } from "./country-fill";

describe("the prospect's Country in the onboard details (14 Dec 2026)", () => {
  const joint = () => {
    const application = newApplication();
    application.holders[0]!.fullName = "Roger";
    application.holders.push({ ...emptyHolder(), fullName: "Meera", relationshipToPrimary: "SPOUSE" });
    return application;
  };

  it("fills the main holder's country of birth and permanent address country, and no joint holder's", () => {
    const filled = fillProspectCountry(joint(), "IN");
    expect(filled.holders[0]!.countryOfBirth).toBe("IN");
    expect(filled.holders[0]!.residentialAddress.country).toBe("IN");
    expect(filled.holders[1]!.countryOfBirth).toBeNull();
    expect(filled.holders[1]!.residentialAddress.country).toBeNull();
  });

  it("keeps a country already chosen", () => {
    const application = joint();
    application.holders[0]!.countryOfBirth = "GB";
    const filled = fillProspectCountry(application, "IN");
    expect(filled.holders[0]!.countryOfBirth).toBe("GB");
    expect(filled.holders[0]!.residentialAddress.country).toBe("IN");
  });

  it("fills an entity's registered address country", () => {
    const application = { ...newApplication(), clientType: "ENTITY" as const };
    expect(fillProspectCountry(application, "AE").entity.registeredAddress.country).toBe("AE");
  });

  it("gives the same application back when there is no country or nothing empty", () => {
    const application = joint();
    expect(fillProspectCountry(application, null)).toBe(application);
    expect(fillProspectCountry(application, "  ")).toBe(application);
    const filled = fillProspectCountry(application, "IN");
    expect(fillProspectCountry(filled, "AE")).toBe(filled);
  });
});
