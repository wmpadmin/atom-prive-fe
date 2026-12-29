import type { ApiError } from "@atomprive/api-client";
import {
  addProspectParty,
  getListProspectPartiesQueryKey,
  removeProspectParty,
  updateProspectParty,
  useGetPartySettings,
  useListProspectParties,
  type DetailRow,
  type PartiesView,
  type PartySettings,
  type Role,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog, Field, TextArea, TextInput, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MobileNumberInput } from "../../components/mobile-number-input";
import { toFormErrors } from "../../lib/api-errors";
import { inCapitals } from "../../lib/capitals";
import { placeBy, type Place } from "../clients/place-by";
import { emailOpen, StakeholderEmailDialog, type EmailOf } from "./stakeholder-email";
import { trustPortalKey, useTrustPortal } from "./trust-portal";
import {
  askedOf, blankDirector, blankPerson, checkPerson, kindOf, mustGive, peopleOf, requestOf, ROLE_NOTE, roleName, roleOff,
  rolesIn, settled, stillNeeded, type TrustDirector, type TrustPerson, type TrustRole,
} from "./trust-roles";

/** A trust's Stakeholders tab (28 Dec 2026), in place of an entity's directors, owners and UBOs. */
export function TrustParties({ prospectId, mayChange, emailsOf = null }: {
  prospectId: string;
  mayChange: boolean;
  /** The trust's customer once its agreement is signed, for whoever may still put an email right; null for nobody. */
  emailsOf?: string | null;
}) {
  const parties = useListProspectParties<PartiesView, ApiError>(prospectId);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<TrustPerson | null>(null);
  const [removing, setRemoving] = useState<TrustPerson | null>(null);
  const logins = useTrustPortal(emailsOf);
  const [emailing, setEmailing] = useState<EmailOf | null>(null);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (parties.isError) return <p className="text-sm text-red-700">The stakeholders couldn't be loaded.</p>;
  if (!parties.data) return <p className="text-sm text-ink-muted">Loading the stakeholders…</p>;
  const people = peopleOf(parties.data.parties);
  const details = parties.data.settings.details;
  const roles = rolesIn(parties.data.settings);
  const changed = (view: PartiesView) => {
    queryClient.setQueryData(getListProspectPartiesQueryKey(prospectId), view);
    // Somebody added after approval sends the profile back to the desk (10 Dec 2026): the stage and the tabs read again.
    void queryClient.invalidateQueries({ predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && !key.includes("/parties") && (key.startsWith("/api/backoffice/prospects/")
        || key.startsWith("/api/backoffice/onboarding/") || key.startsWith("/api/backoffice/kyc/"));
    } });
  };
  const remove = async (one: TrustPerson) => {
    setBusy(true);
    try {
      changed(await removeProspectParty(prospectId, one.id));
      setRemoving(null);
    } catch (caught) {
      setProblem(toFormErrors(caught).form ?? "It couldn't be removed. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-2xs font-bold tracking-wider text-ink-muted uppercase">Stakeholders</h3>
        {mayChange && <Button size="sm" onClick={() => setEditing(blankPerson(""))}><Plus aria-hidden="true" />Add stakeholder</Button>}
      </div>
      <StillNeeded people={people} roles={roles} />
      <PeopleList people={people} details={details} roles={roles} onEdit={mayChange ? setEditing : undefined}
        onRemove={mayChange ? (one) => { setProblem(undefined); setRemoving(one); } : undefined}
        onEmail={setEmailing} mayEmail={(id) => emailsOf !== null && emailOpen(id, logins.data)} />
      {emailing && (
        <StakeholderEmailDialog prospectId={prospectId} of={emailing} onClose={() => setEmailing(null)} onSaved={(view) => {
          changed(view);
          void queryClient.invalidateQueries({ queryKey: trustPortalKey(emailsOf ?? "") });
        }} />
      )}
      {editing && (
        <StakeholderDialog editing={editing} details={details} roles={roles} onClose={() => setEditing(null)}
          onSave={async (one) => changed(one.id ? await updateProspectParty(prospectId, one.id, requestOf(one))
            : await addProspectParty(prospectId, requestOf(one)))} />
      )}
      {removing && (
        <Dialog open onClose={() => setRemoving(null)} title={`Remove ${removing.fullName}?`}
          description={kindOf(removing) === "COMPANY" ? "Its directors are removed too." : undefined}>
          {problem && <div className="mb-4"><Alert tone="danger">{problem}</Alert></div>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setRemoving(null)}>Cancel</Button>
            <Button variant="danger" disabled={busy} onClick={() => void remove(removing)}>Remove</Button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

/** A trust's stakeholders on the Add prospect form, held there and saved with the trust in one step. */
export function TrustPeopleBox({ value, onChange, error }: {
  value: TrustPerson[];
  onChange: (next: TrustPerson[]) => void;
  error?: string;
}) {
  const settings = useGetPartySettings<PartySettings, ApiError>();
  const [editing, setEditing] = useState<TrustPerson | null>(null);
  const details = settings.data?.details;
  const roles = rolesIn(settings.data);
  return (
    <div className="space-y-1.5">
      <section aria-label="Stakeholders" className={cn("space-y-3 rounded-xl border p-4", error ? "border-red-300" : "border-line")}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-2xs font-bold tracking-wider text-ink-muted uppercase">
            Stakeholders <span aria-hidden="true" className="text-red-600">*</span>
          </h3>
          <Button size="sm" variant="secondary" disabled={!details} onClick={() => setEditing(blankPerson(""))}>
            <Plus aria-hidden="true" />Add stakeholder
          </Button>
        </div>
        {settings.isError && <p className="text-sm text-red-700">What is asked of a stakeholder couldn't be loaded.</p>}
        <StillNeeded people={value} roles={roles} />
        {value.length > 0 && details && (
          <PeopleList people={value} details={details} roles={roles} onEdit={setEditing} onRemove={(one) => onChange(value.filter((other) => other.id !== one.id))} />
        )}
      </section>
      {error && <p className="text-xs text-red-600">{error}</p>}
      {editing && details && (
        // Inside the prospect's own form: Enter in one of these boxes must not add the prospect.
        <div onKeyDown={(event) => { if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") event.preventDefault(); }}>
          <StakeholderDialog editing={editing} details={details} roles={roles} onClose={() => setEditing(null)}
            onSave={async (one) => onChange(one.id ? value.map((other) => (other.id === one.id ? one : other))
              : [...value, { ...one, id: `staged-${crypto.randomUUID()}` }])} />
        </div>
      )}
    </div>
  );
}

function StillNeeded({ people, roles }: { people: TrustPerson[]; roles: Role[] }) {
  const needed = stillNeeded(people, roles);
  if (needed.length === 0) return null;
  return <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">Still needed: {needed.join(" and ")}</p>;
}

type Opened = { title: string; roles: string; lines: [string, string][] };

function linesOf(one: { email: string; phone: string; details: Record<string, string> }, details: DetailRow[]): [string, string][] {
  return [["Email", one.email], ["Phone", one.phone],
    ...details.map((detail): [string, string] => [detail.name, (one.details[detail.id] ?? "").trim()])];
}

/** Everybody with their roles, a company's directors under it. A name opens everything kept about them, read only. */
function PeopleList({ people, details, roles: known, onEdit, onRemove, onEmail, mayEmail = () => false }: {
  people: TrustPerson[];
  details: DetailRow[];
  roles: Role[];
  onEdit?: (one: TrustPerson) => void;
  onRemove?: (one: TrustPerson) => void;
  onEmail?: (one: EmailOf) => void;
  /** Whose email alone may still be changed. */
  mayEmail?: (id: string | null) => boolean;
}) {
  const [opened, setOpened] = useState<Opened | null>(null);
  if (people.length === 0) {
    return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-muted">Nobody yet.</p>;
  }
  const name = (text: string, open: Opened) => (
    <button type="button" onClick={() => setOpened(open)} className="text-left font-semibold text-ink hover:text-primary-700 hover:underline">{text}</button>
  );
  const id = (one: { customerCode?: string | null }) =>
    one.customerCode && <span className="ml-2 font-mono text-xs text-ink-muted">{one.customerCode}</span>;
  const email = (one: { id: string | null; fullName: string; email: string }) => one.id !== null && onEmail && mayEmail(one.id) && (
    <button type="button" aria-label={`Edit ${one.fullName}'s email`} onClick={() => onEmail({ id: one.id!, fullName: one.fullName, email: one.email })}
      className="shrink-0 text-sm font-semibold text-primary-700 hover:underline">Edit email</button>
  );
  const reach = (one: { email: string; phone: string }) => [one.email, one.phone].filter(Boolean).join(" · ");
  return (
    <>
      <ul className="divide-y divide-line border-y border-line">
        {people.map((one) => {
          const kind = kindOf(one);
          const roles = one.roles.length ? one.roles.map((code) => roleName(code, known)) : one.before;
          const what = kind === "COMPANY" ? "Company" : kind === "GROUP" ? "Group" : null;
          return (
            <li key={one.id} className="py-3 text-sm">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  {name(one.fullName, { title: one.fullName, roles: [...roles, what].filter(Boolean).join(" · "), lines: kind === "GROUP" ? []
                    : [...(kind === "COMPANY" ? [["Registration number", one.registrationNumber] as [string, string]] : []), ...linesOf(one, details)] })}
                  {id(one)}
                  <div className="mt-1 flex flex-wrap gap-1">
                    {roles.map((role) => <Chip key={role}>{role}</Chip>)}
                    {what && <Chip blue>{what}</Chip>}
                  </div>
                  {reach(one) && <p className="mt-1 text-xs break-words text-ink-muted">{reach(one)}</p>}
                </div>
                {kind !== "GROUP" && email(one)}
                {onEdit && <button type="button" aria-label={`Edit ${one.fullName}`} onClick={() => onEdit(one)} className="text-sm font-semibold text-primary-700 hover:underline">Edit</button>}
                {onRemove && <button type="button" aria-label={`Remove ${one.fullName}`} onClick={() => onRemove(one)} className="text-sm font-semibold text-red-600 hover:underline">Remove</button>}
              </div>
              {kind === "COMPANY" && one.directors.some((director) => director.fullName) && (
                <ul className="mt-3 space-y-3 border-l-2 border-line pl-4">
                  {one.directors.map((director) => (
                    <li key={director.key} className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        {name(director.fullName, { title: director.fullName, lines: linesOf(director, details),
                          roles: [`Director of ${one.fullName}`, director.signatory && roleName("SIGNATORY", known)].filter(Boolean).join(" · ") })}
                        {id(director)}
                        <div className="mt-1 flex flex-wrap gap-1"><Chip>Director</Chip>{director.signatory && <Chip>{roleName("SIGNATORY", known)}</Chip>}</div>
                        <p className="mt-1 text-xs break-words text-ink-muted">{reach(director)}</p>
                      </div>
                      {email(director)}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {opened && (
        <Dialog open onClose={() => setOpened(null)} title={opened.title} description={opened.roles}>
          <dl className="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-2 text-sm">
            {opened.lines.filter(([, value]) => value).map(([label, value]) => (
              <div key={label} className="contents"><dt className="text-ink-muted">{label}</dt><dd className="break-words text-ink">{value}</dd></div>
            ))}
          </dl>
          <div className="mt-4 flex justify-end"><Button variant="ghost" onClick={() => setOpened(null)}>Close</Button></div>
        </Dialog>
      )}
    </>
  );
}

export function Chip({ blue, children }: { blue?: boolean; children: ReactNode }) {
  return (
    <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", blue ? "bg-primary-50 text-primary-700" : "bg-slate-100 text-ink-soft")}>
      {children}
    </span>
  );
}

/** Their role in the trust first, then what that role asks: a person, a company with its directors, or a group. */
function StakeholderDialog({ editing, details, roles, onSave, onClose }: {
  /** Whom it starts from; no id is somebody new. */
  editing: TrustPerson;
  details: DetailRow[];
  roles: Role[];
  onSave: (one: TrustPerson) => Promise<void>;
  onClose: () => void;
}) {
  const [one, setOne] = useState(editing);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string>();
  const [saving, setSaving] = useState(false);
  const kind = kindOf(one);
  const change = (patch: Partial<TrustPerson>) => {
    setOne((was) => settled({ ...was, ...patch }));
    // A message goes once its box is changed; a changed role or kind changes what is asked, so all of them go.
    const kept = "roles" in patch || "trusteeIs" in patch || "beneficiaryIs" in patch || "directors" in patch ? () => false
      : (key: string) => !(key in patch) && !("details" in patch && !key.startsWith("directors") && details.some((detail) => detail.id === key));
    setErrors((was) => Object.fromEntries(Object.entries(was).filter(([key]) => kept(key))));
  };
  const changeDirector = (at: number, patch: Partial<TrustDirector>) => {
    setOne((was) => ({ ...was, directors: was.directors.map((director, i) => (i === at ? { ...director, ...patch } : director)) }));
    const gone = "details" in patch ? details.map((detail) => detail.id).concat("details") : Object.keys(patch);
    setErrors((was) => Object.fromEntries(Object.entries(was).filter(([key]) => !gone.some((field) => key === `directors[${at}].${field}`))));
  };
  async function save() {
    const wrong = checkPerson(one, details);
    setErrors(wrong);
    setProblem(undefined);
    if (Object.keys(wrong).length > 0) return;
    setSaving(true);
    try {
      await onSave(one);
      onClose();
    } catch (caught) {
      const read = toFormErrors(caught);
      setErrors(read.fields);
      setProblem(read.form ?? read.fields.kind ?? read.fields.directors);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open size="lg" onClose={onClose} title={editing.id ? "Edit stakeholder" : "Add stakeholder"}>
      <div className="min-h-72 space-y-4">
        {problem && <Alert tone="danger">{problem}</Alert>}
        <Field id="trust-roles" label="Role in trust" required error={errors.trustRoles}>
          <RolePicker id="trust-roles" one={one} roles={roles.filter((role) => !role.retired || editing.roles.includes(role.code))}
            invalid={Boolean(errors.trustRoles)} onChange={(chosen) => change({ roles: chosen })} />
        </Field>
        {one.roles.includes("TRUSTEE") && (
          <Choice label="Trustee is" value={one.trusteeIs} options={[["PERSON", "Individual"], ["COMPANY", "Company"]]} error={errors.trusteeIs}
            onChange={(trusteeIs) => change({ trusteeIs })} />
        )}
        {one.roles.includes("BENEFICIARY") && kind !== "COMPANY" && (
          <Choice label="Beneficiary is" value={one.beneficiaryIs} options={[["PERSON", "Named person"], ["GROUP", "Group"]]} error={errors.beneficiaryIs}
            onChange={(beneficiaryIs) => change({ beneficiaryIs })} />
        )}
        {one.roles.length > 0 && kind === "GROUP" && (
          <Field id="trust-group" label="Describe the group" required error={errors.fullName}>
            <TextArea id="trust-group" rows={2} maxLength={300} value={one.fullName} placeholder="The settlor's grandchildren"
              aria-invalid={Boolean(errors.fullName) || undefined} onChange={(event) => change({ fullName: event.target.value })} />
          </Field>
        )}
        {one.roles.length > 0 && kind === "PERSON" && (
          <PersonBoxes at="" one={{ ...one, signatory: one.roles.includes("SIGNATORY") }} details={details} errors={errors} onChange={change} />
        )}
        {kind === "COMPANY" && (
          <>
            <div className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2">
              <Text id="fullName" label="Company name" value={one.fullName} maxLength={300} errors={errors} onChange={(fullName) => change({ fullName })} />
              <Text id="registrationNumber" label="Registration number" value={one.registrationNumber} maxLength={120} errors={errors}
                onChange={(registrationNumber) => change({ registrationNumber })} />
              <Text id="email" label="Email" type="email" value={one.email} errors={errors} onChange={(email) => change({ email })} />
              <Phone id="phone" value={one.phone} errors={errors} onChange={(phone) => change({ phone })} />
            </div>
            <h3 className="text-sm font-bold">Directors</h3>
            {one.directors.map((director, i) => (
              <PersonBoxes key={director.key} at={`directors[${i}].`} one={director} director details={details} errors={errors}
                onChange={(patch) => changeDirector(i, patch)}
                heading={(
                  <div className="flex items-center justify-between sm:col-span-2">
                    <p className="text-sm font-semibold">Director {i + 1}</p>
                    {one.directors.length > 1 && (
                      <button type="button" aria-label={`Remove director ${i + 1}`} className="text-sm font-semibold text-red-600 hover:underline"
                        onClick={() => change({ directors: one.directors.filter((other) => other.key !== director.key) })}>Remove</button>
                    )}
                  </div>
                )}>
                <label className="flex h-10 cursor-pointer items-center gap-2 self-end rounded-lg border border-line bg-white px-3 text-sm font-medium">
                  <input type="checkbox" checked={director.signatory} onChange={(event) => changeDirector(i, { signatory: event.target.checked })} />
                  Signatory
                </label>
              </PersonBoxes>
            ))}
            <button type="button" onClick={() => setOne((was) => ({ ...was, directors: [...was.directors, blankDirector()] }))}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline">
              <Plus aria-hidden="true" className="size-4" />Add another director
            </button>
          </>
        )}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button onClick={() => void save()} disabled={saving}>
          {editing.id && <Pencil aria-hidden="true" />}{saving ? "Saving…" : editing.id ? "Save changes" : "Add stakeholder"}
        </Button>
      </div>
    </Dialog>
  );
}

type Someone = Pick<TrustDirector, "fullName" | "email" | "phone" | "details" | "signatory">;

/** Name, phone, email and the details the firm asks of them (passport number, and PAN with an Indian phone). */
function PersonBoxes({ at, one, director = false, details, errors, onChange, heading, children }: {
  /** Before the name of each of its boxes in the errors: "directors[0]." for a company's director. */
  at: string;
  one: Someone;
  director?: boolean;
  details: DetailRow[];
  errors: Record<string, string>;
  onChange: (patch: Partial<Pick<Someone, "fullName" | "email" | "phone" | "details">>) => void;
  heading?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="grid gap-3 rounded-xl border border-line p-4 sm:grid-cols-2">
      {heading}
      <Text id={`${at}fullName`} label="Name" value={one.fullName} maxLength={300} errors={errors} onChange={(fullName) => onChange({ fullName })} />
      <Phone id={`${at}phone`} value={one.phone} errors={errors} onChange={(phone) => onChange({ phone })} />
      <Text id={`${at}email`} label="Email" type="email" value={one.email} errors={errors} onChange={(email) => onChange({ email })} />
      {askedOf(one, director, details).map((detail) => (
        <Text key={detail.id} id={`${at}${detail.id}`} label={detail.name} required={mustGive(detail, one.phone)} capitals={inCapitals(detail.name)} maxLength={200}
          value={one.details[detail.id] ?? ""} errors={errors} onChange={(value) => onChange({ details: { ...one.details, [detail.id]: value } })} />
      ))}
      {children}
      {errors[`${at}details`] && <p className="text-xs text-red-600 sm:col-span-2">{errors[`${at}details`]}</p>}
    </div>
  );
}

function Text({ id, label, value, errors, onChange, required = true, ...input }: {
  id: string;
  label: string;
  value: string;
  errors: Record<string, string>;
  onChange: (value: string) => void;
  required?: boolean;
  type?: "email";
  capitals?: boolean;
  maxLength?: number;
}) {
  return (
    <Field id={`trust-${id}`} label={label} required={required} error={errors[id]}>
      <TextInput id={`trust-${id}`} value={value} aria-invalid={Boolean(errors[id]) || undefined} {...input} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

function Phone({ id, value, errors, onChange }: { id: string; value: string; errors: Record<string, string>; onChange: (value: string) => void }) {
  return (
    <Field id={`trust-${id}`} label="Phone" required error={errors[id]}>
      <MobileNumberInput id={`trust-${id}`} value={value} aria-invalid={Boolean(errors[id])} onChange={onChange} />
    </Field>
  );
}

function Choice<T extends string>({ label, value, options, error, onChange }: {
  label: string;
  value: T | null;
  options: [T, string][];
  error?: string;
  onChange: (value: T) => void;
}) {
  const id = `trust-${label.toLowerCase().replace(/ /g, "-")}`;
  return (
    <Field id={id} label={label} required error={error}>
      <div id={id} role="radiogroup" aria-label={label} className="grid grid-cols-2 overflow-hidden rounded-lg border border-line">
        {options.map(([option, text]) => (
          <button key={option} type="button" role="radio" aria-checked={value === option} onClick={() => onChange(option)}
            className={cn("h-10 text-sm", value === option ? "bg-primary-50 font-semibold text-primary-700" : "text-ink-soft hover:bg-slate-50")}>
            {text}
          </button>
        ))}
      </div>
    </Field>
  );
}

/** The Role in trust dropdown: a box that opens to tick one or more, as the relationship managers' does. */
function RolePicker({ id, one, roles, invalid, onChange }: {
  id: string;
  one: TrustPerson;
  /** Those to choose from: a retired one only for somebody who already has it. */
  roles: Role[];
  invalid: boolean;
  onChange: (roles: TrustRole[]) => void;
}) {
  const [place, setPlace] = useState<Place | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = place !== null;
  useEffect(() => {
    if (!open) return;
    const follow = () => { if (button.current) setPlace(placeBy(button.current)); };
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        // Escape shuts the list only: the box it sits in stays open.
        event.preventDefault();
        setPlace(null);
      } else if (!box.current?.contains(event.target as Node)) setPlace(null);
    };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" id={id} aria-haspopup="listbox" aria-expanded={open}
        onClick={(event) => setPlace(open ? null : placeBy(event.currentTarget))}
        className={cn("select-control flex h-10 w-full items-center rounded-lg border bg-white px-3 pr-9 text-left text-sm text-ink",
          "focus:border-primary-600 focus:ring-2 focus:ring-primary-600/15 focus:outline-none", invalid ? "border-red-500" : "border-line")}>
        <span className={cn("min-w-0 flex-1 truncate", one.roles.length === 0 && "text-slate-400")}>
          {one.roles.map((code) => roleName(code, roles)).join(", ") || "Choose one or more"}
        </span>
      </button>
      {place && (
        <ul role="listbox" aria-multiselectable="true" aria-label="Role in trust" style={place}
          className="fixed z-50 overflow-auto rounded-lg border border-line bg-white py-1 shadow-lg">
          {roles.map((role) => {
            const on = one.roles.includes(role.code);
            const off = roleOff(role.code, one);
            return (
              <li key={role.code} role="option" aria-selected={on}>
                <label className={cn("flex items-center gap-2.5 px-3 py-2 text-sm font-medium",
                  off ? "cursor-not-allowed text-ink-muted opacity-60" : "cursor-pointer hover:bg-slate-50", on && "bg-primary-50/60")}>
                  <input type="checkbox" checked={on} disabled={off} className="size-4 rounded border-line text-primary-600"
                    onChange={() => onChange(roles.map((other) => other.code).filter((code) => (code === role.code ? !on : one.roles.includes(code))))} />
                  {role.name}
                  {ROLE_NOTE[role.code] && <span className="text-xs font-normal text-ink-muted">{ROLE_NOTE[role.code]}</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
