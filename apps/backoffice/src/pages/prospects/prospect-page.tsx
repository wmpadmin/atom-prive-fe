import { ApiError } from "@atomprive/api-client";
import { useGetProspect, useGetProspectAgreement, type ProspectDetail } from "@atomprive/api-client/backoffice";
import { Button, cn } from "@atomprive/ui";
import {
  ArrowLeft, ArrowRight, Banknote, Bookmark, CalendarDays, ClipboardList, FileCheck, FileText, Info, KeyRound, NotebookPen, Pencil,
  FolderOpen, Landmark, ShieldCheck, Signature, Star, Tag, Users, UsersRound, type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useStaffUser } from "../../auth/session";
import { hasAuthority } from "../../lib/permissions";
import type { LeaveAsk } from "../../components/save-or-discard";
import { mayOpenScreen } from "../../lib/screen-access";
import { PRICING, WEALTH_SHEET } from "./wealth-and-agreement";
import { countryName } from "../../lib/countries";
import { isTrust, kindOfClient } from "../../lib/client-kind";
import { formatDate, formatDateTime } from "../../lib/labels";
import { ProspectPipeline } from "./next-step";
import { AskPaperButton, ProspectAskedLines } from "./paper-asks";
import { JustSavedDialog, OpenStepDialog, type JustSaved } from "./next-step-popup";
import { openStepFor } from "./next-step-for";
import { popUpAt, stepsBarAt, useDeskWork } from "./prospect-progress";
import { AssignOperationsDialog } from "../clients/assign-operations-dialog";
import { OPERATIONS_KEY, useOperationsAssigned } from "../clients/operations-assignments";
import { ByDefaultTag } from "../clients/staff-stack";
import { useQueryClient } from "@tanstack/react-query";
import { CallNotes } from "./call-notes";
import { ComplianceRatings } from "./compliance-ratings";
import { EntityParties } from "./entity-parties";
import { TrustAccounts } from "./trust-accounts";
import { TrustPortalAccess } from "./trust-portal-access";
import { TrustParties } from "./trust-parties";
import { ProspectAgreement } from "./prospect-agreement";
import { ProspectFormsTab } from "./prospect-forms-tab";
import { signingOf, type AgreementState } from "./agreement-holders";
import { ProspectDocumentsTab } from "./prospect-documents-tab";
import { ProspectHolders } from "./prospect-holders";
import { ProspectWealth } from "./prospect-wealth";
import { ProspectPricing } from "./prospect-pricing";
import { ProspectOnboardDetails } from "./prospect-onboard-details";
import { nextStepTab, previousStepTab } from "./next-tab";
import { ProspectForm } from "./prospect-form";
import { withCompliance } from "./prospect-labels";
import { useMarkProspectOpened } from "./prospect-news";
import { ProspectWorldCheck } from "./prospect-world-check";
import { LOST_REASONS, OPEN_STATUSES, shownStatus } from "./prospect-labels";
import { LostDialog, Muted, Reopen } from "./prospect-panel";
import { rmNames, rmsOf } from "./relationship-managers";

type Tab = "details" | "world-check" | "holders" | "people" | "documents" | "wealth" | "pricing" | "onboard-details" | "agreement" | "rating" | "accounts" | "portal-access" | "forms" | "call-notes";

/**
 * One prospect on a page of its own (22 Nov 2026): the firm found the side panel too tight, the ownership graph above
 * all. Its details, its people and owners (entities), its follow-ups and the email box each a tab; the actions across
 * the top, all alike, with the one that is open marked. Back returns to the list where it was left.
 */
