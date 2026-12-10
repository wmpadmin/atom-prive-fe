import type { PaperFile } from "@atomprive/api-client/backoffice";
import { describe, expect, it } from "vitest";
import { paperDone, sectionState } from "./section-status";

const file = (reviewState: string, sent = true): PaperFile => ({
  id: crypto.randomUUID(), fileName: "a.pdf", uploadedAt: "2026-12-08T10:00:00Z", uploadedBy: "Ops",
  reviewState, decisionReason: null, expiresOn: null, sentAt: sent ? "2026-12-08T10:05:00Z" : null,
});
const paper = (files: PaperFile[] = [], more: { uploads?: boolean; afterOnboarding?: boolean; offList?: boolean } = {}) => ({
  uploads: more.uploads ?? true, afterOnboarding: more.afterOnboarding ?? false, offList: more.offList ?? false, files,
});
const none = () => null;

describe("paperDone", () => {
  it("needs an approved file on a paper that takes files", () => {
    expect(paperDone(paper([file("APPROVED")]), null)).toBe(true);
    expect(paperDone(paper([file("AWAITING_REVIEW")]), "OK")).toBe(false);
    expect(paperDone(paper([file("REJECTED")]), null)).toBe(false);
  });

  it("does not tick a paper marked Not applicable that has no approved file", () => {
    expect(paperDone(paper(), "NOT_APPLICABLE")).toBe(false);
  });

  it("ticks a paper that takes no files once it is marked OK", () => {
    expect(paperDone(paper([], { uploads: false }), "OK")).toBe(true);
    expect(paperDone(paper([], { uploads: false }), "NOT_APPLICABLE")).toBe(false);
  });
});

describe("sectionState", () => {
  it("is Complete when every paper is approved, though none was marked", () => {
    const rows = Array.from({ length: 17 }, () => paper([file("APPROVED")]));
    expect(sectionState(rows, none)).toEqual({ status: "COMPLETE", done: 17, owed: 17 });
  });

  it("counts how many are approved while some are still open", () => {
    const rows = [paper([file("APPROVED")]), paper([file("AWAITING_REVIEW")]), paper([file("REJECTED")]), paper()];
    expect(sectionState(rows, none)).toEqual({ status: "PENDING", done: 1, owed: 4 });
  });

  it("is Pending when only a mark is on a paper", () => {
    expect(sectionState([paper(), paper()], (i) => (i === 0 ? "NOT_APPLICABLE" : null)).status).toBe("PENDING");
  });

  it("is Not started with no file and no mark", () => {
    expect(sectionState([paper(), paper()], none)).toEqual({ status: "NOT_STARTED", done: 0, owed: 2 });
  });

  it("says Not sent yet while a file waits to go to Compliance", () => {
    expect(sectionState([paper([file("APPROVED")]), paper([file("AWAITING_REVIEW", false)])], none).status).toBe("NOT_SENT");
  });

  it("leaves out papers asked for only after onboarding", () => {
    const rows = [paper([file("APPROVED")]), paper([], { afterOnboarding: true })];
    expect(sectionState(rows, none)).toEqual({ status: "COMPLETE", done: 1, owed: 1 });
  });

  it("leaves out papers Compliance left off the holder's own list", () => {
    const rows = [paper([file("APPROVED")]), paper([file("AWAITING_REVIEW")], { offList: true })];
    expect(sectionState(rows, none)).toEqual({ status: "COMPLETE", done: 1, owed: 1 });
  });
});
