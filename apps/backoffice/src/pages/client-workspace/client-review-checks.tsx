import type { ReviewAfterClass, ReviewCashLine, ReviewFinding, ReviewPlan, ReviewTradeLine } from "@atomprive/api-client/backoffice";
import { cn } from "@atomprive/ui";
import type { ReactNode } from "react";
import { fullNumber } from "../../lib/money";
import { cashName, HEADINGS, totalOf, tradeName } from "./client-review-lines";
import { Heading, Status } from "./client-review-parts";

/**
 * The Checks and Check rules tabs of a client's Portfolio Review (25 Dec 2026, the client's design in tabs): where every
 * line stands, and where the portfolio stands with all of them done. Every figure and status is the server's, held to
 * the same bands and limits as IPS Monitoring.
 */

/** Every line of the review with its name, whichever tab it is written on. */
function linesOf(plan: ReviewPlan): { name: string; status: string; findings: ReviewFinding[] }[] {
  const named = <T extends ReviewCashLine | ReviewTradeLine>(lines: T[], name: (line: T) => string) =>
    lines.map((line) => ({ name: name(line), status: line.status, findings: line.findings }));
  return [...named(plan.cash.lines, cashName), ...named(plan.trades.lines, tradeName)];
}

const BANDS: Record<string, [status: string, label: string]> = {
  WITHIN: ["PASSED", "Within band"],
  NEAR_EDGE: ["CHECK", "Near edge"],
  DEVIATION: ["CHECK", "IPS deviation"],
  NOT_SET: ["NOT_CHECKED", "Not set"],
  NOTHING_HELD: ["NOT_CHECKED", "Nothing held"],
};

const pct = (value: number | null) => (value == null ? "—" : `${value < 0 ? "−" : ""}${Math.abs(value).toFixed(2)}%`);
const points = (value: number | null) => (value == null ? "—" : `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(2)} pp`);
const signed = (value: number) => `${value < 0 ? "−" : ""}${fullNumber(Math.abs(value))}`;

