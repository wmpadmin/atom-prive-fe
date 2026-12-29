import type { ApiError } from "@atomprive/api-client";
import { checkClientReview, getCheckClientReviewUrl, type LineToSend, type ManagerToEmail, type ModelRow, type RebalanceLine, type ReviewPlan, type ReviewTradeInput, type ReviewTradeLine } from "@atomprive/api-client/backoffice";
import { queryOptions } from "@tanstack/react-query";
import { quantityText, tradeName, worstFirst } from "../client-workspace/client-review-lines";

/**
 * What a client's row on Bulk rebalancing works out for itself (29 Dec 2026): where a class stands against the range its
 * model allows, what a list of recommendations makes worse, which other model an equity share fits, and the email. What
 * a trade comes to is the Portfolio Review's own check.
 */

/** One holding recommended, and why, where the desk says so. */
export type Recommended = { line: RebalanceLine; units: number; reason: string };

export type Audience = "CLIENT" | "INTERNAL";

/** What the email box holds. The addresses are kept apart, so an internal email never carries the client's. */
export type RebalanceEmail = { audience: Audience; withoutAlerts: boolean; to: Record<Audience, string>; cc: Record<Audience, string>; greeting: Record<Audience, string> };

/** A client's recommendations and their email, for as long as the page is open. */
export type Recommendations = { lines: Recommended[]; email: RebalanceEmail };

export const emptyRecommendations = (client: string, manager: string): Recommendations => ({
  lines: [],
  email: { audience: "CLIENT", withoutAlerts: false, to: { CLIENT: "", INTERNAL: "" }, cc: { CLIENT: "", INTERNAL: "" }, greeting: { CLIENT: client, INTERNAL: manager } },
});

/** Whom an internal email goes to: whoever was picked, else whoever it greets, else the client's first. Nobody where none has an address. */
export const managerFor = (email: RebalanceEmail, managers: ManagerToEmail[]) => managers.find((one) => one.email === email.to.INTERNAL)
  ?? managers.find((one) => one.name === email.greeting.INTERNAL.trim()) ?? managers[0] ?? null;

export type Range = { from: number; to: number };

/** The shares a model allows a class: its target and as far either side as its band goes. */
export const rangeOf = (target: number, allowance: number): Range => ({ from: Math.max(0, target - allowance), to: Math.min(100, target + allowance) });

const tenth = (share: number) => Number(share.toFixed(1));

export const percentText = (share: number) => `${(tenth(share) || 0).toFixed(1)}%`;

const within = (range: Range, share: number) => share >= range.from - 1e-6 && share <= range.to + 1e-6;

/** A share beside the range it is read against: to one decimal, or as many more as show it outside where one would round it onto the edge. */
export function shareText(share: number, range: Range) {
  if (within(range, share)) return percentText(share);
  const places = [1, 2, 3].find((one) => !within(range, Number(share.toFixed(one)))) ?? 3;
  return `${share.toFixed(places)}%`;
}

export const rangeText = (range: Range) => `${tenth(range.from)}–${tenth(range.to)}%`;

/** Money in whole units, as the table and the email write it: "180,000". */
export const wholeMoney = (amount: number) => (Math.round(amount) || 0).toLocaleString("en-US");

/** "17 positions". */
export const positions = (count: number) => `${count} ${count === 1 ? "position" : "positions"}`;

/** "360 units"; a bond by its face value and a note by its notional, in its own currency. */
export function unitsText(units: number, security: { unit: string; currency: string | null }) {
  if (security.unit === "FACE_VALUE" || security.unit === "NOTIONAL") {
    return `${security.currency ? `${security.currency} ` : ""}${quantityText(units)} ${security.unit === "NOTIONAL" ? "notional" : "face value"}`;
  }
  return `${quantityText(units)} ${units === 1 ? "unit" : "units"}`;
}

/** A class outside what its model allows; {@code before} where it was, on a list that moves it. */
export type Outside = { key: string; name: string; before: number | null; now: number; range: Range };

/**
 * The classes a list leaves outside the model and further from it than they were: than today, or than the list `from`
 * already left them. One brought closer is not made worse, though it may still be outside.
 */
export function madeWorse(plan: ReviewPlan, from: ReviewPlan | null): Outside[] {
  const were = new Map(from?.after.allocation.map((one) => [one.key, one.after]));
  return plan.after.allocation.flatMap((one) => {
    const before = were.get(one.key) ?? one.actual;
    if (one.status !== "DEVIATION" || one.target == null || one.band == null) return [];
    if (Math.abs(one.after - one.target) <= Math.abs(before - one.target) + 0.04) return [];
    return [{ key: one.key, name: one.name, before, now: one.after, range: rangeOf(one.target, one.band) }];
  });
}

const EQUITIES = "EQUITIES";

type Share = { key: string; name: string; share: number };

const modelRange = (model: ModelRow, key: string) => rangeOf(model.targets[key] ?? 0, model.bands[key]?.breachAt || model.breachAt);

/**
 * Which other live model holds this much in equities, said beside an equity share outside the client's own (the user's
 * "60% wali eq aggressive mode me ati hai but auto change na ho"). Nothing changes the model.
 */
