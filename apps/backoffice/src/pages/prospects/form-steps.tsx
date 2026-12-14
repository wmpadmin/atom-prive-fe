import { Button, cn } from "@atomprive/ui";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { Fragment, type ReactNode } from "react";

/** One step of a form taken a step at a time (10 Dec 2026): the part it belongs to, and whether it has all it needs. */
export type FormStep = { part: string; complete: boolean };

/**
 * The parts along the top and the bar of steps under them (10 Dec 2026), as the onboarding pop-up has them: every part
 * and every step opens with a click, green complete, blue here, grey not yet; the parts numbered since 13 Dec 2026. `note` says something short about a part
 * on its chip ("3 blank", "Signed"). The Review step has nothing to fill: it is green once every step is complete, and the
 * count is of the steps alone, "All 19 pages complete" (14 Dec 2026, the user on "Step 1 of 20 · 19 complete": "if 1 is
 * incomplete how come all stages are coming green?").
 */
export function StepParts({ steps, at, onGo, note, review, noun = "steps", after }: {
  steps: FormStep[];
  at: number;
  onGo: (step: number) => void;
  note?: (part: string) => ReactNode;
  /** The Review step after the last one, if the form has one: its index is steps.length. */
  review?: boolean;
  /** What a step is called in the count ("pages"). */
  noun?: string;
  /** Said after the count: what is still blank and a way to it. */
  after?: ReactNode;
}) {
  const parts: { name: string; first: number; complete: boolean }[] = [];
  steps.forEach((step, index) => {
    const part = parts.find((one) => one.name === step.part);
    if (part) part.complete &&= step.complete;
    else parts.push({ name: step.part, first: index, complete: step.complete });
  });
  const here = steps[at]?.part ?? null;
  const total = steps.length + (review ? 1 : 0);
  const complete = steps.filter((step) => step.complete).length;
  const allDone = steps.length > 0 && complete === steps.length;
  return (
    <div>
      {/* Numbered steps joined by a line (13 Dec 2026, the user's picture: "esa ca krdo"): a tick once a part is complete,
          blue where you are. */}
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2" role="group" aria-label="Parts of the form">
        {[...parts.map((part) => ({ ...part, said: note?.(part.name) ?? null, on: part.name === here })),
          ...(review ? [{ name: "Review", first: steps.length, complete: allDone, said: null, on: at === steps.length }] : [])]
          .map((part, index) => (
            <Fragment key={part.name}>
              {index > 0 && <span aria-hidden="true" className="h-px w-3 bg-slate-300" />}
              <button type="button" onClick={() => onGo(part.first)} aria-current={part.on ? "step" : undefined}
                className="inline-flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1 text-xs font-semibold hover:bg-canvas">
                <span className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-full text-2xs font-bold",
                  part.on ? "bg-primary-600 text-white"
                    : part.complete ? "bg-emerald-100 text-emerald-700"
                    : "border border-slate-300 text-ink-muted")}>
                  {part.complete && !part.on ? <Check aria-hidden="true" className="size-3" /> : index + 1}
                </span>
                <span className={part.on ? "text-primary-700" : part.complete ? "text-ink" : "text-ink-soft"}>{part.name}</span>
                {part.said ? <span className="text-2xs font-medium text-ink-muted">{part.said}</span> : null}
              </button>
            </Fragment>
          ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Steps">
          {Array.from({ length: total }, (_, index) => (
            <button key={index} type="button" onClick={() => onGo(index)} aria-label={`Step ${index + 1}`}
              className={cn("h-1.5 w-6 rounded-full",
                index === at ? "bg-primary-600" : (steps[index]?.complete ?? allDone) ? "bg-emerald-500" : "bg-slate-200 hover:bg-slate-300")} />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
            Step {at + 1} of {total} · {allDone ? `All ${steps.length} ${noun} complete` : `${complete} of ${steps.length} ${noun} complete`}
          </span>
          {after}
        </div>
      </div>
    </div>
  );
}

/** Back and Next under a step (10 Dec 2026); Next always moves on, whatever is still empty. */
export function StepButtons({ at, last, onGo, children }: {
  at: number;
  /** The index of the last step. */
  last: number;
  onGo: (step: number) => void;
  /** Said beside the buttons: whether it saved, what is still empty. */
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Button variant="secondary" disabled={at === 0} onClick={() => onGo(at - 1)}>
        <ArrowLeft aria-hidden="true" className="size-4" />Back
      </Button>
      <div className="flex flex-wrap items-center gap-3">
        {children}
        {at < last && (
          <Button onClick={() => onGo(at + 1)}>Next<ArrowRight aria-hidden="true" className="size-4" /></Button>
        )}
      </div>
    </div>
  );
}
