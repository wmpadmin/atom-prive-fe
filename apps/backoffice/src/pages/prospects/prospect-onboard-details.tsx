import { ApiError } from "@atomprive/api-client";
import {
  convertProspect,
  getGetOnboardingCaseQueryKey,
  getGetProspectQueryKey,
  getListProspectsQueryKey,
  getOnboardingCase,
  saveOnboardingDraft,
  useGetOnboardingCase,
  useListProspectHolders,
  type AccountHolder,
  type CaseDetail,
  type HolderRow,
  type OnboardingApplication,
  type ProspectDetail,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, FileText } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useStaffUser } from "../../auth/session";
import { toFormErrors } from "../../lib/api-errors";
import { isTrust } from "../../lib/client-kind";
import { hasAnyAuthority } from "../../lib/permissions";
import {
  oneQuestionnaireEach,
  reviewApplication,
  stepOfField,
  toForm,
  type FormApplication,
  type FormEntity,
  type FormHolder,
} from "../onboarding/application";
import { companySteps } from "../onboarding/entity-steps";
import { buildFlow, formParts, type FlowStep } from "../onboarding/onboarding-flow";
import {
  AddressStep,
  BirthStep,
  BusinessStep,
  ContactStep,
  ExperienceStep,
  NameStep,
  NationalityStep,
  PepStep,
  SameAddressAs,
  SigningAuthorityStep,
  WealthStep,
  WorkStep,
} from "../onboarding/onboarding-steps";
import { SENTENCE_LABELS } from "../onboarding/onboarding-wizard";
import { ASKED, partKey } from "./onboard-complete";
import { OnboardDetailsSheet } from "./onboard-details-sheet";
import { useOverrideAsk } from "../../components/override-ask";
import { useSaveOrDiscard, type LeaveAsk } from "../../components/save-or-discard";
import { fillSpouses } from "./spouse-fill";
import { fillProspectCountry } from "./country-fill";

/** A holder's or beneficial owner's step components, by the last part of the step's id, as the onboarding pop-up has them. */
const holderSteps = {
  name: NameStep,
  birth: BirthStep,
  nationality: NationalityStep,
  address: AddressStep,
  contact: ContactStep,
  work: WorkStep,
  pep: PepStep,
  business: BusinessStep,
  wealth: WealthStep,
  experience: ExperienceStep,
} as const;


/**
 * The prospect's Onboard details tab (11 Dec 2026, the user: "the details we are asking during onboarding time ready to
 * onboard except risk and self form everything should be asked inside pc new tab called onboard details; rm / op can
 * fill those and save them"). The same onboarding details the client's "Ready to onboard" pop-up opens with, the same
 * sections, labels and order; saved with blanks; nothing submitted here. The Admin reads it.
 * Read only too once submitted, and while the agreement is with the Admin.
 *
 * <p>A prospect without onboarding details yet (no document uploaded) gets them at the first save, as the mockup the
 * user approved said: opening the tab changes nothing, so the prospect's status stays as it was until something is saved.
 *
 * <p>Next checks (12 Dec 2026, the user: "next button next ko le k ja rhaa even though agar koi must thing empyt hai ...
 * validation lgao yr"): a step's Next stays while a required box is empty and marks each one red; the step bars go back,
 * or on only past filled steps; and the page's Next below waits for every step, through `onGate`. The part chips (each
 * holder, Signing authority) open any time (14 Dec 2026, the user: "why cant i move to other client details?"). Only
 * on this tab: the client's onboarding pop-up keeps every step open (4 Dec 2026), as the user chose.
 *
 * <p>Saved, they read as the form, one page per holder, until a click on an answer opens its step again (13 Dec 2026, the
 * user: "once i submit the onb detail it should show me onb details in form format until unless i click and override
 * them"; Edit gone 14 Dec 2026, point 9).
 */
