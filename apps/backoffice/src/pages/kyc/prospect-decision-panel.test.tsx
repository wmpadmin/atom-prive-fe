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
});
