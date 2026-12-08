/**
 * The way to being a client as the prospect page's stepper shows it once the documents have started (8 Dec 2026, the
 * user: the pop-up had "Documents" lit while the page showed Admin sign-off).
 */
export const OPEN_STEPS = ["Met", "Documents", "Compliance", "Admin sign-off", "Agreement signed", "Client"];

/** The step the person opening a prospect has to do on it (4 Dec 2026), or null when it is someone else's. */
export type OpenStep = {
  title: string;
  /** Where on OPEN_STEPS the prospect stands. */
  at: number;
  /** The buttons that do the step, the main one last. */
  actions: { label: string; run: "ASSIGN_OPS" | "PLAN_MEETING" | "MET" | "DOCUMENTS" | "REVIEW" | "AGREEMENT" }[];
};

/**
 * Who has what to do on a prospect, by the desk opening it (4 Dec 2026, mockup approved): the Head of Operations assigns
 * an Operations person while there is none; the relationship manager or an assigned Operations person meets them and
 * sends their documents; Compliance reviews what was sent. Nothing for anyone else, nor while it waits on someone else.
 */
export function openStepFor({ prospect, mayChange, me, role, headOfOperations, operations }: {
  prospect: { status: string; meetingStage: string | null; complianceStatus: string | null; plannedMeetingAt?: string | null;
    relationshipManagers?: { id: string }[]; assignedTo?: { id: string } | null };
  mayChange: boolean;
  me: string;
  role: string | null | undefined;
  headOfOperations: boolean;
  /** The Operations people on the prospect; null while they are still being read. */
  operations: { id: string }[] | null;
}): OpenStep | null {
  if (["DRAFT", "CONVERTED", "LOST"].includes(prospect.status)) return null;
  const met = prospect.meetingStage === "MET";
  const sent = ["WITH_COMPLIANCE", "IN_REVIEW"].includes(prospect.complianceStatus ?? "");
  // The Admin signs off once Compliance approved (4 Dec 2026), then signs the agreement, alone for now (8 Dec 2026).
  if (role === "ADMIN") {
    if (prospect.complianceStatus === "ADMIN_REVIEW") {
      return { title: "Give the final sign-off", at: 3, actions: [{ label: "Open Documents", run: "DOCUMENTS" }] };
    }
    return prospect.complianceStatus === "APPROVED"
      ? { title: "Sign the agreement", at: 4, actions: [{ label: "Open Agreement", run: "AGREEMENT" }] } : null;
  }
  if (role === "COMPLIANCE") {
    return sent ? { title: "Review the documents and decide", at: 2, actions: [{ label: "Review and decide", run: "REVIEW" }] } : null;
  }
  if (operations === null) return null;
  if (role === "OPERATIONS" && headOfOperations && operations.length === 0) {
    return { title: "Assign an Operations person", at: met ? 1 : 0, actions: [{ label: "Assign Ops", run: "ASSIGN_OPS" }] };
  }
  const rms = prospect.relationshipManagers ?? (prospect.assignedTo ? [prospect.assignedTo] : []);
  const theirs = (role === "ADVISOR" && rms.some((one) => one.id === me))
    || (role === "OPERATIONS" && operations.some((one) => one.id === me));
  if (!theirs || !mayChange || sent || ["APPROVED", "REJECTED", "ADMIN_REVIEW"].includes(prospect.complianceStatus ?? "")) return null;
  if (prospect.complianceStatus === "MORE_DOCUMENTS") {
    return { title: "Compliance asked for more documents: upload them and send again", at: 1, actions: [{ label: "Open Documents", run: "DOCUMENTS" }] };
  }
  if (!met) {
    return prospect.meetingStage === "PLANNED"
      ? { title: "Hold the meeting, then write the call note", at: 0, actions: [{ label: "Reschedule", run: "PLAN_MEETING" }, { label: "We met", run: "MET" }] }
      : { title: "Set the first meeting", at: 0, actions: [{ label: "We met", run: "MET" }, { label: "Set the meeting", run: "PLAN_MEETING" }] };
  }
  return { title: "Upload the documents and send them to Compliance", at: 1, actions: [{ label: "Open Documents", run: "DOCUMENTS" }] };
}
