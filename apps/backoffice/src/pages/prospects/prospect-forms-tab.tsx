import { ApiError } from "@atomprive/api-client";
import {
  getGetOnboardingCaseQueryKey,
  saveOnboardingDraft,
  useGetOnboardingCase,
  useGetProspect,
  type CaseDetail,
  type ProspectDetail,
} from "@atomprive/api-client/backoffice";
import { Alert, Badge, Button, cn, useProtectFile } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FileText, Save, Send } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useStaffUser } from "../../auth/session";
import { useOverrideAsk } from "../../components/override-ask";
import { useSaveOrDiscard, type LeaveAsk } from "../../components/save-or-discard";
import { lockedPaperName, saveLockedFile } from "../../lib/download";
import { formatDateTime } from "../../lib/labels";
import { hasAnyAuthority } from "../../lib/permissions";
import { oneQuestionnaireEach, reviewApplication, stepOfField, toForm, type FormApplication } from "../onboarding/application";
import {
  RiskAbilityStep,
  RiskDeclarationStep,
  RiskExclusionsStep,
  RiskKnowledgeStep,
  RiskLeverageStep,
  RiskResultStep,
  RiskToleranceStep,
} from "../onboarding/risk-profile-steps";
import { ENTITY_RISK_STEPS, RISK_STEPS, type FormRiskProfile } from "../onboarding/risk-profiling";
import { ProspectSelfCertification } from "./agreement-word";
import { RiskResultCards } from "./risk-result-cards";
import {
  prospectFormFileUrl,
  prospectFormsKey,
  profileWord,
  sendProspectForms,
  stateLabel,
  useProspectForms,
  type FormFile,
  type HolderForm,
  type HolderForms,
} from "./prospect-forms-api";

const tone = (form: HolderForm) =>
  form.state === "APPROVED" ? "success" : form.state === "REJECTED" ? "danger" : form.state === "WAITING" ? "info"
    : form.state === "CHANGED" ? "warning" : "neutral";

/**
 * The prospect's Forms tab (11 Dec 2026, the user's approved mockup v2): each holder's Risk Profiling Questionnaire and
 * Self-Certification Form, filled in a step at a time on the onboarding details by RM/Operations and sent to Compliance,
 * who approve or reject each one; the model the approved questionnaires pick; and the Admin's signature on each holder's
 * self-certification, which ended the tab row before (the same form).
 */
