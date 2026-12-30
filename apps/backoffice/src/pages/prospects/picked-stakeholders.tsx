import type { ApiError } from "@atomprive/api-client";
import { useListStakeholderChoices, type Role, type StakeholderChoice } from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog, Field, cn } from "@atomprive/ui";
import { Pencil, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toFormErrors } from "../../lib/api-errors";
import { RolePicker, useDropDown } from "./role-picker";
import { checkPerson, kindOf, personPicked, pickedAs, roleName, settled, type TrustPerson } from "./trust-roles";

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_1.5rem] items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_16rem_1.5rem]";

/**
 * A trust's stakeholders picked from the clients and prospective clients (30 Dec 2026, the user's mockup): one or more of
 * them, then what each is to the trust. Everything else about them stays on their own file.
 */
export function PickedDialog({ picks, onPicks, from, roles, onSave, onClose }: {
  picks: TrustPerson[];
  onPicks: (next: TrustPerson[]) => void;
  /** The list to pick from, for adding: who is on the trust already, and the way to type somebody new. None for a change. */
  from?: { already: TrustPerson[]; onNew: () => void };
  /** The roles to choose from. */
  roles: Role[];
  onSave: () => Promise<void>;
  onClose: () => void;
}) {
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [saving, setSaving] = useState(false);
  const wrong = (one: TrustPerson) => checkPerson(one, []).trustRoles;
  const change = (id: string | null, patch: Partial<TrustPerson>) => {
    setProblem(undefined);
    onPicks(picks.map((one) => (pickedAs(one) === id ? settled({ ...one, ...patch }) : one)));
  };
  async function save() {
    setTried(true);
    setProblem(undefined);
    if (picks.some(wrong)) return;
    setSaving(true);
    try {
      await onSave();
      onClose();
    } catch (caught) {
      const read = toFormErrors(caught);
      setProblem(read.form ?? Object.values(read.fields)[0] ?? "It couldn't be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open size="lg" onClose={onClose} title={from ? "Add stakeholder" : "Edit stakeholder"}>
      <div className={cn("space-y-4", from && "min-h-96")}>
        {problem && <Alert tone="danger">{problem}</Alert>}
        {from && <PeoplePicker picks={picks} already={from.already} onPicks={(next) => { setProblem(undefined); onPicks(next); }} />}
        {picks.length > 0 && (
          <div className="rounded-xl border border-line text-sm">
            <div className={cn(COLUMNS, "rounded-t-xl border-b border-line bg-slate-50 px-4 py-2.5 text-xs font-semibold text-ink-soft max-sm:hidden")}>
              <span>Stakeholder</span>
              <span>Role in trust <span aria-hidden="true" className="text-red-600">*</span></span>
            </div>
            <ul className="divide-y divide-line">
              {picks.map((one) => {
                const id = pickedAs(one);
                const error = tried ? wrong(one) : undefined;
                const company = kindOf(one) === "COMPANY";
                return (
                  <li key={id} className={cn(COLUMNS, "px-4 py-3")}>
                    <div className="min-w-0">
                      <span className="font-semibold break-words">{one.fullName}</span>
                      <span className="ml-2 font-mono text-xs text-ink-muted">{one.customerCode}</span>
                      <p className="text-xs text-ink-muted">{company ? "Entity" : "Individual"}</p>
                    </div>
                    <div className="max-sm:order-last max-sm:col-span-2">
                      <RolePicker id={`role-${id}`} label={`Role in trust of ${one.fullName}`} one={one} roles={roles} invalid={Boolean(error)}
                        onChange={(chosen) => change(id, { roles: chosen })} />
                      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
                    </div>
                    {from ? (
                      <button type="button" aria-label={`Take off ${one.fullName}`} onClick={() => onPicks(picks.filter((other) => other !== one))}
                        className="grid size-6 place-items-center rounded text-ink-muted hover:bg-slate-100 hover:text-ink"><X aria-hidden="true" className="size-4" /></button>
                    ) : <span />}
                    {company && one.roles.includes("TRUSTEE") && one.directors.length > 0 && (
                      <div className="col-span-full space-y-2 border-l-2 border-line pl-4 max-sm:order-last">
                        <p className="text-xs font-semibold text-ink-soft">Directors</p>
                        {one.directors.map((director) => (
                          <div key={director.key} className="flex items-center justify-between gap-3">
                            <span className="min-w-0 font-semibold break-words">{director.fullName}</span>
                            <label className="flex shrink-0 cursor-pointer items-center gap-2">
                              <input type="checkbox" checked={director.signatory} className="size-4 rounded border-line text-primary-600"
                                aria-label={`${director.fullName}: ${roleName("SIGNATORY", roles)}`}
                                onChange={(event) => change(id, { directors: one.directors.map((other) =>
                                  (other.key === director.key ? { ...other, signatory: event.target.checked } : other)) })} />
                              {roleName("SIGNATORY", roles)}
                            </label>
                          </div>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
        {from && (
          <button type="button" onClick={from.onNew} className="mr-auto text-sm font-semibold text-primary-700 hover:underline">
            Not in the list? Add a new person
          </button>
        )}
        <Button variant="ghost" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button onClick={() => void save()} disabled={saving || picks.length === 0}>
          {!from && <Pencil aria-hidden="true" />}
          {saving ? "Saving…" : !from ? "Save changes" : picks.length > 1 ? `Add ${picks.length} stakeholders` : "Add stakeholder"}
        </Button>
      </div>
    </Dialog>
  );
}

/** Whoever's name or ID has every word looked for, the clients apart from the prospective clients. */
export function choicesFor(choices: StakeholderChoice[], sought: string) {
  const words = sought.toLowerCase().split(/\s+/).filter(Boolean);
  const found = choices.filter((one) => words.every((word) => `${one.fullName} ${one.code}`.toLowerCase().includes(word)));
  return [{ title: "Clients", people: found.filter((one) => one.clientId) },
    { title: "Prospective clients · World-Check approved", people: found.filter((one) => !one.clientId) }].filter((group) => group.people.length > 0);
}

/** Every client and cleared prospective client in one list, searched by name or ID and ticked, one or more. */
function PeoplePicker({ picks, already, onPicks }: { picks: TrustPerson[]; already: TrustPerson[]; onPicks: (next: TrustPerson[]) => void }) {
  const choices = useListStakeholderChoices<StakeholderChoice[], ApiError>({ query: { refetchOnMount: "always" } });
  const { box, button, place, open, setOpen } = useDropDown(400);
  const [sought, setSought] = useState("");
  const [nobody] = useState(picks.length === 0);
  useEffect(() => {
    if (!nobody) return;
    // Open from the start, once the box it is in is on the screen.
    const shown = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(shown);
  }, [nobody, setOpen]);
  const has = (people: TrustPerson[], one: StakeholderChoice) => people.some((other) => pickedAs(other) === pickedAs(one));
  const groups = choicesFor(choices.data ?? [], sought);
  return (
    <Field id="stakeholders-picked" label="Clients and prospective clients" required>
      <div ref={box} className="relative">
        <button ref={button} type="button" id="stakeholders-picked" aria-haspopup="listbox" aria-expanded={open}
          onClick={() => { setSought(""); setOpen(!open); }}
          className={cn("select-control flex h-10 w-full items-center rounded-lg border border-line bg-white px-3 pr-9 text-left text-sm text-ink",
            "focus:border-primary-600 focus:ring-2 focus:ring-primary-600/15 focus:outline-none")}>
          <span className={cn("min-w-0 flex-1 truncate", picks.length === 0 && "text-slate-400")}>
            {picks.map((one) => one.fullName).join(", ") || "Choose one or more"}
          </span>
        </button>
        {place && (
          <div style={place} className="fixed z-50 flex flex-col overflow-hidden rounded-lg border border-line bg-white shadow-lg">
            <div className="shrink-0 border-b border-line p-2.5">
              <input autoFocus aria-label="Search by name or ID" placeholder="Search by name or ID" value={sought} onChange={(event) => setSought(event.target.value)}
                className="h-9 w-full rounded-lg border border-line px-3 text-sm focus:border-primary-600 focus:outline-none" />
            </div>
            <ul role="listbox" aria-multiselectable="true" aria-label="Clients and prospective clients" className="min-h-0 flex-1 overflow-auto pb-1.5">
              {choices.isPending && <li className="px-3.5 py-3 text-sm text-ink-muted">Loading…</li>}
              {choices.isError && <li className="px-3.5 py-3 text-sm text-red-700">The list couldn't be loaded.</li>}
              {choices.data && groups.length === 0 && <li className="px-3.5 py-3 text-sm text-ink-muted">Nobody found.</li>}
              {groups.map((group) => [
                <li key={group.title} role="presentation" className="px-3.5 pt-3 pb-1 text-2xs font-bold tracking-wider text-ink-muted uppercase">{group.title}</li>,
                ...group.people.map((one) => {
                  const had = has(already, one);
                  const on = had || has(picks, one);
                  return (
                    <li key={pickedAs(one)} role="option" aria-selected={on} aria-disabled={had}>
                      <label className={cn("flex items-center gap-2.5 px-3.5 py-2 text-sm", had ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-slate-50",
                        on && "bg-primary-50/60")}>
                        <input type="checkbox" checked={on} disabled={had} className="size-4 rounded border-line text-primary-600"
                          onChange={() => onPicks(on ? picks.filter((other) => pickedAs(other) !== pickedAs(one)) : [...picks, personPicked(one)])} />
                        <span className="flex min-w-0 flex-1 items-baseline gap-2">
                          <span className="truncate font-semibold">{one.fullName}</span>
                          <span className="shrink-0 font-mono text-xs text-ink-muted">{one.code}</span>
                        </span>
                        <span className="shrink-0 text-xs text-ink-muted">{had ? "Already added" : one.company ? "Entity" : "Individual"}</span>
                      </label>
                    </li>
                  );
                }),
              ])}
            </ul>
          </div>
        )}
      </div>
    </Field>
  );
}
