import type { DocumentsView, WealthView } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import type { FormsView } from "./prospect-forms-api";
import {
  PROSPECT_STEPS,
  STEP_AT,
  firstToDo,
  formsStand,
  papersStand,
  popUpAt,
  stepsBarAt,
  wealthStands,
  type DeskWork,
} from "./prospect-progress";

const file = (reviewState: string, sentAt: string | null = "2026-12-12T10:00:00Z") => ({ reviewState, sentAt });
const paper = (files: { reviewState: string; sentAt: string | null }[], more: Record<string, unknown> = {}) =>
  ({ paperId: "p1", uploads: true, afterOnboarding: false, offList: false, files, ...more });
const papers = (lines: ReturnType<typeof paper>[], checks: { paperId: string; availability: string | null }[] = []) =>
  ({ holders: [{ papers: lines }], checks }) as unknown as DocumentsView;

const holder = (sentAt: string | null, decision: string | null = null) => ({ periods: [], sentAt, decision });
const wealth = (holders: ReturnType<typeof holder>[], stage: string | null = "DOCUMENTS_PENDING") =>
  ({ stage, holders }) as unknown as WealthView;

const form = (state: string, asked = true) => ({ state, asked });
const forms = (states: ReturnType<typeof form>[]) => ({ holders: [{ forms: states }] }) as unknown as FormsView;

const allIn: DeskWork = { onboard: "DONE", documents: "DONE", wealth: "DONE", forms: "DONE" };

