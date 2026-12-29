import { ApiError } from "@atomprive/api-client";
import {
  useGetOnboardingCase,
  useGetProspectDocuments,
  useGetProspectWealth,
  type CaseDetail,
  type DocumentsView,
  type WealthView,
} from "@atomprive/api-client/backoffice";
import { checksOf } from "./holder-count";
import { onboardComplete } from "./onboard-complete";
import { useProspectForms, type FormsView } from "./prospect-forms-api";
import { approvedOf, decisionOf, sentAtOf } from "./wealth-stands";

/**
 * The way to being a client, in the order of the prospect's tabs (12 Dec 2026, the user: "change the next steps also
 * accordingly", mockup approved): the dots of the next-step pop-up and the steps bar at the top of the prospect page.
 * Account holders, Pricing and Call notes are not steps (the user chose "Not a step" for Account holders).
 */
export const PROSPECT_STEPS = ["World-Check", "Onboard details", "Documents", "Wealth", "Forms", "Compliance",
  "Admin sign-off", "Agreement", "Agreement signed", "Client"] as const;

/**
 * Where each step sits on PROSPECT_STEPS. Agreement signed after Agreement (13 Dec 2026, the user: "yaha admin doc sign
 * of hoga fr aggrement fr aggre sign hoga f client"): the agreement filled in and sent, then the Admin's signature.
 */
export const STEP_AT = { worldCheck: 0, onboard: 1, documents: 2, wealth: 3, forms: 4, compliance: 5, adminSignOff: 6,
  agreement: 7, agreementSigned: 8, client: 9 } as const;

/**
 * Where one of the desk's own tabs stands: something still to fill in or send, something Compliance turned down, or all
 * of it handed in. Null while it is being read, or when this desk can't read it.
 */
export type Stands = "TO_DO" | "TURNED_DOWN" | "DONE";

/** The four tabs RM/Operations fill in and send, in tab order. */
export type DeskWork = { onboard: Stands | null; documents: Stands | null; wealth: Stands | null; forms: Stands | null };

export const DESK_TABS = [
  { key: "onboard", tab: "onboard-details", label: "Onboard details", at: STEP_AT.onboard },
  { key: "documents", tab: "documents", label: "Documents", at: STEP_AT.documents },
  { key: "wealth", tab: "wealth", label: "Wealth", at: STEP_AT.wealth },
  { key: "forms", tab: "forms", label: "Forms", at: STEP_AT.forms },
] as const;

export type DeskTab = (typeof DESK_TABS)[number];

/** The first of the desk's tabs, in tab order, with something still to do on it; null once all four are handed in. */
export function firstToDo(work: DeskWork): (DeskTab & { stands: Stands }) | null {
  for (const one of DESK_TABS) {
    const stands = work[one.key];
    if (stands === "TO_DO" || stands === "TURNED_DOWN") return { ...one, stands };
  }
  return null;
}

/**
 * The checklist papers, read as Approve everything reads them on the server (only those owed before onboarding and on the
 * holder's own list): handed in once a copy is approved, or sent and not decided yet; a paper with nothing handed in but
 * a copy Compliance rejected or asked again for is turned down.
 */
export function papersStand(view: DocumentsView): Stands {
  let toDo = false;
  let turnedDown = false;
  for (const holder of view.holders) {
    const marked = new Map(checksOf(view.checks, holder).map((check) => [check.paperId, check.availability]));
    for (const paper of holder.papers) {
      // Nor a paper the desk added beyond the list (13 Dec 2026): theirs to send when they choose.
      if (paper.afterOnboarding || paper.offList || paper.addedBy || paper.section === "ASKED") continue;
      const handedIn = paper.uploads
        ? paper.files.some((file) => file.reviewState === "APPROVED" || (file.reviewState === "AWAITING_REVIEW" && file.sentAt))
        : marked.get(paper.paperId ?? "") === "OK";
      if (handedIn) continue;
      if (paper.files.some((file) => file.reviewState === "REJECTED" || file.reviewState === "RE_UPLOAD_REQUESTED")) turnedDown = true;
      else toDo = true;
    }
  }
  return turnedDown ? "TURNED_DOWN" : toDo ? "TO_DO" : "DONE";
}