export function ChecksTab({ plan }: { plan: ReviewPlan }) {
  const lines = linesOf(plan);
  const after = plan.after;
  const buffer = after.liquidityBuffer;
  const sales = totalOf(plan.trades.lines.filter((one) => one.side === "SELL"));
  const purchases = totalOf(plan.trades.lines.filter((one) => one.side === "BUY"));
  const commitments = plan.trades.lines.filter((one) => one.side === "BUY" && one.kind === "Private equity" && one.status !== "BLOCKED");
  const some = (status: string) => lines.filter((one) => one.status === status);
  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <Count status="BLOCKED" label="blocked" of={some("BLOCKED")} />
        <Count status="CHECK" label="to check" of={some("CHECK")} />
        <Count status="NOT_CHECKED" label="not checked" of={some("NOT_CHECKED")} />
        <Count status="PASSED" label="passed" of={some("PASSED")} />
      </div>
      <section data-report-card data-report-title="After this review" className="rounded-2xl border border-line bg-white p-5">
        <div data-figure-strip className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4 xl:divide-x xl:divide-line">
          <Figure label={`Sale proceeds, ${plan.currency}`}>{fullNumber(sales)}</Figure>
          <Figure label={`Purchases, ${plan.currency}`}>{fullNumber(purchases)}</Figure>
          <Figure label={`Net cash, ${plan.currency}`} under={after.withoutValue > 0 && `${after.withoutValue} ${after.withoutValue === 1 ? "line has" : "lines have"} no value and ${after.withoutValue === 1 ? "is" : "are"} not counted`}>
            {signed(Math.round((sales - purchases) * 1000) / 1000)}
          </Figure>
          <Figure label="Private-market commitments">{commitments.length === 0 ? "None" : fullNumber(totalOf(commitments))}</Figure>
        </div>
      </section>
      <Card title="Allocation after trades">
        {after.allocation.length === 0 ? <p className="text-sm text-ink-muted">Nothing is held yet.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem] text-sm">
              <thead>
                <tr className={HEADINGS}>
                  <Heading>Asset class</Heading>
                  <Heading right>Today</Heading>
                  <Heading right>Target</Heading>
                  <Heading right>Deviation</Heading>
                  <Heading right>Change</Heading>
                  <Heading right>After</Heading>
                  <Heading>Status</Heading>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">{after.allocation.map((one) => <ClassRow key={one.key} row={one} />)}</tbody>
            </table>
          </div>
        )}
        <div data-figure className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4 text-sm">
          <span className="font-semibold">Liquidity buffer after trades</span>
          <span className="text-lg font-bold tabular-nums">{buffer?.current == null ? (buffer ? "Not measured" : "Not set") : pct(buffer.current)}</span>
          {buffer?.current != null && (
            <Status status={buffer.status === "COMPLIANT" ? "PASSED" : "CHECK"}
              label={`${buffer.status === "COMPLIANT" ? "Above" : buffer.status === "NEAR_LIMIT" ? "Near" : "Below"} ${buffer.limit.replace("≥", "").trim()} floor`} />
          )}
        </div>
      </Card>
      <Card title="Cash by currency">
        {after.cash.length === 0 ? <p className="text-sm text-ink-muted">No cash is held.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[42rem] text-sm">
              <thead>
                <tr className={HEADINGS}>
                  <Heading>Currency</Heading>
                  <Heading right>Available</Heading>
                  <Heading right>Trades</Heading>
                  <Heading right>After</Heading>
                  <Heading>Status</Heading>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {after.cash.map((one) => (
                  <tr key={one.currency}>
                    <th scope="row" className="py-3.5 pr-4 text-left font-semibold">{one.currency}</th>
                    <Number>{signed(one.available)}</Number>
                    <Number>{one.change > 0 && "+"}{signed(one.change)}</Number>
                    <Number bold>{signed(one.after)}</Number>
                    <td className="py-3"><Status status={one.enough ? "PASSED" : "CHECK"} label={one.enough ? "OK" : "Short"} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function Count({ status, label, of }: { status: string; label: string; of: { name: string }[] }) {
  return (
    <section data-report-card data-report-title={label[0].toUpperCase() + label.slice(1)} className="rounded-2xl border border-line bg-white p-5">
      <Status status={status} label={`${of.length} ${label}`} />
      <ul className="mt-3 space-y-1 text-sm font-semibold">
        {of.length === 0 ? <li className="font-normal text-ink-muted">None</li> : of.map((one, at) => <li key={at} className="break-words">{one.name}</li>)}
      </ul>
    </section>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section data-report-card className="rounded-2xl border border-line bg-white p-5">
      <h2 className="mb-4 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Figure({ label, under, children }: { label: string; under?: string | false; children: ReactNode }) {
  return (
    <div className="min-w-0 xl:not-first:pl-5">
      <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</p>
      <p className="mt-1 text-xl font-bold break-words tabular-nums">{children}</p>
      {under && <p className="mt-1 text-xs text-amber-800">{under}</p>}
    </div>
  );
}

function Number({ children, bold }: { children: ReactNode; bold?: boolean }) {
  return <td className={cn("py-3.5 pr-6 text-right whitespace-nowrap tabular-nums", bold && "font-bold")}>{children}</td>;
}

function ClassRow({ row }: { row: ReviewAfterClass }) {
  const [status, label] = BANDS[row.status] ?? BANDS.NOT_SET;
  return (
    <tr>
      <th scope="row" className="py-3.5 pr-4 text-left font-semibold">{row.name}</th>
      <Number>{pct(row.actual)}</Number>
      <Number>{row.target == null ? "—" : `${pct(row.target)}${row.band == null ? "" : ` ±${row.band.toFixed(2)}`}`}</Number>
      <Number>{points(row.deviationPoints)}</Number>
      <Number>{points(row.change)}</Number>
      <Number bold>{pct(row.after)}</Number>
      <td className="py-3"><Status status={status} label={label} /></td>
    </tr>
  );
}

type Rule = [name: string, source: string, fails: "Block" | "Check" | "Block or check", rule: string, onFile?: string];

/** The rules as the client's design lists them; the fifth word says what a rule cannot read yet, for want of a source. */
const RULES: Rule[] = [
  ["ISIN recognised", "Security master · Structured product master", "Block", "The ISIN must be in the Security master, or the Structured product master for a structured product; name, type, currency and price fill in from it"],
  ["Minimum size & multiples", "Security master · Structured product master", "Block", "Bonds: at least the minimum denomination, in its increments; 200,000 where the file has none. Structured products: at least the minimum size, in its increments"],
  ["Whole shares", "Security master", "Block", "Shares and ETFs trade in whole shares; an amount converts to shares, rounded down"],
  ["Fund minimums", "Fund documents", "Block", "Mutual and hedge funds: minimum initial or top-up subscription; private equity: minimum commitment", "Not on file"],
  ["No short selling", "Holdings", "Block", "Sells must be held and cannot exceed the holding; warns if the bond or structured product position left is below the minimum"],
  ["Liquidity terms", "Fund documents", "Block or check", "Hedge-fund lock-ups block; notice periods give the earliest dealing date; private equity cannot be redeemed", "Lock-ups and notice not on file"],
  ["IPS exclusions & restricted list", "IPS · Compliance", "Block", "Countries and sectors the client excludes, and the firm's restricted list", "Restricted list not on file"],
  ["Minimum credit rating", "IPS", "Block", "No bond rated below B−"],
  ["Issuer concentration", "IPS · Risk", "Block or check", "Exposure to one non-government issuer across shares and bonds stays within the client's IPS limit"],
  ["Cash available", "Custodian cash", "Block or check", "Buys are covered by cash plus sale proceeds in that currency; one currency short is flagged, the whole portfolio short blocks"],
  ["Liquidity buffer", "IPS", "Check", "The buffer stays above the client's IPS floor after trades"],
  ["Allocation bands", "IPS", "Check", "Asset-class weights after trades against target and band"],
  ["Suitability", "Suitability file", "Check", "Product risk more than one level above the client's profile needs a suitability note", "Not on file"],
  ["Complex products", "Suitability file", "Block", "Structured products, hedge funds and private equity need a signed client acknowledgement", "Not on file"],
  ["Structured-product issuer", "Ratings", "Check", "Issuer rated below A−; sells are at the issuer's bid price"],
  ["Stale prices", "Pricing", "Check", "Prices older than the last working day are flagged"],
  ["Same security both sides", "This review", "Check", "A security bought and sold in the same review"],
  ["Deposit minimum & bank limit", "Bank terms · Risk", "Block or check", "Minimum deposit per bank; cash and deposits at one bank within its limit", "Not on file"],
  ["Breaking deposits", "Bank terms", "Block or check", "Non-breakable deposits cannot be withdrawn before maturity; others show the early-break penalty", "Not on file"],
  ["Currency conversion", "IPS", "Block or check", "Converting out of the client's currency stays within their IPS limit on other currencies"],
];

export function RulesTab() {
  return (
    <section data-report-card data-report-title="Check rules" className="rounded-2xl border border-line bg-white p-5">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] text-sm">
          <thead>
            <tr className={HEADINGS}>
              <Heading>Check</Heading>
              <Heading>Rule</Heading>
              <Heading>Source</Heading>
              <Heading>If it fails</Heading>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {RULES.map(([name, source, fails, rule, missing]) => (
              <tr key={name}>
                <th scope="row" className="w-56 py-3.5 pr-4 text-left align-top font-semibold">{name}</th>
                <td className="py-3.5 pr-4 align-top">{rule}</td>
                <td className="w-48 py-3.5 pr-4 align-top">
                  <span className="block">{source}</span>
                  {missing && <span className="mt-0.5 block text-xs text-ink-muted">{missing}</span>}
                </td>
                <td className="w-48 py-3 align-top">
                  <span className="flex flex-wrap gap-1.5">
                    {fails !== "Check" && <Status status="BLOCKED" label="Block" />}
                    {fails !== "Block" && <Status status="CHECK" />}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
