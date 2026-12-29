import { fullMoney, fullNumber } from "../../lib/money";

/** Each status a rule or a band can stand at: its words, its tone and its colour on a chart. */
export const STATUS: Record<string, [string, string, string]> = {
  COMPLIANT: ["Compliant", "bg-emerald-50 text-emerald-700", "#10b981"],
  WITHIN: ["Within band", "bg-emerald-50 text-emerald-700", "#10b981"],
  NEAR_LIMIT: ["Near limit", "bg-amber-50 text-amber-700", "#f59e0b"],
  NEAR_EDGE: ["Near edge", "bg-amber-50 text-amber-700", "#f59e0b"],
  WARNING: ["Warning", "bg-amber-100 text-amber-800", "#ea580c"],
  DEVIATION: ["Deviation", "bg-red-50 text-red-700", "#dc2626"],
  NOT_MEASURED: ["Not measured", "bg-slate-100 text-ink-muted", "#94a3b8"],
  NOT_SET: ["Not set", "bg-slate-100 text-ink-muted", "#94a3b8"],
  // Nothing held yet, so nothing to grade (1 Dec 2026).
  NOTHING_HELD: ["Nothing held", "bg-slate-100 text-ink-muted", "#94a3b8"],
  // A sub-asset the model asks for and the client is not in: not a breach (16 Oct rule), and no longer "Near edge" (2 Dec 2026).
  NOT_HELD: ["Not held", "bg-slate-100 text-ink-muted", "#94a3b8"],
};

export function pct(value: number | null | undefined) {
  return value == null ? "—" : `${value.toFixed(1)}%`;
}

export function compact(amount: number, currency: string) {
  try {
    return fullMoney(amount, currency);
  } catch {
    return fullNumber(amount);
  }
}

export function signedCompact(amount: number, currency: string) {
  return `${amount > 0 ? "+" : ""}${compact(amount, currency)}`;
}

export function toneOf(value: number) {
  return value > 0 ? "text-emerald-700" : value < 0 ? "text-red-700" : undefined;
}
