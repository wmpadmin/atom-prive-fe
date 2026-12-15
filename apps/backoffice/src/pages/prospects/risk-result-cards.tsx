import { cn } from "@atomprive/ui";
import type { ReactNode } from "react";
import type { FormRiskProfile } from "../onboarding/risk-profiling";
import { riskResult, type PartResult } from "./risk-result";

/**
 * The client's risk result in three cards above the questionnaire's steps (13 Dec 2026, mockup
 * 4 Mockups/Relationship Manager/risk-result-cards, approved): ability and tolerance with their score, a bar, and the
 * band once the part is answered (or how many answers are left), then the profile and the client's declaration; the
 * profile's card first since 15 Dec 2026.
 */
export function RiskResultCards({ profile }: { profile: FormRiskProfile }) {
  const result = riskResult(profile);
  return (
    // The profile first (15 Dec 2026, the user: "keep the risk profile box first").
    <div className="mt-3 grid gap-3 md:grid-cols-[1.25fr_1fr_1fr]">
      <div className="rounded-xl border border-line bg-slate-50 px-4 py-3">
        <p className="text-2xs font-bold tracking-wider text-ink-muted uppercase">Risk profile and client declaration</p>
        <p className={cn("mt-2 text-2xl font-bold", !result.profile && "text-ink-muted")}>{result.profile ?? "—"}</p>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          Agrees with this risk profile
          {result.agrees === null ? <Chip tone="grey">Not answered</Chip>
            : result.agrees ? <Chip tone="green">Yes</Chip>
            : <Chip tone="amber">No{result.preferred ? ` · prefers ${result.preferred}` : ""}</Chip>}
        </p>
      </div>
      <PartCard title="Your risk ability" part={result.ability} />
      <PartCard title="Your risk tolerance" part={result.tolerance} />
    </div>
  );
}

function PartCard({ title, part }: { title: string; part: PartResult }) {
  const share = part.outOf > 0 ? Math.min(100, Math.round((part.score / part.outOf) * 100)) : 0;
  return (
    <div className="rounded-xl border border-line px-4 py-3">
      <p className="text-2xs font-bold tracking-wider text-ink-muted uppercase">{title}</p>
      <p className="mt-2 flex items-baseline gap-1.5">
        <span className="text-2xl leading-none font-bold tabular-nums">{part.score}</span>
        <span className="text-sm text-ink-muted">of {part.outOf}</span>
      </p>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100" role="presentation">
        <div className="h-full rounded-full bg-primary-600" style={{ width: `${share}%` }} />
      </div>
      <p className="mt-2.5">
        {part.band ? <Chip tone="blue">{part.band}</Chip>
          : <Chip tone="amber">{part.left} {part.left === 1 ? "answer" : "answers"} left</Chip>}
      </p>
      {part.band && part.range && <p className="mt-1 text-xs text-ink-muted">{part.band} is {part.range.replace("-", "–")}</p>}
    </div>
  );
}

function Chip({ tone, children }: { tone: "blue" | "amber" | "green" | "grey"; children: ReactNode }) {
  return (
    <span className={cn("inline-block rounded-md px-2 py-0.5 text-xs font-bold",
      tone === "blue" && "bg-primary-50 text-primary-700",
      tone === "amber" && "bg-amber-50 text-amber-800",
      tone === "green" && "bg-emerald-50 text-emerald-800",
      tone === "grey" && "bg-slate-100 text-ink-soft")}>
      {children}
    </span>
  );
}
