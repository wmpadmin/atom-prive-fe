import { cn } from "@atomprive/ui";
import type { DeskCheck } from "./desk-checks";

/**
 * A desk's own list to tick before it says Go ahead (29 Nov 2026), in place of the one line every desk used to
 * tick. Beside a line the system can see something about, it says what ("1 structured note still live"), marked
 * amber while that is still open; it only informs, and the desk still ticks.
 */
export function DeskChecklist({ checks, ticked, onChange, roleSaid, showMissing }: {
  checks: DeskCheck[];
  ticked: string[];
  onChange: (ticked: string[]) => void;
  roleSaid: string;
  /** Marks the list once a Go ahead was tried with lines left unticked. */
  showMissing: boolean;
}) {
  const done = checks.filter((one) => ticked.includes(one.key)).length;
  const toggle = (key: string) => onChange(ticked.includes(key) ? ticked.filter((one) => one !== key) : [...ticked, key]);
  return (
    <fieldset className={cn("rounded-xl border bg-canvas px-4 py-3", showMissing && done < checks.length ? "border-danger" : "border-line")}>
      <legend className="sr-only">Before you say Go ahead, as {roleSaid}</legend>
      <p aria-hidden="true" className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">
        Before you say Go ahead, as {roleSaid}
      </p>
      <ul className="mt-2 space-y-2">
        {checks.map((one) => (
          <li key={one.key}>
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-primary-600"
                checked={ticked.includes(one.key)}
                onChange={() => toggle(one.key)}
              />
              <span className="text-sm">
                {one.says}
                {one.seen && (
                  <span className={cn("mt-0.5 block text-xs", one.open ? "text-amber-700" : "text-ink-muted")}>
                    The system sees: {one.seen.charAt(0).toLowerCase() + one.seen.slice(1)}
                  </span>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className={cn("mt-2 text-xs", showMissing && done < checks.length ? "text-danger" : "text-ink-muted")}>
        {done} of {checks.length} ticked. Go ahead is sent once all {checks.length} are.
      </p>
    </fieldset>
  );
}
