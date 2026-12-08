import { type ProspectDetail } from "@atomprive/api-client/backoffice";
import { cn } from "@atomprive/ui";
import { Check } from "lucide-react";
import { type OnboardingStage } from "./prospect-labels";

/**
 * Only the steps along the top (23 Nov 2026): how far a prospect has come, without the next-step card below it,
 * which was taken off the prospect page. No meeting step, nor planning a meeting or "We met" (8 Dec 2026): meetings
 * went on 25 Nov 2026 (the user: "meeting ka toh feature hi hta diya tha").
 */
export function ProspectPipeline({ detail }: { detail: ProspectDetail }) {
  const row = detail.prospect;
  if (row.onboardingStage && detail.onboardingCaseId) {
    const stage = row.onboardingStage;
    const current = stage === "ONBOARDED" ? STAGES.length : STAGES.findIndex((one) => one.at.includes(stage));
    return (
      <section className="overflow-hidden rounded-2xl border border-line">
        <Stepper steps={STAGES.map((one) => one.label)} current={current} failed={stage === "REJECTED"} />
      </section>
    );
  }
  const converted = row.status === "CONVERTED";
  const steps = [
    { label: "Added", done: row.status !== "DRAFT" },
    { label: "Documents and Compliance", done: converted },
    { label: "Agreement signed", done: converted },
    { label: "Client", done: converted },
  ];
  const current = steps.findIndex((one) => !one.done);
  return (
    <section className="overflow-hidden rounded-2xl border border-line">
      <Stepper steps={steps.map((one) => one.label)} current={current === -1 ? steps.length : current} />
    </section>
  );
}

/** How far a prospect has come, as numbered steps joined by a line: done ones ticked, the current one in blue. */
function Stepper({ steps, current, failed = false }: { steps: string[]; current: number; failed?: boolean }) {
  return (
    <ol aria-label="How far they have come" className="flex items-center gap-3 overflow-x-auto border-b border-line bg-slate-50 px-6 py-4 last:border-b-0">
      {steps.map((label, i) => {
        const done = i < current;
        const here = i === current;
        return (
          <li key={label} aria-current={here ? "step" : undefined} className={cn("flex items-center gap-3", i < steps.length - 1 && "flex-1")}>
            <span className="flex shrink-0 items-center gap-2">
              <span className={cn("inline-flex size-8 items-center justify-center rounded-full text-sm font-bold",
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

/** The way to being a client (23 Nov 2026), and where a prospect whose documents have started has got to. */
const STAGES: { label: string; at: OnboardingStage[] }[] = [
  { label: "Documents", at: ["FILLING_FORMS", "DOCUMENTS_PENDING", "INCOME_CHECK", "MORE_DOCUMENTS"] },
  { label: "Compliance", at: ["WITH_COMPLIANCE", "COMPLIANCE_REVIEW", "REJECTED"] },
  { label: "Admin sign-off", at: ["ADMIN_REVIEW"] },
  { label: "Agreement signed", at: ["AGREEMENT_PENDING"] },
  { label: "Client", at: [] },
];