/** Every holder's wealth table sent (8 Dec 2026: every holder's is a must); one Compliance rejected is turned down. */
export function wealthStands(view: WealthView): Stands {
  if (approvedOf(view)) return "DONE";
  if (view.holders.some((holder) => decisionOf(holder).decision === "REJECTED")) return "TURNED_DOWN";
  return view.holders.length > 0 && view.holders.every((holder) => sentAtOf(holder)) ? "DONE" : "TO_DO";
}

/** Each holder's forms that are asked for, sent (11 Dec 2026); one Compliance rejected is turned down. */
export function formsStand(view: FormsView): Stands {
  const forms = view.holders.flatMap((holder) => holder.forms).filter((form) => form.asked);
  if (forms.some((form) => form.state === "REJECTED")) return "TURNED_DOWN";
  return forms.some((form) => form.state === "NOT_SENT" || form.state === "CHANGED") ? "TO_DO" : "DONE";
}

/**
 * Where the steps bar stands: the step lit, -1 while still being read (every step grey), past the end once a client.
 * Before the agreement it is the first of the desk's tabs still to do, then Compliance once all four are handed in.
 * Once approved, Agreement while RM/Operations fill it in, Agreement signed once it is with the Admin to sign.
 */
export function stepsBarAt(prospect: { status: string; complianceStatus: string | null; worldCheck?: string | null;
  onboardingStage?: string | null }, work: DeskWork | null, agreementSent = false): { current: number; failed: boolean } {
  if (prospect.status === "CONVERTED") return { current: PROSPECT_STEPS.length, failed: false };
  if (prospect.status === "DRAFT" || prospect.worldCheck === "PENDING" || prospect.worldCheck === "STOPPED") {
    return { current: STEP_AT.worldCheck, failed: prospect.worldCheck === "STOPPED" };
  }
  if (prospect.complianceStatus === "APPROVED") return { current: agreementSent ? STEP_AT.agreementSigned : STEP_AT.agreement, failed: false };
  if (prospect.complianceStatus === "ADMIN_REVIEW") return { current: STEP_AT.adminSignOff, failed: false };
  if (!work) return { current: -1, failed: false };
  const first = firstToDo(work);
  if (first) return { current: first.at, failed: false };
  return { current: STEP_AT.compliance, failed: prospect.onboardingStage === "REJECTED" };
}

/**
 * The dot the next-step pop-up lights: the steps bar's (12 Dec 2026, the user: "Make them match"), so the pop-up and the
 * bar above the tabs never light different steps, on any desk. Compliance's review, for one, lights the desk's step still
 * to do when papers went to Compliance before it was done. The step's own place only once past the end (a client). Null
 * while the bar is still being read, so the pop-up waits instead of moving its dot.
 */
export function popUpAt(stepAt: number, bar: { current: number }): number | null {
  if (bar.current < 0) return null;
  return bar.current < PROSPECT_STEPS.length ? bar.current : stepAt;
}

/**
 * Reads where the desk's four tabs stand on a prospect, with the same queries the tabs use, so a save or a send on a tab
 * moves the pop-up and the steps bar on. Null while any of it is still being read. Nothing is read before the onboarding
 * record exists (the first save on Onboard details starts it): Onboard details is then still to do, and comes first.
 */
export function useDeskWork(prospectId: string, caseId: string | null, enabled: boolean, wealthToo: boolean): DeskWork | null {
  const reading = enabled && Boolean(prospectId) && Boolean(caseId);
  const onboarding = useGetOnboardingCase<CaseDetail, ApiError>(caseId ?? "", { query: { enabled: reading, retry: false } });
  const papers = useGetProspectDocuments<DocumentsView, ApiError>(prospectId, { query: { enabled: reading, retry: false } });
  const wealth = useGetProspectWealth<WealthView, ApiError>(prospectId, { query: { enabled: reading && wealthToo, retry: false } });
  const forms = useProspectForms(prospectId, reading);
  if (!enabled) return null;
  if (!caseId) return { onboard: "TO_DO", documents: null, wealth: null, forms: null };
  if ([onboarding, papers, forms, ...(wealthToo ? [wealth] : [])].some((query) => query.isLoading)) return null;
  return {
    onboard: onboarding.data ? (onboardComplete(onboarding.data.application) ? "DONE" : "TO_DO") : null,
    documents: papers.data ? papersStand(papers.data) : null,
    wealth: wealthToo && wealth.data ? wealthStands(wealth.data) : null,
    forms: forms.data ? formsStand(forms.data) : null,
  };
}
