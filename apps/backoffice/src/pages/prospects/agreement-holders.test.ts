import { describe, expect, it } from "vitest";
import { newApplication } from "../onboarding/application";
import { AGREEMENT_COPIES, copiesFor } from "./agreement-copies";
import { fillFromAgreements } from "./agreement-copy";
import { fillFromOnboarding, mustBoxes } from "./agreement-fill";
import { possessive, signingOf, type AgreementState, type HolderAgreement } from "./agreement-holders";

/** A joint account of two: Raj, the main holder, and Priya. */
function joint() {
  const application = newApplication();
  const raj = application.holders[0]!;
  raj.fullName = "Raj K Mehta";
  raj.nationality = "IN";
  const priya = structuredClone(raj);
  priya.fullName = "Priya Mehta";
  priya.nationality = "AE";
  application.holders.push(priya);
  return application;
}

describe("each holder their own agreement (14 Dec 2026)", () => {
  it("fills a joint holder's own place on the onboarding details", () => {
    const copies = copiesFor(false, 1);
    expect(copies).toHaveLength(AGREEMENT_COPIES.INDIVIDUAL.length);
    expect(copies.some((copy) => copy.to.startsWith("holders[0]") || copy.to.startsWith("riskProfiles[0]"))).toBe(false);
    expect(copies.filter((copy) => copy.to.startsWith("holders[1]")).length)
      .toBe(AGREEMENT_COPIES.INDIVIDUAL.filter((copy) => copy.to.startsWith("holders[0]")).length);
    expect(copiesFor(false, 0)).toBe(AGREEMENT_COPIES.INDIVIDUAL);
    expect(copiesFor(true, 1)).toBe(AGREEMENT_COPIES.ENTITY);
  });

  it("fills each holder's agreement from their own details", () => {
    const application = joint();
    const raj = fillFromOnboarding(application, {}, false, new Date(2026, 11, 14));
    const priya = fillFromOnboarding(application, {}, false, new Date(2026, 11, 14), 1);
    expect(raj.t2).toBe("Raj K Mehta");
    expect(raj.t4).toBe("India");
    expect(priya.t2).toBe("Priya Mehta");
    expect(priya.t4).toBe("United Arab Emirates");
    // The boxes that must be filled follow the holder's own details.
    expect(mustBoxes(application, false, 1).has("t2")).toBe(true);
  });

  it("puts every holder's agreement over their own place, as the Self-Certification Form shows it", () => {
    const application = joint();
    // Schedule 2(B)'s Place of Birth.
    expect(AGREEMENT_COPIES.INDIVIDUAL.find((copy) => copy.to === "holders[0].details.placeOfBirth")?.key).toBe("t133");
    const fill = fillFromAgreements(application, [
      { index: 0, values: { t133: "Mumbai" } },
      { index: 1, values: { t133: "Dubai" } },
    ], false);
    expect(fill.application.holders[0]!.details.placeOfBirth).toBe("Mumbai");
    expect(fill.application.holders[1]!.details.placeOfBirth).toBe("Dubai");
    expect(fill.written.has("holders[1].details.placeOfBirth")).toBe(true);
  });

  it("reads where the whole account's agreements stand", () => {
    const holder = (state: HolderAgreement["state"], at: number): HolderAgreement =>
      ({ holderId: `h${at}`, name: `Holder ${at}`, primary: at === 0, index: at, state });
    const view = (...states: HolderAgreement["state"][]) => ({ holders: states.map(holder) }) as unknown as AgreementState;
    expect(signingOf(view("SENT", "FILLING"))).toEqual({ agreementSigned: false, sent: false, rejected: false, toSign: true, anySent: true });
    expect(signingOf(view("SIGNED", "SENT"))).toMatchObject({ agreementSigned: false, sent: true, toSign: true });
    expect(signingOf(view("SIGNED", "REJECTED"))).toMatchObject({ sent: false, rejected: true, toSign: false });
    expect(signingOf(view("SIGNED", "SIGNED"))).toMatchObject({ agreementSigned: true, sent: true, toSign: false });
    // An account of one, read from its own agreement.
    expect(signingOf({ sentAt: "2026-12-14T08:00:00Z" } as AgreementState)).toMatchObject({ sent: true, toSign: true, agreementSigned: false });
  });

  it("names each holder in full on the buttons, as Documents and Wealth do (16 Dec 2026)", () => {
    expect(possessive("Walk Spouse Sixteen")).toBe("Walk Spouse Sixteen's");
    expect(possessive("Walk Sibling Sixteen")).toBe("Walk Sibling Sixteen's");
    expect(possessive("  Priya  ")).toBe("Priya's");
  });
});
