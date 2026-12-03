import { ApiError } from "@atomprive/api-client";
import {
  useGetClientBanks,
  useGetClientHoldingsBook,
  useReconcileClientHoldings,
  type ClientBanks,
  type ClientHoldingsBook,
  type ClientHoldingsCheck,
  type HoldingsGroup,
  type HoldingsPosition,
  type HoldingsSlice,
  type ConvertedSlice,
  type HoldingsConverted,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, SelectInput, cn } from "@atomprive/ui";
import { ChevronDown, ChevronRight, Columns3, PanelRightOpen } from "lucide-react";
import { Fragment, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { TableColumns } from "../../components/table-columns";
import { Link, useParams, useSearchParams } from "react-router";
import { FileViewToggle, MissingRates, type FileView } from "../../components/converted-usd";
import { formatDate } from "../../lib/labels";
import { HoldingsCheckBody } from "../bank-syncs/holdings-check-client-page";
import { INK } from "../portfolios/asset-classes";
import { CardColumnsContext, CardMenu, CustomizeButton, LayoutGrid, useViewLayout, type LayoutMeta } from "../layout/custom-view";
import { ReportButton } from "../layout/report";
import { FIGURE_KINDS, FigureRow, FigureStrip, useFigureRow } from "../layout/figure-strip";
import { useCardLabel } from "../layout/card-settings";
import { cardChart, KindChart, type CardChart, type ChartData } from "../layout/chart-kinds";
import type { Figures } from "../layout/own-cards";
import { useDrill, type DrillBy } from "./drill-panel";
import type { FigureDetail } from "./figure-panel";
import { classWordOf, DOMICILE_NOT_STATED, domicileGroup } from "../security-master/security-master-format";
import { SourceTag } from "./source-tags";
import { ClientBankHoldings, type BankLineFocus } from "../../components/client-bank-holdings";
import { useCurrencyParam, useInShownCurrency } from "../../components/shown-currency";
import { fullMoney, fullNumber, priceText } from "../../lib/money";
import { BankPriceTag, usePriceSource } from "./price-source";

/**
 * A client's Consolidated Holdings, laid out the way the firm's own design draws it: what the lines are worth, cost and
 * have gained, realised and paid this year, where they sit by custodian and currency, the lines themselves grouped
 * and filtered, their tax lots, every movement, corporate actions, and the custodian reconciliation.
 *
 * <p>Read only. The reconciliation is the Operations Holdings check itself, the same figures by the same rules. A client
 * whose figures come only from their bank's files is shown their lines exactly as sent, each in its own currency, with
 * totals per currency and "not in bank file" for cost, gains, income, lots and corporate actions.
 */
export function ClientHoldingsPage() {
  const { customerId = "" } = useParams();
  const book = useGetClientHoldingsBook<ClientHoldingsBook, ApiError>(customerId, useCurrencyParam());
  const check = useReconcileClientHoldings<ClientHoldingsCheck, ApiError>(customerId, { query: { retry: false } });
  const data = useInShownCurrency(book.data);
  const view = useViewLayout("workspace.holdings", CARDS, DEFAULT_CARDS);
  // The line picked on the Positions tab, whose tax lots their own card shows; and the tab open on the lines card.
  const [tab, setTab] = useState<Tab>("positions");
  const [pickedId, setPickedId] = useState<string | null>(null);
  // Something picked in the top bar's search (3 Dec 2026), forgotten by the address once shown so it can be asked again:
  // ?position= a line, marked on Positions with its class and sub-asset opened, scrolled to and its side panel open;
  // with &isin= and &line=, a line only the client's banks state, found in Holdings by bank where Positions has no such
  // line; ?subAsset=&assetClass= a sub-asset, opened and marked, with its side panel held to that class.
  const [params, setParams] = useSearchParams();
  const askedPosition = params.get("position");
  const askedSub = params.get("subAsset");
  const askedClass = params.get("assetClass");
  const askedIsin = params.get("isin");
  const askedLine = params.get("line");
  const asked = askedPosition || askedSub || askedLine ? [askedPosition, askedSub, askedClass, askedIsin, askedLine].join("|") : null;
  const banks = useGetClientBanks<ClientBanks, ApiError>(customerId, { query: { enabled: !!customerId } });
  const drill = useDrill();
  const [focus, setFocus] = useState<Focus | null>(null);
  const [handled, setHandled] = useState<string | null>(null);
  if (asked !== handled && (!asked || data)) {
    setHandled(asked);
    const one = askedPosition ? data?.positions.find((line) => line.id === askedPosition) : undefined;
    if (!asked) setFocus(null);
    else if (one) {
      // A client read only from his bank's files has no panel for a line on this screen, so none opens for him either.
      setFocus({ kind: "position", id: one.id, name: one.name, panel: !data?.bankFile });
      setTab("positions");
      setPickedId(one.id);
    } else if (askedSub && askedClass) {
      setFocus({ kind: "subAsset", assetClass: askedClass, subAsset: askedSub });
      setTab("positions");
    } else if (askedLine) {
      setFocus({ kind: "bankLine", line: { isin: askedIsin, name: askedLine } });
    } else {
      setFocus({ kind: "missing" });
    }
  }
  useEffect(() => {
    if (!focus) return;
    // Holdings by bank reads its own lines: the ask is kept until they are in, so the card finds the line.
    if (focus.kind === "bankLine" && !banks.isFetched) return;
    setParams((now) => {
      const next = new URLSearchParams(now);
      ["position", "subAsset", "assetClass", "isin", "line"].forEach((name) => next.delete(name));
      return next;
    }, { replace: true });
    if (focus.kind === "position" && focus.panel) drill?.({ by: "position", key: focus.id, name: focus.name });
    if (focus.kind === "subAsset") drill?.({ by: "subClass", key: focus.subAsset, name: focus.subAsset, within: focus.assetClass });
    if (focus.kind === "bankLine") drill?.({ by: "bankLine", key: focus.line.isin ?? focus.line.name, name: focus.line.name, isin: focus.line.isin });
  }, [focus, drill, setParams, banks.isFetched]);

  if (book.isError) return <Alert tone="danger">{book.error.message}</Alert>;
  if (!data) return <p className="py-16 text-center text-sm text-ink-muted">Reading the holdings…</p>;

  const reconciliation: Reconciliation = check.data ? { kind: "data", data: check.data }
    : check.isError ? { kind: "none", message: check.error.status === 404 ? "No bank has sent this client's holdings." : check.error.message }
    : { kind: "loading" };
  const picked = data.positions.find((one) => one.id === pickedId) ?? data.positions[0] ?? null;
  const fullLedger = view.cards.includes("lines") ? () => {
    setTab("transactions");
    document.getElementById("holdings-lines")?.scrollIntoView({ behavior: "smooth", block: "start" });
  } : null;

  // A bank-file client's cards add his lines up in dollars, at the latest rates in FX rates; his tables offer both.
  const inUsd = usdCopy(data);
  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">
            Portfolio Management / <Link to="/client-directory" className="hover:text-primary-700">Clients</Link> / {data.name} / Consolidated Holdings
          </p>
          <h1 className="mt-1 text-[1.625rem] leading-tight font-bold">Consolidated Holdings</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {data.name} · all entities and custodians · positions as of {formatDate(data.asOf)} close
          </p>
        </div>
        <div className="flex items-start gap-2"><ReportButton /><CustomizeButton view={view} /></div>
      </header>
      <LayoutGrid view={view} screen="Consolidated Holdings" figures={data.bankFile ? undefined : holdingsFigures(data)} render={{
        kpis: <Kpis data={data} reconciliation={reconciliation} />,
        custodian: <CustodianCard data={inUsd} chart={cardChart(view, "custodian")} />,
        currency: <CurrencyCard data={inUsd} chart={cardChart(view, "currency")} />,
        pnl: <PnlCard data={inUsd} chart={cardChart(view, "pnl")} />,
        // Only a line somebody clicked is marked on the table; the Tax Lots card opens on the first until then.
        lines: <Tabs data={data} reconciliation={reconciliation} tab={tab} onTab={setTab} focus={focus}
          picked={data.positions.find((one) => one.id === pickedId) ?? null} onPick={(one) => setPickedId(one.id)} />,
        lots: <LotsCard data={data} picked={tab === "positions" ? picked : null} />,
        recent: <RecentCard data={data} onFullLedger={fullLedger} />,
      }} />
      <ClientBankHoldings customerId={customerId} focus={focus?.kind === "bankLine" ? focus.line : null} />
      <footer className="flex flex-wrap justify-between gap-2 pt-2 text-2xs text-ink-muted">
        <span>
          {data.converted ? `Figures in ${data.converted.file.currency} at FX rates${data.converted.file.ratesOn ? ` of ${formatDate(data.converted.file.ratesOn)}` : ""}; tables offer the bank's own view` : `Values in ${data.currency} unless stated`}; market data as of {formatDate(data.asOf)} close.
        </span>
        <span>atom privé · Portfolio Management · Internal use only</span>
      </footer>
    </div>
  );
}

// Holdings by class was taken off (25 Nov 2026): Holdings by bank, under the cards, shows the lines by class.
type HoldingsCard = "kpis" | "custodian" | "currency" | "pnl" | "lines" | "lots" | "recent";

/** The screen's cards, in the firm's order: every card on by default. */
const CARDS: Record<HoldingsCard, LayoutMeta> = {
  kpis: { title: "Key figures", charts: [...FIGURE_KINDS], group: "Summary", wide: true },
  custodian: { title: "By Custodian", group: "Breakdowns", charts: ["horizontal-bar", "donut", "mindmap", "table"] },
  currency: { title: "By Currency", group: "Breakdowns", charts: ["stacked-bar", "donut", "horizontal-bar", "mindmap", "table"] },
  pnl: { title: "Unrealised P&L by Asset Class", group: "Breakdowns", charts: ["horizontal-bar", "bar", "waterfall", "table"] },
  lines: { title: "Positions, lots, transactions & reconciliation", group: "Lines", wide: true },
  lots: { title: "Tax Lots of the selected line", group: "Lines", wide: true },
  recent: { title: "Recent Transactions", group: "Lines", wide: true },
};

