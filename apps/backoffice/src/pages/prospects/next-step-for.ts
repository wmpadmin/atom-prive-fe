import { PROSPECT_STEPS, STEP_AT, firstToDo, type DeskWork } from "./prospect-progress";

/**
 * The way to being a client as the prospect page's steps bar shows it (8 Dec 2026, the user: the pop-up had "Documents"
 * lit while the page showed Admin sign-off), in the order of the tabs since 12 Dec 2026 (the user: "change the next
 * steps also accordingly"). No meeting step: meetings were taken off on 25 Nov 2026.
 */
export const OPEN_STEPS: readonly string[] = PROSPECT_STEPS;

type Run = "ASSIGN_OPS" | "ONBOARD" | "DOCUMENTS" | "WEALTH" | "FORMS" | "AGREEMENT";

/** What the pop-up says for each of the desk's tabs while something is still to do on it (12 Dec 2026, mockup approved). */
const DESK_STEP: Record<keyof DeskWork, { title: string; run: Run }> = {
  onboard: { title: "Fill in the onboard details", run: "ONBOARD" },
  documents: { title: "Upload the documents and send them to Compliance", run: "DOCUMENTS" },
  wealth: { title: "Fill in the wealth table and send it to Compliance", run: "WEALTH" },
  forms: { title: "Fill in the forms and send them to Compliance", run: "FORMS" },
};

/** Said for the tab Compliance turned something down on (12 Dec 2026). */
const TURNED_DOWN = "Compliance asked for more: fix it and send again";

/** The step the person opening a prospect has to do on it (4 Dec 2026), or null when it is someone else's. */
export type OpenStep = {
  title: string;
  /** Where on OPEN_STEPS the prospect stands. */
  at: number;
  /** The buttons that do the step, the main one last. */
  actions: { label: string; run: Run }[];
};

/**
 * Whether the Admin has signed the agreement once Compliance approved (11 Dec 2026; only the agreement since 13 Dec
 * 2026), and whether RM/Operations have sent it to the Admin, or the Admin sent it back. Each holder has their own since
 * 14 Dec 2026: signed is every holder's, sent every holder's sent or signed, rejected any one sent back, and toSign any
 * one with the Admin.
 */
export type Signing = { agreementSigned: boolean; sent: boolean; rejected: boolean; toSign?: boolean };

/**
 * Who has what to do on a prospect, by the desk opening it (4 Dec 2026, mockup approved): the Head of Operations assigns
 * an Operations person while there is none; the relationship manager or an assigned Operations person fills in and
 * sends the first of their tabs still to do, in tab order (12 Dec 2026): Onboard details, Documents, Wealth, Forms.
 * Nothing for Compliance (14 Dec 2026, the user: "why is this coming for comp? what review and decide"; chosen "No
 * pop-up for Compliance": they work from the KYC review queue), nor for anyone else, nor while it waits on someone else.
 */
export function openStepFor({ prospect, mayChange, me, role, headOfOperations, operations, signing, work }: {
  prospect: { status: string; complianceStatus: string | null; relationshipManagers?: { id: string }[];
    assignedTo?: { id: string } | null };
  mayChange: boolean;
  me: string;
  role: string | null | undefined;
  headOfOperations: boolean;
  /** The Operations people on the prospect; null while they are still being read. */
  operations: { id: string }[] | null;
  /** What the Admin has signed; null or left out while it is still being read. */
  signing?: Signing | null;
  /** Where the desk's four tabs stand; null or left out while it is still being read. */
  work?: DeskWork | null;
}): OpenStep | null {
  if (["DRAFT", "CONVERTED", "LOST"].includes(prospect.status)) return null;
  // The Admin signs off once Compliance approved (4 Dec 2026), then signs the agreement, alone for now (8 Dec 2026): its
  // two forms, each on its own tab (10 Dec 2026).
  if (role === "ADMIN") {
    if (prospect.complianceStatus === "ADMIN_REVIEW") {
      return { title: "Give the final sign-off", at: STEP_AT.adminSignOff, actions: [{ label: "Open Documents", run: "DOCUMENTS" }] };
    }
    // Only once RM/Operations have sent the forms (11 Dec 2026); any holder's waiting to be signed (14 Dec 2026).
    if (prospect.complianceStatus !== "APPROVED" || !signing || !(signing.toSign ?? signing.sent)) return null;
    return signingStep(signing);
  }
  if (role === "COMPLIANCE") return null;
  if (operations === null) return null;
  if (role === "OPERATIONS" && headOfOperations && operations.length === 0) {
    return { title: "Assign an Operations person", at: STEP_AT.onboard, actions: [{ label: "Assign Ops", run: "ASSIGN_OPS" }] };
  }
  const rms = prospect.relationshipManagers ?? (prospect.assignedTo ? [prospect.assignedTo] : []);
  const theirs = (role === "ADVISOR" && rms.some((one) => one.id === me))
    || (role === "OPERATIONS" && operations.some((one) => one.id === me));
  // Once the Admin has signed off, RM/Operations fill the agreement in and send it to the Admin (11 Dec 2026), and again
  // when the Admin sends it back.
  if (theirs && mayChange && prospect.complianceStatus === "APPROVED" && signing && !signing.sent) {
    return { title: signing.rejected ? "The Admin rejected the agreement: fix it and send it again"
      : "Fill in the agreement and send it to the Admin", at: STEP_AT.agreement,
    actions: [{ label: "Open Agreement", run: "AGREEMENT" }] };
  }
  if (!theirs || !mayChange || ["APPROVED", "ADMIN_REVIEW"].includes(prospect.complianceStatus ?? "") || !work) return null;
  // The first of their tabs still to do, whatever has gone to Compliance already (12 Dec 2026); nothing once all four are
  // handed in, as it then waits on Compliance.
  const first = firstToDo(work);
  if (first) {
    return { title: first.stands === "TURNED_DOWN" ? TURNED_DOWN : DESK_STEP[first.key].title, at: first.at,
      actions: [{ label: `Open ${first.label}`, run: DESK_STEP[first.key].run }] };
  }
  if (["MORE_DOCUMENTS", "REJECTED"].includes(prospect.complianceStatus ?? "")) {
    return { title: TURNED_DOWN, at: STEP_AT.documents, actions: [{ label: "Open Documents", run: "DOCUMENTS" }] };
  }
  return null;
}

/**
 * The Admin's step once Compliance approved and RM/Operations sent it: sign the agreement (13 Dec 2026, the user: "admin
 * will only sig agrement thats it"; each Self-Certification Form was signed too from 10 Dec 2026). Nothing once signed.
 */
function signingStep({ agreementSigned }: Signing): OpenStep | null {
  if (agreementSigned) return null;
  return { title: "Sign the Investment Advisory Agreement", at: STEP_AT.agreementSigned,
    actions: [{ label: "Open Agreement", run: "AGREEMENT" }] };
}
