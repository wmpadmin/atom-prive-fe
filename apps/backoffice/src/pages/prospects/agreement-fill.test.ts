import { describe, expect, it } from "vitest";
import { newApplication } from "../onboarding/application";
import { AGREEMENT_COPIES } from "./agreement-copies";
import { fillFromAgreement } from "./agreement-copy";
import { fillFromOnboarding } from "./agreement-fill";
import { blankName, sentenceNames } from "./agreement-form-read";
import { copyIntoOnboarding } from "./agreement-to-onboarding";

describe("naming the boxes of a sentence (13 Dec 2026)", () => {
  it("names the first page's boxes", () => {
    const around = (count: number) => Array.from({ length: count }, () => ({ before: "", after: "" }));
    expect(sentenceNames("Dated this ① Day of ② 2026", around(2))).toEqual(["Day", "Month"]);
    expect(sentenceNames("A. ① , a ② incorporated under the laws of the ③ , whose registered office is at ④ , ⑤ (the “Client”); and", around(5)))
      .toEqual(["Client's name", "Client type", "Country (laws of)", "Address", "City and country"]);
    expect(sentenceNames("A. The Client is incorporated as a ① under the laws of ② .", around(2))).toEqual(["Client type", "Country (laws of)"]);
  });

  it("names a fee's boxes by the words around them", () => {
    expect(blankName("payable to the Investment Advisor on a", "(“Billing Cycle”) as may be")).toBe("Billing Cycle");
    expect(blankName("A fixed Advisory Fee of US$", "(United States Dollars")).toBe("Amount in US$");
    expect(blankName("(United States Dollars", ") per annum.")).toBe("Amount in words");
    expect(blankName("An Advisory Fee based on", "% (")).toBe("Percent");
    expect(blankName("% (", "percentage) per annum")).toBe("Percent in words");
    expect(blankName("something", "else")).toBe("");
  });
});

describe("filling the agreement from Onboard details (13 Dec 2026)", () => {
  it("fills an individual's empty boxes and leaves typed ones alone", () => {
    const application = newApplication();
    const holder = application.holders[0]!;
    holder.fullName = "Raj K Mehta";
    holder.nationality = "IN";
    holder.email = "raj@example.com";
    holder.phone = "+971500000001";
    holder.dateOfBirth = "1980-03-12";
    holder.residentialAddress = { ...holder.residentialAddress, line1: "Villa 12", line2: "Palm Jumeirah", city: "Dubai", country: "AE" };
    const fill = fillFromOnboarding(application, { t2: "", t5: "Typed by the RM", t10: "  " }, false);
    expect(fill.t2).toBe("Raj K Mehta");
    expect(fill.t4).toBe("India");
    expect(fill.t8).toBe("India");
    expect(fill.t5).toBeUndefined();
    expect(fill.t6).toBe("Dubai, United Arab Emirates");
    expect(fill.t9).toBe("Villa 12, Palm Jumeirah, Dubai, United Arab Emirates");
    expect(fill.t10).toBe("+971500000001");
    // The cover page's email stays the agreement's own for an individual (it never changes their sign-in email).
    expect(fill.t12).toBeUndefined();
    // The date of birth as the file asks for it (DD-MMM-YYYY).
    expect(fill.t132).toBe("12-Mar-1980");
    // The date from today (13 Dec 2026); nothing for the type of company.
    expect(fill.t0).toBeDefined();
    expect(fill.t3).toBeUndefined();
  });

  it("fills an entity's boxes so that copying back gives the same details", () => {
    const application = newApplication();
    application.entity.legalName = "Agreement Ltd";
    application.entity.countryOfIncorporation = "AE";
    application.entity.company.form = "Corporate-Private";
    application.entity.company.activities = ["HOLDING"];
    application.entity.company.partOfGroup = false;
    const fill = fillFromOnboarding(application, {}, true);
    expect(fill.t2).toBe("Agreement Ltd");
    expect(fill.t3).toBe("Corporate-Private");
    expect(fill.t4).toBe("United Arab Emirates");
    expect(fill.c3).toBe(true);
    expect(fill.c0).toBeUndefined();
    expect(fill.c5).toBe(true);
    const back = copyIntoOnboarding(newApplication(), fill, AGREEMENT_COPIES.ENTITY);
    expect(back.application.entity.legalName).toBe("Agreement Ltd");
    expect(back.application.entity.countryOfIncorporation).toBe("AE");
    expect(back.application.entity.company.activities).toEqual(["HOLDING"]);
    expect(back.unread).toEqual([]);
  });

  it("names a trust's trustee on the first page, and leaves the trust's own name as it was when copied back", () => {
    const application = newApplication();
    application.entity.legalName = "Khan Family Trust";
    const named = "XYZ Trustees Ltd, as trustee of Khan Family Trust";
    const fill = fillFromOnboarding(application, {}, true, new Date(), 0, named);
    expect(fill.t2).toBe(named);
    // The registered name in Schedule 2 stays the trust's.
    expect(fill.t14).toBe("Khan Family Trust");
    expect(fillFromAgreement(application, { t2: named }, true, 0, true).application.entity.legalName).toBe("Khan Family Trust");
    // Any other entity's first page is its own name, copied back as before.
    expect(fillFromAgreement(application, { t2: "Agreement Ltd" }, true).application.entity.legalName).toBe("Agreement Ltd");
    // A box holding something is left alone.
    expect(fillFromOnboarding(application, { t2: "Typed" }, true, new Date(), 0, named).t2).toBeUndefined();
  });

  it("dates it today while the date boxes are empty, and leaves a date chosen alone", () => {
    const application = newApplication();
    const fill = fillFromOnboarding(application, {}, false, new Date(2026, 11, 3));
    expect([fill.t0, fill.t1]).toEqual(["3rd", "December"]);
    const chosen = fillFromOnboarding(application, { t0: "21st", t1: "November" }, false, new Date(2026, 11, 3));
    expect([chosen.t0, chosen.t1]).toEqual([undefined, undefined]);
  });

  it("ticks nothing on a question that already has a tick", () => {
    const application = newApplication();
    application.entity.company.partOfGroup = true;
    expect(fillFromOnboarding(application, { c5: true }, true).c4).toBeUndefined();
  });
});

