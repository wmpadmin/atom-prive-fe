import type { AgreementView, WealthView } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { agreementRow, extraSection, wealthOf, wealthRow } from "./wealth-and-agreement";

type Holder = WealthView["holders"][number];

const holder = (over: Partial<Holder> & Record<string, unknown>): Holder => ({
  holderId: "h1", name: "XYZ", primary: true, briefProfile: null, note: null, periods: [],
  totals: {} as Holder["totals"], ...over,
}) as Holder;

const view = (holders: Holder[], stage: string = "WITH_COMPLIANCE"): WealthView => ({
  stage, editable: true, checkedAt: null, holders, sentToClientAt: null, sentToClientBy: null,
}) as WealthView;

const agreement = (over: Partial<AgreementView>): AgreementView => ({
  stage: null, open: false, templateName: null, templateVersion: null, text: null, fileName: null, clientSignedAt: null,
  adminSignedAt: null, adminSignedBy: null, mayAdminSign: false, preview: true, ...over,
}) as AgreementView;

const period = {} as Holder["periods"][number];

describe("the wealth sheet and agreement on Documents", () => {
  it("finds the open holder's own table, the main holder's for the main holder", () => {
    const main = holder({ holderId: "p", customerId: "c1", primary: true });
    const joint = holder({ holderId: "j", name: "Raj", customerId: "c2", primary: false });
    const tables = view([main, joint]);
    expect(wealthOf(tables, { customerId: "c2", primary: false })).toBe(joint);
    expect(wealthOf(tables, { customerId: "c1", primary: true })).toBe(main);
    expect(wealthOf(view([holder({ customerId: null })]), { customerId: "c9", primary: true })?.primary).toBe(true);
    expect(wealthOf(tables, { customerId: "c9", primary: false })).toBeUndefined();
  });

  it("reads the wealth row as its tab does", () => {
    expect(wealthRow(holder({}), view([]))).toMatchObject({ label: "Not filled", done: false, started: false, filled: false });
    expect(wealthRow(holder({ periods: [period] }), view([]))).toMatchObject({ label: "Not sent", started: true, filled: true });
    expect(wealthRow(holder({ periods: [period], sentAt: "2026-12-08T10:00:00Z" }), view([]))).toMatchObject({ label: "With Compliance" });
    expect(wealthRow(holder({ periods: [period], sentAt: "x", decision: "REJECTED", reason: "No payslips" }), view([])))
      .toMatchObject({ label: "Rejected", done: false, reason: "No payslips" });
    expect(wealthRow(holder({ periods: [period], decision: "APPROVED", decidedAt: "2026-12-08T10:00:00Z" }), view([])))
      .toMatchObject({ label: "Approved by Compliance", done: true, at: "2026-12-08T10:00:00Z" });
    // Once Compliance approved everything, every table counts as approved.
    expect(wealthRow(holder({ periods: [period] }), view([], "AGREEMENT_PENDING"))).toMatchObject({ done: true });
  });

  it("reads the agreement row from the Admin's signature", () => {
    expect(agreementRow(agreement({}))).toMatchObject({ label: "Not signed yet", done: false });
    expect(agreementRow(agreement({ adminSignedAt: "2026-12-08T10:00:00Z", adminSignedBy: "Portal Admin" })))
      .toMatchObject({ label: "Signed by the Admin", done: true, by: "Portal Admin" });
  });

  it("reads the section from its two rows", () => {
    const row = (done: boolean, started: boolean) => ({ label: "", tone: "", done, started });
    expect(extraSection([row(true, true), row(true, true)])).toBe("COMPLETE");
    expect(extraSection([row(false, true), row(false, false)])).toBe("PENDING");
    expect(extraSection([row(true, true), row(false, false)])).toBe("PENDING");
    expect(extraSection([row(false, false), row(false, false)])).toBe("NOT_STARTED");
  });
});