// The screen as the portal was set up, every card on it: what a new person sees, and what Reset to default view brings back.
const DEFAULT_CARDS = Object.keys(CARDS) as HoldingsCard[];

type Reconciliation = { kind: "data"; data: ClientHoldingsCheck } | { kind: "none"; message: string } | { kind: "loading" };

/**
 * What the search asked for: a line on the Positions tab (panel: whether its side panel opens), a sub-asset of one class,
 * a line only the client's banks state, or something no longer here.
 */
type Focus = { kind: "position"; id: string; name: string; panel: boolean }
  | { kind: "subAsset"; assetClass: string; subAsset: string }
  | { kind: "bankLine"; line: BankLineFocus }
  | { kind: "missing" };

/* ------------------------------------------------------------------------------------------------------------ */
/* Figures                                                                                                       */

function Kpis({ data, reconciliation }: { data: ClientHoldingsBook; reconciliation: Reconciliation }) {
  const k = data.kpis;
  const cur = data.currency;
  const file = data.bankFile;
  const summary = reconciliation.kind === "data" ? reconciliation.data.summary : null;
  const conv = data.converted;
  const usd = conv?.file.currency ?? "USD";
  const fileGain = conv && conv.unrealisedByClass.length > 0 ? conv.unrealisedByClass.reduce((sum, one) => sum + one.usd, 0) : null;
  const drill = useDrill();
  const open = (key: string, name: string, figure: FigureDetail) => (drill ? () => drill({ by: "figure", key, name, figure }) : undefined);
  const link = { to: "holdings", label: "Consolidated Holdings" };
  // The server's own totals for each asset class, as the Positions table groups them.
  const classes = data.groups.filter((one) => one.grouping === "ASSET_CLASS");
  const orNone = (value: number | null, signed = false) => (value == null ? "—" : signed ? signedCompact(value, cur) : compact(value, cur));
  const byClass = (columns: string[], row: (one: HoldingsGroup) => (string | number | null)[], total?: (string | number | null)[]): FigureDetail["table"] =>
    classes.length === 0 ? undefined : { title: "By asset class", columns: ["Asset class", ...columns], rows: classes.map((one) => [one.key, ...row(one)]), total };
  const t = data.total;
  const year = data.asOf.slice(0, 4);
  const income = data.transactions.filter((one) => one.on.startsWith(year) && /coupon|dividend|distribution|income/i.test(one.type));
  const pc = (value: number | null) => (value == null ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(2)}%`);
  return (
    <>
    <FigureStrip className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,190px),1fr))]">
      <Kpi label="Market value"
        onPick={file ? (conv ? open("market-value", "Market value", {
          label: "Holdings", value: compact(conv.file.total, usd),
          note: `The bank's lines in ${usd}${conv.file.ratesOn ? ` at FX rates of ${formatDate(conv.file.ratesOn)}` : ""}.`,
          facts: [{ label: "Positions", value: String(k.positions) }, { label: "Accounts", value: String(k.accounts) }],
          table: conv.file.byCurrency.length === 0 ? undefined : { title: "By currency of the bank's lines", columns: ["Currency", usd, "Share"],
            rows: conv.file.byCurrency.map((one) => [one.name, compact(one.usd, usd), `${one.share.toFixed(1)}%`]) },
          link,
        }) : undefined) : open("market-value", "Market value", {
          label: "Holdings", value: compact(k.marketValue ?? 0, cur), note: "Every line at its latest market value, across all entities and custodians.",
          facts: [{ label: "Positions", value: String(k.positions) }, { label: "Accounts", value: String(k.accounts) }],
          table: byClass(["Value", "Weight"], (one) => [compact(one.value, cur), `${one.weight.toFixed(1)}%`], t ? ["Total", compact(t.value, cur), "100.0%"] : undefined),
          link,
        })}
        value={file ? (conv ? compact(conv.file.total, usd) : <NotInFile />) : compact(k.marketValue ?? 0, cur)}
        note={`${k.positions} positions · ${k.accounts} accounts${conv?.file.ratesOn ? ` · ${usd} at FX rates of ${formatDate(conv.file.ratesOn)}` : ""}`} />
      <Kpi label="Cost basis"
        onPick={file ? undefined : open("cost-basis", "Cost basis", {
          label: "Holdings", value: k.costBasis == null ? "—" : compact(k.costBasis, cur), note: "What the lines cost: their tax lots, else units × each bank's cost price (÷ 100 for bonds and notes), converted at the latest FX rate.",
          facts: [{ label: "Lines costed", value: `${k.costed} of ${k.positions}` },
            { label: "Average holding", value: k.averageHoldingYears == null ? "—" : `${k.averageHoldingYears} years` }],
          table: byClass(["Cost", "Value"], (one) => [orNone(one.cost), compact(one.value, cur)], t ? ["Total", orNone(t.cost), compact(t.value, cur)] : undefined),
          link,
        })}
        value={file
          ? (conv?.costUsd == null ? <NotInFile /> : compact(conv.costUsd, usd))
          : k.costBasis == null ? "—" : compact(k.costBasis, cur)}
        note={file
          ? (conv?.costUsd == null ? null : `The bank's own cost, for ${conv.costed} of ${k.positions} lines, in ${usd}; the rest not in bank file`)
          : k.averageHoldingYears == null
            ? (k.costBasis == null ? "No cost on file" : `Units × each bank's cost price · ${k.costed} of ${k.positions} lines costed`)
            : `Average holding period ${k.averageHoldingYears} years${k.costed < k.positions ? ` · ${k.costed} of ${k.positions} lines costed` : ""}`} />
      <Kpi label="Unrealised P&L"
        onPick={file ? undefined : open("unrealised", "Unrealised P&L", {
          label: "Gains", value: k.unrealised == null ? "—" : signedCompact(k.unrealised, cur), note: "Market value less cost basis, for the costed lines.",
          facts: [{ label: "On cost", value: pc(k.unrealisedPercent) }, { label: "Cost basis", value: orNone(k.costBasis) }, { label: "Lines costed", value: `${k.costed} of ${k.positions}` }],
          chart: data.unrealisedByClass.length === 0 ? undefined : { title: "By asset class", kind: "horizontal-bar", format: "money", currency: cur,
            data: { shape: "series", categories: data.unrealisedByClass.map((one) => one.name), series: [{ name: "Unrealised P&L", values: data.unrealisedByClass.map((one) => one.amount) }] } },
          table: byClass(["Value", "Cost", "Unrealised", "On cost"], (one) => [compact(one.value, cur), orNone(one.cost), orNone(one.unrealised, true), pc(one.unrealisedPercent)],
            t ? ["Total", compact(t.value, cur), orNone(t.cost), orNone(t.unrealised, true), pc(t.unrealisedPercent)] : undefined),
          link,
        })}
        tone={file ? (fileGain == null ? undefined : toneOf(fileGain)) : toneOf(k.unrealised ?? 0)}
        value={file ? (fileGain == null ? <NotInFile /> : signedCompact(fileGain, usd)) : k.unrealised == null ? "—" : signedCompact(k.unrealised, cur)}
        note={file ? (fileGain == null ? null : `Value less the bank's cost, for the ${conv?.costed} costed lines`) : k.unrealisedPercent == null ? null : `${signedPct(k.unrealisedPercent, 2)} on cost`} />
      <Kpi label="Realised P&L · YTD"
        onPick={file ? undefined : open("realised", "Realised P&L · YTD", {
          label: "Gains", value: signedCompact(k.realisedYearToDate ?? 0, cur), note: "Gains and losses taken on sales this year, short and long term.",
          facts: [{ label: "Short term", value: signedCompact(k.realisedShortTerm ?? 0, cur) }, { label: "Long term", value: signedCompact(k.realisedLongTerm ?? 0, cur) }],
          link,
        })}
        tone={file ? undefined : toneOf(k.realisedYearToDate ?? 0)}
        value={file ? <NotInFile /> : signedCompact(k.realisedYearToDate ?? 0, cur)}
        note={file ? null : `ST ${signedCompact(k.realisedShortTerm ?? 0, cur)} · LT ${signedCompact(k.realisedLongTerm ?? 0, cur)}`} />
      <Kpi label="Income · YTD"
        onPick={file ? undefined : open("income", "Income · YTD", {
          label: "Income", value: compact(k.incomeYearToDate ?? 0, cur), note: "Coupons, dividends and distributions received this year.",
          facts: [{ label: "Coupons", value: compact(k.coupons ?? 0, cur) }, { label: "Dividends", value: compact(k.dividends ?? 0, cur) },
            { label: "Distributions", value: compact(k.distributions ?? 0, cur) }],
          chart: { title: "By kind", kind: "donut", format: "money", currency: cur, data: { shape: "shares", items: [
            { name: "Coupons", value: k.coupons ?? 0 }, { name: "Dividends", value: k.dividends ?? 0 }, { name: "Distributions", value: k.distributions ?? 0 },
          ].filter((one) => one.value !== 0) } },
          table: income.length === 0 ? undefined : { title: `Income lines in the ledger, ${year}`, columns: ["Date", "Type", "Security", "Amount"],
            rows: income.map((one) => [formatDate(one.on), one.type, one.description, signedCompact(one.amount, one.currency)]) },
          link,
        })}
        value={file ? <NotInFile /> : compact(k.incomeYearToDate ?? 0, cur)}
        note={file ? null : `Coupons ${compact(k.coupons ?? 0, cur)} · Dividends ${compact(k.dividends ?? 0, cur)} · Dist. ${compact(k.distributions ?? 0, cur)}`} />
      {/* The check's own counts: lines matched over lines compared, and everything else a break. */}
      <Kpi label="Reconciliation"
        onPick={summary ? open("reconciliation", "Reconciliation", {
          label: "Custodian reconciliation", value: matchedShare(summary),
          note: "Lines matched over lines compared, by the Operations Holdings check's own rules; everything else is a break.",
          facts: [{ label: "Matching", value: String(summary.matching) }, { label: "Differing", value: String(summary.differing) },
            { label: "Only at bank", value: String(summary.onlyAtBank) }, { label: "Not at bank", value: String(summary.notAtBank) },
            { label: "Without ISIN", value: String(summary.withoutIsin) }, { label: "As of", value: summary.asOf ? formatDate(summary.asOf) : "—" }],
          table: summary.breaks.length === 0 ? undefined : { title: "Breaks by currency", columns: ["Currency", "Amount"],
            rows: summary.breaks.map((one) => [one.currency, compact(one.amount, one.currency)]) },
          link,
        }) : undefined}
        value={summary ? matchedShare(summary) : reconciliation.kind === "none" ? "—" : "…"}
        note={summary ? breaksNote(summary) : reconciliation.kind === "none" ? reconciliation.message : null} />
    </FigureStrip>
    {conv && <MissingRates converted={conv.file} />}
    </>
  );
}

