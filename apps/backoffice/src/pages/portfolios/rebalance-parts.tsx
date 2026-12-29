import { cn } from "@atomprive/ui";
import { TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { percentText, rangeText, shareText, type Outside, type Range } from "./rebalance-lines";

/** What the Bulk rebalancing and Drift & deviations screens draw a client against their model with (29 Dec 2026). */

/**
 * The range allowed, the target in it, and where the class is; where it was, too, on a trade that moves it. `top` is the
 * share the bar ends at, for sub-assets too small to be told apart on the whole portfolio.
 */
export function RangeBar({ name, now, was, target, range, out, top = 100, said }: { name: string; now: number; was?: number; target: number; range: Range; out: boolean; top?: number; said?: string }) {
  const at = (share: number) => ({ left: `${Math.min(100, Math.max(0, (share / top) * 100))}%` });
  const words = said ?? `${name}: ${shareText(now, range)} held, ${rangeText(range)} allowed, target ${percentText(target)}`;
  return (
    <div role="img" aria-label={words} title={words} className="relative mx-2 h-5 min-w-32">
      <i className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-slate-100" />
      <i className="absolute top-1/2 h-2 -translate-y-1/2 rounded-full bg-primary-600/30" style={{ ...at(range.from), width: `${((range.to - range.from) / top) * 100}%` }} />
      <i className="absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-primary-700/60" style={at(target)} />
      {was !== undefined && <i className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-slate-400 bg-white" style={at(was)} />}
      <i className={cn("absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ring-1", out ? "bg-red-600 ring-red-600" : "bg-primary-600 ring-primary-600")} style={at(now)} />
    </div>
  );
}

/** What is outside the model, and which other model it would fit. */
export function OutsideAlert({ title, model, outside, note }: {
  title: string;
  model: string;
  outside: Outside[];
  note: { said: string; more: string } | null;
}) {
  return (
    <div role="alert" className="flex gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <div className="space-y-1">
        <p className="font-semibold">{title}</p>
        {outside.map((one) => (
          <p key={one.key}>
            {one.name} {one.before != null && `${percentText(one.before)} → `}<b>{shareText(one.now, one.range)}</b>, {model} allows {rangeText(one.range)}
          </p>
        ))}
        {note && <p className="border-t border-red-200 pt-1.5 text-ink"><b>{note.said}</b> {note.more}</p>}
      </div>
    </div>
  );
}

export function Head({ children, right, className }: { children?: ReactNode; right?: boolean; className?: string }) {
  return <th scope="col" className={cn("px-4 py-3 font-semibold", right ? "text-right" : "text-left", className)}>{children}</th>;
}

export const HEAD_ROW = "border-b border-line bg-canvas/50 text-xs text-ink-muted";

export function Under({ children }: { children: ReactNode }) {
  return <span className="block text-xs font-normal text-ink-muted">{children}</span>;
}
