import { describe, expect, it } from "vitest";
import { newestFirst, sendStates, type WorldCheckPastDecision, type WorldCheckSent, type WorldCheckThread } from "./world-check-data";

const decision = (decidedAt: string, earlierId: string | null): WorldCheckPastDecision =>
  ({ earlierId, decision: "GO_AHEAD", remark: "", fileName: "report.pdf", sizeBytes: 1, decidedBy: "C", decidedAt });
const send = (id: string, sentAt: string, waiting: boolean): WorldCheckSent => ({ id, kind: "EXTRA", note: "", sentBy: "RM", sentAt,
  files: [{ id: `${id}-f`, fileName: "a.pdf", sizeBytes: 1, status: waiting ? "WAITING" : "APPROVED" }] });
const thread = (sends: WorldCheckSent[], decisions: WorldCheckPastDecision[]): WorldCheckThread => ({ worldCheck: "CLEARED", sends, decisions });
const order = (events: ReturnType<typeof newestFirst>) => events.map((one) => one.send?.id ?? one.decision?.earlierId ?? "now");

describe("newestFirst (12 Dec 2026: last in, first shown)", () => {
  it("puts the desk's sends and Compliance's decisions in one line, the latest first", () => {
    const seen = thread([send("s1", "2026-12-11T12:00:00Z", false), send("s2", "2026-12-12T09:00:00Z", false)],
      [decision("2026-12-11T15:00:00Z", null), decision("2026-12-10T08:00:00Z", "e1")]);
    expect(order(newestFirst(seen))).toEqual(["s2", "now", "s1", "e1"]);
  });

  it("puts a send with a file waiting on Compliance first on their page", () => {
    const seen = thread([send("old", "2026-12-10T12:00:00Z", true)], [decision("2026-12-11T15:00:00Z", null)]);
    expect(order(newestFirst(seen))).toEqual(["now", "old"]);
    expect(order(newestFirst(seen, true))).toEqual(["old", "now"]);
  });
});

describe("sendStates (12 Dec 2026: a send's state on its card's top)", () => {
  const file = (status: "WAITING" | "APPROVED" | "REJECTED" | null) => ({ id: String(status), fileName: "a.pdf", sizeBytes: 1, status });
  const shown = (files: ReturnType<typeof file>[]) => {
    const { states, mixed } = sendStates(files);
    return { top: states.map((state) => `${state.count} ${state.word}`), mixed };
  };

  it("shows one word on top, and none on the file, when every file stands the same", () => {
    expect(shown([file("REJECTED")])).toEqual({ top: ["1 Rejected"], mixed: false });
    expect(shown([file("APPROVED"), file("APPROVED")])).toEqual({ top: ["2 Approved"], mixed: false });
  });

  it("shows counts, waiting first, and keeps each file's word when they differ", () => {
    expect(shown([file("REJECTED"), file("APPROVED"), file("WAITING")]))
      .toEqual({ top: ["1 Waiting", "1 Approved", "1 Rejected"], mixed: true });
  });

  it("shows nothing for files sent for review again, which have no state of their own", () => {
    expect(shown([file(null)])).toEqual({ top: [], mixed: false });
    expect(shown([file("APPROVED"), file(null)])).toEqual({ top: ["1 Approved"], mixed: true });
  });
});
