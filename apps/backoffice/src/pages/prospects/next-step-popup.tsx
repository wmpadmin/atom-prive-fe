import { Button, Dialog, cn } from "@atomprive/ui";
import { CircleCheck } from "lucide-react";
import { OPEN_STEPS, type OpenStep } from "./next-step-for";
import { STEP_AT } from "./prospect-progress";

/** How the prospect was just saved: added, or kept as a draft. */
export type JustSaved = "ADDED" | "DRAFT";


/**
 * The next step, said once right after a prospect is added or saved as a draft (4 Dec 2026, mockup approved): its main
 * button does that step at once; Later leaves it to the panel at the top of the page.
 */
export function JustSavedDialog({ name, saved, mayChange, onNext, onClose }: {
  name: string;
  saved: JustSaved;
  mayChange: boolean;
  onNext: () => void;
  onClose: () => void;
}) {
  const draft = saved === "DRAFT";
  // The same line as on opening (12 Dec 2026): a draft goes to World-Check once completed; one added starts on Onboard
  // details.
  const at = draft ? STEP_AT.worldCheck : STEP_AT.onboard;
  return (
    <Dialog open onClose={onClose} title={draft ? `${name} saved as draft` : `${name} added`}>
      <div className="space-y-5">
        <div className="rounded-xl border border-line px-4 py-3">
          <p className="flex items-center gap-2 text-2xs font-semibold tracking-wider text-ink-muted uppercase">
            <CircleCheck aria-hidden="true" className="size-4 text-emerald-600" />Next step
          </p>
          <p className="mt-1 text-base font-semibold">{draft ? "Complete their details" : "Fill in the onboard details"}</p>
          <ol className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
            {OPEN_STEPS.map((step, i) => (
              <li key={step} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={cn("size-2.5 rounded-full",
                  i < at ? "bg-emerald-600" : i === at ? "bg-primary-600 ring-3 ring-primary-100" : "bg-slate-300")} />
                <span className={cn(i === at && "font-semibold text-ink")}>{step}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Later</Button>
          {mayChange && <Button onClick={onNext}>{draft ? "Complete details" : "Open Onboard details"}</Button>}
        </div>
      </div>
    </Dialog>
  );
}

/** The opener's next step on a prospect, in a pop-up each time it is opened (4 Dec 2026). */
export function OpenStepDialog({ name, step, onRun, onClose }: {
  name: string;
  step: OpenStep;
  onRun: (run: OpenStep["actions"][number]["run"]) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onClose={onClose} title={name}>
      <div className="space-y-5">
        <div className="rounded-xl border border-line px-4 py-3">
          <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Your next step</p>
          <p className="mt-1 text-base font-semibold">{step.title}</p>
          <ol className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
            {OPEN_STEPS.map((one, i) => (
              <li key={one} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={cn("size-2.5 rounded-full",
                  i < step.at ? "bg-emerald-600" : i === step.at ? "bg-primary-600 ring-3 ring-primary-100" : "bg-slate-300")} />
                <span className={cn(i === step.at && "font-semibold text-ink")}>{one}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Later</Button>
          {step.actions.map((action, i) => (
            <Button key={action.run} variant={i === step.actions.length - 1 ? undefined : "secondary"} onClick={() => onRun(action.run)}>
              {action.label}
            </Button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
