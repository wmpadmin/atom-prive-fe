import { ApiError } from "@atomprive/api-client";
import { SigningAs } from "../../components/signature";
import { MobileNumberInput } from "../../components/mobile-number-input";
import {
  getListProspectPartiesQueryKey,
  getGetProspectQueryKey,
  getListProspectsQueryKey,
  getGetClientManagementOverviewQueryKey,
  useAddProspect,
  useCheckProspectDuplicates,
  useGetPartySettings,
  useListProspectAssignees,
  useUpdateProspect,
  type PartySettings,
  type ProspectDetail,
  type ProspectRequest,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, cn, DateInput, Dialog, Field, TextArea, TextInput } from "@atomprive/ui";
import {
  assignOperations,
  OPERATIONS_KEY,
  operationsChanges,
  removeOperationsFromProspect,
  useOperationsAssigned,
} from "../clients/operations-assignments";
import { OperationsPicker } from "../clients/operations-picker";
import { StaffPicker } from "../clients/staff-picker";
import { rmsOf, type AssigneeChoice } from "./relationship-managers";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { saveStaged, StagedParties, type StagedParty } from "./entity-parties";
import { TrustPeopleBox } from "./trust-parties";
import { requestOf as stakeholderOf, rolesIn, stillNeeded, type TrustPerson } from "./trust-roles";
import { useStaffUser } from "../../auth/session";
import { CountrySelect } from "../../components/country-select";
import { mobileNumberMessage } from "../../lib/mobile-numbers";
import { isTrust } from "../../lib/client-kind";

type Draft = {
  fullName: string;
  clientType: "INDIVIDUAL" | "ENTITY";
  /** A trust (27 Dec 2026): an entity in every step, and named Trust. */
  trust: boolean;
  email: string;
  phone: string;
  /** ISO two-letter code, or empty when not said (scope §10). */
  country: string;
  /** Empty until chosen: a draft may be kept without it (22 Nov 2026). */
  /** Every relationship manager on them, in order, the first leading (29 Nov 2026). */
  relationshipManagers: string[];
  nextFollowUp: string;
  notes: string;
  /** An individual's, yyyy-mm-dd, or empty (11 Dec 2026). */
  dateOfBirth: string;
  passportNumber: string;
};

/** The kinds of client offered (Trust since 27 Dec 2026). */
const CLIENT_TYPES = [
  { label: "Individual", clientType: "INDIVIDUAL", trust: false },
  { label: "Entity", clientType: "ENTITY", trust: false },
  { label: "Trust", clientType: "ENTITY", trust: true },
] as const;

function draftOf(detail: ProspectDetail | null, me: string | null): Draft {
  const prospect = detail?.prospect;
  return {
    fullName: prospect?.fullName ?? "",
    clientType: prospect?.clientType ?? "INDIVIDUAL",
    trust: isTrust(prospect),
    email: prospect?.email ?? "",
    phone: prospect?.phone ?? "",
    country: prospect?.country ?? "",
    relationshipManagers: prospect ? rmsOf(prospect).map((one) => one.id) : me ? [me] : [],
    nextFollowUp: prospect?.nextFollowUp ?? "",
    notes: detail?.notes ?? "",
    dateOfBirth: detail?.dateOfBirth ?? "",
    passportNumber: detail?.passportNumber ?? "",
  };
}

/**
 * Adding a prospective client, or editing one: basic details only. Drawn afresh each time it opens, so it
 * always starts from the prospect as they are now. The full details are asked for when they
 * are converted, on the onboarding form, and not before.
 *
 * @param onlyMine a relationship manager adds prospects for themselves: they are always one of its relationship
 * managers, and may add colleagues beside them (29 Nov 2026)
 */
