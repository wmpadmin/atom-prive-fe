import type { PaperFile, PaperLine } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { checksOf, holderCount, holderWord } from "./holder-count";

const file = (reviewState: string, sent = true): PaperFile => ({
  id: crypto.randomUUID(), fileName: "a.pdf", uploadedAt: "2026-12-15T10:00:00Z", uploadedBy: "Ops",
  reviewState, decisionReason: null, expiresOn: null, sentAt: sent ? "2026-12-15T10:05:00Z" : null,
});
let next = 0;
const paper = (files: PaperFile[], more: Partial<PaperLine> = {}): PaperLine => ({
  kind: "OTHER", title: `Paper ${++next}`, required: true, files, instructions: null, dueOn: null, requested: false,
  expiryRequired: false, multipleFiles: false, paperId: `p${next}`, section: null, serial: null, uploads: true,
  serialLabel: null, afterOnboarding: false, offList: false, ownSection: null, addedBy: null, remark: null, ...more,
});

describe("holderCount", () => {
  it("counts what is uploaded while Compliance have decided nothing", () => {
    const count = holderCount([paper([file("AWAITING_REVIEW")]), paper([file("AWAITING_REVIEW", false)]), paper([])], []);
    expect(count).toMatchObject({ decided: false, uploaded: 2, listed: 3, complete: false });
  });

  it("counts approved and rejected once anything is decided", () => {
    const count = holderCount([paper([file("APPROVED")]), paper([file("REJECTED")]), paper([file("AWAITING_REVIEW")]),
      paper([file("REJECTED"), file("AWAITING_REVIEW", false)])], []);
    expect(count).toMatchObject({ decided: true, approved: 1, rejected: 1, owed: 4, complete: false });
  });

  it("is complete once every listed paper is approved", () => {
    const papers = [paper([file("APPROVED")]), paper([file("APPROVED")]), paper([], { uploads: false, paperId: "sys" })];
    expect(holderCount(papers, [{ paperId: "sys", availability: "OK", remark: null, updatedAt: "2026-12-15T10:00:00Z", updatedBy: null, customerId: null }])).toMatchObject({
      decided: true, approved: 3, owed: 3, rejected: 0, complete: true });
  });

  it("leaves out what is asked after onboarding or by a date", () => {
    const papers = [paper([file("APPROVED")]), paper([], { afterOnboarding: true }), paper([], { section: "ASKED", dueOn: "2026-12-20" })];
    expect(holderCount(papers, [])).toMatchObject({ approved: 1, owed: 1, complete: true });
  });
});

describe("the people around a trust (28 Dec 2026)", () => {
  it("are named by their role, and a shared account's holders as before", () => {
    expect(holderWord({ primary: false, role: "Settlor · Beneficiary" })).toBe("Settlor · Beneficiary");
    expect(holderWord({ primary: true, role: null })).toBe("main holder");
    expect(holderWord({ primary: false })).toBe("joint holder");
  });

  it("each have their own marks, which a shared account's holders share", () => {
    const mark = (paperId: string, customerId: string | null) => ({ paperId, customerId, availability: "OK", remark: null, updatedAt: "", updatedBy: null });
    const marks = [mark("passport", "settlor"), mark("passport", "trustee"), mark("check", null)];
    expect(checksOf(marks, { customerId: "settlor" })).toEqual([marks[0], marks[2]]);
  });
});
