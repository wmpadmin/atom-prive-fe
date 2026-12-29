import type { ApiError } from "@atomprive/api-client";
import {
  checkClientReview,
  getCheckClientReviewUrl,
  type ReviewCashInput,
  type ReviewCashLine,
  type ReviewFinding,
  type ReviewLines,
  type ReviewPlan,
  type ReviewTradeInput,
  type ReviewTradeLine,
} from "@atomprive/api-client/backoffice";
import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { fullNumber } from "../../lib/money";

/** The currency the review is asked for in; nothing for the client's own. */
export type ShownIn = { currency: string } | undefined;

/** The cash lines as typed, without what the server worked out: a deposit broken is broken whole, so it carries no amount. */
export function typedCash(lines: ReviewCashLine[]): ReviewCashInput[] {
  return lines.map((one) => ({
    kind: one.kind, currency: one.currency, toCurrency: one.toCurrency, amount: one.kind === "BREAK_DEPOSIT" ? null : one.amount,
    tenorMonths: one.tenorMonths, bank: one.bank, depositName: one.depositName, rationale: one.rationale,
  }));
}

/** The sell, buy and structured product lines likewise: an amount typed is kept as the amount, not as what it comes to. */
export function typedTrades(lines: ReviewTradeLine[]): ReviewTradeInput[] {
  return lines.map((one) => ({
    side: one.side, structured: one.structured, isin: one.isin, name: one.name, bank: one.bank, account: one.account,
    quantity: one.amount == null ? one.quantity : null, amount: one.amount, rationale: one.rationale,
  }));
}

export function typedLines(plan: ReviewPlan): ReviewLines {
  return { cash: typedCash(plan.cash.lines), trades: typedTrades(plan.trades.lines) };
}

/** What lines not saved yet come to, read by the server in the currency shown. */
export function reviewPlanQuery(customerId: string, params: ShownIn, lines: ReviewLines) {
  return queryOptions<ReviewPlan, ApiError>({
    queryKey: [getCheckClientReviewUrl(customerId, params), lines],
    queryFn: () => checkClientReview(customerId, lines, params),
    retry: false,
  });
}

/** The lines as the server would keep them, or its reason for refusing one; what they come to is then already read. */
export async function checkedLines(queryClient: QueryClient, customerId: string, params: ShownIn, lines: ReviewLines) {
  const plan = await queryClient.fetchQuery({ ...reviewPlanQuery(customerId, params, lines), staleTime: 0 });
  const checked = typedLines(plan);
  queryClient.setQueryData(reviewPlanQuery(customerId, params, checked).queryKey, plan);
  return checked;
}

/** The row of headings over every table of the review. */
export const HEADINGS = "border-b border-line text-2xs font-semibold tracking-wider text-ink-muted uppercase";

/** A value once it has stayed the same for a moment. */
export function useSettled<T>(value: T, after: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), after);
    return () => window.clearTimeout(timer);
  }, [value, after]);
  return settled;
}

/** "1,000,000.5" as a number; nothing where it is not one. */
export function numberOf(text: string) {
  const plain = text.replace(/[,\s]/g, "");
  return /^\d+(\.\d*)?$|^\.\d+$/.test(plain) ? Number(plain) : null;
}

/** An amount in full, to three decimals; one typed finer is left as typed, for the server to say so. */
export function writtenOut(amount: number) {
  return Number(amount.toFixed(3)) === amount ? fullNumber(amount) : String(amount);
}

/** A quantity in full, with only the decimals it has. */
export const quantityText = (quantity: number) => quantity.toLocaleString("en-US", { maximumFractionDigits: 8 });

export const months = (count: number) => `${count} ${count === 1 ? "month" : "months"}`;

export function cashName(line: ReviewCashLine) {
  return line.kind === "PLACE_DEPOSIT" ? `${line.tenorMonths}-month deposit`
    : line.kind === "CONVERT_FX" ? `${line.currency} to ${line.toCurrency}` : line.depositName ?? "Deposit";
}

/** What lines come to as shown, so a total is always what the lines above it add up to. A blocked line counts for nothing. */
export const totalOf = (lines: ({ status: string; value: number | null } | null | undefined)[]) =>
  lines.reduce((sum, one) => sum + (one == null || one.status === "BLOCKED" ? 0 : one.value ?? 0), 0);

export const tradeName = (line: ReviewTradeLine) => line.name ?? line.isin ?? "Security";

export type Section = "sell" | "buy" | "structured";

/** The tab a sell, buy or structured product line stands on. */
export const sectionOf = (line: { side: string; structured: boolean }): Section => line.structured ? "structured" : line.side === "BUY" ? "buy" : "sell";

/** A quantity's name on its own, and in a sentence. */
export const UNITS: Record<string, [label: string, said: string]> = {
  SHARES: ["Shares", "shares"],
  FACE_VALUE: ["Face value", "face value"],
  NOTIONAL: ["Notional", "notional"],
  UNITS: ["Units", "units"],
};

const WORST_FIRST = ["BLOCKED", "CHECK", "NOT_CHECKED"];

/** What is said of a line, the reasons it fails before what could not be checked. */
export const worstFirst = (findings: ReviewFinding[]) => [...findings].sort((one, other) => WORST_FIRST.indexOf(one.status) - WORST_FIRST.indexOf(other.status));

/** What the Email tab's boxes hold, for as long as the review is open. */
export type EmailForm = { audience: "CLIENT" | "INTERNAL"; withoutBlocked: boolean; to: string; cc: string; greeting: string };

export const emailFormOf = (name: string): EmailForm => ({ audience: "CLIENT", withoutBlocked: true, to: "", cc: "", greeting: name });