describe("where the desk's tabs stand (12 Dec 2026)", () => {
  it("takes the first tab still to do, in tab order, passing over what is unknown", () => {
    expect(firstToDo(allIn)).toBeNull();
    expect(firstToDo({ onboard: "TO_DO", documents: null, wealth: null, forms: null })?.tab).toBe("onboard-details");
    expect(firstToDo({ ...allIn, documents: "TURNED_DOWN", wealth: "TO_DO" })).toMatchObject({ tab: "documents", stands: "TURNED_DOWN" });
    expect(firstToDo({ ...allIn, documents: null, wealth: "TO_DO" })?.tab).toBe("wealth");
    expect(firstToDo({ ...allIn, forms: "TO_DO" })).toMatchObject({ tab: "forms", label: "Forms", at: 4 });
  });

  it("counts a paper handed in once a copy is sent or approved, as Approve everything reads it", () => {
    expect(papersStand(papers([paper([file("AWAITING_REVIEW")])]))).toBe("DONE");
    expect(papersStand(papers([paper([file("APPROVED", null)])]))).toBe("DONE");
    expect(papersStand(papers([paper([file("AWAITING_REVIEW", null)])]))).toBe("TO_DO");
    expect(papersStand(papers([paper([])]))).toBe("TO_DO");
    expect(papersStand(papers([paper([file("REJECTED")])]))).toBe("TURNED_DOWN");
    expect(papersStand(papers([paper([file("RE_UPLOAD_REQUESTED"), file("AWAITING_REVIEW")])]))).toBe("DONE");
    // One turned down outweighs one not uploaded yet.
    expect(papersStand(papers([paper([]), paper([file("REJECTED")])]))).toBe("TURNED_DOWN");
    // Papers owed only after onboarding, or left off the holder's own list, are passed over.
    expect(papersStand(papers([paper([], { afterOnboarding: true }), paper([], { offList: true })]))).toBe("DONE");
    // A paper with nothing to upload is done once the desk marked it OK.
    expect(papersStand(papers([paper([], { uploads: false })], [{ paperId: "p1", availability: "OK" }]))).toBe("DONE");
    expect(papersStand(papers([paper([], { uploads: false })], [{ paperId: "p1", availability: "NOT_APPLICABLE" }]))).toBe("TO_DO");
  });

  it("wants every holder's wealth table sent", () => {
    expect(wealthStands(wealth([holder("2026-12-12"), holder("2026-12-12")]))).toBe("DONE");
    expect(wealthStands(wealth([holder("2026-12-12"), holder(null)]))).toBe("TO_DO");
    expect(wealthStands(wealth([]))).toBe("TO_DO");
    expect(wealthStands(wealth([holder("2026-12-12", "REJECTED")]))).toBe("TURNED_DOWN");
    expect(wealthStands(wealth([holder(null)], "AGREEMENT_PENDING"))).toBe("DONE");
  });

  it("wants every form asked for sent", () => {
    expect(formsStand(forms([form("WAITING"), form("APPROVED")]))).toBe("DONE");
    expect(formsStand(forms([form("WAITING"), form("NOT_SENT")]))).toBe("TO_DO");
    expect(formsStand(forms([form("CHANGED")]))).toBe("TO_DO");
    expect(formsStand(forms([form("NOT_SENT", false)]))).toBe("DONE");
    expect(formsStand(forms([form("REJECTED"), form("NOT_SENT")]))).toBe("TURNED_DOWN");
  });

  it("lights the steps bar on the step the prospect stands at", () => {
    const lit = (prospect: Parameters<typeof stepsBarAt>[0], work: DeskWork | null) => {
      const at = stepsBarAt(prospect, work);
      return [PROSPECT_STEPS[at.current] ?? at.current, at.failed];
    };
    const open = { status: "NEW", complianceStatus: null, worldCheck: "CLEARED" };
    expect(lit({ ...open, status: "DRAFT", worldCheck: null }, null)).toEqual(["World-Check", false]);
    expect(lit({ ...open, worldCheck: "PENDING" }, null)).toEqual(["World-Check", false]);
    expect(lit({ ...open, worldCheck: "STOPPED" }, null)).toEqual(["World-Check", true]);
    // Still being read: every step grey.
    expect(lit(open, null)).toEqual([-1, false]);
    expect(lit(open, { onboard: "TO_DO", documents: null, wealth: null, forms: null })).toEqual(["Onboard details", false]);
    // Prospects from before World-Check count as cleared.
    expect(lit({ ...open, worldCheck: null }, { ...allIn, wealth: "TO_DO" })).toEqual(["Wealth", false]);
    expect(lit({ ...open, complianceStatus: "IN_REVIEW" }, allIn)).toEqual(["Compliance", false]);
    expect(lit({ ...open, complianceStatus: "REJECTED", onboardingStage: "REJECTED" }, allIn)).toEqual(["Compliance", true]);
    expect(lit({ ...open, complianceStatus: "ADMIN_REVIEW" }, null)).toEqual(["Admin sign-off", false]);
    expect(lit({ ...open, complianceStatus: "APPROVED" }, null)).toEqual(["Agreement", false]);
    // With the Admin to sign (13 Dec 2026).
    expect(stepsBarAt({ ...open, complianceStatus: "APPROVED" }, null, true).current).toBe(STEP_AT.agreementSigned);
    expect(PROSPECT_STEPS[STEP_AT.agreementSigned]).toBe("Agreement signed");
    expect(stepsBarAt({ ...open, status: "CONVERTED" }, null).current).toBe(PROSPECT_STEPS.length);
  });

  it("lights the pop-up's dot where the steps bar is lit, so the two match (the user: \"Make them match\")", () => {
    // Compliance's review sits at Compliance, but the desk still has its wealth table to send: both light Wealth.
    expect(popUpAt(STEP_AT.compliance, { current: STEP_AT.wealth })).toBe(STEP_AT.wealth);
    expect(popUpAt(STEP_AT.adminSignOff, { current: STEP_AT.adminSignOff })).toBe(STEP_AT.adminSignOff);
    // Still being read: the pop-up waits.
    expect(popUpAt(STEP_AT.onboard, { current: -1 })).toBeNull();
    expect(popUpAt(STEP_AT.agreement, { current: PROSPECT_STEPS.length })).toBe(STEP_AT.agreement);
  });
});