/**
 * The same book with a bank-file client's figures in dollars, for the cards that add money up: by bank, by currency
 * and value less cost by class, as the server converted them. Anybody else's book is itself.
 */
function usdCopy(data: ClientHoldingsBook): ClientHoldingsBook {
  const conv = data.converted;
  if (!data.bankFile || !conv) return data;
  const slices = (list: ConvertedSlice[]) => list.map((one) => ({ key: one.name, name: one.name, amount: one.usd, sharePercent: one.share }));
  return { ...data, bankFile: false, currency: conv.file.currency, byCustodian: slices(conv.byBank),
    byCurrency: slices(conv.file.byCurrency), unrealisedByClass: slices(conv.unrealisedByClass) };
}

/** A bank-file client's amount in dollars at the screen's own rates; null where FX rates has none for it. */
function usdOf(amount: number, currency: string | null | undefined, conv: HoldingsConverted | null | undefined) {
  const rate = conv && currency ? (conv.file.perUsd as Record<string, number>)[currency] : undefined;
  return rate ? Math.round((amount / rate) * 100) / 100 : null;
}

/** A bank-file line's value less the bank's own cost, in dollars; null where the file states no cost or there is no rate. */
function gainOf(one: HoldingsPosition, conv: HoldingsConverted) {
  const value = usdOf(one.value, one.currency, conv);
  const cost = one.bankCostTotal == null ? null : usdOf(one.bankCostTotal, one.currency, conv);
  if (value == null || cost == null) return null;
  return { amount: value - cost, percent: cost === 0 ? null : ((value - cost) / Math.abs(cost)) * 100 };
}

/** A line the screen cannot convert: FX rates holds no rate for its currency. */
function NoRate() {
  return <span className="inline-block rounded-sm border border-dashed border-amber-300 px-1 text-3xs font-medium whitespace-nowrap text-amber-700">no FX rate</span>;
}

function CustodianCard({ data, chart }: { data: ClientHoldingsBook; chart: CardChart }) {
  const drill = useDrill();
  return (
    <Card title="By Custodian" lead="Book of record per custodian" picker={!data.bankFile && data.byCustodian.length > 0 && chart.picker}>
      {data.bankFile ? <FileByBank data={data} /> : !chart.own && data.byCustodian.length > 0 ? (
        <Shares slices={data.byCustodian} currency={data.currency} kind={chart} label="Holdings by custodian"
          onPick={(one) => drill?.({ by: "custodian", key: one.key, name: one.name })} />
      ) : <Bars slices={data.byCustodian} currency={data.currency} by="custodian" />}
    </Card>
  );
}

