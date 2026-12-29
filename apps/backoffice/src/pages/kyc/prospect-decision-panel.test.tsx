import type { HolderPapers } from "@atomprive/api-client/backoffice";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { HolderForm } from "../prospects/prospect-forms-api";
import { HolderSummary } from "./prospect-decision-panel";

const holder = { customerId: "c1", name: "Walk Test Fourteen", primary: true, papers: [] } as unknown as HolderPapers;
const form = (kind: HolderForm["form"], title: string, more: Partial<HolderForm>): HolderForm => ({
  form: kind, title, asked: true, started: true, complete: true, missing: 0, firstMissing: null, state: "NOT_SENT",
  sentAt: null, sentBy: null, decidedAt: null, decidedBy: null, reason: null, profile: null, files: [], ...more,
});
const text = (forms: HolderForm[], formsLoaded = true) => renderToStaticMarkup(
  <HolderSummary holder={holder} checks={[]} wealth={undefined} wealthLoaded forms={forms} formsLoaded={formsLoaded} />,
).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("Review and decide lists each holder's forms (14 Dec 2026, \"Yes, list them\")", () => {
  it("names each form with Compliance's decision, the risk form with its profile", () => {
    const shown = text([
      form("RISK_PROFILE", "Risk Profiling Questionnaire", { state: "APPROVED", profile: "BALANCED", decidedBy: "WMP Admin" }),
      form("SELF_CERT", "Self-Certification Form", { state: "WAITING", sentAt: "2026-12-14T05:40:00Z" }),
    ]);
    expect(shown).toContain("Risk Profiling Questionnaire Approved Balanced WMP Admin");
    expect(shown).toContain("Self-Certification Form With Compliance sent");
  });

  it("says where the desk left a form not sent", () => {
    expect(text([form("SELF_CERT", "Self-Certification Form", { started: false })])).toContain("Self-Certification Form Not filled");
    expect(text([form("SELF_CERT", "Self-Certification Form", { state: "CHANGED" })])).toContain("Changed · not sent again");
    expect(text([form("SELF_CERT", "Self-Certification Form", { state: "REJECTED", decidedBy: "WMP Admin" })])).toContain("Rejected WMP Admin");
  });

  it("leaves out a form nobody asked for and shows Loading until the forms are read", () => {
    expect(text([], false)).toContain("Forms Loading…");
    expect(text([])).not.toContain("Forms");
  });

  it("names somebody around a trust by their role, with documents only (28 Dec 2026)", () => {
    const settlor = { ...holder, primary: false, role: "Settlor · Beneficiary" } as HolderPapers;
    const shown = renderToStaticMarkup(<HolderSummary holder={settlor} checks={[]} wealth={undefined} wealthLoaded forms={[]} formsLoaded />)
      .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(shown).toContain("Walk Test Fourteen · Settlor · Beneficiary");
    expect(shown).not.toContain("Wealth table");
    expect(text([])).toContain("Wealth table");
  });
});

describe("A paper's line shows its newest copy (16 Dec 2026, round-6 walk finding 1)", () => {
  const copy = (reviewState: string, uploadedAt: string, sentAt: string | null) => ({ id: uploadedAt, fileName: "bill.pdf",
    uploadedAt, uploadedBy: "WMP Admin", reviewState, decisionReason: null, expiresOn: null, sentAt });
  const paper = (files: ReturnType<typeof copy>[]) => ({ ...holder, papers: [{ kind: "PROOF_OF_ADDRESS", title: "Proof of Address",
    required: true, uploads: true, paperId: "p1", section: "ONBOARDING", afterOnboarding: false, offList: false, files }] }) as unknown as HolderPapers;
  const shown = (files: ReturnType<typeof copy>[]) => renderToStaticMarkup(
    <HolderSummary holder={paper(files)} checks={[]} wealth={undefined} wealthLoaded forms={[]} formsLoaded />,
  ).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  it("reads the new copy sent after a rejection, not the rejected one (the server lists files newest first)", () => {
    const text = shown([copy("AWAITING_REVIEW", "2026-12-16T04:50:00Z", "2026-12-16T04:51:00Z"),
      copy("REJECTED", "2026-12-16T04:20:00Z", "2026-12-16T04:21:00Z")]);
    expect(text).toContain("Proof of Address Awaiting review");
    expect(text).not.toContain("Rejected");
  });

  it("still reads Rejected while the rejected copy is the newest", () => {
    expect(shown([copy("REJECTED", "2026-12-16T04:20:00Z", "2026-12-16T04:21:00Z")])).toContain("Proof of Address Rejected");
  });
});
