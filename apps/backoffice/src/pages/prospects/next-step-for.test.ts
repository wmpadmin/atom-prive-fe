import { describe, expect, it } from "vitest";
import { OPEN_STEPS, openStepFor } from "./next-step-for";

const RM = "rm-1";
const OPS = "ops-1";
const base: { status: string; meetingStage: string | null; complianceStatus: string | null; relationshipManagers: { id: string }[] } =
  { status: "NEW", meetingStage: null, complianceStatus: null, relationshipManagers: [{ id: RM }] };
const step = (over: Partial<Parameters<typeof openStepFor>[0]>, prospect: Partial<typeof base> = {}) =>
  openStepFor({ prospect: { ...base, ...prospect }, mayChange: true, me: RM, role: "ADVISOR", headOfOperations: false,
    operations: [], ...over });

describe("openStepFor", () => {
  it("asks the Head of Operations to assign while nobody in Operations has the prospect", () => {
    expect(step({ me: "head", role: "OPERATIONS", headOfOperations: true })?.title).toBe("Assign an Operations person");
    expect(step({ me: "head", role: "OPERATIONS", headOfOperations: true, operations: [{ id: OPS }] })).toBeNull();
  });

  it("asks the relationship manager or the assigned Operations person to meet, then send the documents", () => {
    expect(step({})?.title).toBe("Set the first meeting");
    expect(step({ me: OPS, role: "OPERATIONS", operations: [{ id: OPS }] })?.title).toBe("Set the first meeting");
    expect(step({}, { meetingStage: "MET" })?.title).toBe("Upload the documents and send them to Compliance");
    expect(step({}, { meetingStage: "MET", complianceStatus: "MORE_DOCUMENTS" })?.actions.at(-1)?.run).toBe("DOCUMENTS");
  });

  it("asks Compliance to review what was sent, and nobody else while it waits on them", () => {
    expect(step({ me: "c", role: "COMPLIANCE" }, { complianceStatus: "WITH_COMPLIANCE" })?.title).toBe("Review the documents and decide");
    expect(step({}, { meetingStage: "MET", complianceStatus: "WITH_COMPLIANCE" })).toBeNull();
  });

  it("says nothing to someone whose step it isn't, or on a draft, client or lost prospect", () => {
    expect(step({ me: "other-rm" })).toBeNull();
    expect(step({ me: "other-ops", role: "OPERATIONS", operations: [{ id: OPS }] })).toBeNull();
    expect(step({ mayChange: false })).toBeNull();
    expect(step({}, { status: "DRAFT" })).toBeNull();
    expect(step({}, { status: "CONVERTED" })).toBeNull();
  });

  it("asks the Admin for the final sign-off once Compliance approved, and nobody else", () => {
    expect(step({ me: "a", role: "ADMIN" }, { complianceStatus: "ADMIN_REVIEW" })?.title).toBe("Give the final sign-off");
    expect(step({ me: "a", role: "ADMIN" }, { complianceStatus: null })).toBeNull();
    // Then the agreement, signed by the Admin alone for now (8 Dec 2026), and nothing once a client.
    expect(step({ me: "a", role: "ADMIN" }, { complianceStatus: "APPROVED" })?.actions.at(-1)?.run).toBe("AGREEMENT");
    expect(step({ me: "a", role: "ADMIN" }, { status: "CONVERTED", complianceStatus: "APPROVED" })).toBeNull();
    expect(step({}, { meetingStage: "MET", complianceStatus: "ADMIN_REVIEW" })).toBeNull();
  });

  it("lights the same step as the prospect page's stepper (8 Dec 2026)", () => {
    const lit = (found: ReturnType<typeof step>) => (found ? OPEN_STEPS[found.at] : null);
    expect(lit(step({}))).toBe("Met");
    expect(lit(step({}, { meetingStage: "MET" }))).toBe("Documents");
    expect(lit(step({}, { meetingStage: "MET", complianceStatus: "MORE_DOCUMENTS" }))).toBe("Documents");
    expect(lit(step({ me: "c", role: "COMPLIANCE" }, { complianceStatus: "IN_REVIEW" }))).toBe("Compliance");
    expect(lit(step({ me: "a", role: "ADMIN" }, { complianceStatus: "ADMIN_REVIEW" }))).toBe("Admin sign-off");
    expect(lit(step({ me: "a", role: "ADMIN" }, { complianceStatus: "APPROVED" }))).toBe("Agreement signed");
  });
});
