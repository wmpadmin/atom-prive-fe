import type { StaffMember } from "@atomprive/api-client/backoffice";
import { Alert, cn, StaffAvatar } from "@atomprive/ui";

/**
 * People to tick, one or more (1 Dec 2026, "make this and rm one multiselect"): the relationship manager and portfolio
 * manager dialogs, drawn like Assign Ops. Somebody already on every client being assigned is shown ticked and cannot be
 * ticked again; whoever is on them stays.
 */
export function StaffTickList({ legend, people, loading, error, already, chosen, onToggle, tried }: {
  legend: string;
  people: StaffMember[];
  loading: boolean;
  error: string | null;
  /** Whether this person is on every client being assigned already. */
  already: (id: string) => boolean;
  chosen: ReadonlySet<string>;
  onToggle: (id: string, wanted: boolean) => void;
  tried: boolean;
}) {
  return (
    <fieldset>
      <legend className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{legend}</legend>
      {loading && <p className="mt-2 text-sm text-ink-muted">Loading…</p>}
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
        {people.map((person) => {
          const on = already(person.id);
          const ticked = chosen.has(person.id);
          return (
            <label
              key={person.id}
              className={cn(
                "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors",
                ticked ? "border-primary-600 bg-primary-50" : "border-line bg-white",
                on ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:border-primary-600",
              )}
            >
              <input
                type="checkbox"
                checked={ticked || on}
                disabled={on}
                onChange={(event) => onToggle(person.id, event.target.checked)}
                className="size-4 rounded border-line text-primary-600"
              />
              <StaffAvatar name={person.fullName} photo={person.photo} className="size-7 text-2xs" />
              <span className="min-w-0 flex-1 truncate font-semibold">{person.fullName}</span>
              {on && <span className="shrink-0 text-xs text-ink-muted">Already on it</span>}
            </label>
          );
        })}
      </div>
      {tried && chosen.size === 0 && <p className="mt-2 text-xs text-red-600">Tick at least one.</p>}
    </fieldset>
  );
}
