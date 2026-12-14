import { ApiError } from "@atomprive/api-client";
import { MobileNumberInput } from "../../components/mobile-number-input";
import {
  addProspectHolder,
  changeProspectHolder,
  getListProspectHoldersQueryKey,
  getListProspectsQueryKey,
  makeProspectHolderMain,
  removeProspectHolder,
  useCheckProspectHolderSamePerson,
  useListProspectHolders,
  type HolderRow,
} from "@atomprive/api-client/backoffice";
import { Alert, Avatar, Button, DateInput, Dialog, Field, SelectInput, TextInput } from "@atomprive/ui";
import { formatDate } from "../../lib/labels";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Pencil, Plus, Trash2 } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { toFormErrors } from "../../lib/api-errors";
import { mobileNumberMessage } from "../../lib/mobile-numbers";
import { useRelationshipTypes } from "../../lib/relationship-types";
import { FamilyStructure } from "../clients/family-group-view";

/**
 * A joint prospect's account holders (23 Nov 2026): the prospect is the main holder, and anyone else who will hold the
 * account is named here with a way to reach them. Converting registers each of them, and each hands in their own
 * documents before Compliance; their full details come after onboarding.
 *
 * <p>Laid out as a client's Family group tab is (24 Nov 2026): the account's structure as a tree (or a list), every card
 * the same size, the line between holders named by their relationship (12 Dec 2026), else "joint holder"; then the
 * holders in a table, with Add holder above it.
 *
 * <p>Operations make a joint holder the main holder (13 Dec 2026, the user: "at pc level i can change who will be ph and
 * who will be jh - only op can do this"), until the agreement is sent to the Admin; the prospect takes their name.
 */
