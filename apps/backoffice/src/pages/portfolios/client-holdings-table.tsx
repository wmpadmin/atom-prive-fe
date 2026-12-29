import type { ClientHoldingsBook, HoldingsPosition } from "@atomprive/api-client/backoffice";
import { cn } from "@atomprive/ui";
import { Fragment, type ReactNode } from "react";
import { inUsd, MissingRates } from "../../components/converted-usd";
import { fullMoney, priceText } from "../../lib/money";
import { quantityText } from "../client-workspace/client-review-lines";
import { BankPriceTag } from "../client-workspace/price-source";
import { positions } from "./rebalance-lines";
import { HEAD_ROW, Under } from "./rebalance-parts";

/** What a line, a class or the whole portfolio is worth, cost and has gained; null where that is not on file. */
type Figures = {
  value: number | null;
  weight: number | null;
  cost: number | null;
  unrealised: number | null;
  unrealisedPercent: number | null;
  oneDay: number | null;
  yearToDate: number | null;
};

const NOTHING: Figures = { value: null, weight: null, cost: null, unrealised: null, unrealisedPercent: null, oneDay: null, yearToDate: null };

const CELL = "px-1.5 py-2 whitespace-nowrap";
const RIGHT = `${CELL} text-right tabular-nums`;

/**
 * Everything a client holds, by asset class: the first tab of their own screen under Bulk rebalancing (29 Dec 2026, the
 * user's design). The figures are Consolidated Holdings' own; a client read from their bank's files is in dollars at FX
 * rates, as that screen opens.
 */