export function ProspectFormsTab({ prospectId, entity, onLeave }: { prospectId: string; entity: boolean; onLeave?: LeaveAsk }) {
  const user = useStaffUser();
  const queryClient = useQueryClient();
  const forms = useProspectForms(prospectId);
  const [holderAt, setHolderAt] = useState(0);
  const [open, setOpen] = useState<"RISK_PROFILE" | "SELF_CERT" | null>(null);
  // The opened form, shown on top: the page moves up to it as it opens.
  const opened = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) opened.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [open]);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [sent, setSent] = useState<string>();
  const protect = useProtectFile();
  // The open questionnaire's Save or discard question (13 Dec 2026): another holder, another form, Send to Compliance
  // and the page's own tabs ask it first.
  const formAsk = useRef<((go: () => void) => void) | null>(null);
  const setFormAsk = useCallback<LeaveAsk>((ask) => {
    formAsk.current = ask;
    onLeave?.(ask);
  }, [onLeave]);
  const leaveThen = (go: () => void) => (formAsk.current ? formAsk.current(go) : go());
  const desk = (user.activeRole === "ADVISOR" || user.activeRole === "OPERATIONS")
    && hasAnyAuthority(user, "ONBOARD_CLIENTS:CHANGE", "ONBOARD_CLIENTS:OWN_CLIENTS");

  const view = forms.data;
  const holders = view?.holders ?? [];
  const holder: HolderForms | undefined = holders[Math.min(holderAt, Math.max(0, holders.length - 1))];
  // Approved self-certifications are read only for good, as the server keeps them (11 Dec 2026).
  const lockedCerts = useMemo(() => new Set((view?.holders ?? [])
    .filter((one) => one.forms.some((form) => form.form === "SELF_CERT" && form.state === "APPROVED"))
    .map((one) => (view?.entity ? "entity" : `h${one.index}`))), [view]);
  const toSend = holders.flatMap((one) => one.forms.filter((form) => form.asked
    && (form.state === "NOT_SENT" || form.state === "CHANGED" || form.state === "REJECTED")));

  async function send() {
    setProblem(undefined);
    setSent(undefined);
    setSending(true);
    try {
      queryClient.setQueryData(prospectFormsKey(prospectId), await sendProspectForms(prospectId));
      setSent(`Sent to Compliance · ${formatDateTime(new Date().toISOString())}`);
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "That couldn't be sent.");
    } finally {
      setSending(false);
    }
  }

  if (forms.isPending) return <p className="text-sm text-ink-muted">Opening the forms…</p>;
  if (forms.isError) return <Alert tone="danger">The forms couldn't be loaded.</Alert>;
  if (!view?.stage || holders.length === 0) {
    return (
      <section className="rounded-2xl border border-line bg-white px-6 py-5">
        <h2 className="text-lg font-bold">Forms</h2>
        <p className="mt-2 text-sm text-ink-muted">Nothing yet: the forms open once documents have started.</p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      {/* The opened form on top of the tab, above the forms list (14 Dec 2026, the user: "it should come on top"; chosen
          "Opened form on top"), the page moved to it. */}
      {holder && open && (
        <div ref={opened} className="scroll-mt-28 space-y-3">
          {/* The way back to the forms list, above either form (14 Dec 2026, the user: "why there is no option to go back?",
              then "same here also" for the risk form; chosen "'Back to forms' above the form"). Asks Save or Discard first
              when something is unsaved. */}
          <button type="button" onClick={() => leaveThen(() => setOpen(null))}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-muted hover:text-primary-700">
            <ArrowLeft aria-hidden="true" className="size-4" />
            Back to forms
          </button>
          {open === "RISK_PROFILE" ? (
            <RiskForm key={holder.customerId} prospectId={prospectId} entity={view.entity} index={view.entity ? 0 : holder.index}
              name={holder.name} readOnly={!desk || holder.forms.some((form) => form.form === "RISK_PROFILE" && form.state === "APPROVED")}
              onSaved={() => void queryClient.invalidateQueries({ queryKey: prospectFormsKey(prospectId) })} onLeave={setFormAsk} />
          ) : (
            <ProspectSelfCertification prospectId={prospectId} entity={entity} locked={lockedCerts}
              holderKey={view.entity ? "entity" : `h${holder.index}`} onLeave={setFormAsk} />
          )}
        </div>
      )}
      {view.model && <ModelCard model={view.model} />}
      <section aria-labelledby="prospect-forms" className="rounded-2xl border border-line bg-white px-6 py-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* The holders' buttons right after the title, not under it (12 Dec 2026, the user). */}
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="prospect-forms" className="text-lg font-bold">Forms</h2>
            {holders.length > 1 && (
              <div role="tablist" aria-label="Account holders" className="flex flex-wrap gap-2">
                {holders.map((one, at) => (
                  <button key={one.customerId} type="button" role="tab" aria-selected={one === holder}
                    onClick={() => leaveThen(() => { setHolderAt(at); setOpen(null); })}
                    className={cn("rounded-full border px-3.5 py-1.5 text-sm font-semibold",
                      one === holder ? "border-primary-600 bg-primary-600 text-white" : "border-line bg-white text-ink hover:bg-canvas")}>
                    {one.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          {desk && (
            <Button size="sm" disabled={sending || toSend.length === 0} onClick={() => leaveThen(() => void send())}>
              <Send aria-hidden="true" className="size-4" />{sending ? "Sending…" : "Send to Compliance"}
            </Button>
          )}
        </div>
        {problem && <div className="mt-3"><Alert tone="danger">{problem}</Alert></div>}
        {sent && <p className="mt-3 text-xs font-semibold text-emerald-700" aria-live="polite">✓ {sent}</p>}
        {/* The holder's risk result under their name, once their questionnaire has answers (14 Dec 2026, the user: "put
            cards here?"; chosen "Under Janey / Jack"); not while the questionnaire is open on top, which shows them. */}
        {holder && open !== "RISK_PROFILE" && holder.forms.some((form) => form.form === "RISK_PROFILE" && form.started) && (
          <HolderRiskCards prospectId={prospectId} index={view.entity ? 0 : holder.index} />
        )}
        {holder && (
          <div className="mt-4 overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-sm">
              <thead className="bg-canvas text-left text-xs tracking-wide text-ink-muted uppercase">
                <tr>
                  <th className="px-4 py-2 font-semibold">Form</th>
                  <th className="px-4 py-2 font-semibold">Progress</th>
                  <th className="px-4 py-2 font-semibold">Result</th>
                  <th className="px-4 py-2 font-semibold">Status</th>
                  <th className="px-4 py-2 font-semibold">Compliance</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody>
                {holder.forms.map((form) => {
                  return (
                    <tr key={form.form} className={cn("border-t border-line align-top", open === form.form && "bg-primary-50/40")}>
                      <td className="px-4 py-3 font-semibold">{form.title}</td>
                      <td className="px-4 py-3">
                        {!form.asked ? <span className="text-ink-muted">Not asked</span>
                          : form.complete ? <span className="text-emerald-700">Complete</span>
                          // Nothing saved yet: the server's one stand-in line isn't an answer count (13 Dec 2026).
                          : !form.started ? <span className="text-ink-muted">Not started</span>
                          : <span className="text-amber-700" title={form.firstMissing ?? undefined}>
                            {form.missing} {form.missing === 1 ? "answer" : "answers"} missing</span>}
                      </td>
                      <td className="px-4 py-3">
                        {form.form === "RISK_PROFILE" ? (form.profile ? profileWord[form.profile] : <span className="text-ink-muted">—</span>)
                          : <span className="text-ink-muted">—</span>}
                      </td>
                      <td className="px-4 py-3">{form.asked ? <Badge tone={tone(form)}>{stateLabel(form)}</Badge> : null}</td>
                      <td className="px-4 py-3 text-xs">
                        {form.decidedAt ? (
                          <>
                            {form.state === "REJECTED" && form.reason && <p className="text-sm text-red-700">"{form.reason}"</p>}
                            {form.state === "APPROVED" && form.reason && <p className="text-sm">"{form.reason}"</p>}
                            <p className="text-ink-muted">{formatDateTime(form.decidedAt)}{form.decidedBy ? ` by ${form.decidedBy}` : ""}</p>
                          </>
                        ) : form.sentAt && form.state === "WAITING" ? (
                          <p className="text-ink-muted">Sent {formatDateTime(form.sentAt)}{form.sentBy ? ` by ${form.sentBy}` : ""}</p>
                        ) : <span className="text-ink-muted">—</span>}
                        <FileChips prospectId={prospectId} files={form.files}
                          onOpen={(file) => protect({ name: lockedPaperName(file.fileName), of: { prospectId },
                            save: () => saveLockedFile(prospectFormFileUrl(prospectId, file.id), lockedPaperName(file.fileName)) })} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {form.asked && (
                          <Button size="sm" variant={open === form.form ? "primary" : "secondary"}
                            onClick={() => leaveThen(() => setOpen(open === form.form ? null : form.form))}>
                            {open === form.form ? "Close" : desk && form.state !== "APPROVED" && form.state !== "WAITING" ? "Open"
                              : "View"}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

/** A holder's risk result as the questionnaire's three cards show it, read from the saved onboarding details. */
function HolderRiskCards({ prospectId, index }: { prospectId: string; index: number }) {
  const prospect = useGetProspect<ProspectDetail, ApiError>(prospectId);
  const caseId = prospect.data?.onboardingCaseId ?? null;
  const onboarding = useGetOnboardingCase<CaseDetail, ApiError>(caseId ?? "", { query: { enabled: Boolean(caseId) } });
  const saved = onboarding.data?.application;
  const profile = useMemo(() => (saved ? toForm(saved).riskProfiles[index] : undefined), [saved, index]);
  if (!profile) return null;
  return <RiskResultCards profile={profile} />;
}

/** Compliance's files on a form, each downloaded locked. */
function FileChips({ files, onOpen }: { prospectId: string; files: FormFile[]; onOpen: (file: FormFile) => void }) {
  if (files.length === 0) return null;
  return (
    <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Compliance's files">
      {files.map((file) => (
        <li key={file.id}>
          <button type="button" onClick={() => onOpen(file)}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 py-0.5 text-xs text-primary-700 hover:underline">
            <FileText aria-hidden="true" className="size-3.5" />{file.fileName}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The model the account starts on, from the approved questionnaires (11 Dec 2026). */
function ModelCard({ model }: { model: NonNullable<ReturnType<typeof useProspectForms>["data"]>["model"] & object }) {
  const word = model.profile ? profileWord[model.profile] : null;
  const title = !word ? "No profile to pick from"
    : model.models.length === 1 ? model.models[0]!.name
    : model.models.length === 0 ? `No model for ${word}`
    : `${model.models.length} models for ${word}`;
  return (
    <section aria-label="Model for this account" className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-line bg-white px-6 py-4">
      <div>
        <p className="text-xs font-semibold tracking-wider text-ink-muted uppercase">Model for this account</p>
        <p className="mt-0.5 text-xl font-bold">{title}</p>
        <p className="mt-0.5 text-xs text-ink-muted">
          {word && model.fromHolder ? `${model.fromHolder} · ${word}` : model.fromHolder ?? ""}
          {model.models.length > 1 ? ` · ${model.models.map((one) => one.name).join(", ")}` : ""}
        </p>
      </div>
      {model.pickedAt && <Badge tone={model.models.length === 1 ? "success" : "warning"}>
        {model.models.length === 1 ? `Picked ${formatDateTime(model.pickedAt)}` : "The PM picks"}</Badge>}
    </section>
  );
}

/**
 * One holder's Risk Profiling Questionnaire, a step at a time as the onboarding pop-up asks it, typed into the onboarding
 * details. Read only to anyone but RM/Operations, and once Compliance approve it. Since 13 Dec 2026 as the other prospect
 * tabs (the user: "Yes, same as others"): kept only by Save, which locks it; Edit opens it again; one with answers opens
 * read only; another step, form, holder, tab or page asks Save or discard first. Until then it saved once typing paused.
 */
export function RiskForm({ prospectId, entity, index, name, readOnly, onSaved, onLeave }: {
  prospectId: string;
  entity: boolean;
  index: number;
  name: string;
  readOnly: boolean;
  onSaved: () => void;
  /** The questionnaire's Save or discard question, for the tab and the page (13 Dec 2026). */
  onLeave?: LeaveAsk;
}) {
  const queryClient = useQueryClient();
  const prospect = useGetProspect<ProspectDetail, ApiError>(prospectId);
  const caseId = prospect.data?.onboardingCaseId ?? null;
  const onboarding = useGetOnboardingCase<CaseDetail, ApiError>(caseId ?? "", { query: { enabled: Boolean(caseId) } });
  const [draft, setDraft] = useState<FormApplication | null>(null);
  const [draftFor, setDraftFor] = useState<string | null>(null);
  // What the server has, to tell unsaved answers from saved ones and to put them back.
  const [savedJson, setSavedJson] = useState<string | null>(null);
  if (onboarding.data && caseId && draftFor !== caseId) {
    const form = toForm(onboarding.data.application);
    setDraftFor(caseId);
    setDraft(form);
    setSavedJson(JSON.stringify(form));
  }
  const current = useRef<FormApplication | null>(null);
  useEffect(() => {
    current.current = draft;
  }, [draft]);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [problem, setProblem] = useState<string>();
  async function save(): Promise<boolean> {
    const now = current.current;
    if (!now || !caseId) return true;
    const json = JSON.stringify(now);
    if (json === savedJson) return true;
    setSaving(true);
    try {
      const detail = await saveOnboardingDraft(caseId, now);
      queryClient.setQueryData(getGetOnboardingCaseQueryKey(caseId), detail);
      setSavedJson(json);
      setSavedAt(new Date());
      override.reset();
      setProblem(undefined);
      onSaved();
      return true;
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "That couldn't be saved.");
      return false;
    } finally {
      setSaving(false);
    }
  }
  const dirty = draft !== null && savedJson !== null && JSON.stringify(draft) !== savedJson;

  const locked = readOnly || Boolean(onboarding.data?.submittedAt) || Boolean(onboarding.data?.withTheAdmin);
  // Open to answer, with no Edit (14 Dec 2026, point 9): changing a saved answer asks "Override what was saved?" first.
  const writing = !locked;
  const override = useOverrideAsk(`${name}'s questionnaire`, { enabled: !locked });
  const { region: overrideRegion, dialog: overrideDialog } = override;
  const leaving = useSaveOrDiscard(`${name}'s questionnaire`, {
    enabled: !locked,
    isDirty: () => !locked && current.current !== null && savedJson !== null && JSON.stringify(current.current) !== savedJson,
    save,
    discard: () => {
      if (savedJson === null) return;
      const back = JSON.parse(savedJson) as FormApplication;
      current.current = back;
      setDraft(back);
      setProblem(undefined);
      override.reset();
    },
  });
  useEffect(() => {
    onLeave?.(leaving.ask);
    return () => onLeave?.(null);
  }, [onLeave, leaving.ask]);
  // Moving between steps doesn't ask (13 Dec 2026, the user): what is typed stays and is asked about on leaving the tab or page.
  const goTo = (place: number) => {
    if (place !== at) setAt(place);
  };
  const steps = entity ? ENTITY_RISK_STEPS : RISK_STEPS;
  const [at, setAt] = useState(0);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const problems = useMemo(() => (draft ? reviewApplication(draft, undefined).problems : {}), [draft]);
  const prefix = `riskProfiles[${index}].`;
  const open = (key: string) => Object.keys(problems).filter((field) => field.startsWith(prefix)
    && stepOfField(field, entity) === `risk-${index}-${key}`).length;
  const field = (id: string) => ({
    error: touched.has(id) ? problems[id] : undefined,
    onBlur: () => setTouched((seen) => (seen.has(id) ? seen : new Set(seen).add(id))),
  });

  function change(patch: Partial<FormRiskProfile>) {
    if (!writing || !current.current) return;
    const base = current.current;
    const profiles = base.riskProfiles.map((one, place) => (place === index ? { ...one, ...patch } : one));
    const next = entity ? { ...base, riskProfiles: profiles } : oneQuestionnaireEach({ ...base, riskProfiles: profiles });
    current.current = next;
    setDraft(next);
  }

  const profile = draft?.riskProfiles[index];
  const step = steps[at];
  const owners = draft ? draft.beneficialOwners.map((owner, place) => owner.fullName?.trim() || `Beneficial owner ${place + 1}`) : [];

  return (
    <section aria-labelledby="risk-form" className="rounded-2xl border border-line bg-white px-6 py-5">
      {leaving.dialog}
      {overrideDialog}
      <p className="text-xs font-bold tracking-widest text-primary-700 uppercase">Risk Profiling Questionnaire · {name}</p>
      <h2 id="risk-form" className="text-lg font-bold">{step?.[1]}</h2>
      {!caseId || onboarding.isPending ? <p className="mt-3 text-sm text-ink-muted">Opening the questionnaire…</p>
        : onboarding.isError ? <div className="mt-3"><Alert tone="danger">The onboarding details couldn't be loaded.</Alert></div>
        : !profile ? <p className="mt-3 text-sm text-ink-muted">No questionnaire for this holder yet.</p>
        : (
          <>
            {/* The step buttons under the heading, as on the Self-Certification Form (14 Dec 2026, the user: "this should be
                on top"; chosen "Under the heading"), then the client's risk result, on every step (13 Dec 2026). */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {steps.map(([key, title], place) => {
                const left = open(key);
                return (
                  <button key={key} type="button" onClick={() => goTo(place)}
                    className={cn("rounded-full px-3 py-1 text-xs font-semibold",
                      place === at ? "bg-primary-600 text-white" : left === 0 ? "bg-emerald-50 text-emerald-800" : "bg-canvas text-ink-muted hover:text-ink")}>
                    {title}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs text-ink-muted">Step {at + 1} of {steps.length}</p>
            <RiskResultCards profile={profile} />
            <fieldset ref={overrideRegion} disabled={!writing} className="mt-4 min-w-0">
              {step && <RiskStepBody part={step[0]} index={index} profile={profile} onChange={change} field={field} entity={entity} owners={owners} />}
            </fieldset>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <p className="text-xs font-semibold" aria-live="polite">
                {problem ? <span className="text-red-700">{problem}</span>
                  : saving ? <span className="text-ink-muted">Saving…</span>
                  : dirty ? <span className="text-ink-muted">Unsaved changes</span>
                  : savedAt ? <span className="text-emerald-700">✓ Saved {formatDateTime(savedAt.toISOString())}</span>
                  : null}
              </p>
              {/* Back · Save · Next; Save grey while nothing is unsaved, no Edit (14 Dec 2026, point 9). */}
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" disabled={at === 0} onClick={() => goTo(at - 1)}>Back</Button>
                {!locked && (
                  <Button variant="secondary" size="sm" disabled={!dirty || saving} onClick={() => void save()}>
                    <Save aria-hidden="true" />Save
                  </Button>
                )}
                <Button size="sm" disabled={at >= steps.length - 1} onClick={() => goTo(at + 1)}>Next</Button>
              </div>
            </div>
          </>
        )}
    </section>
  );
}

/** One step of the questionnaire, as the onboarding pop-up shows it (an entity's has steps of its own). */
function RiskStepBody({ part, entity, owners, ...props }: {
  part: string;
  index: number;
  profile: FormRiskProfile;
  onChange: (patch: Partial<FormRiskProfile>) => void;
  field: (id: string) => { error: string | undefined; onBlur: () => void };
  entity: boolean;
  owners: string[];
}) {
  switch (part) {
    case "knowledge": return entity ? <RiskKnowledgeStep {...props} owners={owners} /> : <RiskKnowledgeStep {...props} />;
    case "ability": return <RiskAbilityStep {...props} entity={entity} />;
    case "tolerance": return <RiskToleranceStep {...props} />;
    case "result": return <RiskResultStep {...props} />;
    case "profile": return <RiskResultStep {...props} withDeclaration={false} />;
    case "exclusions": return <RiskExclusionsStep {...props} />;
    case "declaration": return <RiskDeclarationStep {...props} />;
    case "leverage": return <RiskLeverageStep {...props} entity={entity} />;
    default: return null;
  }
}
