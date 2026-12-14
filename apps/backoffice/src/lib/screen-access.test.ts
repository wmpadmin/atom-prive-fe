import { describe, expect, it } from "vitest";
import { mayOpenScreen } from "./screen-access";

// The Admin's levels on Real, as the matrix gave them on 13 Dec 2026: the client file open, the KYC screens shut.
const admin = { screens: { "/clients": "FULL", "/kyc": "NONE", "/kyc-documents": "NONE", "/client-documents": "NONE", "/my-clients": "NONE" } };

describe("a client's KYC paper", () => {
  it("opens from the client file for whoever may open the file", () => {
    expect(mayOpenScreen(admin, "/kyc/c1/documents/d1?from=clients")).toBe(true);
  });

  it("stays shut from the KYC review queue's own address", () => {
    expect(mayOpenScreen(admin, "/kyc/c1/documents/d1")).toBe(false);
    expect(mayOpenScreen(admin, "/kyc/c1/documents/d1?from=queue")).toBe(false);
  });

  it("does not open the whole pack, where the decisions are", () => {
    expect(mayOpenScreen(admin, "/kyc/c1?from=clients")).toBe(false);
  });

  it("is held to Assigned customers when opened from there", () => {
    expect(mayOpenScreen(admin, "/kyc/c1/documents/d1?from=my-clients")).toBe(false);
    expect(mayOpenScreen({ screens: { "/my-clients": "FULL", "/kyc": "NONE" } }, "/kyc/c1/documents/d1?from=my-clients")).toBe(true);
  });
});