export function ProspectPage() {
  const { id = "" } = useParams();
  const location = useLocation();
  const user = useStaffUser();
  const prospect = useGetProspect<ProspectDetail, ApiError>(id);
  // A link from the bell names the tab to open on (?tab=call-notes).
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(location.search).get("tab") as Tab | null) ?? "details");
  // The open tab's Save or discard question (13 Dec 2026, Onboard details and Wealth): every move to another tab asks it
  // first when something there isn't saved.
  const leaveAsk = useRef<((go: () => void) => void) | null>(null);
  const setLeaveAsk = useCallback<LeaveAsk>((ask) => {
    leaveAsk.current = ask;
  }, []);
  const leaveThen = (go: () => void) => (leaveAsk.current ? leaveAsk.current(go) : go());
  const moveTo = (to: Tab) => leaveThen(() => setTab(to));
  // A link may name the tab (?tab=call-notes); follow the address when it changes, not only on the first visit.
  useEffect(() => {
    const asked = new URLSearchParams(location.search).get("tab") as Tab | null;
    if (!asked) return;
    if (leaveAsk.current) leaveAsk.current(() => setTab(asked));
    else setTab(asked);
  }, [location.search]);
  const [losing, setLosing] = useState(false);
  const [editing, setEditing] = useState(false);
  // The list's own address, search and tab, carried here so Back puts the reader where they were.
  const back = `/prospective-clients${(location.state as { list?: string } | null)?.list ?? ""}`;
  // Just added from the list (4 Dec 2026): the next step, said once in a pop-up. Taken off the history entry so going
  // back and forward, or reloading, doesn't show it again.
  const navigate = useNavigate();
  const [justSaved, setJustSaved] = useState<JustSaved | null>(() => (location.state as { added?: JustSaved } | null)?.added ?? null);
  // The opener's own next step, each time the prospect is opened (4 Dec 2026), unless it was just added.
  const opsOn = useOperationsAssigned({ prospectIds: [id] }, Boolean(id));
  const [stepClosed, setStepClosed] = useState(false);
  // Where the agreement stands, read while it is being filled, sent and signed (11 Dec 2026): what RM/Operations send,
  // and what the Admin still has to sign once it is sent.
  const signingNow = ["ADMIN", "ADVISOR", "OPERATIONS"].includes(user.activeRole ?? "")
    && prospect.data?.prospect.complianceStatus === "APPROVED" && prospect.data.prospect.status !== "CONVERTED";
  const agreementNow = useGetProspectAgreement<AgreementState, ApiError>(id, { query: { enabled: signingNow } });
  // Every holder's agreement together (14 Dec 2026, one each): what is left to send, and to sign.
  const signing = agreementNow.data ? signingOf(agreementNow.data) : null;
  // A bell notice names the holder whose agreement was sent (?tab=agreement&holder=…).
  const holderAsked = new URLSearchParams(location.search).get("holder");
  // Where RM/Operations' four tabs stand (12 Dec 2026, the user: "change the next steps also accordingly"): the next-step
  // pop-up and the steps bar follow the tab order. Not read on a draft, a client, or before or after a World-Check stop.
  const shown = prospect.data?.prospect;
  const work = useDeskWork(id, prospect.data?.onboardingCaseId ?? null,
    Boolean(shown) && !["DRAFT", "CONVERTED"].includes(shown?.status ?? "") && !["PENDING", "STOPPED"].includes(shown?.worldCheck ?? ""),
    mayOpenScreen(user, WEALTH_SHEET));
  // Opened, so nothing on it is new to the reader on Prospective Clients any more (19 Dec 2026).
  useMarkProspectOpened(id, Boolean(shown));
  const [assigningOps, setAssigningOps] = useState(false);
  // The tab the Head of Operations' Next on Details goes to once somebody is assigned (11 Dec 2026).
  const [thenTab, setThenTab] = useState<Tab | null>(null);
  // A joint holder added on Account holders, by name, till Next opens their onboarding details (13 Dec 2026, the user:
  // "agar maine new ah dala toh aga mai next cliekc kru toh vo auto mujhe us ah ki onboarding details fill krne ko kahe").
  const [addedHolder, setAddedHolder] = useState<string | null>(null);
  const [onboardOn, setOnboardOn] = useState<string | null>(null);
  const tabBar = useRef<HTMLDivElement>(null);
  // Onboard details' Next waits for every step to be filled (12 Dec 2026, the user: "validation lgao yr").
  const onboardGate = useRef<(() => boolean) | null>(null);
  const setOnboardGate = useCallback((check: (() => boolean) | null) => {
    onboardGate.current = check;
  }, []);
  const queryClient = useQueryClient();
  useEffect(() => {
    const state = location.state as { list?: string; added?: JustSaved } | null;
    if (state?.added) {
      void navigate(`${location.pathname}${location.search}`, { replace: true, state: { list: state.list ?? "" } });
    }
  }, [location.state, location.pathname, location.search, navigate]);

  const detail = prospect.data;
  const row = detail?.prospect;
  if (prospect.isError) {
    return (
      <div className="space-y-4">
        <BackLink to={back} />
        <p className="text-sm text-red-700">{prospect.error.status === 404 ? "That prospect isn't there." : prospect.error.message}</p>
      </div>
    );
  }
  if (!detail || !row) return <p className="text-sm text-ink-muted">Opening…</p>;

  const open = OPEN_STATUSES.includes(row.status);
  const draft = row.status === "DRAFT";
  const entity = row.clientType === "ENTITY";
  // Every tab on the Compliance desk, read only (14 Dec 2026, the user: "make all the tabs visible to comp but read only"),
  // in place of 24 Nov 2026's Documents, Wealth and Agreement kept off it. They decide in the KYC review queue; nothing
  // here saves, sends, uploads or decides for them (the screen is View only for them on the server too).
  const compliance = user.activeRole === "COMPLIANCE";
  // Stopped at World-Check, the prospect opens on its World-Check tab alone (11 Dec 2026, the user: "only one tab will
  // be there where they can see the decision and attached doc").
  const stopped = row.worldCheck === "STOPPED";
  // Where the prospect stands, on the steps bar and in the next-step pop-up alike (12 Dec 2026).
  const bar = stepsBarAt(row, work, Boolean(signing?.sent));
  const worldCheckTab = { id: "world-check" as const, label: "World-Check", icon: ShieldCheck };
  const tabs: { id: Tab; label: string; icon: LucideIcon }[] = stopped ? [worldCheckTab] : [
    { id: "details", label: "Details", icon: FileText },
    // Compliance's World-Check decisions and what the desk sent them, after Details (11 Dec 2026, the user: "world check
    // tab should be before to account holder"). Prospects from before World-Check have none.
    ...(row.worldCheck === "CLEARED" ? [worldCheckTab] : []),
    // The onboarding details but the risk questionnaire and the self-certification, filled in here by RM/Operations
    // (11 Dec 2026, the user: "everything should be asked inside pc new tab called onboard details"); right after
    // Details and World-Check since the Next button came (11 Dec 2026, "Details first" chosen from the mockup).
    ...(!draft ? [{ id: "onboard-details" as const, label: "Onboard details", icon: ClipboardList }] : []),
    ...(entity ? [{ id: "people" as const, label: "Stakeholders", icon: Users }] : []),
    // A joint account's other holders (23 Nov 2026), named before converting so each hands in their documents.
    ...(!entity ? [{ id: "holders" as const, label: "Account holders", icon: Users }] : []),
    // Filled in bit by bit from the day they are added (23 Nov 2026), on screen or from the Excel template.
    // Uploaded and sent to Compliance from the day they are added (23 Nov 2026).
    // The Wealth tab follows the permission matrix's Wealth accumulation sheet line (8 Dec 2026): hidden at No access.
    { id: "documents" as const, label: "Documents", icon: FolderOpen },
    ...(mayOpenScreen(user, WEALTH_SHEET) ? [{ id: "wealth" as const, label: "Wealth", icon: Landmark }] : []),
    // Pricing, after Wealth (9 Dec 2026): the permission matrix's Pricing line alone decides who sees it, on every desk.
    ...(mayOpenScreen(user, PRICING) ? [{ id: "pricing" as const, label: "Pricing", icon: Tag }] : []),
    // Meetings and Activity log were taken off (25 Nov 2026): each contact is on Call notes.
    { id: "call-notes", label: "Call notes", icon: NotebookPen },
    // No Send email tab (12 Dec 2026, the user: "remove email also ... everything").
    // Signed by the Admin here once Compliance and the Admin's sign-off approve everything (only the Admin for now, 8 Dec 2026).
    // The last tab since 26 Nov 2026, as it is the last step. Two tabs since 10 Dec 2026, one for each of the two forms
    // (the user: "2 form hai aggrement k"), each signed by the Admin on its own.
    // Forms (11 Dec 2026, the user: "make a tab called forms"): each holder's risk questionnaire and self-certification,
    // sent to Compliance; just before the agreement, and the Self-Certification Form tab that ended the row is gone, as it
    // was the same form ("self form jo end tab hai voh hta do"): the Admin signs each holder's in Forms.
    ...(!draft ? [{ id: "forms" as const, label: "Forms", icon: FileCheck }] : []),
    // Named Agreement alone on the tab (12 Dec 2026, the user: "rename keep agrremetnname only").
    { id: "agreement" as const, label: "Agreement", icon: Signature },
    // Compliance's rating with their final approval (30 Dec 2026), read only; not a step, like World-Check.
    ...(!draft ? [{ id: "rating" as const, label: "Rating", icon: Star }] : []),
    // A trust's three IDs and its bank accounts, and who around it signs in for it, once its agreement is signed (29 Dec
    // 2026, the firm's brief).
    ...(isTrust(row) ? [
      { id: "accounts" as const, label: "Accounts", icon: Banknote },
      { id: "portal-access" as const, label: "Portal access", icon: KeyRound },
    ] : []),
  ];
  const current = tabs.some((one) => one.id === tab) ? tab : tabs[0].id;
  // The Head of Operations' own desk (11 Dec 2026, the user: "this button should only be visible to head of op"): Assign
  // Ops on the Client details card, and their Next on Details asks for an Operations person first while only the Heads
  // by default look after the prospect ("as a op it should ask me to first assign the op person first").
  const headOfOps = user.activeRole === "OPERATIONS" && Boolean(user.headOfOperations) && Boolean(opsOn.data?.mayAssign) && open;
  const nobodyChosen = Boolean(opsOn.data)
    && (Boolean(opsOn.data?.byDefault?.includes(id)) || (opsOn.data?.prospects[id] ?? []).length === 0);
  const nextTab = stopped ? undefined : nextStepTab(tabs, current);
  const backTab = stopped ? undefined : previousStepTab(tabs, current);
  const openTab = (to: Tab) => leaveThen(() => {
    setOnboardOn(null);
    setTab(to);
    tabBar.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  const goNext = (to: Tab) => {
    if (current === "details" && headOfOps && nobodyChosen) {
      setThenTab(to);
      setAssigningOps(true);
      return;
    }
    // Saved or put back first, then the Next check reads what is kept.
    leaveThen(() => {
      if (current === "onboard-details" && onboardGate.current && !onboardGate.current()) return;
      setOnboardOn(null);
      setTab(to);
      tabBar.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  // The top kept compact (12 Dec 2026, the user: "upar ki thori space hta do thora compact krdo"): a smaller header,
  // steps bar and tabs, closer together, so the tab's own content starts higher.
  return (
    <div className="space-y-3">
      <BackLink to={back} />

      <header className="space-y-3 rounded-2xl border border-line bg-white px-5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-100 text-base font-bold text-primary-700">
              {initials(row.fullName)}
            </span>
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-2.5 text-2xl font-bold">
                {row.fullName}
                <span className={cn("rounded-full px-3 py-0.5 text-sm font-semibold", shownStatus(row.status, row.worldCheck).pill)}>{shownStatus(row.status, row.worldCheck).label}</span>
              </h1>
              <p className="mt-0.5 text-sm text-ink-soft">
                {[kindOfClient(row), detail.customerCode, rmNames(row) || "No RM yet"]
                  .filter(Boolean).join(" • ")}
              </p>
            </div>
          </div>
          {/* All alike: none of them is the obvious next step for every prospect. The one that is open is marked. No Log
              follow-up (12 Dec 2026, the user: "log follow up hta do"); the next follow-up date is set in Edit. */}
          <div className="flex flex-wrap gap-2">
            {draft && detail.mayChange && <Action onClick={() => setEditing(true)} active={editing}>Complete details</Action>}
            {detail.mayChange && !draft && !stopped && row.status !== "CONVERTED" && <Action icon={Pencil} onClick={() => setEditing(true)} active={editing}>Edit</Action>}
            {detail.mayChange && open && <Action icon={Bookmark} onClick={() => setLosing(true)} active={losing}>Mark as inactive</Action>}
            {detail.mayChange && row.status === "LOST" && !stopped && <Reopen id={row.id} />}
            {/* Compliance ask a paper by a date from here too (14 Dec 2026, the user: "comp k pc wale tab p button dedo";
                mockup approved), while the prospect is still being onboarded. */}
            {compliance && open && !stopped && detail.onboardingCaseId && hasAuthority(user, "APPROVE_ONBOARDING:CHANGE") && (
              <AskPaperButton prospectId={row.id} />
            )}
            {row.status === "CONVERTED" && detail.onboardingCaseId && !row.onboardingStage && (
              <Link to={`/onboarding/${detail.onboardingCaseId}`}
                className="inline-flex h-9 items-center rounded-lg border border-line px-3.5 text-sm font-semibold text-ink hover:bg-canvas">
                Open their onboarding
              </Link>
            )}
          </div>
        </div>
        {draft && (
          <p className="rounded-lg bg-canvas px-3 py-2 text-sm text-ink-soft">
            A draft: nobody is following it up yet. Add an email or phone to start.
          </p>
        )}
      </header>

      {!stopped && <ProspectPipeline at={bar} />}

      {/* What Compliance asked for by a date with no file yet (13 Dec 2026, mockup approved), on every tab. */}
      {!stopped && row.status !== "CONVERTED" && (
        <ProspectAskedLines prospectId={row.id} enabled={Boolean(detail.onboardingCaseId)}
          mayUpload={detail.mayChange && user.activeRole !== "ADMIN"} />
      )}

      <div ref={tabBar} role="tablist" aria-label="About this prospect" className="flex scroll-mt-28 gap-1.5 overflow-x-auto pb-1">
        {tabs.map((one) => (
          <button key={one.id} type="button" role="tab" aria-selected={current === one.id} onClick={() => moveTo(one.id)}
            className={cn("inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-semibold whitespace-nowrap",
              current === one.id ? "border-primary-600 bg-primary-600 text-white" : "border-line bg-white text-ink hover:bg-canvas")}>
            <one.icon aria-hidden="true" className="size-4" />
            {one.label}
          </button>
        ))}
      </div>

      {current === "details" && (
        <div className="grid items-start gap-5">
          <div className="space-y-4">
            <section aria-labelledby="client-details" className="rounded-2xl border border-line bg-white px-6 py-5">
              <div className="flex items-center justify-between gap-3">
                <h2 id="client-details" className="flex items-center gap-2.5 text-lg font-bold">
                  <Info aria-hidden="true" className="size-6 rounded-full bg-primary-600 p-1 text-white" />
                  Client details
                </h2>
                {headOfOps && (
                  // The usual button size (12 Dec 2026, the user: "yeh button bda kro").
                  <Button variant="secondary" onClick={() => { setThenTab(null); setAssigningOps(true); }}>
                    <UsersRound aria-hidden="true" />
                    Assign Ops
                  </Button>
                )}
              </div>
              <dl className="mt-3 text-sm">
                <Row label="Reference">{row.reference}</Row>
                <Row label="Client type">{kindOfClient(row)}</Row>
                <Row label={rmsOf(row).length > 1 ? "Relationship managers" : "Relationship manager"}>{rmNames(row) || <Muted>Nobody yet</Muted>}</Row>
                <Row label="Operations">
                  {opsOn.data?.byDefault?.includes(id) ? <ByDefaultTag />
                    : (opsOn.data?.prospects[id] ?? []).map((one) => one.fullName).join(", ") || <Muted>{opsOn.isPending ? "…" : "Nobody yet"}</Muted>}
                </Row>
                <Row label="Email">{row.email ?? <Muted>None given</Muted>}</Row>
                {!entity && <Row label="Date of birth">{detail.dateOfBirth ? formatDate(detail.dateOfBirth) : <Muted>None given</Muted>}</Row>}
                {!entity && <Row label="Passport number">{detail.passportNumber ?? <Muted>None given</Muted>}</Row>}
                <Row label="Country">{row.country ? countryName(row.country) : <Muted>Not said</Muted>}</Row>
                <Row label="Phone number">{row.phone ?? <Muted>None given</Muted>}</Row>
                {detail.lostReason && <Row label="Inactive because">{LOST_REASONS[detail.lostReason]}</Row>}
              </dl>
            </section>
            <p className="flex items-center gap-2.5 rounded-xl border border-line bg-slate-50 px-5 py-3 text-sm text-ink-soft">
              <CalendarDays aria-hidden="true" className="size-4 text-primary-700" />
              Added on {formatDateTime(detail.createdAt)} by {detail.createdBy}
            </p>
          </div>
        </div>
      )}

      {/* Its own cards on the page, as a client's Family group tab is laid out (24 Nov 2026). */}
      {current === "holders" && (
        <ProspectHolders prospectId={row.id} onboardingCaseId={detail.onboardingCaseId ?? null} mainName={row.fullName} mainEmail={row.email ?? null} mainPhone={row.phone ?? null}
          mainDateOfBirth={detail.dateOfBirth ?? null} mainPassport={detail.passportNumber ?? null}
          mayChange={detail.mayChange && (open || draft)}
          mayMakeMain={user.activeRole === "OPERATIONS" && detail.mayChange && (open || draft) && !signing?.anySent}
          onAdded={setAddedHolder} />
      )}

      {current === "world-check" && (
        <ProspectWorldCheck prospectId={row.id} mayChange={detail.mayChange}
          onSentAgain={() => void navigate(back, { state: { notice: withCompliance(row.fullName) } })} />
      )}

      {current === "rating" && <ComplianceRatings prospectId={row.id} />}

      {!["details", "holders", "world-check", "rating"].includes(current) && (
      <section className="rounded-2xl border border-line bg-white px-6 py-5">
        {current === "people" && (isTrust(row)
          ? <TrustParties prospectId={row.id} mayChange={detail.mayChange && (open || draft)}
              emailsOf={row.status === "CONVERTED" && detail.mayChange && (user.activeRole === "ADVISOR" || user.activeRole === "ADMIN") ? (detail.customerId ?? null) : null} />
          : <EntityParties prospectId={row.id} entityName={row.fullName} mayChange={detail.mayChange && (open || draft)} startOn="flow" />
        )}
        {current === "documents" && <ProspectDocumentsTab detail={detail} readOnly={compliance} />}
        {current === "agreement" && (
          <ProspectAgreement key={holderAsked ?? "main"} prospectId={row.id} entity={entity} holder={holderAsked} onLeave={setLeaveAsk} />
        )}
        {current === "accounts" && (
          <TrustAccounts customerId={row.status === "CONVERTED" ? (detail.customerId ?? null) : null} />
        )}
        {current === "portal-access" && (
          <TrustPortalAccess customerId={row.status === "CONVERTED" ? (detail.customerId ?? null) : null} />
        )}
        {current === "forms" && <ProspectFormsTab prospectId={row.id} entity={entity} onLeave={setLeaveAsk} />}
        {current === "wealth" && <ProspectWealth prospectId={row.id} prospectName={row.fullName} onLeave={setLeaveAsk} />}
        {current === "pricing" && <ProspectPricing prospectName={row.fullName} />}
        {current === "onboard-details" && <ProspectOnboardDetails detail={detail} onGate={setOnboardGate} onLeave={setLeaveAsk} startOnHolder={onboardOn} />}
        {current === "call-notes" && <CallNotes prospectId={row.id} mayWrite={detail.mayChange && !draft && !compliance} readOnly={compliance} />}
      </section>
      )}

      {/* Next at the bottom of every tab, on every desk, naming where it goes (11 Dec 2026, the user: "every desk so they
          know what is the action on them"). Compliance's own action is in the KYC review queue, after their last tab.
          At the end of the page, right after the tab, in the shape of every other button (12 Dec 2026, the user: "button
          ko last p rkho yr and rectangle shape me", chose "At the end of the page" over the fixed bar tried that day).
          Back to the step before at the left, Next at the right (12 Dec 2026, the user: "add back button also"). */}
      {!stopped && (backTab || nextTab || compliance) && (
        <div className="flex items-center justify-between gap-3">
          {backTab ? (
            <Button variant="secondary" onClick={() => openTab(backTab.id)}>
              <ArrowLeft aria-hidden="true" />
              Back: {backTab.label}
            </Button>
          ) : <span />}
          {current === "holders" && addedHolder && tabs.some((one) => one.id === "onboard-details") ? (
            <Button onClick={() => leaveThen(() => {
              setOnboardOn(addedHolder);
              setAddedHolder(null);
              setTab("onboard-details");
              tabBar.current?.scrollIntoView({ behavior: "smooth", block: "start" });
            })}>
              Next: {addedHolder}'s onboard details
              <ArrowRight aria-hidden="true" />
            </Button>
          ) : !nextTab && !compliance ? null : nextTab ? (
            <Button onClick={() => goNext(nextTab.id)}>
              {/* The Head of Ops' Next names what it opens first (12 Dec 2026, the user: "assign op likha ho for HO"):
                  Assign Ops, while nobody but the Heads by default looks after the prospect; then the tab. */}
              Next: {current === "details" && headOfOps && nobodyChosen ? "Assign Ops" : nextTab.label}
              <ArrowRight aria-hidden="true" />
            </Button>
          ) : (
            <Button onClick={() => void navigate("/kyc")}>
              Next: KYC review queue
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
        </div>
      )}

      <LostDialog open={losing} detail={detail} onClose={() => setLosing(false)} />
      {editing && (
        <ProspectForm open editing={detail} onlyMine={false} me={user.id} onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            // A draft completed goes to Compliance for World-Check: closed to everyone till then (10 Dec 2026).
            if (saved.prospect.worldCheck === "PENDING") void navigate(back, { state: { notice: withCompliance(saved.prospect.fullName) } });
            else void prospect.refetch();
          }} />
      )}
      {justSaved && (
        <JustSavedDialog name={row.fullName} saved={justSaved} mayChange={detail.mayChange}
          // Closing it closes the opener's next step too (8 Dec 2026): the same step, not said twice.
          onClose={() => { setJustSaved(null); setStepClosed(true); }}
          onNext={() => {
            setJustSaved(null);
            setStepClosed(true);
            if (justSaved === "DRAFT") setEditing(true);
            else moveTo("onboard-details");
          }} />
      )}
      {(() => {
        const found = justSaved || stepClosed || stopped ? null : openStepFor({
          prospect: row, mayChange: detail.mayChange, me: user.id, role: user.activeRole,
          headOfOperations: Boolean(user.headOfOperations),
          // The Heads there by default (11 Dec 2026) are still asked to assign somebody.
          operations: opsOn.data ? (opsOn.data.byDefault?.includes(id) ? [] : (opsOn.data.prospects[id] ?? [])) : null,
          signing,
          work,
        });
        // Its dot is the steps bar's (12 Dec 2026, the user: "Make them match").
        const at = found && popUpAt(found.at, bar);
        const step = found && at !== null ? { ...found, at } : null;
        return step && (
          <OpenStepDialog name={row.fullName} step={step} onClose={() => setStepClosed(true)}
            onRun={(run) => {
              setStepClosed(true);
              if (run === "ASSIGN_OPS") setAssigningOps(true);
              else if (run === "ONBOARD") moveTo("onboard-details");
              else if (run === "DOCUMENTS") moveTo("documents");
              else if (run === "WEALTH") moveTo("wealth");
              else if (run === "FORMS") moveTo("forms");
              else if (run === "AGREEMENT") moveTo("agreement");
            }} />
        );
      })()}
      <AssignOperationsDialog open={assigningOps} kind="prospect"
        records={[{ id, fullName: row.fullName, people: opsOn.data?.prospects[id] ?? [], byDefault: opsOn.data?.byDefault?.includes(id) }]}
        onClose={() => { setAssigningOps(false); setThenTab(null); }}
        onAssigned={() => {
          setAssigningOps(false);
          void queryClient.invalidateQueries({ queryKey: OPERATIONS_KEY });
          // Assigned from Next on Details: on to the tab Next named.
          if (thenTab) openTab(thenTab);
          setThenTab(null);
        }} />
    </div>
  );
}

function BackLink({ to }: { to: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-primary-700">
      <ArrowLeft aria-hidden="true" className="size-4" />
      Back to Prospective Clients
    </Link>
  );
}

function Action({ onClick, active, icon: Icon, children }: { onClick: () => void; active: boolean; icon?: LucideIcon; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={cn("inline-flex h-9 items-center gap-2 rounded-lg border px-3.5 text-sm font-semibold",
        active ? "border-primary-600 bg-primary-50 text-primary-700" : "border-line bg-white text-ink hover:bg-canvas")}>
      {Icon && <Icon aria-hidden="true" className="size-4" />}
      {children}
    </button>
  );
}

/** One line of the details card: the label on the left, ruled off from the next. */
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(7rem,14rem)_1fr] gap-x-4 border-b border-line py-2 last:border-b-0">
      <dt className="text-ink-soft">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** The letters in the round badge: the first of each of two words, or the first three of a one-word name. */
function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? "?").slice(0, 3).toUpperCase();
}
