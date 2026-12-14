import { describe, expect, it } from "vitest";
import { newApplication, reviewApplication } from "./application";
import { postalCodeProblem } from "./postal-formats";

describe("postal code shape by country (13 Dec 2026)", () => {
  it("takes a code of the country's shape and refuses another", () => {
    expect(postalCodeProblem("IN", "201301")).toBeNull();
    expect(postalCodeProblem("IN", " 110001 ")).toBeNull();
    expect(postalCodeProblem("IN", "34525532")).toBe("Enter a 6-digit PIN code, such as 110001.");
    expect(postalCodeProblem("IN", "012345")).not.toBeNull();
    expect(postalCodeProblem("US", "10001-1234")).toBeNull();
    expect(postalCodeProblem("US", "1000")).not.toBeNull();
    expect(postalCodeProblem("GB", "sw1a 1aa")).toBeNull();
    expect(postalCodeProblem("NL", "1012ab")).toBeNull();
  });

  it("leaves alone what it can't judge, and takes a P.O. box in the Gulf", () => {
    expect(postalCodeProblem("AE", "PO Box 1234")).toBeNull();
    expect(postalCodeProblem("AF", "78787")).toBeNull();
    expect(postalCodeProblem(null, "anything")).toBeNull();
    expect(postalCodeProblem("IN", "  ")).toBeNull();
    expect(postalCodeProblem("SA", "P.O. Box 5566")).toBeNull();
    expect(postalCodeProblem("SA", "12")).toBe("Enter a 5-digit postal code or a P.O. box, such as 11564.");
    expect(postalCodeProblem("IN", "PO Box 12")).not.toBeNull();
  });

  it("is asked of a holder's address on the form", () => {
    const application = newApplication();
    const holder = application.holders[0]!;
    holder.residentialAddress = { ...holder.residentialAddress, line1: "1 Sector 18", postalCode: "34525532", country: "IN" };
    const review = reviewApplication(application, undefined);
    expect(review.problems["holders[0].residentialAddress.postalCode"]).toBe("Enter a 6-digit PIN code, such as 110001.");
    holder.residentialAddress.postalCode = "201301";
    expect(reviewApplication(application, undefined).problems["holders[0].residentialAddress.postalCode"]).toBeUndefined();
  });
});