export function ProspectForm({ open, editing, onlyMine, me, onClose, onSaved }: {
  open: boolean;
  editing: ProspectDetail | null;
  onlyMine: boolean;
  me: string;
  onClose: () => void;
  onSaved: (saved: ProspectDetail) => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => draftOf(editing, onlyMine ? me : null));
  const user = useStaffUser();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const assignees = useListProspectAssignees({ query: { enabled: open } });
  const choices = (assignees.data ?? []) as AssigneeChoice[];
  // Added by someone who is a relationship manager themselves: they are its RM until changed (23 Nov 2026).
  const iAmAnRm = !editing && choices.some((one) => one.id === me);
  useEffect(() => {
    if (iAmAnRm) setDraft((was) => (was.relationshipManagers.length > 0 ? was : { ...was, relationshipManagers: [me] }));
  }, [iAmAnRm, me]);

  // Asked as they type, so a lead who is already a client — or already a prospect — is caught before saving.
  const email = draft.email.trim();
  const phone = draft.phone.trim();
  // An individual's date of birth and passport number, together nobody else's (11 Dec 2026).
  const individual = draft.clientType === "INDIVIDUAL";
  const dateOfBirth = individual ? draft.dateOfBirth : "";
  const passport = individual ? draft.passportNumber.trim() : "";
  const personGiven = Boolean(dateOfBirth) && passport.replace(/[^A-Za-z0-9]/g, "").length > 2;
  const duplicates = useCheckProspectDuplicates(
    {
      email: email || undefined,
      phone: phone || undefined,
      except: editing?.prospect.id,
      dateOfBirth: personGiven ? dateOfBirth : undefined,
      passportNumber: personGiven ? passport : undefined,
    },
    { query: { enabled: open && (email.length > 4 || phone.replace(/\D/g, "").length > 6 || personGiven) } },
  );

  // Who in Operations looks after them (29 Nov 2026): chosen here by the Head of Operations or the Admin, greyed for
  // anyone else. A new prospect sends them with itself; an edit adds and takes off people once it is saved.
  const ops = useOperationsAssigned({ prospectIds: editing ? [editing.prospect.id] : [] }, open);
  const mayChooseOps = ops.data?.mayAssign ?? false;
  const opsNow = editing ? (ops.data?.prospects[editing.prospect.id] ?? []).map((one) => one.id) : [];
  const [chosenOps, setChosenOps] = useState<string[] | null>(null);
  const opsShown = chosenOps ?? opsNow;
  const keepOps = async (prospectId: string) => {
    if (!mayChooseOps || chosenOps === null) return;
    const { added, removed } = operationsChanges(opsNow, chosenOps);
    if (added.length > 0) await assignOperations({ prospectIds: [prospectId], staffIds: added });
    for (const one of removed) await removeOperationsFromProspect(prospectId, one);
    void queryClient.invalidateQueries({ queryKey: OPERATIONS_KEY });
  };

  // An entity's people, held here until the prospect exists, then saved onto it (22 Nov 2026).
  const [staged, setStaged] = useState<StagedParty[]>([]);
  // A trust's go with it in the same request (28 Dec 2026): it isn't added without a Settlor and a Trustee.
  const [trustPeople, setTrustPeople] = useState<TrustPerson[]>([]);
  const partySettings = useGetPartySettings<PartySettings, ApiError>({ query: { enabled: open && !editing && draft.trust } });
  const [savingPeople, setSavingPeople] = useState(false);
  const saved = async (detail: ProspectDetail) => {
    if (!editing && draft.clientType === "ENTITY" && !draft.trust && staged.length > 0) {
      setSavingPeople(true);
      const failed = await saveStaged(detail.prospect.id, staged);
      setSavingPeople(false);
      if (failed.length > 0) {
        window.alert(`${detail.prospect.fullName} was added, but ${failed.join(", ")} couldn't be saved. Add them again in the prospect's Stakeholders.`);
      }
      void queryClient.invalidateQueries({ queryKey: getListProspectPartiesQueryKey(detail.prospect.id) });
    }
    afterSave(detail);
  };
  // Set when Cancel or close kept a draft: the list is refreshed and the form just closes.
  const closingAsDraft = useRef(false);
  const afterSave = (detail: ProspectDetail) => {
    void queryClient.invalidateQueries({ queryKey: getListProspectsQueryKey().slice(0, 1) });
    void queryClient.invalidateQueries({ queryKey: getGetClientManagementOverviewQueryKey() });
    if (editing) {
      // A changed name reaches the Documents and Wealth tabs and the onboarding form at once (8 Dec 2026).
      const own = `/api/backoffice/prospects/${detail.prospect.id}/`;
      void queryClient.invalidateQueries({ predicate: (query) => {
        const key = query.queryKey[0];
        return typeof key === "string" && (key.startsWith(own) || key.startsWith("/api/backoffice/onboarding/")
          || key.startsWith("/api/backoffice/kyc/"));
      } });
    }
    queryClient.setQueryData(getGetProspectQueryKey(detail.prospect.id), detail);
    if (closingAsDraft.current) onClose();
    else onSaved(detail);
  };
  const failed = (error: ApiError) => {
    // Cancel always closes (23 Nov 2026): the draft is kept when it can be, and the form shuts even when it can't.
    if (closingAsDraft.current) {
      closingAsDraft.current = false;
      onClose();
      return;
    }
    setErrors(error.problem?.errors ?? {});
    setProblem(error.problem?.errors ? null : error.message);
  };
  const add = useAddProspect<ApiError>({ mutation: { onSuccess: (detail) => void saved(detail), onError: failed } });
  const update = useUpdateProspect<ApiError>({ mutation: {
    onSuccess: async (detail) => {
      try {
        await keepOps(detail.prospect.id);
      } catch (caught) {
        window.alert(`${detail.prospect.fullName} was saved, but the Operations people couldn't be: ${caught instanceof ApiError ? caught.message : "try again"}.`);
      }
      afterSave(detail);
    },
    onError: failed,
  } });
  const busy = add.isPending || update.isPending || savingPeople;

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((was) => ({ ...was, [key]: value }));

  // Another prospect with the same email or phone is asked about once, at saving; an existing client is refused.
  const [askedAboutClash, setAskedAboutClash] = useState<"asking" | "yes" | null>(null);
  const requestOf = (): ProspectRequest => ({
      // A new prospect's Operations people go with it; an edit keeps them through Assign Ops instead.
      operations: !editing && mayChooseOps && opsShown.length > 0 ? opsShown : null,
      fullName: draft.fullName,
      clientType: draft.clientType,
      trust: draft.trust,
      parties: !editing && draft.trust ? trustPeople.map(stakeholderOf) : null,
      email: email || null,
      phone: phone || null,
      country: draft.country || null,
      // Every one of them, the first leading (read by cast until the API client is next generated).
      ...{ relationshipManagers: draft.relationshipManagers },
      assignedTo: draft.relationshipManagers[0] ?? null,
      nextFollowUp: draft.nextFollowUp || null,
      notes: draft.notes.trim() || null,
      // Money comes in only through the wealth accumulation (23 Nov 2026), so no expected amount is asked here.
      expectedAum: null,
      expectedCurrency: null,
      // Not asked when adding (24 Nov 2026), of a person or an entity: meetings are planned and recorded on the
      // prospect's Meetings tab, and the stage follows from them.
      meetingStage: null,
      plannedMeeting: null,
      firstMeeting: null,
      dateOfBirth: dateOfBirth || null,
      passportNumber: passport || null,
  });
  // A draft (22 Nov 2026): kept with a name at least, finished later. Only a new prospect or a draft can be one.
  const mayDraft = !editing || editing.prospect.status === "DRAFT";
  const saveDraft = (then?: () => void) => {
    if (!draft.fullName.trim()) {
      setErrors({ fullName: "Enter their name to save a draft." });
      return;
    }
    const options = { onSuccess: then };
    if (editing) update.mutate({ id: editing.prospect.id, data: requestOf(), params: { draft: true } }, options);
    else add.mutate({ data: requestOf(), params: { draft: true } }, options);
  };
  // Closing a new prospect with a name typed keeps it as a draft rather than losing it.
  const close = () => {
    if (!editing && draft.fullName.trim() && !busy) {
      closingAsDraft.current = true;
      saveDraft();
      return;
    }
    onClose();
  };
  // An email somebody already uses can't be given (11 Dec 2026); an edit keeping the prospect's own is let be.
  const emailGiven = !editing || editing.prospect.status === "DRAFT"
    || email.toLowerCase() !== (editing.prospect.email ?? "").trim().toLowerCase();
  const emailTaken = emailGiven ? (duplicates.data?.emailUsedBy ?? null) : null;
  // So are a date of birth and passport number somebody else has (11 Dec 2026); an edit keeping its own is let be.
  const samePassport = (one: string, other: string) =>
    one.replace(/[^A-Za-z0-9]/g, "").toUpperCase() === other.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const personChanged = !editing || editing.prospect.status === "DRAFT"
    || dateOfBirth !== (editing.dateOfBirth ?? "") || !samePassport(passport, editing.passportNumber ?? "");
  const personTaken = personGiven && personChanged ? (duplicates.data?.personUsedBy ?? null) : null;
  const today = new Date();
  // An individual's phone is a mobile number for its country, as their Onboard details' Telephone takes it (14 Dec
  // 2026, the user: "Yes, same check"); an entity's goes to the company's Telephone, which takes landlines too.
  const phoneProblem = () => (individual && phone ? mobileNumberMessage(phone) : undefined);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (emailTaken || personTaken) return;
    const badPhone = phoneProblem();
    if (badPhone) {
      setErrors((was) => ({ ...was, phone: badPhone }));
      return;
    }
    const needed = !editing && draft.trust ? stillNeeded(trustPeople, rolesIn(partySettings.data)) : [];
    if (needed.length > 0) {
      setErrors((was) => ({ ...was, parties: `Add ${needed.map((one) => `a ${one}`).join(" and ")} first.` }));
      return;
    }
    if (duplicates.data?.prospectName && !duplicates.data.clientName && askedAboutClash !== "yes") {
      setAskedAboutClash("asking");
      return;
    }
    if (editing) update.mutate({ id: editing.prospect.id, data: requestOf() });
    else add.mutate({ data: requestOf() });
  };

  const clash = duplicates.data;
  const chosen = (type: (typeof CLIENT_TYPES)[number]) => draft.clientType === type.clientType && draft.trust === type.trust;
  return (
    <Dialog
      open={open}
      size="xl"
      title={editing ? `Edit ${editing.prospect.fullName}` : "Add Prospective Client"}
      onClose={close}
    >
      <form id="prospect-form" onSubmit={onSubmit} className="space-y-5">
        {/* Chosen when they are added; editing keeps it (23 Nov 2026). */}
        {!editing && (
        <Field id="prospect-type" label="Client type" required>
          <div id="prospect-type" role="radiogroup" className="grid grid-cols-3 overflow-hidden rounded-lg border border-line">
            {CLIENT_TYPES.map((type) => (
              <button
                key={type.label}
                type="button"
                role="radio"
                aria-checked={chosen(type)}
                onClick={() => setDraft((was) => ({ ...was, clientType: type.clientType, trust: type.trust }))}
                className={cn(
                  "h-10 text-sm",
                  chosen(type) ? "bg-primary-50 font-semibold text-primary-700" : "text-ink-soft hover:bg-slate-50",
                )}
              >
                {type.label}
              </button>
            ))}
          </div>
        </Field>
        )}

        {/* Name, email, date of birth, passport number, country, phone (11 Dec 2026); an entity has no birth date or passport. */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="prospect-name" label={draft.trust ? "Trust name" : draft.clientType === "ENTITY" ? "Entity name" : "Name"} required error={errors.fullName}>
            <TextInput id="prospect-name" value={draft.fullName} onChange={(event) => set("fullName", event.target.value)} />
          </Field>
          <Field id="prospect-email" label="Email" required error={errors.email}>
            <TextInput
              id="prospect-email"
              type="email"
              value={draft.email}
              onChange={(event) => set("email", event.target.value)}
            />
          </Field>
          {individual && (
            <>
              {/* Needed of every individual (Save as draft may skip them): one added before they were asked gives them at
                  the next Edit (12 Dec 2026, the user: "ask dob and pn", answering "Required in Edit"). */}
              <Field id="prospect-birth" label="Date of birth" required error={errors.dateOfBirth}>
                <DateInput
                  id="prospect-birth"
                  name="dateOfBirth"
                  value={draft.dateOfBirth}
                  min={new Date(1900, 0, 1)}
                  max={new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)}
                  clearable
                  aria-invalid={Boolean(personTaken || errors.dateOfBirth)}
                  onChange={(value) => set("dateOfBirth", value)}
                />
              </Field>
              <Field id="prospect-passport" label="Passport number" required error={errors.passportNumber}>
                <TextInput
                  id="prospect-passport"
                  capitals
                  value={draft.passportNumber}
                  maxLength={40}
                  aria-invalid={Boolean(personTaken) || undefined}
                  onChange={(event) => set("passportNumber", event.target.value)}
                />
              </Field>
            </>
          )}
        </div>
        {personTaken && (
          <Alert tone="danger">{personTaken} already has this passport number and date of birth.</Alert>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="prospect-country" label="Country" error={errors.country}>
            <CountrySelect id="prospect-country" value={draft.country || null} placeholder="Not said" onChange={(code) => set("country", code)} />
          </Field>
          <Field id="prospect-phone" label="Phone number" required error={errors.phone}>
            <MobileNumberInput id="prospect-phone" value={draft.phone} onChange={(value) => set("phone", value)}
              followCountry={draft.country || null}
              onBlur={() => setErrors(({ phone: _was, ...rest }) => {
                const badPhone = phoneProblem();
                return badPhone ? { ...rest, phone: badPhone } : rest;
              })} />
          </Field>
        </div>

        {clash?.clientName && (
          <Alert tone="danger">{clash.clientName} is already a client with these details, so they can't be added as a prospect.</Alert>
        )}
        {!clash?.clientName && emailTaken && (
          <Alert tone="danger">{emailTaken} already uses this email, so it can't be used again.</Alert>
        )}
        {!clash?.clientName && !emailTaken && clash?.prospectName && (
          <Alert tone="warning">
            Another prospect, {clash.prospectName} ({clash.prospectReference}), has these details. You can still save.
          </Alert>
        )}

        {/* Source and Referred by are not asked (23 Nov 2026) and were taken off the server too (12 Dec 2026); an RM
            adding one is its relationship manager. */}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="prospect-assigned" label="Relationship managers" error={errors.relationshipManagers ?? errors.assignedTo}>
            <StaffPicker
              id="prospect-assigned"
              label="Relationship managers"
              people={choices.map((one) => ({
                id: one.id,
                fullName: one.fullName,
                photo: one.photo,
                note: `${one.role === "Operations" ? "Operations · " : ""}${one.prospects ?? 0} ${one.prospects === 1 ? "prospect" : "prospects"}`,
              }))}
              loading={assignees.isPending ? "Loading relationship managers…" : null}
              none="Nobody to choose yet."
              value={draft.relationshipManagers}
              onChange={(value) => set("relationshipManagers", value)}
              locked={onlyMine ? me : undefined}
            />
          </Field>
          <Field id="prospect-operations" label="Operations" error={errors.operations}
            hint={mayChooseOps ? undefined : "Chosen by the Head of Operations."}>
            <OperationsPicker id="prospect-operations" value={opsShown} onChange={setChosenOps} disabled={!mayChooseOps} />
          </Field>
          <Field id="prospect-next" label="Next follow up">
            <DateInput
              id="prospect-next"
              name="nextFollowUp"
              value={draft.nextFollowUp}
              // Today or later (23 Nov 2026); an overdue date already set stays shown until it is changed.
              min={new Date()}
              max={new Date(2100, 0, 1)}
              clearable
              onChange={(value) => set("nextFollowUp", value)}
            />
          </Field>
        </div>

        <Field id="prospect-notes" label="Notes">
          <TextArea
            id="prospect-notes"
            rows={3}
            value={draft.notes}
            placeholder="What they are looking for"
            onChange={(event) => set("notes", event.target.value)}
          />
          {/* Signed by whoever writes them, when the form is saved (23 Nov 2026). */}
          {draft.notes.trim() !== "" && <span className="mt-1 block"><SigningAs name={user.fullName} /></span>}
        </Field>

        {!editing && draft.clientType === "ENTITY" && !draft.trust && <StagedParties value={staged} onChange={setStaged} />}
        {!editing && draft.trust && (
          <TrustPeopleBox value={trustPeople} error={errors.parties} onChange={(next) => {
            setTrustPeople(next);
            setErrors(({ parties: _was, ...rest }) => rest);
          }} />
        )}
        {editing && draft.trust && errors.parties && <Alert tone="danger">{errors.parties}</Alert>}

        {problem && <Alert tone="danger">{problem}</Alert>}

        <div className="flex justify-end gap-3 border-t border-line pt-4">
          <Button variant="secondary" onClick={close}>Cancel</Button>
          {mayDraft && (
            <Button variant="secondary" disabled={busy || Boolean(emailTaken) || Boolean(personTaken)} onClick={() => saveDraft()}>Save as draft</Button>
          )}
          <Button type="submit" disabled={busy || Boolean(clash?.clientName) || Boolean(emailTaken) || Boolean(personTaken)}>
            {savingPeople ? "Saving people…" : editing?.prospect.status === "DRAFT" ? "Complete and save" : editing ? "Save changes" : "Add prospect"}
          </Button>
        </div>
      </form>
      <Dialog open={askedAboutClash === "asking"} onClose={() => setAskedAboutClash(null)} title="Duplicate prospect detected"
        description={`${clash?.prospectName ?? "Another prospect"} (${clash?.prospectReference ?? ""}) already has this email or phone. Do you want to continue?`}>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setAskedAboutClash(null)}>Cancel</Button>
          <Button onClick={() => {
            setAskedAboutClash("yes");
            requestAnimationFrame(() => document.querySelector<HTMLFormElement>("form#prospect-form")?.requestSubmit());
          }}>Continue</Button>
        </div>
      </Dialog>
    </Dialog>
  );
}
