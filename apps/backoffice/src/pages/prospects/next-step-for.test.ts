import { describe, expect, it } from "vitest";
import { OPEN_STEPS, openStepFor } from "./next-step-for";
import type { DeskWork } from "./prospect-progress";

const RM = "rm-1";
const OPS = "ops-1";
const base: { status: string; complianceStatus: string | null; relationshipManagers: { id: string }[] } =
  { status: "NEW", complianceStatus: null, relationshipManagers: [{ id: RM }] };
// Nothing filled in yet: the first save on Onboard details starts the record (12 Dec 2026).
const fresh: DeskWork = { onboard: "TO_DO", documents: null, wealth: null, forms: null };
const allIn: DeskWork = { onboard: "DONE", documents: "DONE", wealth: "DONE", forms: "DONE" };
const step = (over: Partial<Parameters<typeof openStepFor>[0]>, prospect: Partial<typeof base> = {}) =>
  openStepFor({ prospect: { ...base, ...prospect }, mayChange: true, me: RM, role: "ADVISOR", headOfOperations: false,
    operations: [], work: fresh, ...over });

describe("openStepFor", () => {
  it("asks the Head of Operations to assign while nobody in Operations has the prospect", () => {
    expect(step({ me: "head", role: "OPERATIONS", headOfOperations: true })?.title).toBe("Assign an Operations person");
    expect(step({ me: "head", role: "OPERATIONS", headOfOperations: true, operations: [{ id: OPS }] })).toBeNull();
  });

  it("asks the relationship manager or the assigned Operations person for the first tab still to do, in tab order (12 Dec 2026)", () => {
    const said = (work: DeskWork, prospect: Partial<typeof base> = {}) => {
      const found = step({ work }, prospect);
      return found && [found.title, found.actions.map((one) => [one.label, one.run])];
    };
    expect(said(fresh)).toEqual(["Fill in the onboard details", [["Open Onboard details", "ONBOARD"]]]);
    expect(step({ me: OPS, role: "OPERATIONS", operations: [{ id: OPS }] })?.title).toBe("Fill in the onboard details");
    expect(said({ ...allIn, documents: "TO_DO", wealth: "TO_DO", forms: "TO_DO" }))
      .toEqual(["Upload the documents and send them to Compliance", [["Open Documents", "DOCUMENTS"]]]);
    expect(said({ ...allIn, wealth: "TO_DO", forms: "TO_DO" }))
      .toEqual(["Fill in the wealth table and send it to Compliance", [["Open Wealth", "WEALTH"]]]);
    expect(said({ ...allIn, forms: "TO_DO" })).toEqual(["Fill in the forms and send them to Compliance", [["Open Forms", "FORMS"]]]);
    // A tab this desk can't read is passed over.
    expect(said({ ...allIn, wealth: null, forms: "TO_DO" })?.[0]).toBe("Fill in the forms and send them to Compliance");
    // Whatever has gone to Compliance already, the next tab still to do is asked for.
    expect(said({ ...allIn, wealth: "TO_DO" }, { complianceStatus: "WITH_COMPLIANCE" })?.[0])
      .toBe("Fill in the wealth table and send it to Compliance");
    expect(OPEN_STEPS).not.toContain("Met");
  });

  it("asks for what Compliance turned down to be fixed and sent again, on its tab", () => {
    const said = (work: DeskWork, prospect: Partial<typeof base> = {}) => {
      const found = step({ work }, prospect);
      return found && [found.title, found.actions.map((one) => one.run), OPEN_STEPS[found.at]];
    };
    expect(said({ ...allIn, wealth: "TURNED_DOWN" }))
      .toEqual(["Compliance asked for more: fix it and send again", ["WEALTH"], "Wealth"]);
    expect(said({ ...allIn, documents: "TURNED_DOWN", forms: "TURNED_DOWN" })?.[1]).toEqual(["DOCUMENTS"]);
    // Sent back as a whole with every tab handed in: the documents.
    expect(said(allIn, { complianceStatus: "MORE_DOCUMENTS" }))
      .toEqual(["Compliance asked for more: fix it and send again", ["DOCUMENTS"], "Documents"]);
    expect(said(allIn, { complianceStatus: "REJECTED" })?.[1]).toEqual(["DOCUMENTS"]);
  });

  it("asks nothing of Compliance (14 Dec 2026), nor of anybody else while it waits on them", () => {
    expect(step({ me: "c", role: "COMPLIANCE" }, { complianceStatus: "WITH_COMPLIANCE" })).toBeNull();
    expect(step({ me: "c", role: "COMPLIANCE" }, { complianceStatus: "IN_REVIEW" })).toBeNull();
    expect(step({ work: allIn }, { complianceStatus: "WITH_COMPLIANCE" })).toBeNull();
    expect(step({ work: allIn })).toBeNull();
    // Nothing either while where the tabs stand is still being read.
    expect(step({ work: null })).toBeNull();
    expect(step({ work: undefined })).toBeNull();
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
    // Then the agreement, signed by the Admin alone (8 Dec 2026), and only the agreement (13 Dec 2026, the user: "admin
    // will only sig agrement thats it"); nothing once a client.
    const nothing = { agreementSigned: false, sent: true, rejected: false };
    const admin = (signing: typeof nothing | null) => step({ me: "a", role: "ADMIN", signing }, { complianceStatus: "APPROVED" });
    expect(admin(nothing)?.title).toBe("Sign the Investment Advisory Agreement");
    expect(admin(nothing)?.actions.map((one) => one.run)).toEqual(["AGREEMENT"]);
    expect(admin({ ...nothing, agreementSigned: true })).toBeNull();
    expect(admin(null)).toBeNull();
    expect(step({ me: "a", role: "ADMIN", signing: nothing }, { status: "CONVERTED", complianceStatus: "APPROVED" })).toBeNull();
    expect(step({}, { complianceStatus: "ADMIN_REVIEW" })).toBeNull();
  });

  it("asks RM/Operations to send the agreement to the Admin, and the Admin to sign only once it is sent (11 Dec 2026)", () => {
    const signing = { agreementSigned: false, sent: false, rejected: false };
    const said = (found: ReturnType<typeof step>) => found && [found.title, found.actions.map((one) => one.run)];
    expect(said(step({ signing }, { complianceStatus: "APPROVED" })))
      .toEqual(["Fill in the agreement and send it to the Admin", ["AGREEMENT"]]);
    expect(step({ signing }, { complianceStatus: "APPROVED" })?.actions.map((one) => one.label)).toEqual(["Open Agreement"]);
    expect(step({ me: OPS, role: "OPERATIONS", operations: [{ id: OPS }], signing }, { complianceStatus: "APPROVED" })?.title)
      .toBe("Fill in the agreement and send it to the Admin");
    expect(step({ signing: { ...signing, rejected: true } }, { complianceStatus: "APPROVED" })?.title)
      .toBe("The Admin rejected the agreement: fix it and send it again");
    expect(step({ me: "a", role: "ADMIN", signing }, { complianceStatus: "APPROVED" })).toBeNull();
    // Sent: the Admin's turn, nothing for RM/Operations; nothing either for someone else's prospect.
    expect(step({ signing: { ...signing, sent: true } }, { complianceStatus: "APPROVED" })).toBeNull();
    expect(step({ me: "a", role: "ADMIN", signing: { ...signing, sent: true } }, { complianceStatus: "APPROVED" })?.title)
      .toBe("Sign the Investment Advisory Agreement");
    expect(step({ me: "other-rm", signing }, { complianceStatus: "APPROVED" })).toBeNull();
    expect(step({ mayChange: false, signing }, { complianceStatus: "APPROVED" })).toBeNull();
  });

  it("asks the Admin to sign a joint holder's agreement once it is sent, and RM/Operations to send the others (14 Dec 2026)", () => {
    // Raj's with the Admin, Priya's still being filled.
    const signing = { agreementSigned: false, sent: false, rejected: false, toSign: true };
    expect(step({ me: "a", role: "ADMIN", signing }, { complianceStatus: "APPROVED" })?.title).toBe("Sign the Investment Advisory Agreement");
    expect(step({ signing }, { complianceStatus: "APPROVED" })?.title).toBe("Fill in the agreement and send it to the Admin");
    // Raj's signed, Priya's not sent yet: nothing for the Admin.
    expect(step({ me: "a", role: "ADMIN", signing: { ...signing, toSign: false } }, { complianceStatus: "APPROVED" })).toBeNull();
  });

  it("lights the same step as the prospect page's steps bar (8 Dec 2026), in tab order (12 Dec 2026)", () => {
    const lit = (found: ReturnType<typeof step>) => (found ? OPEN_STEPS[found.at] : null);
    expect(OPEN_STEPS).toEqual(["World-Check", "Onboard details", "Documents", "Wealth", "Forms", "Compliance",
      "Admin sign-off", "Agreement", "Agreement signed", "Client"]);
    expect(lit(step({}))).toBe("Onboard details");
    expect(lit(step({ me: "head", role: "OPERATIONS", headOfOperations: true }))).toBe("Onboard details");
    expect(lit(step({ work: { ...allIn, documents: "TO_DO" } }))).toBe("Documents");
    expect(lit(step({ work: allIn }, { complianceStatus: "MORE_DOCUMENTS" }))).toBe("Documents");
    expect(lit(step({ me: "a", role: "ADMIN" }, { complianceStatus: "ADMIN_REVIEW" }))).toBe("Admin sign-off");
    expect(lit(step({ me: "a", role: "ADMIN", signing: { agreementSigned: false, sent: true, rejected: false } },
      { complianceStatus: "APPROVED" }))).toBe("Agreement signed");
    expect(lit(step({ signing: { agreementSigned: false, sent: false, rejected: false } }, { complianceStatus: "APPROVED" })))
      .toBe("Agreement");
  });
});
