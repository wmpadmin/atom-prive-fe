import { describe, expect, it } from "vitest";
import { newApplication } from "../onboarding/application";
import { carry, certQuestions, fillFromOnboardDetails } from "./self-cert-question-list";

describe("the self-certification as questions (13 Dec 2026)", () => {
  it("asks a holder's Part 1 and Part 2, on their own index", () => {
    const application = newApplication();
    expect(certQuestions(application, "h1").map((one) => one.id)).toEqual(["holdercert-1-identification", "holdercert-1-tax"]);
    expect(certQuestions(application, "entity").map((one) => one.id).slice(0, 3)).toEqual(["sc-identification", "sc-tax", "sc-classification"]);
  });

  it("carries only what changed, so the agreement's boxes stay out of the onboarding details", () => {
    const typed = { surname: null, details: { title: null, placeOfBirth: null } };
    const shown = { surname: "Mehta", details: { title: null, placeOfBirth: "Pune" } };
    const changed = { ...shown, details: { ...shown.details, title: "Mr" } };
    expect(carry(typed, shown, changed)).toEqual({ surname: null, details: { title: "Mr", placeOfBirth: null } });
    expect(carry(typed, shown, shown)).toBe(typed);
  });

  it("fills empty boxes from Onboard details: names, title, first tax country", () => {
    const application = newApplication();
    const holder = application.holders[0]!;
    holder.fullName = "Roger Kumar Arora";
    holder.details.gender = "MALE";
    holder.residentialAddress.country = "AE";
    const filled = fillFromOnboardDetails(application).holders[0]!;
    expect([filled.forenames, filled.details.middleNames, filled.surname, filled.details.title]).toEqual(["Roger", "Kumar", "Arora", "Mr"]);
    expect(filled.details.taxResidences[0]?.country).toBe("AE");
    holder.details.fiscalResidence = "IN";
    expect(fillFromOnboardDetails(application).holders[0]!.details.taxResidences[0]?.country).toBe("IN");
  });

  it("never changes a box already answered", () => {
    const application = newApplication();
    const holder = application.holders[0]!;
    holder.fullName = "Roger";
    holder.surname = "Arora";
    holder.details.gender = "FEMALE";
    holder.details.title = "Dr";
    holder.residentialAddress.country = "AE";
    holder.details.taxResidences[1] = { country: null, tin: "123", reason: null };
    const filled = fillFromOnboardDetails(application).holders[0]!;
    expect([filled.forenames, filled.surname, filled.details.title]).toEqual([null, "Arora", "Dr"]);
    expect(filled.details.taxResidences[0]?.country).toBeNull();
    const one = newApplication();
    one.holders[0]!.fullName = "Roger";
    expect([fillFromOnboardDetails(one).holders[0]!.forenames, fillFromOnboardDetails(one).holders[0]!.surname]).toEqual(["Roger", null]);
    expect(fillFromOnboardDetails(newApplication())).toEqual(newApplication());
  });

  it("leaves a holder's form Compliance approved as it is (15 Dec 2026)", () => {
    const application = newApplication();
    application.holders[0]!.fullName = "Roger Arora";
    expect(fillFromOnboardDetails(application, new Set(["h0"]))).toBe(application);
    expect(fillFromOnboardDetails(application, new Set(["h1"])).holders[0]!.forenames).toBe("Roger");
  });
});
