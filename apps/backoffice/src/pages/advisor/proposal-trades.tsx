import type { ProposalDetail, ProposalTrades, TradeLine } from "@atomprive/api-client/backoffice";
import { Avatar, Badge, Button, cn } from "@atomprive/ui";
import type { ReactNode } from "react";
import { formatDate } from "../../lib/labels";
import { quantityText } from "../client-workspace/client-review-lines";
import { namesOf, percentText, unitsText, wholeMoney } from "../portfolios/rebalance-lines";
import { Head, HEAD_ROW, Under } from "../portfolios/rebalance-parts";
import { sentLabel, tradesStanding } from "./proposal-labels";

const CELL = "px-4 py-3 text-right whitespace-nowrap tabular-nums";

const money = (currency: string, amount: number) => `${amount < 0 && Math.round(amount) !== 0 ? "\u2212" : ""}${currency} ${wholeMoney(Math.abs(amount))}`;

/** How many of a holding; a bond by its face value, in its own currency. */
const count = (units: number, { unit, currency }: TradeLine) =>
  `${currency && (unit === "FACE_VALUE" || unit === "NOTIONAL") ? `${currency} ` : ""}${quantityText(units)}`;

/**
 * A list of sells and buys sent from Bulk rebalancing (29 Dec 2026), as whoever answers it reads it: what each does to the
 * client's units and portfolio, and what it leaves of their cash. Approving it sells and buys them on the client's figures.
 */
export function TradesProposal({ proposal, trades, deciding, onAnswer, children }: {
  proposal: ProposalDetail;
  trades: ProposalTrades;
  deciding: boolean;
  onAnswer: (which: "approve" | "reject") => void;
  /** What has just happened, and a reason given for an answer. */
  children?: ReactNode;
}) {
  const { summary } = proposal;
  const { currency, cashBefore, cashAfter, cashNeeded } = trades;
  const { said, tone } = tradesStanding(summary);
  const done = summary.status === "APPROVED";
  const short = trades.lines.filter((one) => !one.unitsCover);
  const waits = summary.status === "PENDING";
  const noCash = waits && !summary.trades!.cashCovers;
  return (
    <>
      {/* Never a <header> with an <h1>: index.css takes that for the screen's own heading, greys it and holds it on scroll. */}
      <section aria-labelledby="trades-title" className="space-y-4 rounded-2xl border border-line bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={summary.customerName} photo={summary.customerPhoto} />
            <div className="min-w-0">
              <h2 id="trades-title" className="text-xl leading-tight font-bold">{summary.title}</h2>
              <p className="mt-0.5 text-sm text-ink-muted">{summary.customerName} · {summary.customerCode} · {summary.reference}</p>
            </div>
          </div>
          <Badge tone={tone}>{said}</Badge>
        </div>
        {children}
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Fact label="Net AUM">{money(currency, trades.netAum)}</Fact>
          <Fact label="Cash">{money(currency, trades.cash)}</Fact>
          <Fact label="Sent by">{summary.advisorName}</Fact>
          <Fact label="Sent">{sentLabel(summary.sentAt)}</Fact>
        </dl>
      </section>
      {noCash && <Short title="Not enough cash">{money(currency, cashNeeded ?? 0)} needed, {money(currency, cashBefore ?? 0)} held</Short>}
      {waits && short.length > 0 && (
        <Short title="Not enough units">
          {short.map((one) => (
            <span key={one.name} className="block">{unitsText(one.units, one)} of {one.name} to sell, {unitsText(one.unitsBefore ?? 0, one)} held</span>
          ))}
        </Short>
      )}
      <section aria-label="Sells and buys" className="overflow-hidden rounded-2xl border border-line bg-white text-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[60rem]">
            <colgroup>
              <col className="w-24" /><col /><col className="w-[10%]" /><col className="w-[13%]" /><col className="w-[20%]" /><col className="w-[17%]" /><col className="w-[9%]" />
            </colgroup>
            <thead>
              <tr className={HEAD_ROW}>
                <th scope="col"><span className="sr-only">Sell or buy</span></th>
                <Head>Sub-asset</Head>
                <Head right>Units</Head>
                <Head right>Value</Head>
                <Head right>Units {done ? "before → now" : "now → after"}</Head>
                <Head right>Portfolio {done ? "before → now" : "now → after"}</Head>
                <Head right className="pr-6">Model</Head>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {trades.lines.map((one, at) => {
                const [name, under] = namesOf({ subAsset: one.subAsset, security: { name: one.name } });
                return (
                  <tr key={at}>
                    <td className="py-3 pl-6"><Badge tone={one.side === "BUY" ? "info" : "neutral"}>{one.side === "BUY" ? "Buy" : "Sell"}</Badge></td>
                    <th scope="row" className="px-4 py-3 text-left font-semibold">
                      {name}
                      {under && <Under>{under}</Under>}
                      {one.reason && <Under>Reason: {one.reason}</Under>}
                    </th>
                    <td className={cn(CELL, "font-bold")}>{count(one.units, one)}</td>
                    <td className={CELL}>{one.value == null ? "—" : money(currency, one.value)}</td>
                    <td className={CELL}><Shift from={one.unitsBefore} to={one.unitsAfter} text={(units) => count(units, one)} short={!one.unitsCover} /></td>
                    <td className={CELL}><Shift from={one.shareBefore} to={one.shareAfter} text={percentText} /></td>
                    <td className={cn(CELL, "pr-6")}>{one.model == null ? "—" : percentText(one.model)}</td>
                  </tr>
                );
              })}
              <tr className="bg-canvas/60 font-bold">
                <td />
                <th scope="row" colSpan={3} className="px-4 py-3 text-left">Cash</th>
                <td colSpan={2} className={CELL}><Shift from={cashBefore} to={cashAfter} text={(amount) => money(currency, amount)} short={(cashAfter ?? 0) < 0} /></td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        {(summary.mayAnswer || summary.decidedAt) && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4">
            <p className="text-ink-muted">
              {summary.decidedAt && `${done ? "Approved" : "Rejected"} by ${summary.answeredByName ?? "their relationship manager"} · ${formatDate(summary.decidedAt)}`}
            </p>
            {summary.mayAnswer && (
              <div className="flex gap-2">
                <Button variant="secondary" disabled={deciding} onClick={() => onAnswer("reject")}>Reject</Button>
                <Button disabled={deciding || !summary.trades!.covered} onClick={() => onAnswer("approve")}>Approve</Button>
              </div>
            )}
          </div>
        )}
      </section>
    </>
  );
}

function Shift({ from, to, text, short }: { from: number | null; to: number | null; text: (of: number) => string; short?: boolean }) {
  if (from == null || to == null) return "—";
  return <>{text(from)} → <b className={short ? "text-red-700" : undefined}>{text(to)}</b></>;
}

function Short({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <p className="font-semibold">{title}</p>
      {children}
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-line px-4 py-3">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-bold text-ink tabular-nums">{children}</dd>
    </div>
  );
}