export function ProspectHolders({ prospectId, mainName, mainEmail, mainPhone, mainDateOfBirth = null, mainPassport = null, mayChange, mayMakeMain = false, onAdded }: {
  prospectId: string;
  mainName: string;
  mainEmail: string | null;
  mainPhone: string | null;
  /** The prospect's own date of birth and passport number (11 Dec 2026). */
  mainDateOfBirth?: string | null;
  mainPassport?: string | null;
  mayChange: boolean;
  /** Operations, before the agreement is with the Admin (13 Dec 2026). */
  mayMakeMain?: boolean;
  /** A holder added here, by name: the page's Next opens their onboarding details (13 Dec 2026). */
  onAdded?: (name: string) => void;
}) {
  const holders = useListProspectHolders<HolderRow[], ApiError>(prospectId);
  const queryClient = useQueryClient();
  const { labelFor } = useRelationshipTypes();
  const [editing, setEditing] = useState<HolderRow | "new" | null>(null);
  const [makingMain, setMakingMain] = useState<HolderRow | null>(null);
  const rows = holders.data ?? [];
  const refresh = (next: HolderRow[]) => {
    queryClient.setQueryData(getListProspectHoldersQueryKey(prospectId), next);
    // A holder named after approval sends the profile back to the desk (10 Dec 2026): the stage, Documents and Wealth
    // tabs read again, as do the holders' onboarding form and KYC lists.
    const own = `/api/backoffice/prospects/${prospectId}`;
    const list = getListProspectHoldersQueryKey(prospectId)[0];
    void queryClient.invalidateQueries({ predicate: (query) => {
      const key = query.queryKey[0];
      return typeof key === "string" && key !== list && (key === own || key.startsWith(`${own}/`)
        || key.startsWith("/api/backoffice/onboarding/") || key.startsWith("/api/backoffice/kyc/"));
    } });
  };
  const remove = (one: HolderRow) => void removeProspectHolder(prospectId, one.id).then(refresh);
  return (
    <div className="space-y-5">
      <FamilyStructure
        title="Account structure"
        tree={
          <div className="overflow-x-auto py-4">
            <div className="mx-auto flex w-max items-center">
              <HolderCard name={mainName} badge="Primary holder" />
              {rows.map((one) => (
                <Fragment key={one.id}>
                  <JointLine label={one.relationship ? labelFor(one.relationship).toLowerCase() : "joint holder"} />
                  <HolderCard name={one.fullName} badge="Joint holder" />
                </Fragment>
              ))}
            </div>
          </div>
        }
        list={
          <ul className="divide-y divide-line">
            {[{ id: "main", fullName: mainName, role: "Primary holder" },
              ...rows.map((one) => ({ id: one.id, fullName: one.fullName, role: one.relationship ? `Joint holder · ${labelFor(one.relationship)}` : "Joint holder" }))]
              .map((one) => (
                <li key={one.id} className="flex items-center gap-3 py-2.5">
                  <Avatar name={one.fullName} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{one.fullName}</span>
                    <span className="block truncate text-xs text-ink-muted">{one.role}</span>
                  </span>
                </li>
              ))}
          </ul>
        }
      />

      <section aria-labelledby="holders-title" className="rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <h2 id="holders-title" className="text-lg font-bold">Account holders ({1 + rows.length})</h2>
          {mayChange && rows.length < 3 && (
            <Button variant="secondary" onClick={() => setEditing("new")}><Plus aria-hidden="true" />Add holder</Button>
          )}
        </div>
        <div className="overflow-x-auto px-2 pb-2">
          <table className="w-full">
            <thead>
              <tr className="bg-slate-50 text-2xs font-semibold tracking-wider text-ink-muted uppercase">
                <th className="rounded-l-lg px-4 py-2.5 text-left">Member</th>
                <th className="px-4 py-2.5 text-left">Relationship</th>
                <th className="px-4 py-2.5 text-left">Email</th>
                <th className="px-4 py-2.5 text-left">Phone</th>
                <th className="px-4 py-2.5 text-left">Date of birth</th>
                <th className="px-4 py-2.5 text-left">Passport number</th>
                <th className="rounded-r-lg px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              <HolderRowLine name={mainName} note="This prospect" relationship="Primary holder" email={mainEmail} phone={mainPhone}
                dateOfBirth={mainDateOfBirth} passport={mainPassport} />
              {rows.map((one) => (
                <HolderRowLine key={one.id} name={one.fullName}
                  relationship={one.relationship ? `Joint holder · ${labelFor(one.relationship)}` : "Joint holder"}
                  email={one.email ?? null} phone={one.phone ?? null}
                  dateOfBirth={one.dateOfBirth ?? null} passport={one.passportNumber ?? null}
                  actions={(mayChange || mayMakeMain) && (
                    <span className="inline-flex items-center gap-0.5">
                      {mayMakeMain && (
                        <Button size="sm" variant="secondary" className="mr-1.5 whitespace-nowrap" onClick={() => setMakingMain(one)}>
                          <ArrowLeftRight aria-hidden="true" />
                          Make main holder
                        </Button>
                      )}
                      {mayChange && (<>
                      <button type="button" aria-label={`Change ${one.fullName}`} onClick={() => setEditing(one)}
                        className="rounded-md p-1.5 text-ink-muted hover:bg-canvas hover:text-ink"><Pencil aria-hidden="true" className="size-4" /></button>
                      <button type="button" aria-label={`Remove ${one.fullName}`} onClick={() => remove(one)}
                        className="rounded-md p-1.5 text-ink-muted hover:bg-canvas hover:text-red-700"><Trash2 aria-hidden="true" className="size-4" /></button>
                      </>)}
                    </span>
                  )} />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {makingMain && (
        <MakeMainDialog prospectId={prospectId} holder={makingMain} mainName={mainName}
          onClose={() => setMakingMain(null)}
          onSaved={(next) => {
            refresh(next);
            void queryClient.invalidateQueries({ queryKey: getListProspectsQueryKey().slice(0, 1) });
            setMakingMain(null);
          }} />
      )}
      {editing && (
        <HolderDialog prospectId={prospectId} editing={editing === "new" ? null : editing}
          onClose={() => setEditing(null)} onSaved={(next) => {
            const added = editing === "new" ? next.find((one) => !rows.some((was) => was.id === one.id)) : undefined;
            refresh(next);
            setEditing(null);
            if (added) onAdded?.(added.fullName);
          }} />
      )}
    </div>
  );
}

/** What the main holder is to the one made main, read back from what that one was to them: a child's parent, and so on. */
const REVERSED: Record<string, string> = { CHILD: "PARENT", PARENT: "CHILD" };

/** Makes a joint holder the main holder (13 Dec 2026, mockup approved): the two swap, the old main related as chosen. */
function MakeMainDialog({ prospectId, holder, mainName, onClose, onSaved }: {
  prospectId: string;
  holder: HolderRow;
  mainName: string;
  onClose: () => void;
  onSaved: (next: HolderRow[]) => void;
}) {
  const { inUse } = useRelationshipTypes();
  const [relationship, setRelationship] = useState(holder.relationship ? (REVERSED[holder.relationship] ?? holder.relationship) : "");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  async function save() {
    setError(undefined);
    setSaving(true);
    try {
      onSaved(await makeProspectHolderMain(prospectId, holder.id, { relationship: relationship || null }));
    } catch (caught) {
      const said = toFormErrors(caught);
      setError(said.form ?? Object.values(said.fields)[0] ?? "Couldn't swap them. Try again.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title={`Make ${holder.fullName} the main holder?`}>
      <div className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5">
          <div className="rounded-xl border border-line px-3 py-2.5">
            <p className="text-xs text-ink-muted">Main holder</p>
            <p className="truncate font-semibold">{holder.fullName}</p>
          </div>
          <ArrowLeftRight aria-hidden="true" className="size-5 text-ink-muted" />
          <div className="rounded-xl border border-line px-3 py-2.5">
            <p className="text-xs text-ink-muted">Joint holder</p>
            <p className="truncate font-semibold">{mainName}</p>
          </div>
        </div>
        <Field id="make-main-relationship" label={`${mainName} is ${holder.fullName}'s`}>
          <SelectInput id="make-main-relationship" value={relationship} onChange={(event) => setRelationship(event.target.value)}>
            <option value="">Not said</option>
            {inUse.map((one) => <option key={one.code} value={one.code}>{one.name}</option>)}
          </SelectInput>
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={saving} onClick={() => void save()}>Make main holder</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** One holder in the table, as a family member's row is drawn. */
function HolderRowLine({ name, note, relationship, email, phone, dateOfBirth, passport, actions }: {
  name: string;
  note?: string;
  relationship: string;
  email: string | null;
  phone: string | null;
  dateOfBirth: string | null;
  passport: string | null;
  actions?: ReactNode;
}) {
  return (
    <tr className="border-b border-line last:border-0">
      <td className="px-4 py-3">
        <span className="flex items-center gap-3">
          <Avatar name={name} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{name}</span>
            {note && <span className="block text-xs text-ink-muted">{note}</span>}
          </span>
        </span>
      </td>
      <td className="px-4 py-3 text-sm">{relationship}</td>
      <td className="px-4 py-3 text-sm">{email ?? <span className="text-ink-muted">—</span>}</td>
      <td className="px-4 py-3 text-sm whitespace-nowrap">{phone ?? <span className="text-ink-muted">—</span>}</td>
      <td className="px-4 py-3 text-sm whitespace-nowrap">{dateOfBirth ? formatDate(dateOfBirth) : <span className="text-ink-muted">—</span>}</td>
      <td className="px-4 py-3 text-sm whitespace-nowrap">{passport ?? <span className="text-ink-muted">—</span>}</td>
      <td className="px-4 py-3 text-right">{actions}</td>
    </tr>
  );
}

function HolderDialog({ prospectId, editing, onClose, onSaved }: {
  prospectId: string;
  editing: HolderRow | null;
  onClose: () => void;
  onSaved: (next: HolderRow[]) => void;
}) {
  const { inUse } = useRelationshipTypes();
  const [fullName, setFullName] = useState(editing?.fullName ?? "");
  const [relationship, setRelationship] = useState(editing?.relationship ?? "");
  const [email, setEmail] = useState(editing?.email ?? "");
  const [phone, setPhone] = useState(editing?.phone ?? "");
  const [dateOfBirth, setDateOfBirth] = useState(editing?.dateOfBirth ?? "");
  const [passport, setPassport] = useState(editing?.passportNumber ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Somebody else with this date of birth and passport number is named before saving; the holder's own are let be.
  const key = (text: string) => text.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const given = Boolean(dateOfBirth) && key(passport).length > 2;
  const changed = !editing || dateOfBirth !== (editing.dateOfBirth ?? "") || key(passport) !== key(editing.passportNumber ?? "");
  const samePerson = useCheckProspectHolderSamePerson(prospectId,
    { dateOfBirth: dateOfBirth || undefined, passportNumber: passport.trim() || undefined, holder: editing?.id },
    { query: { enabled: given && changed } });
  const taken = given && changed ? (samePerson.data?.usedBy ?? null) : null;
  const today = new Date();
  // A mobile number for its country, as Onboard details' Telephone takes it (14 Dec 2026, the user: "Holder form checks mobile").
  const phoneProblem = () => (phone ? mobileNumberMessage(phone) : undefined);
  async function save() {
    if (taken) return;
    const badPhone = phoneProblem();
    if (badPhone) {
      setErrors({ phone: badPhone });
      return;
    }
    setErrors({});
    const body = { fullName, relationship: relationship || null, email: email || null, phone: phone || null,
      dateOfBirth: dateOfBirth || null, passportNumber: passport.trim() || null };
    try {
      onSaved(editing ? await changeProspectHolder(prospectId, editing.id, body) : await addProspectHolder(prospectId, body));
    } catch (caught) {
      const said = toFormErrors(caught);
      setErrors({ ...said.fields, ...(said.form ? { form: said.form } : {}) });
    }
  }
  return (
    <Dialog open onClose={onClose} title={editing ? "Change the holder" : "Add a joint holder"}>
      <div className="space-y-4">
        {errors.form && <Alert tone="danger">{errors.form}</Alert>}
        <Field id="holder-name" label="Full name" required error={errors.fullName}>
          <TextInput id="holder-name" value={fullName} maxLength={200} onChange={(event) => setFullName(event.target.value)} />
        </Field>
        <Field id="holder-relationship" label="Relationship to the main holder">
          <SelectInput id="holder-relationship" value={relationship} onChange={(event) => setRelationship(event.target.value)}>
            <option value="">Not said</option>
            {inUse.map((one) => <option key={one.code} value={one.code}>{one.name}</option>)}
          </SelectInput>
        </Field>
        {/* A way to reach them is required (24 Nov 2026): either one, so both carry the mark and the line says so. */}
        <div className="space-y-1.5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="holder-email" label="Email" required error={errors.email}>
              <TextInput id="holder-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
            </Field>
            <Field id="holder-phone" label="Phone" required error={errors.phone}>
              <MobileNumberInput id="holder-phone" value={phone} onChange={setPhone}
                onBlur={() => setErrors(({ phone: _was, ...rest }) => {
                  const badPhone = phoneProblem();
                  return badPhone ? { ...rest, phone: badPhone } : rest;
                })} />
            </Field>
          </div>
          <p className="text-xs text-ink-muted">An email or a phone number: one of the two is enough.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Needed of every holder, one named before they were asked too (11 and 12 Dec 2026). */}
          <Field id="holder-birth" label="Date of birth" required error={errors.dateOfBirth}>
            <DateInput id="holder-birth" name="dateOfBirth" value={dateOfBirth} clearable
              min={new Date(1900, 0, 1)} max={new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)}
              aria-invalid={Boolean(taken || errors.dateOfBirth)} onChange={setDateOfBirth} />
          </Field>
          <Field id="holder-passport" label="Passport number" required error={errors.passportNumber}>
            <TextInput id="holder-passport" value={passport} maxLength={40} aria-invalid={Boolean(taken) || undefined}
              onChange={(event) => setPassport(event.target.value)} />
          </Field>
        </div>
        {taken && <Alert tone="danger">{taken} already has this passport number and date of birth.</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={Boolean(taken)} onClick={() => void save()}>{editing ? "Save" : "Add holder"}</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** One holder, as a card of the family tree (24 Nov 2026): their name and whether primary or joint, every card alike. */
function HolderCard({ name, badge }: { name: string; badge: string }) {
  return (
    <div className="w-60 shrink-0 rounded-2xl border border-primary-200 bg-primary-50/70 px-4 py-3.5 shadow-sm">
      <span className="flex items-center gap-3">
        <Avatar name={name} className="size-11 text-sm" />
        <span className="min-w-0">
          <span className="block truncate text-base font-bold">{name}</span>
          <span className="mt-1 inline-block rounded-md bg-primary-600 px-2 py-0.5 text-xs font-semibold text-white">{badge}</span>
        </span>
      </span>
    </div>
  );
}

/**
 * The line between two holders, named for what joins them: their relationship to the main holder, such as "sibling",
 * as the client file's family tree names its lines (12 Dec 2026, the user chose "On the line"); "joint holder" when none
 * was picked. As wide as the word needs, so a long one never runs into the cards.
 */
function JointLine({ label }: { label: string }) {
  return (
    <span aria-hidden="true" className="flex min-w-20 shrink-0 items-center self-center">
      <span className="h-0.5 min-w-3 flex-1 bg-primary-400" />
      <span className="rounded-full border border-line bg-white px-2 py-0.5 text-2xs font-semibold whitespace-nowrap text-ink-muted">
        {label}
      </span>
      <span className="h-0.5 min-w-3 flex-1 bg-primary-400" />
    </span>
  );
}