export function ClientHoldingsTable({ data, classes }: {
  data: ClientHoldingsBook;
  /** The asset classes by name, in the order to list them; any other comes after. */
  classes: string[];
}) {
  const rates = data.bankFile ? data.converted?.file ?? null : null;
  const currency = rates?.currency ?? data.currency;
  const groups = new Map<string, HoldingsPosition[]>();
  data.positions.forEach((one) => groups.set(one.assetClassName, [...(groups.get(one.assetClassName) ?? []), one]));
  const place = (name: string) => (classes.includes(name) ? classes.indexOf(name) : classes.length);
  const listed = [...groups.entries()].sort(([a], [b]) => place(a) - place(b));

  /** A bank-file line's figures from what the bank states of it. */
  const fromFile = (one: HoldingsPosition): Figures => {
    const value = inUsd(one.value, one.currency, rates);
    const cost = one.bankCostTotal == null ? null : inUsd(one.bankCostTotal, one.currency, rates);
    const unrealised = value == null || cost == null ? null : value - cost;
    return { ...NOTHING, value, cost, unrealised, weight: value == null || !rates?.total ? null : (value / Math.abs(rates.total)) * 100,
      unrealisedPercent: unrealised == null || !cost ? null : (unrealised / Math.abs(cost)) * 100 };
  };
  const ofGroup = (name: string, lines: HoldingsPosition[]): Figures => (data.bankFile
    ? { ...NOTHING, value: rates && lines.reduce((sum, one) => sum + (inUsd(one.value, one.currency, rates) ?? 0), 0) }
    : data.groups.find((one) => one.grouping === "ASSET_CLASS" && one.key === name) ?? NOTHING);
  const total: Figures = data.bankFile ? { ...NOTHING, value: rates?.total ?? null } : data.total ? { ...data.total, weight: 100 } : NOTHING;

  return (
    <div>
      {rates && rates.missing.length > 0 && <div className="space-y-2 p-4"><MissingRates converted={rates} /></div>}
      <div className="overflow-x-auto">
        <table className="min-w-full text-xs">
          <thead>
            <tr className={HEAD_ROW}>
              <Head first>Position</Head>
              <Head>Identifier</Head>
              <Head>Entity</Head>
              <Head>Custodian</Head>
              <Head>Ccy</Head>
              <Head right>Quantity</Head>
              <Head right>Price</Head>
              <Head right>Market value</Head>
              <Head right>Weight</Head>
              <Head right>Cost basis</Head>
              <Head right>Unrealised P&amp;L</Head>
              <Head right>P&amp;L %</Head>
              <Head right>1D</Head>
              <Head right last>YTD</Head>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {listed.map(([name, lines]) => (
              <Fragment key={name}>
                <tr className="bg-canvas/60 font-semibold">
                  <th scope="rowgroup" colSpan={7} className="py-2 pr-2 pl-4 text-left text-sm">
                    {name} <span className="ml-1 text-xs font-normal text-ink-muted">{positions(lines.length)}</span>
                  </th>
                  <Money figures={ofGroup(name, lines)} currency={currency} />
                </tr>
                {lines.map((one) => (
                  <tr key={one.id}>
                    <th scope="row" className="min-w-52 py-2 pr-2 pl-4 text-left text-sm font-semibold">
                      {one.name}
                      {one.subClass && one.subClass !== one.name && <Under>{one.subClass}</Under>}
                    </th>
                    <td className={cn(CELL, "text-ink-muted")}>
                      {one.identifier ?? "—"}
                      {one.identifierFrom === "BANK" && <BankPriceTag title="The Security master does not list this ISIN; it is the bank's" />}
                      {one.ticker && <Under>{one.ticker}</Under>}
                    </td>
                    <td className={CELL}>{one.entity ?? "—"}</td>
                    <td className={CELL}>{one.custodian ?? "—"}</td>
                    <td className={CELL}>{one.currency ?? "—"}</td>
                    <td className={RIGHT} title={one.quantity == null ? undefined : quantityText(one.quantity)}>
                      {one.quantity == null ? "—" : one.quantity.toLocaleString("en-US", { maximumFractionDigits: 3 })}
                    </td>
                    <td className={RIGHT}>
                      {one.price == null ? "—" : priceText(one.price, one.priceCurrency)}
                      {!data.bankFile && one.priceFrom === "BANK" && <BankPriceTag />}
                    </td>
                    <Money figures={data.bankFile ? fromFile(one) : one} currency={currency} bold />
                  </tr>
                ))}
              </Fragment>
            ))}
            <tr className="font-semibold">
              <th scope="row" colSpan={7} className="py-2 pr-2 pl-4 text-left text-sm">Total · {positions(data.positions.length)}</th>
              <Money figures={total} currency={currency} />
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** The figures at the end of a row, which a line, its class and the total all have. */
function Money({ figures, currency, bold }: { figures: Figures; currency: string; bold?: boolean }) {
  return (
    <>
      <td className={cn(RIGHT, bold && "font-semibold")}>{figures.value == null ? "—" : fullMoney(figures.value, currency)}</td>
      <td className={RIGHT}>{figures.weight == null ? "—" : `${figures.weight.toFixed(2)}%`}</td>
      <td className={RIGHT}>{figures.cost == null ? "—" : fullMoney(figures.cost, currency)}</td>
      <td className={cn(RIGHT, toneOf(figures.unrealised))}>
        {figures.unrealised == null ? "—" : `${figures.unrealised > 0 ? "+" : ""}${fullMoney(figures.unrealised, currency)}`}
      </td>
      <Percent of={figures.unrealisedPercent} />
      <Percent of={figures.oneDay} />
      <Percent of={figures.yearToDate} last />
    </>
  );
}

function Percent({ of, last }: { of: number | null; last?: boolean }) {
  return <td className={cn(RIGHT, last && "pr-4", toneOf(of))}>{of == null ? "—" : `${of > 0 ? "+" : ""}${of.toFixed(2)}%`}</td>;
}

const toneOf = (value: number | null) => (!value ? undefined : value > 0 ? "text-emerald-700" : "text-red-700");

function Head({ children, right, first, last }: { children: ReactNode; right?: boolean; first?: boolean; last?: boolean }) {
  return <th scope="col" className={cn("px-1.5 py-2.5 font-semibold whitespace-nowrap", right ? "text-right" : "text-left", first && "pl-4", last && "pr-4")}>{children}</th>;
}