describe("the date's dropdowns (13 Dec 2026)", () => {
  it("lists the Day as 1st to 31st and the Month by name", async () => {
    const { sentenceChoices } = await import("./agreement-form-read");
    const [days, months] = sentenceChoices("Dated this ① Day of ② 2026", 2);
    expect(days).toHaveLength(31);
    expect([days![0], days![1], days![2], days![10], days![11], days![12], days![20], days![21], days![22], days![30]])
      .toEqual(["1st", "2nd", "3rd", "11th", "12th", "13th", "21st", "22nd", "23rd", "31st"]);
    expect(months![11]).toBe("December");
    expect(sentenceChoices("A. The Client is incorporated as a ① under the laws of ② .", 2)).toEqual([null, null]);
  });
});

describe("the agreement's country boxes (13 Dec 2026)", () => {
  it("knows page 1's two and the schedules' country boxes", async () => {
    const { COUNTRY_BOXES } = await import("./agreement-fill");
    expect(COUNTRY_BOXES.has("t4")).toBe(true);
    expect(COUNTRY_BOXES.has("t8")).toBe(true);
    expect(COUNTRY_BOXES.has("t22")).toBe(true);
    expect(COUNTRY_BOXES.has("t2")).toBe(false);
    expect(COUNTRY_BOXES.has("t145")).toBe(true);
    // Country of business (t165) takes several countries since 15 Dec 2026, so it is no longer a one-country box.
    expect(COUNTRY_BOXES.has("t165")).toBe(false);
    expect(COUNTRY_BOXES.size).toBe(34);
  });
});

describe("several countries of business (15 Dec 2026)", () => {
  it("writes them in one box, in the order picked, and reads them back", async () => {
    const { COUNTRIES_BOXES } = await import("./agreement-fill");
    const { asCountries } = await import("./agreement-to-onboarding");
    const { copiesFor } = await import("./agreement-copies");
    expect([...COUNTRIES_BOXES]).toEqual(["t165"]);

    const application = newApplication();
    const holder = application.holders[0]!;
    holder.details.employmentStatus = "EMPLOYED";
    holder.employer = { ...holder.employer, country: "AE", otherCountries: ["IN", "GB"] };
    expect(fillFromOnboarding(application, {}, false).t165).toBe("United Arab Emirates, India, United Kingdom");

    expect(asCountries("United Arab Emirates, India; uk")).toEqual(["AE", "IN", "GB"]);
    expect(asCountries("India, Narnia")).toBeNull();
    const { application: copied, unread } = copyIntoOnboarding(newApplication(), { t165: "Singapore, India" }, AGREEMENT_COPIES.INDIVIDUAL);
    expect(unread).toEqual([]);
    expect(copied.holders[0]!.employer).toMatchObject({ country: "SG", otherCountries: ["IN"] });

    // A joint holder's agreement points both halves at their own place on the onboarding details.
    expect(copiesFor(false, 2).find((copy) => copy.key === "t165")).toMatchObject({
      to: "holders[2].employer.country", more: "holders[2].employer.otherCountries",
    });
  });
});

describe("the agreement's must-fill boxes (13 Dec 2026)", () => {
  it("marks what Onboard details insists on, page 1's date, name, address and country, and its questions", async () => {
    const { mustBoxes } = await import("./agreement-fill");
    const must = mustBoxes(newApplication(), false);
    for (const key of ["t0", "t1", "t2", "t4", "t5", "t6", "t8"]) expect(must.has(key)).toBe(true);
    // Date of birth is a must on Onboard details; the client type and the fax are not.
    expect(must.has("t132")).toBe(true);
    expect(must.has("t3")).toBe(false);
    expect(must.has("t11")).toBe(false);
    // A question is marked when Onboard details insists on its answer (13 Dec 2026): all its tick boxes.
    const marital = AGREEMENT_COPIES.INDIVIDUAL.filter((copy) => copy.to === "holders[0].details.maritalStatus");
    expect(marital.length).toBe(4);
    expect(marital.every((copy) => must.has(copy.key))).toBe(true);
  });

  it("marks the company's own must-fill boxes and its first beneficial owner, as Onboard details asks for one", async () => {
    const { mustBoxes } = await import("./agreement-fill");
    const application = newApplication();
    application.clientType = "ENTITY";
    const must = mustBoxes(application, true);
    application.beneficialOwners = [];
    const owner = AGREEMENT_COPIES.ENTITY.filter((copy) => copy.to.startsWith("beneficialOwners[0]")).map((copy) => copy.key);
    expect(owner.length).toBeGreaterThan(0);
    expect(mustBoxes(application, true).has("t129")).toBe(true);
    expect(mustBoxes(application, true).has("t11")).toBe(false);
    // Schedule 2(A)'s questions on a company; an individual is asked none of 2(A).
    const group = AGREEMENT_COPIES.ENTITY.filter((copy) => copy.word.includes("Is the Company part of a Group?"));
    expect(group.length).toBe(2);
    expect(group.every((copy) => must.has(copy.key))).toBe(true);
    expect(AGREEMENT_COPIES.INDIVIDUAL.some((copy) => copy.word.startsWith("Schedule 2(A)"))).toBe(false);
    // The company's own registered name is a must.
    expect(must.has("t14")).toBe(true);
  });
});
