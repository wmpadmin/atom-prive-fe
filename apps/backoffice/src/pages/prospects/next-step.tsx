import { cn } from "@atomprive/ui";
import { Check } from "lucide-react";
import { PROSPECT_STEPS } from "./prospect-progress";

/**
 * Only the steps along the top (23 Nov 2026): how far a prospect has come, without the next-step card below it,
 * which was taken off the prospect page. No meeting step (8 Dec 2026): meetings went on 25 Nov 2026. The same steps as
 * the next-step pop-up, in the order of the tabs (12 Dec 2026, the user chose "Same 9 steps"); `at` comes from
 * `stepsBarAt`.
 */
export function ProspectPipeline({ at }: { at: { current: number; failed: boolean } }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line">
      <Stepper steps={[...PROSPECT_STEPS]} current={at.current} failed={at.failed} />
    </section>
  );
}

/** How far a prospect has come, as numbered steps joined by a line: done ones ticked, the current one in blue. */
function Stepper({ steps, current, failed = false }: { steps: string[]; current: number; failed?: boolean }) {
  return (
    <ol aria-label="How far they have come" className="flex items-center gap-3 overflow-x-auto border-b border-line bg-slate-50 px-5 py-2.5 last:border-b-0">
      {steps.map((label, i) => {
        const done = i < current;
        const here = i === current;
        return (
          <li key={label} aria-current={here ? "step" : undefined} className={cn("flex items-center gap-3", i < steps.length - 1 && "flex-1")}>
            <span className="flex shrink-0 items-center gap-2">
              <span className={cn("inline-flex size-7 items-center justify-center rounded-full text-sm font-bold",
                done ? "bg-emerald-500 text-white" : here ? (failed ? "bg-red-600 text-white" : "bg-primary-600 text-white") : "bg-slate-300 text-white")}>
                {done ? <Check aria-hidden="true" className="size-4" strokeWidth={3} /> : i + 1}
              </span>
              <span className={cn("text-sm whitespace-nowrap", here ? "font-bold text-ink" : done ? "font-semibold text-ink" : "font-semibold text-ink-muted")}>{label}</span>
            </span>
            {i < steps.length - 1 && <span aria-hidden="true" className={cn("h-0.5 min-w-6 flex-1 rounded-full", done ? "bg-primary-600" : "bg-line")} />}
          </li>
        );
      })}
    </ol>
  );
}