export function ProspectOnboardDetails({ detail, onGate, onLeave, startOnHolder = null }: {
  detail: ProspectDetail;
  /**
   * A joint holder just added on Account holders, by name (13 Dec 2026, the user: "agar maine new ah dala toh aga mai
   * next cliekc kru toh vo auto mujhe us ah ki onboarding details fill krne ko kahe"): the form opens on their steps.
   */
  startOnHolder?: string | null;
  /** Given the page Next's check while the form is shown: true when every step is filled, else it opens the first unfilled one. */
  onGate?: (check: (() => boolean) | null) => void;
  /** The tab's Save or discard question, for the page's tabs and Next (13 Dec 2026). */
  onLeave?: LeaveAsk;
}) {
  const user = useStaffUser();
  const row = detail.prospect;
  const caseId = detail.onboardingCaseId ?? null;
  const onboarding = useGetOnboardingCase<CaseDetail, ApiError>(caseId ?? "", { query: { enabled: Boolean(caseId) } });
  // A holder added or taken off since they were last read: the form waits for them as they are now, not as they were.
  const queryClient = useQueryClient();
  const outOfDate = Boolean(caseId) && Boolean(queryClient.getQueryState(getGetOnboardingCaseQueryKey(caseId ?? ""))?.isInvalidated);
  const desk = (user.activeRole === "ADVISOR" || user.activeRole === "OPERATIONS")
    && hasAnyAuthority(user, "ONBOARD_CLIENTS:CHANGE", "ONBOARD_CLIENTS:OWN_CLIENTS") && detail.mayChange;
  const open = row.status !== "LOST" && row.status !== "DRAFT" && row.status !== "CONVERTED";
  const starting = !caseId && desk && open;
  const holders = useListProspectHolders<HolderRow[], ApiError>(row.id, {
    query: { enabled: starting && row.clientType !== "ENTITY" },
  });

  let shown: { saved: OnboardingApplication; mayEdit: boolean; withTheAdmin: boolean } | ReactNode;
  if (caseId) {
    if (onboarding.isError) shown = <Alert tone="danger">{onboarding.error.message}</Alert>;
    else if (!onboarding.data || (outOfDate && onboarding.isFetching)) shown = <p className="text-sm text-ink-muted">Opening…</p>;
    else {
      const locked = onboarding.data.closed || onboarding.data.withTheAdmin;
      shown = { saved: onboarding.data.application, mayEdit: desk && !locked,
        withTheAdmin: onboarding.data.withTheAdmin };
    }
  }
  else if (!starting) shown = <p className="text-sm text-ink-muted">Nothing filled in yet.</p>;
  else if (row.clientType !== "ENTITY" && holders.isError) shown = <Alert tone="danger">{holders.error.message}</Alert>;
  else if (row.clientType !== "ENTITY" && !holders.data) shown = <p className="text-sm text-ink-muted">Opening…</p>;
  else shown = { saved: startingApplication(detail, holders.data ?? []), mayEdit: true, withTheAdmin: false };

  if (!shown || typeof shown !== "object" || !("saved" in shown)) return shown;
  // One form throughout: the first save starts their onboarding details, and the form carries on in them as it was.
  return <OnboardDetailsForm prospectId={row.id} prospectCountry={row.country ?? null} caseId={caseId} onGate={onGate} onLeave={onLeave}
    startOnHolder={startOnHolder} trust={isTrust(row)} {...shown} />;
}

/**
 * What their onboarding details start with, as converting the prospect fills them in on the server
 * ({@code OnboardingFromProspect.start}): the main holder's name, email, phone, date of birth and passport number and
 * each joint holder's, or the company's name. The relationship manager is the server's to choose, at the first save.
 */