export function modelNote(outside: Outside[], shares: Share[], own: { id: string; name: string }, models: ModelRow[]) {
  const equities = outside.find((one) => one.key === EQUITIES);
  if (!equities) return null;
  const stays = `The model stays ${own.name}.`;
  const away = (one: ModelRow) => Math.abs((one.targets[EQUITIES] ?? 0) - equities.now);
  const others = models.filter((one) => one.status === "LIVE" && one.id !== own.id).sort((a, b) => away(a) - away(b));
  const hit = others.find((one) => within(modelRange(one, EQUITIES), equities.now));
  if (hit) {
    const not = shares.filter((one) => one.key !== EQUITIES && !within(modelRange(hit, one.key), one.share))
      .map((one) => `${one.name} ${shareText(one.share, modelRange(hit, one.key))} does not (${rangeText(modelRange(hit, one.key))}).`);
    return { said: `${percentText(equities.now)} equities fits ${hit.name}`, more: [`(${rangeText(modelRange(hit, EQUITIES))}).`, ...not, stays].join(" ") };
  }
  const above = equities.now > equities.range.to;
  const next = others.find((one) => (above ? modelRange(one, EQUITIES).from > equities.now : modelRange(one, EQUITIES).to < equities.now));
  return next ? { said: `Outside ${own.name}, not yet ${next.name}`, more: `(${rangeText(modelRange(next, EQUITIES))}). ${stays}` }
    : { said: "No model holds this much.", more: stays };
}

/** A line's own name, its sub-asset, and the security under it where that says anything more. */
export function namesOf({ subAsset, security }: { subAsset: string | null; security: { name: string } }): [name: string, under: string | null] {
  return subAsset && subAsset !== security.name ? [subAsset, security.name] : [security.name, null];
}

/** The list as the Portfolio Review's check takes it. The reasons are left out: they change nothing it works out. */
export const tradesOf = (lines: { line: RebalanceLine; units: number }[]): ReviewTradeInput[] => lines.map(({ line, units }) => ({
  side: line.side, structured: line.security.structured, isin: line.security.isin, name: line.security.name, bank: line.security.bank,
  account: line.security.account, quantity: units, amount: null, rationale: null,
}));

/** The list as it is sent to the client's relationship manager. */
export const toSend = (lines: Recommended[]): LineToSend[] => lines.map(({ line, units, reason }) => ({
  side: line.side, isin: line.security.isin, name: line.security.name, bank: line.security.bank, account: line.security.account, units, reason: reason || null,
}));

const ALERTS_ONLY = { alertsOnly: true };

/** The Portfolio Review's own check of a list, where nothing stops a line and every problem is an alert (29 Dec 2026, the user: "only give alert"). */
export const rebalancePlanQuery = (customerId: string, lines: { line: RebalanceLine; units: number }[]) => {
  const asked = { cash: [], trades: tradesOf(lines) };
  return queryOptions<ReviewPlan, ApiError>({
    queryKey: [getCheckClientReviewUrl(customerId, ALERTS_ONLY), asked],
    queryFn: () => checkClientReview(customerId, asked, ALERTS_ONLY),
    retry: false,
  });
};

/** A line of the list with what the check says of it. */
export type Checked = Recommended & { checked: ReviewTradeLine | null };

export const withChecks = (lines: Recommended[], plan: ReviewPlan | null): Checked[] =>
  lines.map((one, at) => ({ ...one, checked: plan?.trades.lines[at] ?? null }));

export const hasAlert = (one: Checked) => one.checked?.status === "CHECK" || one.checked?.status === "BLOCKED";

/** The email's text: what to sell, then what to buy; for the RM or the committee, also the checks and what it leaves outside the model. */
export function emailText({ client, currency, model, lines, outside, email, from }: {
  client: string;
  currency: string;
  model: string;
  lines: Checked[];
  outside: Outside[];
  email: RebalanceEmail;
  from: string;
}) {
  const internal = email.audience === "INTERNAL";
  const kept = lines.filter((one) => !(email.withoutAlerts && hasAlert(one)));
  const part = (side: string, title: string) => {
    const its = kept.filter((one) => one.line.side === side);
    return its.length === 0 ? "" : [title, ...its.flatMap((one) => [
      `- ${unitsText(one.units, one.line.security)} of ${one.checked ? tradeName(one.checked) : one.line.security.name}${namesOf(one.line)[1] ? ` (${one.line.subAsset})` : ""}${
        one.checked?.value == null ? "" : `, about ${currency} ${wholeMoney(one.checked.value)}`}`,
      ...(one.reason ? [`  ${one.reason}`] : []),
      ...(internal ? worstFirst(one.checked?.findings ?? []).map((it) => `  ${it.status === "NOT_CHECKED" ? "Not checked: " : ""}${it.text}`) : []),
    ])].join("\n");
  };
  return [
    `Dear ${email.greeting[email.audience].trim() || client},`,
    part("SELL", "Sell"),
    part("BUY", "Buy"),
    internal && outside.length > 0
      ? ["Outside the model after these trades", ...outside.map((one) => `- ${one.name} ${shareText(one.now, one.range)}, ${model} allows ${rangeText(one.range)}`)].join("\n") : "",
    `Regards,\n${from}`,
  ].filter(Boolean).join("\n\n");
}
