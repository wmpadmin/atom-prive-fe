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
  useGetOnboardingCase,
  useListProspectHolders,
  type CaseDetail,
  type HolderRow,
} from "@atomprive/api-client/backoffice";
import { Alert, Avatar, Button, DateInput, Dialog, Field, SelectInput, TextInput } from "@atomprive/ui";
import { formatDate } from "../../lib/labels";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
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
export function ProspectHolders({ prospectId, onboardingCaseId = null, mainName, mainEmail, mainPhone, mainDateOfBirth = null, mainPassport = null, mayChange, mayMakeMain = false, onAdded }: {
  prospectId: string;
  /** Their onboarding details, once saved: the main holder's spouse name comes from them (15 Dec 2026). */
  onboardingCaseId?: string | null;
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
  // The main holder's marital status and spouse in Onboard details, for a holder added as their spouse (15 Dec 2026).
  const onboarding = useGetOnboardingCase<CaseDetail, ApiError>(onboardingCaseId ?? "",
    { query: { enabled: Boolean(onboardingCaseId) && mayChange } });
  const mainDetails = onboarding.data?.application.holders?.[0]?.details;
  const married = mainDetails?.maritalStatus === "MARRIED";
  const queryClient = useQueryClient();
  const { labelFor } = useRelationshipTypes();
  const [editing, setEditing] = useState<HolderRow | "new" | null>(null);
  const [makingMain, setMakingMain] = useState<HolderRow | null>(null);
  const rows = holders.data ?? [];
  const mainSpouse: Spouse = rows.some((one) => one.relationship === SPOUSE && one !== editing)
    ? { name: null, offered: true }
    : { name: married ? (mainDetails?.spouseName?.trim() || null) : null, offered: !mainDetails?.maritalStatus || married };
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
          // The primary holder on top and every joint holder hanging from them, as each one's relationship is to the
          // primary holder (15 Dec 2026, the user: "the sibling is of ph(test not the spuse one)", and chose "A: primary
          // on top"); a swap of the primary holder redraws it from the new one.
          <div className="overflow-x-auto py-4">
            <div className="mx-auto flex w-max flex-col items-center">
              <HolderCard name={mainName} badge="Primary holder" />
              {rows.length > 0 && (
                <>
                  <span aria-hidden="true" className="h-6 w-0.5 bg-primary-600/40" />
                  <div className="flex">
                    {rows.map((one, at) => (
                      <JointBranch key={one.id} first={at === 0} last={at === rows.length - 1}
                        label={one.relationship ? labelFor(one.relationship).toLowerCase() : "joint holder"}>
                        <HolderCard name={one.fullName} badge="Joint holder" />
                      </JointBranch>
                    ))}
                  </div>
                </>
              )}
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
          others={rows.filter((one) => one.id !== makingMain.id)}
          onClose={() => setMakingMain(null)}
          onSaved={(next) => {
            refresh(next);
            void queryClient.invalidateQueries({ queryKey: getListProspectsQueryKey().slice(0, 1) });
            setMakingMain(null);
          }} />
      )}
      {editing && (
        <HolderDialog prospectId={prospectId} editing={editing === "new" ? null : editing}
          spouse={mainSpouse}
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

/**
 * Makes a joint holder the main holder (13 Dec 2026, mockup approved): the two swap, the old main related as chosen.
 * Every other joint holder is asked for too, as each relationship is to the main holder (15 Dec 2026, the user: "if
 * change the PH it should chnage the chart accordxinly", and chose "Ask each in the swap pop-up"); they start at Not
 * said, as nothing tells what they are to the new one.
 */
function MakeMainDialog({ prospectId, holder, mainName, others, onClose, onSaved }: {
  prospectId: string;
  holder: HolderRow;
  mainName: string;
  others: HolderRow[];
  onClose: () => void;
  onSaved: (next: HolderRow[]) => void;
}) {
  const { inUse } = useRelationshipTypes();
  const [relationship, setRelationship] = useState(holder.relationship ? (REVERSED[holder.relationship] ?? holder.relationship) : "");
  const [theirs, setTheirs] = useState<Record<string, string>>({});
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  // One spouse among them: Spouse is offered only where nobody else has it.
  const spouseAt = relationship === SPOUSE ? "main" : Object.entries(theirs).find(([, code]) => code === SPOUSE)?.[0];
  const choices = (at: string) => inUse.filter((one) => one.code !== SPOUSE || spouseAt === undefined || spouseAt === at);
  async function save() {
    setError(undefined);
    setSaving(true);
    try {
      const given = Object.fromEntries(Object.entries(theirs).filter(([, code]) => code !== ""));
      onSaved(await makeProspectHolderMain(prospectId, holder.id, { relationship: relationship || null, others: given }));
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
            {choices("main").map((one) => <option key={one.code} value={one.code}>{one.name}</option>)}
          </SelectInput>
        </Field>
        {others.map((one) => (
          <Field key={one.id} id={`make-main-other-${one.id}`} label={`${one.fullName} is ${holder.fullName}'s`}>
            <SelectInput id={`make-main-other-${one.id}`} value={theirs[one.id] ?? ""}
              onChange={(event) => setTheirs((was) => ({ ...was, [one.id]: event.target.value }))}>
              <option value="">Not said</option>
              {choices(one.id).map((type) => <option key={type.code} value={type.code}>{type.name}</option>)}
            </SelectInput>
          </Field>
        ))}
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

/** The relationship code for the main holder's husband or wife. */
const SPOUSE = "SPOUSE";

/**
 * The main holder's spouse as Onboard details has them (15 Dec 2026, the user: "if i select spouse the name comes auto
 * and it should not give me rifht to change put the valdiation"; of a main holder not married: "the spouse should go
 * from dropdown"). The server holds the same rule.
 */
type Spouse = {
  /** Married with a spouse name saved: the only name a holder added as the spouse may have. */
  name: string | null;
  /** False once Onboard details says single, divorced or widowed. */
  offered: boolean;
};

function HolderDialog({ prospectId, editing, spouse, onClose, onSaved }: {
  prospectId: string;
  editing: HolderRow | null;
  /** Null name and Spouse offered when nothing is saved yet or a spouse is already a holder. */
  spouse: Spouse;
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
  // Spouse picked: Full name is the spouse Onboard details names, and can't be changed; picked away again, what was
  // typed comes back.
  const lockedName = relationship === SPOUSE ? spouse.name : null;
  const name = lockedName ?? fullName;
  async function save() {
    if (taken) return;
    const badPhone = phoneProblem();
    if (badPhone) {
      setErrors({ phone: badPhone });
      return;
    }
    setErrors({});
    const body = { fullName: name, relationship: relationship || null, email: email || null, phone: phone || null,
      dateOfBirth: dateOfBirth || null, passportNumber: passport.trim() || null };
    try {
      onSaved(editing ? await changeProspectHolder(prospectId, editing.id, body) : await addProspectHolder(prospectId, body));
    } catch (caught) {
      const said = toFormErrors(caught);
      setErrors({ ...said.fields, ...(said.form ? { form: said.form } : {}) });
    }
  }
  return (
    // A little wider than the usual form, so the phone number has room beside its country code (15 Dec 2026, the user:
    // "can you make this box little big").
    <Dialog open size="md-wide" onClose={onClose} title={editing ? "Change the holder" : "Add a joint holder"}>
      <div className="space-y-4">
        {errors.form && <Alert tone="danger">{errors.form}</Alert>}
        <Field id="holder-name" label="Full name" required error={errors.fullName}>
          <TextInput id="holder-name" value={name} maxLength={200} disabled={lockedName !== null}
            onChange={(event) => setFullName(event.target.value)} />
        </Field>
        <Field id="holder-relationship" label="Relationship to the main holder">
          <SelectInput id="holder-relationship" value={relationship} onChange={(event) => setRelationship(event.target.value)}>
            <option value="">Not said</option>
            {inUse.filter((one) => one.code !== SPOUSE || spouse.offered || editing?.relationship === SPOUSE)
              .map((one) => <option key={one.code} value={one.code}>{one.name}</option>)}
          </SelectInput>
        </Field>
        {/* Email and phone, both required (15 Dec 2026, the user: "both are must"; was either one since 24 Nov 2026). */}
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
        <div className="grid gap-4 sm:grid-cols-2">
          {/* Needed of every holder, one named before they were asked too (11 and 12 Dec 2026). */}
          <Field id="holder-birth" label="Date of birth" required error={errors.dateOfBirth}>
            <DateInput id="holder-birth" name="dateOfBirth" value={dateOfBirth} clearable
              min={new Date(1900, 0, 1)} max={new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)}
              aria-invalid={Boolean(taken || errors.dateOfBirth)} onChange={setDateOfBirth} />
          </Field>
          <Field id="holder-passport" label="Passport number" required error={errors.passportNumber}>
            <TextInput id="holder-passport" capitals value={passport} maxLength={40} aria-invalid={Boolean(taken) || undefined}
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
 * A joint holder under the primary holder: the bar the joint holders hang from, then their own line down, named for
 * their relationship to the primary holder, such as "sibling" (12 Dec 2026, the user chose "On the line"); "joint
 * holder" when none was picked. The bar runs from the first holder's line to the last one's.
 */
function JointBranch({ first, last, label, children }: { first: boolean; last: boolean; label: string; children: ReactNode }) {
  return (
    <div className="relative flex flex-col items-center px-5">
      {!first && <span aria-hidden="true" className="absolute top-0 left-0 h-0.5 w-1/2 bg-primary-600/40" />}
      {!last && <span aria-hidden="true" className="absolute top-0 right-0 h-0.5 w-1/2 bg-primary-600/40" />}
      <span aria-hidden="true" className="h-5 w-0.5 bg-primary-600/40" />
      <span className="rounded-full border border-line bg-white px-2 py-0.5 text-2xs font-semibold whitespace-nowrap text-ink-muted">
        {label}
      </span>
      <span aria-hidden="true" className="h-5 w-0.5 bg-primary-600/40" />
      {children}
    </div>
  );
}