function startingApplication(detail: ProspectDetail, joint: HolderRow[]): OnboardingApplication {
  const row = detail.prospect;
  const holder = (one: Partial<AccountHolder>) => one as AccountHolder;
  const entity = row.clientType === "ENTITY";
  return {
    clientType: entity ? "ENTITY" : "INDIVIDUAL",
    relationshipManagerId: null,
    holders: entity ? [] : [
      holder({ fullName: row.fullName, email: row.email ?? null, phone: row.phone ?? null,
        dateOfBirth: detail.dateOfBirth ?? null, idNumber: detail.passportNumber ?? null }),
      ...joint.map((one) => holder({ fullName: one.fullName, relationshipToPrimary: one.relationship, email: one.email,
        phone: one.phone, dateOfBirth: one.dateOfBirth, idNumber: one.passportNumber })),
    ],
    entity: entity ? ({ legalName: row.fullName, ...(isTrust(row) && { company: { form: "Trust" } }) } as OnboardingApplication["entity"]) : null,
  } as OnboardingApplication;
}

function OnboardDetailsForm({ prospectId, prospectCountry, caseId, saved, mayEdit, withTheAdmin, onGate, onLeave, startOnHolder, trust }: {
  prospectId: string;
  /** The prospect's Country, for the boxes still empty (14 Dec 2026). */
  prospectCountry: string | null;
  /** Opens for writing on this holder's first step (13 Dec 2026). */
  startOnHolder: string | null;
  /** A trust (27 Dec 2026): the steps are an entity's, named for a trust. */
  trust: boolean;
  /** Null until the first save starts their onboarding details. */
  caseId: string | null;
  saved: OnboardingApplication;
  mayEdit: boolean;
  withTheAdmin: boolean;
  onGate?: (check: (() => boolean) | null) => void;
  /** The tab's Save or discard question, for the page's tabs and Next (13 Dec 2026). */
  onLeave?: LeaveAsk;
}) {
  const queryClient = useQueryClient();
  // A spouse who is a joint holder is named in the other's details wherever empty (13 Dec 2026): on a form not saved
  // yet, on opening it for a holder just added, on opening the steps and with every change. Filled into saved details, it is a change
  // to save.
  const asSaved = useMemo(() => toForm(saved), [saved]);
  // A form not saved yet starts with the prospect's Country where the server fills saved ones (14 Dec 2026).
  const [application, setApplication] = useState<FormApplication>(() => (!caseId
    ? fillSpouses(fillProspectCountry(asSaved, prospectCountry))
    : startOnHolder && mayEdit ? fillSpouses(asSaved) : asSaved));
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(caseId ? asSaved : application));
  const dirty = JSON.stringify(application) !== savedJson;
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  // The steps, or the saved page (12 Dec 2026; Edit gone 14 Dec 2026, point 9: a click on an answer on the page opens its
  // step): details saved before open as the page; a fresh form opens to fill.
  const [editing, setEditing] = useState(!caseId || Boolean(startOnHolder && mayEdit));
  const writing = mayEdit && editing;
  const [formError, setFormError] = useState<string>();
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<ReadonlySet<string>>(() => new Set());
  const entity = application.clientType === "ENTITY";
  // The prospect's Country changed on Edit while the form is open (14 Dec 2026): it goes into the boxes still empty, as
  // the server would fill them on the next opening, so it is not a change to save.
  const [countryWas, setCountryWas] = useState(prospectCountry);
  if (countryWas !== prospectCountry) {
    setCountryWas(prospectCountry);
    if (mayEdit) {
      setApplication(fillProspectCountry(application, prospectCountry));
      setSavedJson(JSON.stringify(fillProspectCountry(JSON.parse(savedJson) as FormApplication, prospectCountry)));
    }
  }

  // Every holder and beneficial owner on the account, as the prospect names them.
  const everyone = (count: number) => new Set(Array.from({ length: count }, (_, index) => index));
  const review = useMemo(() => reviewApplication(application, undefined), [application]);
  const steps: FlowStep[] = buildFlow(application, review.steps, {
    askClientType: false,
    added: everyone(application.holders.length),
    addedOwners: everyone(application.beneficialOwners.length),
    finish: [],
  }).filter((step) => !step.question && ASKED.test(step.id))
    .map((step) => (trust ? { ...step, label: step.label.replace("Company", "Trust") } : step));
  const [currentId, setCurrentId] = useState(() => {
    const named = startOnHolder?.trim().toLowerCase();
    const at = named ? application.holders.findIndex((one) => one.fullName?.trim().toLowerCase() === named) : -1;
    const theirs = at > 0 ? steps.filter((step) => step.id.startsWith(`holder-${at}-`)) : [];
    return (theirs.find((step) => !step.complete) ?? theirs[0] ?? steps.find((step) => !step.complete) ?? steps[0])?.id ?? "";
  });
  const index = Math.max(0, steps.findIndex((step) => step.id === currentId));
  const current = steps[index];
  const parts = formParts(steps);
  const ofGroup = current ? steps.filter((step) => step.group === current.group) : [];
  const inGroup = ofGroup.findIndex((step) => step.id === current?.id) + 1;
  const doneInGroup = ofGroup.filter((step) => step.complete).length;

  // What is on screen, for the Save or discard question below.
  const latest = useRef({ application, dirty });
  useEffect(() => {
    latest.current = { application, dirty };
  }, [application, dirty]);
  // The onboarding details saved into: the prospect's, or those the first save starts.
  const savingIn = useRef(caseId);
  useEffect(() => {
    if (caseId) savingIn.current = caseId;
  }, [caseId]);
  // Started once, however many saves come before it answers.
  const starting = useRef<Promise<string> | null>(null);
  async function put(snapshot: FormApplication): Promise<FormApplication> {
    let into = savingIn.current;
    let sent = snapshot;
    const fresh = !into;
    if (!into) {
      // Started now (asking again answers with the same ones), with the relationship managers the server chose.
      starting.current ??= convertProspect(prospectId).then((converted) => converted.onboardingCaseId);
      try {
        into = await starting.current;
      } catch (caught) {
        starting.current = null;
        throw caught;
      }
      savingIn.current = into;
      const started = toForm((await getOnboardingCase(into)).application);
      sent = { ...snapshot, relationshipManagerId: started.relationshipManagerId,
        otherRelationshipManagers: started.otherRelationshipManagers };
    }
    const detail = await saveOnboardingDraft(into, sent);
    queryClient.setQueryData(getGetOnboardingCaseQueryKey(into), detail);
    if (fresh) {
      void queryClient.invalidateQueries({ queryKey: getGetProspectQueryKey(prospectId) });
      void queryClient.invalidateQueries({ queryKey: getListProspectsQueryKey().slice(0, 1) });
    }
    return sent;
  }
  // Nothing typed is saved on the way out any more (13 Dec 2026, the user: "Yes, krdo" to Save or discard, "Steps ask
  // too"): another step, another tab or another page asks first; the browser asks on close.
  // No Edit (14 Dec 2026, point 9): a saved answer is changed after "Override what was saved?", on the page or in the steps.
  const override = useOverrideAsk("Onboard details", { enabled: mayEdit });
  const { region: overrideRegion, dialog: overrideDialog } = override;
  const leaving = useSaveOrDiscard("Onboard details", {
    enabled: mayEdit,
    isDirty: () => mayEdit && latest.current.dirty,
    save,
    discard: () => {
      setApplication(JSON.parse(savedJson) as FormApplication);
      setServerErrors({});
      setFormError(undefined);
      override.reset();
    },
  });
  useEffect(() => {
    onLeave?.(leaving.ask);
    return () => onLeave?.(null);
  }, [onLeave, leaving.ask]);

  async function save(): Promise<boolean> {
    if (!mayEdit) return true;
    setFormError(undefined);
    setSaving(true);
    const snapshot = application;
    try {
      const sent = await put(snapshot);
      if (sent !== snapshot) {
        setApplication((one) => ({ ...one, relationshipManagerId: sent.relationshipManagerId,
          otherRelationshipManagers: sent.otherRelationshipManagers }));
      }
      setSavedJson(JSON.stringify(sent));
      setJustSaved(true);
      override.reset();
      return true;
    } catch (caught) {
      const errors = toFormErrors(caught);
      setServerErrors(errors.fields);
      setTouched((seen) => new Set([...seen, ...Object.keys(errors.fields)]));
      setFormError(errors.form ?? "Couldn't save. Try again.");
      // Opens the step with the first problem the server found, such as an email another client already has.
      const first = Object.keys(errors.fields)[0];
      const there = first ? stepOfField(first, entity) : undefined;
      if (there && steps.some((step) => step.id === there)) setCurrentId(there);
      return false;
    } finally {
      setSaving(false);
    }
  }

  // Back is always open; on, only past steps that are filled, so an empty required box is never left behind. Whoever
  // only reads them goes anywhere.
  const reachable = (to: number) => !writing || to <= index || steps.slice(index, to).every((step) => step.complete);
  const top = useRef<HTMLDivElement | null>(null);
  const guarded = useCallback((node: HTMLDivElement | null) => {
    top.current = node;
    return overrideRegion(node);
  }, [overrideRegion]);
  // `anyPart`: a part chip, which opens its part whatever is still empty before it (14 Dec 2026).
  function goTo(id: string, anyPart = false) {
    if (current && !current.complete) setTouched((seen) => new Set([...seen, ...current.fields]));
    setFormError(undefined);
    setJustSaved(false);
    if (!anyPart && !reachable(steps.findIndex((step) => step.id === id))) return;
    // Moving between steps doesn't ask (13 Dec 2026, the user): what is typed stays and is asked about on leaving the tab or page.
    setCurrentId(id);
  }
  // The page's Next: on when every step is filled, else the first unfilled step opens with its empty boxes red.
  useEffect(() => {
    if (!onGate) return;
    onGate(() => {
      const first = steps.find((step) => !step.complete);
      if (!mayEdit || !first) return true;
      setEditing(true);
      setTouched((seen) => new Set([...seen, ...first.fields]));
      setFormError(undefined);
      setJustSaved(false);
      setCurrentId(first.id);
      top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      return false;
    });
    return () => onGate(null);
  });

  const field = (id: string) => ({
    error: touched.has(id) ? (review.problems[id] ?? serverErrors[id]) : undefined,
    onBlur: () => setTouched((seen) => (seen.has(id) ? seen : new Set(seen).add(id))),
  });
  // Every change keeps one risk questionnaire for each account holder, named for them, as the pop-up does.
  function change(update: (one: FormApplication) => FormApplication) {
    setServerErrors({});
    setJustSaved(false);
    setApplication((one) => fillSpouses(oneQuestionnaireEach(update(one))));
  }
  const changeHolder = (at: number, patch: Partial<FormHolder>) =>
    change((one) => ({ ...one, holders: one.holders.map((holder, i) => (i === at ? { ...holder, ...patch } : holder)) }));
  const changeEntity = (patch: Partial<FormEntity>) => change((one) => ({ ...one, entity: { ...one.entity, ...patch } }));
  const changeOwner = (at: number, patch: Partial<FormHolder>) =>
    change((one) => ({ ...one, beneficialOwners: one.beneficialOwners.map((owner, i) => (i === at ? { ...owner, ...patch } : owner)) }));

  function renderStep(step: FlowStep) {
    const company = /^entity-(\w+)$/.exec(step.id)?.[1];
    if (company) {
      const CompanyStep = companySteps[company as keyof typeof companySteps];
      return CompanyStep ? <CompanyStep entity={application.entity} onChange={changeEntity} field={field} /> : null;
    }
    if (step.id === "signing") {
      return (
        <SigningAuthorityStep application={application}
          onChange={(patch) => change((one) => ({ ...one, signingAuthority: { ...one.signingAuthority, ...patch } }))}
          onHolder={changeHolder} field={field} />
      );
    }
    const [, kind, personIndex, part] = /^(holder|owner)-(\d+)-(\w+)$/.exec(step.id) ?? [];
    const at = Number(personIndex);
    const Step = holderSteps[part as keyof typeof holderSteps];
    if (!Step) return null;
    if (kind === "owner") {
      const owner = application.beneficialOwners[at];
      return owner ? <Step index={at} list="beneficialOwners" holder={owner} onChange={(patch: Partial<FormHolder>) => changeOwner(at, patch)} field={field} /> : null;
    }
    const holder = application.holders[at];
    if (!holder) return null;
    return <Step index={at} holder={holder} onChange={(patch: Partial<FormHolder>) => changeHolder(at, patch)} field={field} />;
  }

  // A joint holder's address can be copied from another holder's (8 Dec 2026). On this tab the copy sits at the right
  // of the Address heading, above the card, and only on that step (user, 13 Dec 2026: "right corner me rkho vo bhi card
  // k upar but tab hi dikhe jab hum address wle card p ho").
  function renderSameAddress(step: FlowStep) {
    const [, personIndex] = /^holder-(\d+)-address$/.exec(step.id) ?? [];
    const at = Number(personIndex);
    const holder = personIndex === undefined || at === 0 ? undefined : application.holders[at];
    if (!holder) return null;
    const others = application.holders.flatMap((one, i) => (i !== at && !one.details.skipped ? [{
      name: `${one.fullName?.trim() || `Holder ${i + 1}`} (${i === 0 ? "main holder" : "joint holder"})`,
      holder: one,
    }] : []));
    if (others.length === 0) return null;
    return (
      <fieldset key={step.id} disabled={!writing} className={cn("min-w-0", SENTENCE_LABELS)}>
        <SameAddressAs id={`holders[${at}].sameAddressAs`} holder={holder} others={others} onChange={(patch) => changeHolder(at, patch)} />
      </fieldset>
    );
  }

  // Client 1 · Raj K Mehta, Beneficial owner 1 · …, Company · …, Signing authority.
  const partLabel = (step: FlowStep) => {
    const client = /^Client (\d+)/.exec(step.group)?.[1];
    const owner = /^Beneficial owner (\d+)/.exec(step.group)?.[1];
    const label = client ? `${step.group} · ${application.holders[Number(client) - 1]?.fullName?.trim() ?? ""}`
      : owner ? `${step.group} · ${application.beneficialOwners[Number(owner) - 1]?.fullName?.trim() ?? ""}`
        : step.group.startsWith("Company") ? `${trust ? "Trust" : "Company"} · ${application.entity.legalName?.trim() || ""}`
          : step.label;
    return label.replace(/ · $/, "");
  };

  if (!current) return <p className="text-sm text-ink-muted">Nothing to fill in.</p>;
  const withAdmin = withTheAdmin && (
    <Alert tone="warning">The agreement is with the Admin, so these details can't be changed until the Admin signs it or sends it back.</Alert>
  );
  const chips = (
    <ol className="flex flex-wrap items-center gap-1.5 text-xs" aria-label="Parts of the onboarding details">
      {parts.map((part) => {
        const here = part.group === current.group;
        const label = partLabel(part.first);
        return (
          <li key={part.group}>
            <button type="button" onClick={() => goTo(part.first.id, true)} aria-current={here ? "step" : undefined}
              className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 transition-colors",
                here ? "border-primary-600 bg-primary-600 font-semibold text-on-accent"
                  : part.complete ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-500"
                    : "border-line bg-white text-ink-muted hover:border-primary-600 hover:text-ink")}>
              {label}{part.complete && !here && " ✓"}
              {!here && !part.complete && part.toFill > 0 && <span className="text-3xs opacity-70">{part.toFill} to fill</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );

  // Saved: the part chosen read as the form. A click on an answer opens its step (14 Dec 2026, the user picked "Click the
  // answer"): a saved one after "Override what was saved?", an empty one at once.
  if (!writing) {
    const part = parts.find((one) => one.group === current.group) ?? parts[0]!;
    const openAt = (sectionId: string) => {
      setJustSaved(false);
      setCurrentId(steps.find((step) => step.id === sectionId)?.id ?? ofGroup.find((step) => !step.complete)?.id ?? part.first.id);
      setApplication((one) => fillSpouses(one));
      setEditing(true);
    };
    const shownParts = new Set(ofGroup.map((step) => partKey(step.id)).filter((key): key is string => key !== null));
    return (
      <div ref={guarded} className="scroll-mt-24 space-y-4">
        {leaving.dialog}
        {overrideDialog}
        {withAdmin}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {chips}
          {mayEdit && (
            <div className="flex items-center gap-3">
              {justSaved && (
                <span role="status" className="flex items-center gap-1 text-xs font-medium text-emerald-700">
                  <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />Saved
                </span>
              )}
            </div>
          )}
        </div>
        <OnboardDetailsSheet application={application} parts={shownParts} title={partLabel(part.first)}
          onPick={mayEdit ? (sectionId, filled) => (filled ? override.ask(() => openAt(sectionId)) : openAt(sectionId)) : undefined} />
      </div>
    );
  }

  return (
    <div ref={guarded} className="scroll-mt-24 space-y-4">
      {leaving.dialog}
      {overrideDialog}
      {withAdmin}
      {chips}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ol className="flex flex-wrap gap-1.5" aria-label={`${current.group}: steps`}>
          {ofGroup.map((step) => {
            const here = step.id === current.id;
            return (
              <li key={step.id}>
                <button type="button" onClick={() => goTo(step.id)} aria-current={here ? "step" : undefined}
                  disabled={!reachable(steps.findIndex((one) => one.id === step.id))}
                  title={`${step.label}${step.complete ? " (complete)" : " (not complete yet)"}`}
                  className={cn("block h-1.5 w-9 rounded-full transition-colors disabled:cursor-not-allowed",
                    here ? "bg-primary-600" : step.complete ? "bg-emerald-500" : "bg-slate-200 hover:bg-slate-300")}>
                  <span className="sr-only">{step.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <p className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
          Step {inGroup} of {ofGroup.length} · {doneInGroup} complete
        </p>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div>
          <p className="text-xs font-semibold tracking-wider text-primary-600 uppercase">{current.group}</p>
          <h2 className="mt-1 text-xl font-bold">{current.label}</h2>
        </div>
        {renderSameAddress(current)}
      </div>
      {formError && <Alert tone="danger">{formError}</Alert>}
      <fieldset key={current.id} disabled={!writing} className={cn("min-w-0 rounded-2xl border border-line px-5 py-5 sm:px-6", SENTENCE_LABELS)}>
        {renderStep(current)}
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" className="rounded-full" onClick={() => goTo(steps[index - 1]!.id)} disabled={index === 0 || saving}>
          <ArrowLeft aria-hidden="true" />
          Back
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          {mayEdit && current.fields.length > 0 && (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
              {current.fields.length === 1 ? "1 required detail here is still empty."
                : `${current.fields.length} required details here are still empty.`}
            </span>
          )}
          {mayEdit && (
            <span role="status" className="flex items-center gap-1 text-xs font-medium text-ink-muted">
              {saving ? "Saving…" : dirty ? "Unsaved changes" : justSaved ? (
                <span className="flex items-center gap-1 text-emerald-700"><Check aria-hidden="true" className="size-3.5" strokeWidth={3} />Saved</span>
              ) : null}
            </span>
          )}
          {/* Save keeps it and shows it read as the form; a click on an answer there opens it again (14 Dec 2026). */}
          {mayEdit && (
            <Button variant="secondary" className="rounded-full" disabled={saving}
              onClick={() => {
                if (dirty) void save().then((kept) => { if (kept) setEditing(false); });
                else {
                  override.reset();
                  setEditing(false);
                }
              }}>
              <FileText aria-hidden="true" />
              Save
            </Button>
          )}
          {index < steps.length - 1 && (
            <Button className="rounded-full" onClick={() => goTo(steps[index + 1]!.id)} disabled={saving}>
              Next
              <ArrowRight aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
