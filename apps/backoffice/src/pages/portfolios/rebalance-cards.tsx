import type { RebalanceLine } from "@atomprive/api-client/backoffice";
import { Badge, Button } from "@atomprive/ui";
import type { ReactNode } from "react";
import { ChangeText, priceOf } from "./rebalance-add-dialog";
import { namesOf, percentText, unitsText } from "./rebalance-lines";
import { Head, HEAD_ROW, Under } from "./rebalance-parts";

const NONE = "—";
const CELL = "px-3 py-2.5 text-right whitespace-nowrap tabular-nums";
const share = (of: number | null) => (of == null ? NONE : percentText(of));

/**
 * What a client could buy, or could sell, a card each with how many units (29 Dec 2026, the user's design); under them every
 * holding on that side of the model as a table, with why where there are no units to suggest.
 */
export function RebalanceCards({ side, lines, action }: {
  side: "BUY" | "SELL";
  lines: RebalanceLine[];
  /** A holding's button, or that it is in the list already; nothing for whoever may not recommend. */
  action: (line: RebalanceLine) => ReactNode;
}) {
  const word = side === "BUY" ? "Buy" : "Sell";
  const cards = lines.filter((one) => one.units != null);
  if (lines.length === 0) {
    return (
      <p className="rounded-2xl border border-line bg-white px-4 py-8 text-center text-sm text-ink-muted">
        Nothing is {side === "BUY" ? "below" : "above"} the model for this client.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {cards.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cards.map((one, at) => (
            <li key={at} className="flex flex-col rounded-2xl border border-line bg-white p-4 text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-semibold text-ink">{namesOf(one)[0]}{namesOf(one)[1] && <Under>{namesOf(one)[1]}</Under>}</h3>
                <ChangeText change={one.change} />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{word} {unitsText(one.units!, one.security)}</p>
              <dl className="mt-3 mb-4 grid grid-cols-2 gap-x-4 gap-y-2">
                <Fact label="In portfolio">{share(one.inPortfolio)}</Fact>
                <Fact label="Model">{share(one.model)}</Fact>
                <Fact label="Bought at">{one.boughtAt == null ? NONE : priceOf(one.boughtAt, one)}</Fact>
                <Fact label="Now">{one.priceNow == null ? NONE : priceOf(one.priceNow, one)}</Fact>
              </dl>
              <div className="mt-auto">{action(one)}</div>
            </li>
          ))}
        </ul>
      )}
      <section aria-label={`All ${side === "BUY" ? "below" : "above"} the model`} className="overflow-hidden rounded-2xl border border-line bg-white text-sm">
        <h3 className="border-b border-line px-4 py-3 font-bold">All {side === "BUY" ? "below" : "above"} the model</h3>
        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr className={HEAD_ROW}>
                <Head>Sub-asset</Head>
                <Head right>Change</Head>
                <Head right>In portfolio</Head>
                <Head right>Model</Head>
                <Head right>Bought at</Head>
                <Head right>Now</Head>
                <Head right>{word}</Head>
                <th scope="col"><span className="sr-only">Add</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {lines.map((one, at) => (
                <tr key={at}>
                  <th scope="row" className="px-4 py-2.5 text-left font-semibold">{namesOf(one)[0]}{namesOf(one)[1] && <Under>{namesOf(one)[1]}</Under>}</th>
                  <td className={CELL}><ChangeText change={one.change} /></td>
                  <td className={CELL}>{share(one.inPortfolio)}</td>
                  <td className={CELL}>{share(one.model)}</td>
                  <td className={CELL}>{one.boughtAt == null ? NONE : priceOf(one.boughtAt, one)}</td>
                  <td className={CELL}>{one.priceNow == null ? NONE : priceOf(one.priceNow, one)}</td>
                  <td className={CELL}>{one.units == null ? <span className="text-ink-muted">{one.note}</span> : <b>{unitsText(one.units, one.security)}</b>}</td>
                  <td className="w-24 py-1.5 pr-4 pl-2 text-right">{action(one)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/** The button that adds a holding, or that it is in the list already; nothing where it has no price or units to add by. */
export function AddButton({ line, added, disabled, onPick }: { line: RebalanceLine; added: boolean; disabled: boolean; onPick: () => void }) {
  const word = line.side === "BUY" ? "Buy" : "Sell";
  if (added) return <span className="flex h-9 items-center justify-center"><Badge tone="info">Added</Badge></span>;
  if (line.unitValue == null) return null;
  return <Button size="sm" className="w-full" disabled={disabled} onClick={onPick} aria-label={`${word} ${line.security.name}`}>{word}</Button>;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 border-t border-line pt-2">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="font-semibold tabular-nums">{children}</dd>
    </div>
  );
}