function CurrencyCard({ data, chart }: { data: ClientHoldingsBook; chart: CardChart }) {
  const drill = useDrill();
  return (
    <Card title="By Currency" lead={data.bankFile ? "Each currency as the bank's files state it; not converted" : `Unhedged exposure in reporting currency (${data.currency})`}
      picker={!data.bankFile && data.byCurrency.length > 0 && chart.picker}>
      {data.bankFile ? (
        data.fileTotals.length === 0 ? <FileBlock /> : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 2xl:grid-cols-4">
            {data.fileTotals.map((one) => (
              <button key={one.currency} type="button" onClick={() => drill?.({ by: "currency", key: one.currency, name: one.currency })}
                className="rounded-lg border border-line px-2.5 py-2 text-left hover:border-primary-400 hover:bg-canvas">
                <p className="text-xs font-semibold">{one.currency}</p>
                <p className="text-sm font-bold tabular-nums">{exact(one.amount, one.currency)}</p>
              </button>
            ))}
          </div>
        )
      ) : data.byCurrency.length === 0 ? <Empty>No line states its currency.</Empty> : !chart.own ? (
        <Shares slices={data.byCurrency} currency={data.currency} kind={chart} label="Exposure by currency"
          onPick={(one) => drill?.({ by: "currency", key: one.key, name: one.name })} />
      ) : (
        <>
          <div className="flex h-3 w-full overflow-hidden rounded-sm" aria-hidden="true">
            {data.byCurrency.map((one, at) => <span key={one.key} style={{ width: `${one.sharePercent}%`, background: INK[at % INK.length] }} />)}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 2xl:grid-cols-4">
            {data.byCurrency.map((one, at) => (
              <button key={one.key} type="button" onClick={() => drill?.({ by: "currency", key: one.key, name: one.name })}
                className="rounded-lg border border-line px-2.5 py-2 text-left hover:border-primary-400 hover:bg-canvas">
                <p className="flex items-center gap-1.5 text-xs font-semibold">
                  <span className="size-2 rounded-xs" style={{ background: INK[at % INK.length] }} aria-hidden="true" />{one.name}
                </p>
                <p className="text-base font-bold tabular-nums">{one.sharePercent.toFixed(1)}%</p>
                <p className="text-2xs text-ink-muted tabular-nums">{compact(one.amount, data.currency)}</p>
              </button>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

function PnlCard({ data, chart }: { data: ClientHoldingsBook; chart: CardChart }) {
  const drill = useDrill();
  const largest = Math.max(1, ...data.unrealisedByClass.map((one) => Math.abs(one.amount)));
  const classes = data.unrealisedByClass;
  return (
    <Card title="Unrealised P&L by Asset Class" lead="Market value less cost basis" picker={!data.bankFile && classes.length > 0 && chart.picker}>
      {data.bankFile ? <FileBlock /> : classes.length === 0 ? <Empty>No cost on file.</Empty> : !chart.own ? (
        <KindChart kind={chart.kind!} format={(value) => signedCompact(value, data.currency)} height={240}
          label={chart.kind === "waterfall" ? "Each class's unrealised gain or loss, walked to the total" : "Unrealised gain or loss in each asset class"}
          data={{ shape: "series", categories: classes.map((one) => one.name), series: [{ name: "Unrealised P&L", values: classes.map((one) => one.amount) }] }}
          onPick={(at) => { const one = classes[at]; if (one) drill?.({ by: "class", key: one.key, name: one.name }); }} />
      ) : (
        <ul className="space-y-2">
          {data.unrealisedByClass.map((one) => (
            <li key={one.key}>
              <button type="button" onClick={() => drill?.({ by: "class", key: one.key, name: one.name })}
                className="grid w-full grid-cols-[1fr_minmax(5rem,max-content)_minmax(5rem,max-content)] items-center gap-2 rounded-md px-1 py-0.5 text-left text-sm hover:bg-canvas">
              <span className="truncate">{one.name}</span>
              <span className="relative block h-2" aria-hidden="true">
                <span className="absolute top-0 left-1/2 h-2 w-px bg-line" />
                <span className={cn("absolute top-0 h-2", one.amount >= 0 ? "left-1/2 bg-emerald-500" : "right-1/2 bg-red-600")}
                  style={{ width: `${(Math.abs(one.amount) / largest) * 50}%` }} />
              </span>
              <span className={cn("text-right font-semibold tabular-nums", toneOf(one.amount))}>{signedCompact(one.amount, data.currency)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** A breakdown drawn as the kind picked for its card; a click opens that slice's breakdown. */
function Shares({ slices, currency, kind, label, onPick }: {
  slices: HoldingsSlice[];
  currency: string;
  kind: CardChart;
  label: string;
  onPick: (one: HoldingsSlice) => void;
}) {
  return (
    <KindChart kind={kind.kind!} format={(value) => compact(value, currency)} height={240} label={label}
      data={{ shape: "shares", items: slices.map((one) => ({ name: one.name, value: one.amount })) }}
      onPick={(at) => { const one = slices[at]; if (one) onPick(one); }} />
  );
}

function Bars({ slices, currency, by }: { slices: HoldingsSlice[]; currency: string; by: DrillBy }) {
  const drill = useDrill();
  const largest = Math.max(1, ...slices.map((one) => one.amount));
  if (slices.length === 0) return <Empty>Nothing held yet.</Empty>;
  return (
    <ul className="space-y-2">
      {slices.map((one) => (
        <li key={one.key}>
          <button type="button" onClick={() => drill?.({ by, key: one.key, name: one.name })}
            className="grid w-full grid-cols-[1fr_minmax(6rem,max-content)_minmax(5rem,max-content)] items-center gap-2 rounded-md px-1 py-0.5 text-left text-sm hover:bg-canvas">
            <span className="truncate">{one.name}</span>
            <span className="block h-2 rounded-full bg-slate-100" aria-hidden="true">
              <span className="block h-full rounded-full bg-primary-600" style={{ width: `${(one.amount / largest) * 100}%` }} />
            </span>
            <span className="text-right font-semibold tabular-nums">{compact(one.amount, currency)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * What Consolidated Holdings offers for a card of the reader's own: its breakdowns, its key figures, and the book's
 * lines added up by asset class, entity, account and time to cash, as its own groupings add them. A bank-file client's
 * page offers none.
 */
function holdingsFigures(data: ClientHoldingsBook): Figures {
  const cur = data.currency;
  const amount = (value: number) => compact(value, cur);
  const percent = (value: number) => `${value.toFixed(1)}%`;
  const shares = (rows: { name: string; amount: number }[]): ChartData | null =>
    rows.length ? { shape: "shares", items: rows.map((one) => ({ name: one.name, value: one.amount })) } : null;
  const sumBy = (read: (one: HoldingsPosition) => string | null) => {
    const totals = new Map<string, number>();
    for (const one of data.positions) totals.set(read(one) ?? "Not stated", (totals.get(read(one) ?? "Not stated") ?? 0) + one.value);
    return shares([...totals].sort((a, b) => b[1] - a[1]).map(([name, value]) => ({ name, amount: value })));
  };
  const one = (name: string, value: number | null | undefined, max?: number): ChartData | null =>
    value == null ? null : { shape: "gauge", name, value, max: max ?? (Math.abs(value) * 2 || 1) };
  const k = data.kpis;
  const breakdown = { group: "Breakdowns", kinds: ["donut", "horizontal-bar", "mindmap", "bar", "table"] as const, format: amount };
  return {
    "holdings.custodian": { ...breakdown, kinds: [...breakdown.kinds], label: "Holdings by custodian", data: shares(data.byCustodian) },
    "holdings.currency": { ...breakdown, kinds: [...breakdown.kinds], label: "Holdings by currency", data: shares(data.byCurrency) },
    "holdings.class": { ...breakdown, kinds: [...breakdown.kinds], label: "Holdings by asset class", data: sumBy((one) => one.assetClassName) },
    "holdings.entity": { ...breakdown, kinds: [...breakdown.kinds], label: "Holdings by entity", data: sumBy((one) => one.entity) },
    "holdings.account": { ...breakdown, kinds: [...breakdown.kinds], label: "Holdings by account", data: sumBy((one) => one.account) },
    "holdings.liquidity": { ...breakdown, kinds: [...breakdown.kinds], label: "Holdings by time to cash", data: sumBy((one) => one.liquidity) },
    "holdings.top": {
      label: "Ten largest positions", group: "Positions", kinds: ["horizontal-bar", "mindmap", "donut", "table"], format: amount,
      data: shares([...data.positions].sort((a, b) => b.value - a.value).slice(0, 10).map((one) => ({ name: one.name, amount: one.value }))),
    },
    "pnl.class": {
      label: "Unrealised P&L by asset class", group: "Gains & income", kinds: ["horizontal-bar", "bar", "waterfall", "table"], format: amount,
      data: data.unrealisedByClass.length ? { shape: "series", categories: data.unrealisedByClass.map((row) => row.name),
        series: [{ name: "Unrealised P&L", values: data.unrealisedByClass.map((row) => row.amount) }] } : null,
    },
    "kpi.value": { label: "Market value", group: "Key figures", kinds: ["number", "table"], format: amount, data: one("Market value", k.marketValue) },
    "kpi.unrealised": { label: "Unrealised P&L", group: "Gains & income", kinds: ["number", "table"], format: amount, data: one("Unrealised P&L", k.unrealised) },
    "kpi.unrealised-percent": {
      label: "Unrealised P&L, % of cost", group: "Gains & income", kinds: ["gauge", "number", "table"], format: percent,
      data: one("Unrealised P&L, % of cost", k.unrealisedPercent, Math.max(20, Math.abs(k.unrealisedPercent ?? 0) * 1.5)),
    },
    "kpi.realised": { label: "Realised P&L, year to date", group: "Gains & income", kinds: ["number", "table"], format: amount, data: one("Realised P&L · YTD", k.realisedYearToDate) },
    "kpi.income": { label: "Income, year to date", group: "Gains & income", kinds: ["number", "table"], format: amount, data: one("Income · YTD", k.incomeYearToDate) },
    "kpi.positions": { label: "Number of positions", group: "Key figures", kinds: ["number", "table"], format: (value) => String(Math.round(value)), data: one("Positions", k.positions) },
  };
}

/* ------------------------------------------------------------------------------------------------------------ */
/* Tabs                                                                                                          */

const TABS = [
  ["positions", "Positions"],
  ["lots", "Tax lots"],
  ["transactions", "Transactions"],
  ["actions", "Corporate actions"],
  ["reconciliation", "Custodian reconciliation"],
] as const;

type Tab = (typeof TABS)[number][0];

function Tabs({ data, reconciliation, tab, onTab, picked, onPick, focus }: {
  data: ClientHoldingsBook;
  reconciliation: Reconciliation;
  tab: Tab;
  onTab: (tab: Tab) => void;
  picked: HoldingsPosition | null;
  onPick: (one: HoldingsPosition) => void;
  focus: Focus | null;
}) {
  const body = useRef<HTMLDivElement>(null);
  return (
    <section id="holdings-lines" className="scroll-mt-4 rounded-2xl border border-line bg-white p-5">
      <div className="-mx-5 mb-4 flex items-end gap-2 border-b border-line px-5">
        <div role="tablist" aria-label="Holdings" className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => onTab(id)}
              className={cn("-mb-px border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap",
                tab === id ? "border-primary-600 text-primary-700" : "border-transparent text-ink-soft hover:text-ink")}>
              {label}
            </button>
          ))}
        </div>
        {/* Positions has its own Columns, with the filters; every other tab's table takes this one. */}
        <div className="flex items-center gap-2 pb-1.5">{tab !== "positions" && <TableColumns scope={body} />}<CardMenu /></div>
      </div>
      <div ref={body} className="contents">
      {tab === "positions" && <Positions data={data} onPick={onPick} picked={picked} focus={focus} />}
      {tab === "lots" && (data.bankFile ? <FileNote what="Tax lots" /> : <LotsTable data={data} position={null} />)}
      {tab === "transactions" && <Ledger data={data} limit={null} />}
      {tab === "actions" && (data.bankFile ? <FileNote what="Corporate actions" /> : <Actions data={data} />)}
      {tab === "reconciliation" && (
        reconciliation.kind === "data" ? <HoldingsCheckBody data={reconciliation.data} />
          : reconciliation.kind === "none" ? <Empty>{reconciliation.message}</Empty> : <Empty>Comparing holdings…</Empty>
      )}
      </div>
    </section>
  );
}

/** The tax lots of the line picked on the Positions tab; with another tab open there is no line to show. */
function LotsCard({ data, picked }: { data: ClientHoldingsBook; picked: HoldingsPosition | null }) {
  if (!picked) {
    return (
      <Card title="Tax Lots">
        <Empty>{data.positions.length === 0 ? "No lines on file." : "Pick a line on the Positions tab to see its tax lots."}</Empty>
      </Card>
    );
  }
  if (data.bankFile) return <Card title={`Tax Lots · ${picked.name}`}><FileNote what="Tax lots" /></Card>;
  return (
    <Card title={`Tax Lots · ${picked.name}`}
      lead={[picked.quantity == null ? null : `${plain(picked.quantity)} units`, picked.entity].filter(Boolean).join(" · ") || undefined}>
      <LotsTable data={data} position={picked} />
    </Card>
  );
}

/** The latest movements; "Full ledger" opens the Transactions tab, where the lines card is on the screen. */
function RecentCard({ data, onFullLedger }: { data: ClientHoldingsBook; onFullLedger: (() => void) | null }) {
  return (
    <Card title="Recent Transactions" lead={data.bankFile ? "As the bank's files state them" : "From bank statements, recorded flows, capital calls and events"}
      action={onFullLedger && <button type="button" onClick={onFullLedger} className="text-xs font-semibold text-primary-700 hover:underline">Full ledger</button>}>
      <Ledger data={data} limit={8} />
    </Card>
  );
}

const GROUPINGS = [
  ["assetClass", "Asset class"],
  ["entity", "Entity"],
  ["custodian", "Custodian"],
  ["currency", "Currency"],
  ["account", "Account"],
] as const;

type Grouping = (typeof GROUPINGS)[number][0];

const COLUMNS = [
  ["identifier", "Identifier"], ["entity", "Entity"], ["custodian", "Custodian"], ["currency", "Ccy"], ["quantity", "Quantity"],
  ["price", "Price"], ["value", "Market value"], ["weight", "Weight"], ["cost", "Cost basis"], ["unrealised", "Unrealised P&L"],
  ["pnl", "P&L %"], ["oneDay", "1D"], ["ytd", "YTD"], ["accrued", "Accrued"],
  ["bankCostPrice", "Bank's cost price"], ["bankCostTotal", "Bank's total cost"],
] as const;

type Column = (typeof COLUMNS)[number][0];

/** The Positions table's columns, as saved with the layout. */
const POSITIONS = "positions:";

/** How many lines a group shows before the rest fold into "Other … (n)". */
const SHOWN_PER_GROUP = 8;

function keyOf(position: HoldingsPosition, by: Grouping) {
  const value = by === "assetClass" ? position.assetClassName : position[by];
  return value ?? "Not stated";
}

function Positions({ data, onPick, picked, focus }: {
  data: ClientHoldingsBook;
  onPick: (one: HoldingsPosition) => void;
  picked: HoldingsPosition | null;
  focus: Focus | null;
}) {
  const file = data.bankFile;
  // A bank-file client's lines in dollars at the screen's rates, or as the bank's files state them.
  const [fileView, setFileView] = useState<FileView>("converted");
  const conv = file && fileView === "converted" ? data.converted ?? null : null;
  const usd = conv?.file.currency ?? "USD";
  const inUsd = (amount: number | null | undefined, ccy: string | null | undefined) => (amount == null ? null : usdOf(amount, ccy, conv));
  const drill = useDrill();
  const prices = usePriceSource();
  const [by, setBy] = useState<Grouping>("assetClass");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  // A class's sub-asset groups (Country of Domicile, or the group saying why there is none) start closed and open on a
  // click (2 Dec 2026, the user's "by default sub asset close rhnge click p kholo").
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set());
  const [opened, setOpened] = useState<Set<string>>(new Set());
  // The columns are saved with the reader's layout of the screen, under "positions:"; the firm's choice until they change it.
  const saved = useContext(CardColumnsContext);
  const [mine, setMine] = useState<Set<Column> | null>(null);
  const kept = saved?.hidden.filter((one) => one.startsWith(POSITIONS)) ?? [];
  const hidden: Set<Column> = mine ?? (kept.length > 0
    ? new Set(kept.map((one) => one.slice(POSITIONS.length)).filter((id): id is Column => COLUMNS.some(([known]) => known === id)))
    : new Set<Column>(["accrued", "bankCostPrice", "bankCostTotal"]));
  const setHidden = (next: Set<Column>) => {
    if (!saved) return setMine(next);
    // The tag alone marks that the reader chose, so taking every column back is kept as a choice, not the firm's.
    saved.change([...saved.hidden.filter((one) => !one.startsWith(POSITIONS)), POSITIONS, ...[...next].map((id) => POSITIONS + id)]);
  };
  const on = (column: Column) => !hidden.has(column);
  const [lookingThrough, setLookingThrough] = useState(false);
  const canLookThrough = !file && data.lookThrough.length > 0;
  const partsOf = useMemo(() => new Map(data.lookThrough.map((one) => [one.positionId, one.parts])), [data.lookThrough]);

  // A line or a sub-asset asked for from the search: its groups opened and any filter hiding it cleared while drawing,
  // then scrolled to once drawn. A sub-asset stays marked until something else is asked for.
  const [brought, setBrought] = useState<Focus | null>(null);
  const [markedSub, setMarkedSub] = useState<{ assetClass: string; subAsset: string } | null>(null);
  const inSub = (one: HoldingsPosition) => !!markedSub && one.assetClass === markedSub.assetClass && (one.subClass ?? "") === markedSub.subAsset;
  if (focus !== brought) {
    setBrought(focus);
    const lines = focus?.kind === "position" ? data.positions.filter((line) => line.id === focus.id)
      : focus?.kind === "subAsset" ? data.positions.filter((line) => line.assetClass === focus.assetClass && (line.subClass ?? "") === focus.subAsset)
      : [];
    if (lines.length > 0) {
      const hides = (one: HoldingsPosition) =>
        Object.entries(filters).some(([field, value]) => value && (one[field as keyof HoldingsPosition] ?? "Not stated") !== value);
      if (lines.some(hides)) setFilters({});
      const groups = lines.map((one) => keyOf(one, by));
      setCollapsed((was) => { const next = new Set(was); groups.forEach((group) => next.delete(group)); return next; });
      setOpened((was) => { const next = new Set(was); groups.forEach((group) => next.add(group)); return next; });
      if (by === "assetClass" && !file) {
        setOpenGroups((was) => {
          const next = new Set(was);
          lines.forEach((one) => next.add(`${keyOf(one, by)}/${domicileGroup(one.countryDomicile, classWordOf(one.assetClass))}`));
          return next;
        });
      }
    }
    if (focus?.kind === "subAsset") setMarkedSub({ assetClass: focus.assetClass, subAsset: focus.subAsset });
    else if (focus) setMarkedSub(null);
  }
  useEffect(() => {
    if (brought?.kind === "position") document.getElementById(`holding-${brought.id}`)?.scrollIntoView({ block: "center" });
    if (brought?.kind === "subAsset") document.querySelector("[data-sub-asked]")?.scrollIntoView({ block: "center" });
  }, [brought]);

  const options = useMemo(() => ({
    entity: unique(data.positions.map((one) => one.entity)),
    custodian: unique(data.positions.map((one) => one.custodian)),
    currency: unique(data.positions.map((one) => one.currency)),
    assetClassName: unique(data.positions.map((one) => one.assetClassName)),
    liquidity: unique(data.positions.map((one) => one.liquidity)),
  }), [data.positions]);
  const shown = data.positions.filter((one) =>
    Object.entries(filters).every(([field, value]) => !value || (one[field as keyof HoldingsPosition] ?? "Not stated") === value));
  const groups = new Map<string, HoldingsPosition[]>();
  shown.forEach((one) => {
    const key = keyOf(one, by);
    groups.set(key, [...(groups.get(key) ?? []), one]);
  });
  const columns = 1 + COLUMNS.filter(([id]) => on(id)).length;
  const filtered = Object.values(filters).some(Boolean);
  // One position's row, and its funds' parts where looking through.
  const lineRows = (one: HoldingsPosition, deep = false, subMarked = false) => (
    <Fragment key={one.id}>
    <tr id={`holding-${one.id}`} onClick={() => onPick(one)} data-sub-asked={subMarked ? "" : undefined}
      className={cn("cursor-pointer hover:bg-slate-50", (picked?.id === one.id || subMarked) && "bg-primary-50")}>
      <td className={cn("py-2 pr-3 font-medium", deep ? "pl-16" : "pl-8")}>
        {file ? one.name : (
          <button type="button" className="text-left hover:text-primary-700 hover:underline" title="Open its breakdown"
            onClick={(event) => { event.stopPropagation(); onPick(one); drill?.({ by: "position", key: one.id, name: one.name }); }}>
            {one.name}
          </button>
        )}
        {one.subClass && <span className="block text-xs font-normal text-ink-muted">{one.subClass}</span>}</td>
      {on("identifier") && (
        <td className="px-1.5 py-2 font-mono text-xs text-ink-muted">
          {one.identifier ?? (file ? <NotInFile tight /> : "—")}
          {/* The Security master's ISIN with its Bloomberg ticker; a bank's ISIN it does not list is marked (2 Dec 2026). */}
          {one.identifierFrom === "BANK" && <BankPriceTag title="The Security master does not list this ISIN; it is the bank's" />}
          {one.ticker && <span className="block font-sans text-2xs">{one.ticker}</span>}
        </td>
      )}
      {on("entity") && <td className="px-1.5 py-2 text-xs">{file ? <NotInFile tight /> : one.entity ?? "—"}</td>}
      {on("custodian") && <td className="px-1.5 py-2 text-xs whitespace-nowrap">{one.custodian ?? "—"}</td>}
      {on("currency") && <td className="px-1.5 py-2 text-xs">{one.currency ?? "—"}</td>}
      {on("quantity") && <td className="px-1.5 py-2 text-right tabular-nums">{one.quantity == null ? (file ? <NotInFile tight /> : "—") : plain(one.quantity)}</td>}
      {on("price") && (
        <td className="px-1.5 py-2 text-right whitespace-nowrap tabular-nums">
          {one.price == null ? (file ? <NotInFile tight /> : "—") : priceText(one.price, one.priceCurrency)}
          {/* A bank's price standing where the Security master has none (2 Dec 2026). */}
          {!file && prices === "SECURITY_MASTER" && one.priceFrom === "BANK" && <BankPriceTag />}
        </td>
      )}
      {on("value") && (
        <td className="px-1.5 py-2 text-right font-semibold whitespace-nowrap tabular-nums">
          {conv ? (inUsd(one.value, one.currency) == null ? <NoRate /> : exact(inUsd(one.value, one.currency)!, usd))
            : file ? exact(one.value, one.currency ?? "") : compact(one.value, data.currency)}
        </td>
      )}
      {on("weight") && <td className="px-1.5 py-2 text-right tabular-nums">{conv
        ? (inUsd(one.value, one.currency) == null || conv.file.total === 0 ? "—" : `${((inUsd(one.value, one.currency)! / Math.abs(conv.file.total)) * 100).toFixed(2)}%`)
        : file ? <NotInFile tight /> : one.weight == null ? "—" : `${one.weight.toFixed(2)}%`}</td>}
      {on("cost") && <td className="px-1.5 py-2 text-right whitespace-nowrap tabular-nums">{conv
        ? (inUsd(one.bankCostTotal, one.currency) == null ? <NotInFile tight /> : exact(inUsd(one.bankCostTotal, one.currency)!, usd))
        : file ? <NotInFile tight /> : one.cost == null ? "—" : compact(one.cost, data.currency)}</td>}
      {on("unrealised") && (
        <td className={cn("px-1.5 py-2 text-right whitespace-nowrap tabular-nums", toneOf(one.unrealised ?? 0))}>
          {conv ? (gainOf(one, conv) == null ? <NotInFile tight /> : signedCompact(gainOf(one, conv)!.amount, usd))
            : file ? <NotInFile tight /> : one.unrealised == null ? "—" : signedCompact(one.unrealised, data.currency)}
        </td>
      )}
      {on("pnl") && <td className={cn("px-1.5 py-2 text-right tabular-nums", toneOf((conv ? gainOf(one, conv)?.percent : one.unrealisedPercent) ?? 0))}>
        {conv ? (gainOf(one, conv) == null ? <NotInFile tight /> : signedPct(gainOf(one, conv)!.percent, 2)) : file ? <NotInFile tight /> : signedPct(one.unrealisedPercent, 2)}</td>}
      {on("oneDay") && <td className={cn("px-1.5 py-2 text-right tabular-nums", toneOf(one.oneDay ?? 0))}>{file ? <NotInFile tight /> : signedPct(one.oneDay)}</td>}
      {on("ytd") && <td className={cn("px-1.5 py-2 text-right tabular-nums", toneOf(one.yearToDate ?? 0))}>{file ? <NotInFile tight /> : signedPct(one.yearToDate)}</td>}
      {on("accrued") && <td className="px-1.5 py-2 text-right tabular-nums">{one.accruedInterest == null ? (file ? <NotInFile tight /> : "—") : exact(one.accruedInterest, one.currency ?? "")}</td>}
      {on("bankCostPrice") && (
        <td className="px-1.5 py-2 text-right whitespace-nowrap tabular-nums">
          {one.bankCostPrice == null ? (file ? <NotInFile tight /> : "—") : exact(one.bankCostPrice, one.currency ?? "")}
        </td>
      )}
      {on("bankCostTotal") && (
        <td className="py-2 pr-5 pl-2 text-right whitespace-nowrap tabular-nums">
          {one.bankCostTotal == null ? (file ? <NotInFile tight /> : "—") : exact(one.bankCostTotal, one.currency ?? "")}
        </td>
      )}
    </tr>
    {lookingThrough && (partsOf.get(one.id) ?? []).map((part, at) => (
      <tr key={`${one.id}-${at}`} className="bg-primary-50/20 text-xs">
        <td className={cn("py-1.5 pr-3 pl-14", part.rest ? "text-ink-muted italic" : "text-ink-soft")}>
          ↳ {part.name}{part.sovereign && <span className="ml-1 text-3xs text-ink-muted">(sovereign)</span>}
        </td>
        {COLUMNS.filter(([id]) => on(id)).map(([id]) => (
          <td key={id} className="px-1.5 py-1.5 text-right whitespace-nowrap tabular-nums text-ink-soft">
            {id === "value" ? compact(part.value, data.currency)
              : id === "weight" && data.total && data.total.value !== 0 ? `${((part.value / data.total.value) * 100).toFixed(2)}%` : ""}
          </td>
        ))}
      </tr>
    ))}
    </Fragment>

  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-ink-muted">Group by</span>
        <Toggle label="Group by" value={by} onChange={(next) => { setBy(next); setCollapsed(new Set()); setOpened(new Set()); setOpenGroups(new Set()); }}
          options={GROUPINGS.filter(([id]) => !(file && id === "entity")).map(([id, label]) => [id, label])} />
        {!file && <Filter label="Entity" field="entity" values={options.entity} filters={filters} onChange={setFilters} />}
        <Filter label="Custodian" field="custodian" values={options.custodian} filters={filters} onChange={setFilters} />
        <Filter label="Currency" field="currency" values={options.currency} filters={filters} onChange={setFilters} />
        <Filter label={file ? "Bank's class" : "Asset class"} field="assetClassName" values={options.assetClassName} filters={filters} onChange={setFilters} />
        {!file && <Filter label="Liquidity" field="liquidity" values={options.liquidity} filters={filters} onChange={setFilters} />}
        {/* The table's own controls at the end of the first row, in the corner where every other card keeps them. */}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {file && <FileViewToggle value={fileView} onChange={setFileView} />}
          <ColumnsMenu hidden={hidden} onChange={setHidden} />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {/* A fund line opened into what its factsheet says it holds, issuer by issuer; only where a factsheet is on file. */}
        <label className={cn("flex items-center gap-2 text-xs", canLookThrough ? "cursor-pointer text-ink" : "text-ink-muted")}
          title={canLookThrough ? "Open each fund line into its issuers, by its factsheet" : "No fund's own holdings are on file, so there is nothing to look through to"}>
          <input type="checkbox" disabled={!canLookThrough} checked={lookingThrough} onChange={(event) => setLookingThrough(event.target.checked)} />
          Fund look-through
          <span className="text-3xs text-ink-muted">
            {canLookThrough ? `(${data.lookThrough.length} fund line${data.lookThrough.length === 1 ? "" : "s"} with a factsheet)`
              : file ? "(the bank's file gives each fund as one line)" : "(no fund holdings on file)"}
          </span>
        </label>
      </div>
      <div className="-mx-5 mt-3 overflow-x-auto">
        <table data-own-columns className="min-w-full text-sm">
          <thead>
            <tr className="border-y border-line text-left text-2xs font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase">
              <th scope="col" className="py-2 pr-3 pl-5">Position</th>
              {on("identifier") && <th scope="col" className="px-1.5 py-2">Identifier</th>}
              {on("entity") && <th scope="col" className="px-1.5 py-2">Entity</th>}
              {on("custodian") && <th scope="col" className="px-1.5 py-2">Custodian</th>}
              {on("currency") && <th scope="col" className="px-1.5 py-2">Ccy</th>}
              {on("quantity") && <th scope="col" className="px-1.5 py-2 text-right">Quantity</th>}
              {on("price") && <th scope="col" className="px-1.5 py-2 text-right">Price</th>}
              {on("value") && <th scope="col" className="px-1.5 py-2 text-right">Market value{conv ? ` · ${usd}` : ""}</th>}
              {on("weight") && <th scope="col" className="px-1.5 py-2 text-right">Weight</th>}
              {on("cost") && <th scope="col" className="px-1.5 py-2 text-right">Cost basis</th>}
              {on("unrealised") && <th scope="col" className="px-1.5 py-2 text-right">Unrealised P&amp;L</th>}
              {on("pnl") && <th scope="col" className="px-1.5 py-2 text-right">P&amp;L %</th>}
              {on("oneDay") && <th scope="col" className="px-1.5 py-2 text-right">1D</th>}
              {on("ytd") && <th scope="col" className="px-1.5 py-2 text-right">YTD</th>}
              {on("accrued") && <th scope="col" className="px-1.5 py-2 text-right">Accrued</th>}
              {on("bankCostPrice") && <th scope="col" className="px-1.5 py-2 text-right whitespace-normal">Bank's cost price</th>}
              {on("bankCostTotal") && <th scope="col" className="py-2 pr-5 pl-2 text-right whitespace-normal">Bank's total cost</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {groups.size === 0 && <tr><td colSpan={columns} className="px-5 py-8 text-center text-ink-muted">No line matches these filters.</td></tr>}
            {[...groups.entries()].map(([group, lines]) => {
              const closed = collapsed.has(group);
              const all = opened.has(group);
              const visible = all ? lines : lines.slice(0, SHOWN_PER_GROUP);
              const rest = lines.length - visible.length;
              // Grouped by asset class, a class splits by the Security master's Country of Domicile first (2 Dec 2026).
              const countries = by === "assetClass" && !file ? byCountry(lines) : null;
              return (
                <Fragment key={group}>
                  <GroupRow group={group} by={by} lines={lines} closed={closed} file={file} currency={data.currency} on={on} conv={conv}
                    summary={filtered ? undefined : data.groups.find((one) => one.grouping === GROUPING_KEYS[by] && one.key === group)}
                    onToggle={() => setCollapsed((was) => toggled(was, group))} />
                  {!closed && (countries
                    ? countries.map(([country, its]) => {
                      const at = `${group}/${country}`;
                      const shut = !openGroups.has(at);
                      // A sub-asset asked for is marked on its own row where it has one, else on its lines.
                      const whole = !!markedSub && its.every(inSub);
                      return (
                        <Fragment key={at}>
                          <CountryRow name={country} lines={its} closed={shut} on={on} currency={data.currency} asked={whole}
                            onToggle={() => setOpenGroups((was) => toggled(was, at))} />
                          {!shut && its.map((one) => lineRows(one, true, inSub(one) && !whole))}
                        </Fragment>
                      );
                    })
                    : visible.map((one) => lineRows(one, false, inSub(one))))}
                  {!closed && !countries && rest > 0 && (
                    <tr>
                      <td colSpan={columns} className="py-2 pr-3 pl-8">
                        <button type="button" className="text-xs font-semibold text-primary-700 hover:underline"
                          onClick={() => setOpened((was) => toggled(was, group))}>
                          Other {group.toLowerCase()} positions ({rest})
                        </button>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {file || !data.total ? (
              <tr className="font-semibold">
                <td colSpan={columns} className="py-2 pr-3 pl-5">
                  Total · {shown.length} positions
                  {conv ? ` · ${exact(conv.file.total, usd)} at FX rates${conv.file.ratesOn ? ` of ${formatDate(conv.file.ratesOn)}` : ""}${conv.file.missing.length > 0 ? ` · ${conv.file.missing.map((one) => one.currency).join(", ")} left out: no rate` : ""}`
                    : file ? ` · ${data.fileTotals.map((one) => exact(one.amount, one.currency)).join(" · ")} (per currency, not added together)` : ""}
                </td>
              </tr>
            ) : (
              <tr className="border-t border-line font-semibold">
                <th scope="row" className="py-2 pr-3 pl-5 text-left">Total · {data.positions.length} positions</th>
                {COLUMNS.filter(([id]) => on(id)).map(([id]) => (
                  <td key={id} className={cn("px-1.5 py-2 text-right whitespace-nowrap tabular-nums",
                    id === "unrealised" && toneOf(data.total!.unrealised ?? 0))}>
                    {id === "value" ? compact(data.total!.value, data.currency)
                      : id === "weight" ? "100.00%"
                      : id === "cost" ? (data.total!.cost == null ? "—" : compact(data.total!.cost, data.currency))
                      : id === "unrealised" ? (data.total!.unrealised == null ? "—" : signedCompact(data.total!.unrealised, data.currency))
                      : id === "pnl" ? signedPct(data.total!.unrealisedPercent, 2)
                      : id === "oneDay" ? signedPct(data.total!.oneDay)
                      : id === "ytd" ? signedPct(data.total!.yearToDate) : ""}
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {!file && filtered && <p className="mt-2 text-3xs text-ink-muted italic">Group totals are the server's for the whole table, so they are not shown while a filter is on.</p>}
      <p className="mt-2 text-3xs text-ink-muted italic">
        {file ? "Lines exactly as the bank's files state them, under the bank's own class labels. The bank's cost price and total cost are its own figures, in each line's currency; unrealised P&L is not in the bank file and is not worked out from them. A dash (—) is a figure the bank's file does not hold."
          : prices === "BANK"
            ? "Select a line to see its tax lots. Price and value are each bank's own; a line no bank prices shows its value over the units held."
            : "Select a line to see its tax lots. Price is the Security master's Last Price where it has one, else the bank's (marked bank); a line neither prices shows its value over the units held."}
      </p>
    </>
  );
}

/**
 * A class's lines by the Security master's Country of Domicile, named the way the Security master screen names them
 * (US Equities - S&P 500 as written; Switzerland as Switzerland Equities), largest first, the unstated last.
 */
function byCountry(lines: HoldingsPosition[]): [string, HoldingsPosition[]][] {
  const groups = new Map<string, HoldingsPosition[]>();
  lines.forEach((one) => {
    const name = domicileGroup(one.countryDomicile, classWordOf(one.assetClass));
    groups.set(name, [...(groups.get(name) ?? []), one]);
  });
  const worth = (some: HoldingsPosition[]) => some.reduce((sum, one) => sum + one.value, 0);
  return [...groups.entries()].sort(([a, one], [b, other]) =>
    (a === DOMICILE_NOT_STATED ? 1 : b === DOMICILE_NOT_STATED ? -1 : worth(other) - worth(one)));
}

/** A country's own row inside a class: its name and count, what its lines are worth and their share. */
function CountryRow({ name, lines, closed, on, currency, onToggle, asked = false }: {
  name: string;
  lines: HoldingsPosition[];
  closed: boolean;
  on: (column: Column) => boolean;
  currency: string;
  onToggle: () => void;
  /** The sub-asset picked in the search, marked. */
  asked?: boolean;
}) {
  const value = lines.reduce((sum, one) => sum + one.value, 0);
  const weight = lines.reduce((sum, one) => sum + (one.weight ?? 0), 0);
  return (
    <tr className={cn("font-semibold", asked ? "bg-primary-50" : "bg-white")} data-sub-asked={asked ? "" : undefined}>
      <th scope="rowgroup" className="py-2 pr-3 pl-9 text-left">
        <button type="button" aria-expanded={!closed} className="flex items-center gap-1.5 text-left text-sm font-semibold whitespace-nowrap" onClick={onToggle}>
          {closed ? <ChevronRight className="size-4" aria-hidden="true" /> : <ChevronDown className="size-4" aria-hidden="true" />}
          {name}
          <span className="font-medium text-ink-muted tabular-nums">{lines.length}</span>
        </button>
      </th>
      {COLUMNS.filter(([id]) => on(id)).map(([id]) => (
        <td key={id} className="px-1.5 py-2 text-right whitespace-nowrap tabular-nums">
          {id === "value" ? compact(value, currency) : id === "weight" ? `${weight.toFixed(2)}%` : ""}
        </td>
      ))}
    </tr>
  );
}

/** The server's name for each way the table groups, to find its group rows. */
const GROUPING_KEYS: Record<Grouping, string> = {
  assetClass: "ASSET_CLASS", entity: "ENTITY", custodian: "CUSTODIAN", currency: "CURRENCY", account: "ACCOUNT",
};

/**
 * A group's own row, as the design draws it: its name and, from the server, what its lines add up to. A bank-file
 * client's group shows its lines' values per currency as sent, since they are never added across currencies.
 */
function GroupRow({ group, by, lines, closed, file, currency, on, summary, onToggle, conv }: {
  conv?: HoldingsConverted | null;
  group: string;
  by: Grouping;
  lines: HoldingsPosition[];
  closed: boolean;
  file: boolean;
  currency: string;
  on: (column: Column) => boolean;
  summary: HoldingsGroup | undefined;
  onToggle: () => void;
}) {
  const perCurrency = () => {
    if (conv) {
      const sum = lines.reduce((total, one) => total + (usdOf(one.value, one.currency, conv) ?? 0), 0);
      return <span className="block">{exact(sum, conv.file.currency)}</span>;
    }
    const sums = new Map<string, number>();
    lines.forEach((one) => sums.set(one.currency ?? "", (sums.get(one.currency ?? "") ?? 0) + one.value));
    return [...sums.entries()].map(([ccy, sum]) => <span key={ccy} className="block">{exact(sum, ccy)}</span>);
  };
  const g = summary;
  const drill = useDrill();
  const first = lines[0];
  // The group's own key: an asset class is grouped by its name but opened by its code.
  const key = by === "assetClass" ? first?.assetClass ?? "" : (first?.[by] ?? "");
  return (
    <tr className="bg-slate-50 font-semibold">
      <th scope="rowgroup" className="py-2 pr-3 pl-5 text-left">
        <button type="button" aria-expanded={!closed} className="flex items-center gap-1.5 text-left text-sm font-semibold whitespace-nowrap" onClick={onToggle}>
          {closed ? <ChevronRight className="size-4" aria-hidden="true" /> : <ChevronDown className="size-4" aria-hidden="true" />}
          {group}
        </button>
        {!file && first && (
          <button type="button" onClick={() => drill?.({ by: by === "assetClass" ? "class" : by, key, name: group })}
            className="mt-0.5 inline-flex items-center gap-1 pl-5.5 text-2xs font-semibold text-primary-700 hover:underline">
            <PanelRightOpen className="size-3" aria-hidden="true" /> Breakdown
          </button>
        )}
      </th>
      {COLUMNS.filter(([id]) => on(id)).map(([id]) => (
        <td key={id} className={cn("px-1.5 py-2 text-right whitespace-nowrap tabular-nums", id === "unrealised" && g && toneOf(g.unrealised ?? 0))}>
          {file ? (id === "value" ? perCurrency() : "")
            : !g ? ""
            : id === "value" ? compact(g.value, currency)
            : id === "weight" ? `${g.weight.toFixed(1)}%`
            : id === "cost" ? (g.cost == null ? "—" : compact(g.cost, currency))
            : id === "unrealised" ? (g.unrealised == null ? "—" : signedCompact(g.unrealised, currency))
            : id === "pnl" ? signedPct(g.unrealisedPercent, 2)
            : id === "oneDay" ? signedPct(g.oneDay)
            : id === "ytd" ? signedPct(g.yearToDate) : ""}
        </td>
      ))}
    </tr>
  );
}

/** His banks, each with what its file lines add up to in each currency, as sent. */
function FileByBank({ data }: { data: ClientHoldingsBook }) {
  const drill = useDrill();
  const banks = new Map<string, Map<string, number>>();
  data.positions.forEach((one) => {
    const bank = banks.get(one.custodian ?? "Not stated") ?? new Map<string, number>();
    bank.set(one.currency ?? "", (bank.get(one.currency ?? "") ?? 0) + one.value);
    banks.set(one.custodian ?? "Not stated", bank);
  });
  if (banks.size === 0) return <FileBlock />;
  return (
    <ul className="divide-y divide-line text-sm">
      {[...banks.entries()].map(([bank, sums]) => (
        <li key={bank}>
          <button type="button" onClick={() => drill?.({ by: "custodian", key: bank === "Not stated" ? "" : bank, name: bank })}
            className="flex w-full items-start justify-between gap-3 py-2 text-left hover:bg-canvas">
          <span>{bank}</span>
          <span className="text-right text-xs font-semibold tabular-nums">
            {[...sums.entries()].map(([ccy, sum]) => <span key={ccy} className="block">{exact(sum, ccy)}</span>)}
          </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function FileBlock() {
  return <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center"><NotInFile /></p>;
}

function matchedShare(summary: ClientHoldingsCheck["summary"]) {
  const compared = summary.matching + summary.differing + summary.onlyAtBank + summary.notAtBank;
  return compared === 0 ? "—" : `${((summary.matching * 100) / compared).toFixed(1)}%`;
}

/** How many breaks, and what they come to in each currency they are in, as the check sends them: never added across. */
function breaksNote(summary: ClientHoldingsCheck["summary"]): ReactNode {
  const breaks = summary.differing + summary.onlyAtBank + summary.notAtBank;
  if (breaks === 0) return "No breaks";
  return (
    <span className="flex flex-wrap gap-x-1">
      <span>{breaks} {breaks === 1 ? "break" : "breaks"}</span>
      {summary.breaks.map((one) => (
        <span key={one.currency} className="whitespace-nowrap">· {compact(one.amount, one.currency)}</span>
      ))}
    </span>
  );
}

/** A signed percent; P&L % to 2 decimals, as the side panel shows it (2 Dec 2026), the rest to 1. */
function signedPct(value: number | null | undefined, places = 1) {
  if (value == null) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(places)}%`;
}

function LotsTable({ data, position }: { data: ClientHoldingsBook; position: HoldingsPosition | null }) {
  const names = new Map(data.positions.map((one) => [one.id, one.name]));
  const lots = position ? data.lots.filter((one) => one.positionId === position.id) : data.lots;
  const cur = data.currency;
  const drill = useDrill();
  if (lots.length === 0) return <Empty>{position ? "No tax lots are on file for this line." : "No tax lots on file."}</Empty>;
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-y border-line text-left text-2xs font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase">
            <th scope="col" className="py-2 pr-3 pl-5">Lot</th>
            {!position && <th scope="col" className="px-2 py-2">Position</th>}
            <th scope="col" className="px-2 py-2">Acquired</th>
            <th scope="col" className="px-2 py-2">Account</th>
            <th scope="col" className="px-2 py-2 text-right">Qty</th>
            <th scope="col" className="px-2 py-2 text-right">Unit cost</th>
            <th scope="col" className="px-2 py-2 text-right">Cost basis</th>
            <th scope="col" className="px-2 py-2 text-right">Market value</th>
            <th scope="col" className="px-2 py-2 text-right">Unrealised</th>
            <th scope="col" className="py-2 pr-5 pl-2">Term</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {lots.map((one) => (
            <tr key={`${one.positionId}-${one.lotRef}`} className="cursor-pointer hover:bg-canvas"
              onClick={() => drill?.({ by: "position", key: one.positionId, name: names.get(one.positionId) ?? one.lotRef })}>
              <td className="py-2 pr-3 pl-5 font-mono text-xs">{one.lotRef}</td>
              {!position && <td className="px-2 py-2">{names.get(one.positionId) ?? "—"}</td>}
              <td className="px-2 py-2 whitespace-nowrap">{formatDate(one.acquiredOn)}</td>
              <td className="px-2 py-2 text-xs">{one.account ?? "—"}</td>
              <td className="px-2 py-2 text-right tabular-nums">{one.quantity == null ? "—" : plain(one.quantity)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{one.unitCost == null ? "—" : plain(one.unitCost)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{compact(one.cost, cur)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{compact(one.marketValue, cur)}</td>
              <td className={cn("px-2 py-2 text-right tabular-nums", toneOf(one.unrealised))}>{signedCompact(one.unrealised, cur)}</td>
              <td className="py-2 pr-5 pl-2"><Pill tone={one.term === "LONG" ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-ink-soft"}>{one.term === "LONG" ? "Long-term" : "Short-term"}</Pill></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Ledger({ data, limit }: { data: ClientHoldingsBook; limit: number | null }) {
  const rows = limit == null ? data.transactions : data.transactions.slice(0, limit);
  const [fileView, setFileView] = useState<FileView>("converted");
  const conv = data.bankFile && fileView === "converted" ? data.converted ?? null : null;
  const drill = useDrill();
  // A movement opens its own fields; a bank-file client's ledger shows "not in bank file", so it is not opened.
  const pick = drill && !data.bankFile ? (one: (typeof rows)[number]) => drill({ by: "figure", key: `transaction:${one.on}:${one.description}:${one.amount}`, name: one.description, figure: {
    label: one.type, value: signedCompact(one.amount, one.currency),
    facts: [{ label: "Date", value: formatDate(one.on) }, { label: "Type", value: one.type }, { label: "Currency", value: one.currency },
      { label: "Entity", value: one.entity ?? "—" }, { label: "Account", value: one.account ?? "—" }, { label: "Source", value: one.source }],
  } }) : undefined;
  if (rows.length === 0) return <Empty>{data.bankFile ? <NotInFile /> : "No movements on file."}</Empty>;
  return (
    <div className="-mx-5 overflow-x-auto">
      {data.bankFile && <div className="mb-2 flex justify-end px-5"><FileViewToggle value={fileView} onChange={setFileView} /></div>}
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-y border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
            <th scope="col" className="py-2 pr-3 pl-5">Date</th>
            <th scope="col" className="px-2 py-2">Type</th>
            <th scope="col" className="px-2 py-2">Security</th>
            <th scope="col" className="px-2 py-2">Entity</th>
            <th scope="col" className="py-2 pr-5 pl-2 text-right">Amount{conv ? ` · ${conv.file.currency}` : ""}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((one, at) => (
            <tr key={`${one.on}-${at}`} className={cn(pick && "cursor-pointer hover:bg-canvas")} onClick={pick ? () => pick(one) : undefined}>
              <td className="py-2 pr-3 pl-5 whitespace-nowrap text-ink-muted">{formatDate(one.on)}</td>
              <td className="px-2 py-2"><Pill tone="bg-slate-100 text-ink-soft">{one.type}</Pill></td>
              <td className="px-2 py-2">
                {pick ? (
                  <button type="button" className="text-left hover:text-primary-700 hover:underline"
                    onClick={(event) => { event.stopPropagation(); pick(one); }}>{one.description}</button>
                ) : one.description}
              </td>
              <td className="px-2 py-2 text-xs text-ink-soft" title={one.account ?? undefined}>
                {data.bankFile ? <NotInFile /> : one.entity ?? "—"}
              </td>
              <td className={cn("py-2 pr-5 pl-2 text-right font-semibold whitespace-nowrap tabular-nums", toneOf(one.amount))}>
                {conv ? (usdOf(one.amount, one.currency, conv) == null ? <NoRate /> : (
                  <>{exact(usdOf(one.amount, one.currency, conv)!, conv.file.currency)}
                    {one.currency !== conv.file.currency && <span className="block text-2xs font-normal text-ink-muted">{exact(one.amount, one.currency)}</span>}</>
                )) : data.bankFile ? exact(one.amount, one.currency) : signedCompact(one.amount, one.currency)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Actions({ data }: { data: ClientHoldingsBook }) {
  const drill = useDrill();
  // A security opens its position, matched by name as the panel matches it; one no line carries is left as text.
  const held = new Set(data.positions.map((one) => one.name));
  if (data.corporateActions.length === 0) return <Empty>No corporate actions on file.</Empty>;
  const tone = (status: string) => (status === "ANNOUNCED" ? "bg-amber-50 text-amber-700" : status === "ELECTED" ? "bg-primary-50 text-primary-700" : "bg-emerald-50 text-emerald-700");
  return (
    <div className="-mx-5 overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-y border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
            <th scope="col" className="py-2 pr-3 pl-5">Security</th>
            <th scope="col" className="px-2 py-2">Action</th>
            <th scope="col" className="px-2 py-2">Ex-date</th>
            <th scope="col" className="px-2 py-2">Pay date</th>
            <th scope="col" className="px-2 py-2">Detail</th>
            <th scope="col" className="py-2 pr-5 pl-2">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {data.corporateActions.map((one, at) => (
            <tr key={`${one.security}-${at}`} className={cn(held.has(one.security) && "cursor-pointer hover:bg-canvas")}
              onClick={held.has(one.security) ? () => drill?.({ by: "position", key: one.security, name: one.security }) : undefined}>
              <td className="py-2 pr-3 pl-5 font-medium">{one.security}</td>
              <td className="px-2 py-2">{titleCase(one.kind)}</td>
              <td className="px-2 py-2 whitespace-nowrap">{formatDate(one.exDate)}</td>
              <td className="px-2 py-2 whitespace-nowrap">{one.payDate ? formatDate(one.payDate) : "—"}</td>
              <td className="px-2 py-2 text-ink-soft">{one.detail ?? "—"}</td>
              <td className="py-2 pr-5 pl-2"><Pill tone={tone(one.status)}>{titleCase(one.status)}</Pill></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------------------ */
/* Small pieces                                                                                                  */

function Filter({ label, field, values, filters, onChange }: {
  label: string;
  field: string;
  values: string[];
  filters: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
}) {
  return (
    <SelectInput aria-label={label} value={filters[field] ?? ""} className="h-8 w-auto min-w-32"
      onChange={(event) => onChange({ ...filters, [field]: event.target.value })}>
      <option value="">{label}: All</option>
      {values.map((one) => <option key={one} value={one}>{label}: {one}</option>)}
    </SelectInput>
  );
}

function ColumnsMenu({ hidden, onChange }: { hidden: Set<Column>; onChange: (next: Set<Column>) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <Button variant="secondary" size="sm" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Columns3 aria-hidden="true" />
        Columns
      </Button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-48 rounded-xl border border-line bg-white p-2 shadow-lg">
          {COLUMNS.map(([id, label]) => (
            <label key={id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-slate-50">
              <input type="checkbox" checked={!hidden.has(id)} onChange={() => onChange(toggled(hidden, id))} />
              {label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function toggled<T>(set: Set<T>, value: T) {
  const next = new Set(set);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

/** @param picker the chart type switcher, beside the card's own action, for a card that draws a chart */
function Card({ title, lead, action, picker, children }: { title: string; lead?: string; action?: ReactNode; picker?: ReactNode; children: ReactNode }) {
  // The reader's own name and line for the card, where they set them through Add card.
  const label = useCardLabel(title, lead);
  const body = useRef<HTMLDivElement>(null);
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-line bg-white p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">{label.title}</h2>
          <SourceTag label={title} />
          {label.lead && <p className="mt-0.5 text-xs text-ink-muted">{label.lead}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">{action}{picker}<TableColumns scope={body} /><CardMenu /></div>
      </div>
      <div ref={body} className="contents">{children}</div>
    </section>
  );
}

function Kpi({ label, value, note, tone, onPick }: { label: string; value: ReactNode; note: ReactNode; tone?: string; onPick?: () => void }) {
  if (useFigureRow()) return <FigureRow label={label} value={value} note={note} tone={tone} />;
  return (
    <div className={cn("rounded-2xl border border-line bg-white px-4 py-3.5", onPick && "cursor-pointer hover:bg-canvas")}
      {...(onPick ? { role: "button", tabIndex: 0, title: "Open its breakdown", onClick: onPick,
        onKeyDown: (event: ReactKeyboardEvent) => { if (event.key === "Enter") onPick(); } } : {})}>
      <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</p>
      <SourceTag label={label} />
      <p className={cn("mt-1.5 text-2xl font-bold tabular-nums", tone)}>{value}</p>
      {note && <div className="mt-1 text-xs text-ink-muted">{note}</div>}
    </div>
  );
}

function Toggle<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (value: T) => void; options: [T, string][] }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg border border-line p-0.5">
      {options.map(([id, name]) => (
        <button key={id} type="button" onClick={() => onChange(id)} aria-pressed={value === id}
          className={cn("rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
            value === id ? "bg-primary-50 text-primary-700 ring-1 ring-primary-200" : "text-ink-soft hover:bg-slate-50")}>
          {name}
        </button>
      ))}
    </div>
  );
}

function FileNote({ what }: { what: string }) {
  return <p className="py-6 text-center text-sm text-ink-muted">{what}: <NotInFile /></p>;
}

function Pill({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={cn("inline-block rounded-md px-2 py-0.5 text-2xs font-semibold whitespace-nowrap", tone)}>{children}</span>;
}

/**
 * Where a bank-file client's files hold nothing. Written out where there is room (a KPI tile); {@code tight}, in a
 * table's cell, is a dash on one line that says so on hover, so the row stays one line high and every cell sits under
 * its heading; the table's own note says what the dash means.
 */
function NotInFile({ tight }: { tight?: boolean }) {
  if (tight) {
    return <span title="Not in the bank's file" className="font-sans text-ink-muted">—</span>;
  }
  return (
    <span className="inline-block w-fit rounded-sm border border-dashed border-line px-1 text-left text-3xs leading-tight font-medium whitespace-nowrap text-ink-muted">
      not in bank file
    </span>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-ink-muted">{children}</p>;
}

function unique(values: (string | null | undefined)[]) {
  return [...new Set(values.map((one) => one ?? "Not stated"))].sort((a, b) => a.localeCompare(b));
}

function compact(amount: number, currency: string) {
  try {
    return fullMoney(amount, currency);
  } catch {
    return fullNumber(amount);
  }
}

function signedCompact(amount: number, currency: string) {
  return `${amount > 0 ? "+" : ""}${compact(amount, currency)}`;
}

/** A bank's figure in full, as the bank wrote it. */
function exact(amount: number, currency: string) {
  return `${currency} ${amount.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 8 })}`.trim();
}

function plain(value: number) {
  return value.toLocaleString("en-US", { maximumFractionDigits: 8 });
}

function toneOf(value: number) {
  return value > 0 ? "text-emerald-700" : value < 0 ? "text-red-700" : undefined;
}

function titleCase(text: string) {
  return text.toLowerCase().replace(/_/g, " ").replace(/^\w/, (first) => first.toUpperCase());
}
