import { ApiError } from "@atomprive/api-client";
import {
  useGetClientIps,
  type ClientIps,
  type IpsAllocationRow,
  type IpsCheck,
} from "@atomprive/api-client/backoffice";
import { Alert, cn } from "@atomprive/ui";
import { ChevronDown } from "lucide-react";
import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { FileViewToggle, type FileView } from "../../components/converted-usd";
import { TableColumns } from "../../components/table-columns";
import { Link, useParams } from "react-router";
import { formatDate, formatDateTime } from "../../lib/labels";
import { Chart, ink } from "../book/overview-charts";
import { INK } from "../portfolios/asset-classes";
import { CardMenu, CustomizeButton, LayoutGrid, useViewLayout, type LayoutMeta, type ViewLayoutState } from "../layout/custom-view";
import { ReportButton } from "../layout/report";
import { useCardLabel } from "../layout/card-settings";
import { cardChart, KindChart, type CardChart } from "../layout/chart-kinds";
import { seriesFigure, sharesFigure, singleFigure, type Figures } from "../layout/own-cards";
import { periodName, useDrill } from "./drill-panel";
import type { FigureDetail } from "./figure-panel";
import { SourceTag } from "./source-tags";
import { useCurrencyParam, useInShownCurrency } from "../../components/shown-currency";
import { fullMoney, fullNumber } from "../../lib/money";

/**
 * A client's IPS Monitoring, laid out the way the firm's own design draws it: the policy's terms, a scorecard of its
 * rules, its budgets, the allocation against the model's bands, the sub-classes furthest from policy, a year of
 * deviation, the return objective, every constraint check, and the log of deviations and exceptions.
 *
 * <p>Read only. Every band, status and figure is the server's: the bands are the client's model as the platform
 * enforces it, and nothing here measures a band or a limit again. A client whose figures come only from their bank's
 * files has no policy, model or limit on file, and every part says so.
 */
export function ClientIpsPage() {
  const { customerId = "" } = useParams();
  const ips = useGetClientIps<ClientIps, ApiError>(customerId, useCurrencyParam());
  const data = useInShownCurrency(ips.data);
  const view = useViewLayout("workspace.ips", CARDS, DEFAULT_CARDS);

  if (ips.isError) return <Alert tone="danger">{ips.error.message}</Alert>;
  if (!data) return <p className="py-16 text-center text-sm text-ink-muted">Reading the policy…</p>;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">
            Portfolio Management / <Link to="/client-directory" className="hover:text-primary-700">Clients</Link> / {data.name} / IPS Monitoring
          </p>
          <h1 className="mt-1 text-[1.625rem] leading-tight font-bold">IPS Monitoring</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Strategic allocation, tolerance bands and constraint compliance against the signed investment policy
          </p>
        </div>
        <div className="flex items-start gap-2"><ReportButton /><CustomizeButton view={view} /></div>
      </header>
      <Monitoring data={data} view={view} />
      <footer className="flex flex-wrap justify-between gap-2 pt-2 text-2xs text-ink-muted">
        <span>
          {data.converted ? `Values in ${data.converted.currency} at FX rates${data.converted.ratesOn ? ` of ${formatDate(data.converted.ratesOn)}` : ""}; the allocation table offers the bank's own view` : `Values in ${data.currency} unless stated`}; market data as of {formatDate(data.asOf)} close.
        </span>
        <span>atom privé · Portfolio Management · Internal use only</span>
      </footer>
    </div>
  );
}

type IpsCard = "summary" | "scorecard" | "budget" | "allocation" | "sub-classes" | "history" | "objective" | "checks" | "log";

/**
 * The screen's cards, in the order the user laid them out: Sub-class Deviations on its own full-width row, the
 * twelve-month history and Objective Tracking side by side below it, Constraint Checks the full width after them.
 */
const CARDS: Record<IpsCard, LayoutMeta> = {
  summary: { title: "Investment policy statement", group: "Policy", wide: true },
  scorecard: { title: "Compliance Scorecard", group: "Compliance", charts: ["donut", "gauge", "horizontal-bar", "table"] },
  budget: { title: "Risk & Liquidity Budget", group: "Compliance", charts: ["gauge", "horizontal-bar", "table"] },
  allocation: { title: "Strategic Asset Allocation · Target vs Actual", group: "Allocation", wide: true, charts: ["table", "grouped-bar", "horizontal-bar", "radar"] },
  "sub-classes": { title: "Sub-class Deviations", group: "Allocation", wide: true, charts: ["horizontal-bar", "bar", "table"] },
  history: { title: "Deviation from Target · 12 Months", group: "Allocation", charts: ["line", "heatmap", "bar", "table"] },
  objective: { title: "Objective Tracking", group: "Policy", charts: ["line", "area", "gauge", "table"] },
  checks: { title: "Constraint Checks", group: "Compliance", wide: true },
  log: { title: "Deviation & Exception Log", group: "Compliance", wide: true },
};

// The screen as the portal was set up, every card on it: what a new person sees, and what Reset to default view brings back.
const DEFAULT_CARDS = Object.keys(CARDS) as IpsCard[];

function Monitoring({ data, view }: { data: ClientIps; view: ViewLayoutState<IpsCard> }) {
  return (
    <LayoutGrid view={view} screen="IPS Monitoring" figures={data.bankFile ? undefined : ipsFigures(data)} render={{
      summary: <Summary data={data} />,
      scorecard: <Scorecard data={data} chart={cardChart(view, "scorecard")} />,
      budget: <Budget data={data} chart={cardChart(view, "budget")} />,
      allocation: <AllocationCard data={data} chart={cardChart(view, "allocation")} />,
      "sub-classes": <SubDeviations data={data} chart={cardChart(view, "sub-classes")} />,
      history: <HistoryCard data={data} chart={cardChart(view, "history")} />,
      objective: <ObjectiveCard data={data} chart={cardChart(view, "objective")} />,
      checks: <ChecksCard data={data} />,
      log: <LogCard data={data} />,
    }} />
  );
}

/* ------------------------------------------------------------------------------------------------------------ */

function Summary({ data }: { data: ClientIps }) {
  const s = data.summary;
  if (data.bankFile && !s) {
    return (
      <section className="rounded-2xl border border-line bg-white p-5">
        <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Investment policy statement</p>
        <SourceTag label="Investment policy statement" />
        <div className="mt-2"><NotInFile /></div>
      </section>
    );
  }
  if (!s) {
    return <section className="rounded-2xl border border-line bg-white p-5 text-sm text-ink-muted">No investment policy is recorded for this client.</section>;
  }
  const pct = (value: number | null) => (value == null ? null : `${value}%`);
  return (
    <section className="grid gap-5 rounded-2xl border border-line bg-white p-5 lg:grid-cols-[1.2fr_2fr]">
      <div>
        <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Investment policy statement</p>
        <h2 className="mt-1 text-xl font-bold">{s.title}{s.version && ` · ${s.version}`}</h2>
        <p className="mt-1 text-sm text-ink-soft">
          {s.signedOn ? `Signed ${formatDate(s.signedOn)}` : "Signing date not recorded"}{s.signedBy && ` by ${s.signedBy}`}.
          {s.scope && ` ${s.scope}.`}
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {s.nextReview && <Pill tone="bg-amber-50 text-amber-700">Next review {formatDate(s.nextReview)}</Pill>}
          {s.riskProfile && <Pill tone="bg-slate-100 text-ink-soft">Risk profile {titleCase(s.riskProfile)}</Pill>}
          {s.discretion && <Pill tone="bg-slate-100 text-ink-soft">{titleCase(s.discretion)} · monitored</Pill>}
          {data.bankFile && <StaffEntered />}
        </div>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Term label="Return objective" value={s.returnObjective} />
        <Term label="Policy benchmark" value={s.benchmark} />
        <Term label="Max drawdown tolerance" value={pct(s.maxDrawdownPercent)} />
        <Term label="Volatility budget" value={s.volatilityBudgetPercent == null ? null : `≤ ${s.volatilityBudgetPercent}% ex-ante`} />
        <Term label="Liquidity" value={s.liquidityTerms} />
        <Term label="Illiquid ceiling" value={s.illiquidCeilingPercent == null ? null : `≤ ${s.illiquidCeilingPercent}% of investable`} />
        <Term label="Income need" value={s.incomeNeed} />
        <Term label="Exclusions" value={s.exclusions} />
      </dl>
    </section>
  );
}

function Term({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</dt>
      <dd className="mt-0.5 text-sm">{value ?? <span className="text-ink-muted">Not recorded</span>}</dd>
    </div>
  );
}

const STATUS: Record<string, [string, string, string]> = {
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

function Scorecard({ data, chart }: { data: ClientIps; chart: CardChart }) {
  const drill = useDrill();
  const s = data.scorecard;
  const rows = useMemo<[string, number][]>(
    () => [["COMPLIANT", s.compliant], ["NEAR_LIMIT", s.nearLimit], ["WARNING", s.warning], ["DEVIATION", s.deviation]],
    [s],
  );
  const option = useMemo(() => {
    const colours = ink();
    return {
      textStyle: { fontFamily: colours.font },
      tooltip: { trigger: "item" },
      series: [{
        // One circle: every segment the same radii, no border (a border drawn in the panel colour stepped the joins),
        // an equal small gap at every join instead, square ends, and no growing on hover.
        type: "pie", radius: ["70%", "92%"], center: ["50%", "50%"], label: { show: false }, labelLine: { show: false },
        emphasis: { scale: false }, padAngle: 2, minAngle: 4, avoidLabelOverlap: false,
        itemStyle: { borderWidth: 0, borderRadius: 0 },
        data: rows.filter(([, count]) => count > 0).map(([key, count]) => ({ name: STATUS[key]![0], value: count, itemStyle: { color: STATUS[key]![2] } })),
      }],
    };
  }, [rows]);
  const openStatus = (key: string | undefined) => { if (key && drill) drill(statusTarget(data, key)); };
  const byName = (name: string) => rows.find(([key]) => STATUS[key]![0] === name)?.[0];
  return (
    <Card title="Compliance Scorecard"
      lead={data.bankFile
        ? (data.checks.length === 0 && data.allocation.length === 0 ? undefined
          : `${s.rules} rules monitored · bands and ${data.converted ? `the cash, currency and single-line limits from his bank lines in ${data.converted.currency}` : "recorded measures"}${s.notMeasured > 0 ? ` · ${s.notMeasured} not measured: the bank file has nothing for them` : ""}`)
        : `${s.rules} rules monitored${s.notMeasured > 0 ? ` · ${s.notMeasured} could not be measured` : ""}`}
      picker={!data.bankFile && s.rules > 0 && chart.picker}
      action={data.bankFile && data.checks.length > 0 && <StaffEntered />}>
      {data.bankFile && data.checks.length === 0 ? <FileBlock /> : !chart.own && !data.bankFile ? (
        <KindChart kind={chart.kind!} format={(value) => String(Math.round(value))} height={220} label="Rules by status"
          data={chart.kind === "gauge"
            ? { shape: "gauge", name: "Rules passing", value: s.compliant + s.nearLimit, max: s.rules, target: s.rules }
            : { shape: "shares", items: rows.map(([key, count]) => ({ name: STATUS[key]![0], value: count, colour: STATUS[key]![2] })) }}
          onPick={drill && chart.kind !== "gauge" ? (at) => openStatus(rows[at]?.[0]) : undefined} />
      ) : (<>
      <div className="flex flex-wrap items-center gap-5">
        {/* A square box in pixels, the chart exactly its size: the ring was drawn 160 high in a box 120 high, so it
            spilled over the footer's rule. */}
        <div className="relative shrink-0" style={{ width: 132, height: 132 }}>
          <Chart option={option} height={132} label="Rules by status" onPick={drill ? (name) => openStatus(byName(name)) : undefined} />
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
            <div>
              <p className="text-xl font-bold tabular-nums">{s.compliant + s.nearLimit}/{s.rules}</p>
              <p className="text-3xs font-semibold tracking-wider text-ink-muted uppercase">Passing</p>
            </div>
          </div>
        </div>
        <ul className="min-w-40 flex-1 divide-y divide-line text-sm">
          {rows.map(([key, count]) => (
            <li key={key} className={cn("flex items-center justify-between py-1.5", drill && "cursor-pointer hover:bg-canvas")} onClick={drill ? () => openStatus(key) : undefined}>
              <span className="flex items-center gap-2">
                <span className="size-2.5 rounded-xs" style={{ background: STATUS[key]![2] }} aria-hidden="true" />
                {drill ? (
                  <button type="button" className="text-left hover:text-primary-700 hover:underline"
                    onClick={(event) => { event.stopPropagation(); openStatus(key); }}>{STATUS[key]![0]}</button>
                ) : STATUS[key]![0]}
              </span>
              <span className="font-semibold tabular-nums">{count}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 border-t border-line pt-2 text-3xs text-ink-muted">
        Checked {formatDateTime(data.checkedAt)} IST · read live each time this page opens
      </p>
      </>)}
    </Card>
  );
}

function Budget({ data, chart }: { data: ClientIps; chart: CardChart }) {
  const drill = useDrill();
  return (
    <Card title="Risk & Liquidity Budget" lead="Utilisation of IPS limits" picker={!data.bankFile && data.gauges.length > 0 && chart.picker}
      action={data.bankFile && data.gauges.length > 0 && <StaffEntered />}>
      {data.bankFile && data.gauges.length === 0 ? <FileBlock /> : data.gauges.length === 0 ? <Empty>No budget limit is recorded.</Empty> : !chart.own && !data.bankFile ? (
        <KindChart kind={chart.kind!} format={(value) => `${value.toFixed(0)}%`} height={60 + data.gauges.length * 34} label="How much of each IPS limit is used"
          data={{ shape: "series", categories: data.gauges.map((one) => one.label), series: [{ name: "% of limit used", values: data.gauges.map((one) => one.usedPercent) }] }}
          onPick={(at) => { const one = data.gauges[at]; if (one) drill?.({ by: "rule", key: one.key, name: one.label }); }} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          {data.gauges.map((one) => <Gauge key={one.key} check={one} onOpen={drill ? () => drill({ by: "rule", key: one.key, name: one.label }) : undefined} />)}
        </div>
      )}
    </Card>
  );
}

function Gauge({ check, onOpen }: { check: IpsCheck; onOpen?: () => void }) {
  const used = Math.min(100, check.usedPercent ?? 0);
  const colour = STATUS[check.status]?.[2] ?? "#94a3b8";
  const angle = Math.PI * (1 - used / 100);
  const x = 60 + 48 * Math.cos(angle);
  const y = 60 - 48 * Math.sin(angle);
  return (
    <div className={cn("text-center", onOpen && "cursor-pointer rounded-lg hover:bg-slate-50")}
      {...(onOpen ? { role: "button", tabIndex: 0, title: `Open ${check.label}`, onClick: onOpen,
        onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => { if (event.key === "Enter") onOpen(); } } : {})}>
      <svg viewBox="0 0 120 70" className="mx-auto w-36" aria-hidden="true">
        <path d="M12 60 A48 48 0 0 1 108 60" fill="none" stroke="currentColor" strokeWidth="10" className="text-slate-100" />
        {used > 0 && <path d={`M12 60 A48 48 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)}`} fill="none" stroke={colour} strokeWidth="10" />}
      </svg>
      <p className="-mt-6 text-xl font-bold tabular-nums">{check.current == null ? "—" : `${check.current}%`}</p>
      <p className="text-3xs font-semibold tracking-wider text-ink-muted uppercase">Limit {check.limit}</p>
      <p className="mt-1 text-xs font-semibold">{check.label}</p>
      <p className="text-xs text-ink-muted">{gaugeCaption(check)}</p>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------------------------ */

function AllocationCard({ data, chart }: { data: ClientIps; chart: CardChart }) {
  const drill = useDrill();
  const [expanded, setExpanded] = useState(true);
  const [basis, setBasis] = useState<"investable" | "total">("investable");
  // A bank-file client's lines either in dollars against his model's bands, or as the bank's files state them: the
  // same rows and columns both ways, each house class with the bank's lines in it, so switching moves only figures.
  const [fileView, setFileView] = useState<FileView>("converted");
  const toggle = data.bankFile && <FileViewToggle value={fileView} onChange={setFileView} />;
  const allRows: ShownRow[] = data.bankFile && data.converted ? fileRows(data, fileView) : data.allocation;
  const rows = allRows.filter((one) => expanded || one.assetClass);
  const classes = data.allocation.filter((one) => one.assetClass).length;
  const total = (data.investable ?? 0) + (data.ownedOutright ?? 0);
  if (data.bankFile && !data.converted) return <FileAllocation data={data} toggle={toggle} />;
  return (
    <Card title="Strategic Asset Allocation · Target vs Actual"
      lead={data.bankFile
        ? `EFG's classes read as the house's · the bank's lines in ${data.currency} at FX rates${data.converted?.ratesOn ? ` of ${formatDate(data.converted.ratesOn)}` : ""} · % of his holdings`
        : `${classes} asset classes · ${data.allocation.length - classes} sub-classes · deviation shown in percentage points and ${data.currency}`}
      picker={data.allocation.length > 0 && chart.picker}
      action={
        <div className="flex flex-wrap gap-2">
          {toggle}
          <Toggle label="Rows shown" value={expanded ? "all" : "classes"} onChange={(next) => setExpanded(next === "all")}
            options={[["all", "Expand all"], ["classes", "Asset classes only"]]} />
          {!data.bankFile && <Toggle label="Measured against" value={basis} onChange={setBasis}
            options={[["investable", "Investable"], ["total", "Total incl. owned outright"]]} />}
        </div>
      }>
      {data.allocation.length === 0 ? <Empty>No model to measure against yet.</Empty> : !chart.own ? (
        <KindChart kind={chart.kind!} format={(value) => `${value.toFixed(1)}%`} height={chart.kind === "radar" ? 300 : 60 + rows.length * 26}
          label="Each class's actual weight against its strategic target"
          data={{ shape: "series", categories: rows.map((one) => one.name), series: [
            { name: basis === "investable" ? "Actual" : "Actual (of total)", values: rows.map((one) => (basis === "investable" ? one.actual : one.actualOfTotal)) },
            { name: "Target", values: rows.map((one) => (basis === "investable" ? one.target : null)) },
          ] }}
          onPick={(at) => {
            const row = rows[at];
            if (row?.key === "OWNED_OUTRIGHT") drill?.({ by: "figure", key: "OWNED_OUTRIGHT", name: row.name, figure: ownedFigure(data, total) });
            else if (row) drill?.(row.assetClass ? { by: "class", key: row.key, name: row.name } : { by: "subClass", key: row.name, name: row.name });
          }} />
      ) : (
        <div className="-mx-5 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-y border-line text-left text-2xs font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase">
                <th scope="col" className="py-2 pr-3 pl-5">Asset class / sub-class</th>
                <th scope="col" className="px-2 py-2 text-right">Min</th>
                <th scope="col" className="px-2 py-2 text-right">Target</th>
                <th scope="col" className="px-2 py-2 text-right">Max</th>
                <th scope="col" className="px-2 py-2 text-right">Actual</th>
                <th scope="col" className="px-2 py-2 text-right">Value</th>
                <th scope="col" className="px-2 py-2 text-right">Deviation</th>
                <th scope="col" className="px-2 py-2 text-right">Deviation {symbolOf(data.currency)}</th>
                <th scope="col" className="w-48 px-2 py-2">Position in band</th>
                <th scope="col" className="py-2 pr-5 pl-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((one) => <AllocationLine key={one.key} row={one} basis={basis} currency={data.currency} file={data.bankFile}
                onOwned={drill ? () => drill({ by: "figure", key: "OWNED_OUTRIGHT", name: one.name, figure: ownedFigure(data, total) }) : undefined} />)}
              {basis === "total" && (data.ownedOutright ?? 0) > 0 && (
                <tr className="bg-slate-50 font-semibold">
                  <th scope="row" className="py-2 pr-3 pl-5 text-left">
                    {drill ? (
                      <button type="button" className="text-left hover:text-primary-700 hover:underline"
                        onClick={() => drill({ by: "figure", key: "OWNED_OUTRIGHT", name: "Owned outright", figure: ownedFigure(data, total) })}>Owned outright</button>
                    ) : "Owned outright"}
                  </th>
                  <td colSpan={3} className="px-2 py-2 text-right text-xs font-normal text-ink-muted">outside the policy's scope</td>
                  <td className="px-2 py-2 text-right tabular-nums">{pct(((data.ownedOutright ?? 0) * 100) / (total || 1))}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{compact(data.ownedOutright ?? 0, data.currency)}</td>
                  <td colSpan={4} />
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
        <li className="flex items-center gap-1.5"><span className="h-1 w-4 rounded-full bg-primary-600" aria-hidden="true" />Actual</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-sm bg-slate-100" aria-hidden="true" />Tolerance band</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-0.5 bg-ink" aria-hidden="true" />Target</li>
      </ul>
      <p className="mt-1 text-3xs text-ink-muted">{data.bandRule}</p>
      {basis === "total" && <p className="mt-1 text-3xs text-ink-muted italic">Bands are set on the investable portfolio; against the total, only the actual share is shown.</p>}
    </Card>
  );
}

/** A row of the allocation table; a bank-file client's may hold no figure where the bank's own view is shown. */
type ShownRow = Omit<IpsAllocationRow, "actual" | "actualOfTotal" | "value"> & {
  actual: number | null;
  actualOfTotal: number | null;
  value: number | null;
  /** The amounts as the bank sent them: beneath the dollar figure, or in its place in the bank's own view. */
  asSent?: string[];
};

/**
 * A bank-file client's allocation rows: each house class as IPS measures it, then the bank's lines read as that class.
 * Converted, in dollars against the bands; the bank's own view, the same rows with each amount as sent.
 */
function fileRows(data: ClientIps, view: FileView): ShownRow[] {
  const conv = data.converted!;
  const houseOf = (bankClass: string | null | undefined) => (conv.houseClasses as Record<string, string>)[(bankClass ?? "").trim().toUpperCase()];
  const sent = (amount: number, currency: string) => `${currency} ${amount.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`;
  const whole = Math.abs(conv.total);
  return data.allocation.flatMap((cls): ShownRow[] => {
    const unmapped = cls.key.startsWith("BANK/") ? cls.key.slice(5) : null;
    const belongs = (bankClass: string | null | undefined) => (unmapped ? (bankClass ?? "Class not in bank file") === unmapped : houseOf(bankClass) === cls.key);
    const line = (key: string, name: string, extra: Partial<ShownRow>): ShownRow => ({
      key: `${cls.key}/${key}`, name, assetClass: false, parent: cls.key, min: null, target: null, max: null, actual: null,
      actualOfTotal: null, value: null, deviationPoints: null, deviationValue: null, status: "NOT_SET", ...extra,
    });
    if (view === "converted") {
      return [cls, ...conv.lines.filter((one) => belongs(one.assetClass)).map((one, at) => line(`${at}`, one.name, {
        actual: whole === 0 ? null : (one.usd / whole) * 100, actualOfTotal: whole === 0 ? null : (one.usd / whole) * 100, value: one.usd,
        asSent: one.currency === conv.currency ? undefined : [sent(one.asSent, one.currency)],
      }))];
    }
    const groups = data.fileLines.filter((group) => belongs(group.assetClass));
    const sums = new Map<string, number>();
    groups.forEach((group) => sums.set(group.currency, (sums.get(group.currency) ?? 0) + group.total));
    return [
      { ...cls, actual: null, actualOfTotal: null, value: null, deviationPoints: null, deviationValue: null, status: "NOT_SET",
        asSent: [...sums.entries()].map(([currency, amount]) => sent(amount, currency)) },
      ...groups.flatMap((group) => group.lines.map((one, at) => line(`${group.currency}/${at}`, one.name, { asSent: [sent(one.value, group.currency)] }))),
    ];
  });
}

/**
 * Where a row's actual sits against its own band (2 Dec 2026, the user's "thora pres thik kro"): each row on its own
 * scale, the band shaded, the target a tick, the actual a dot coloured by its status, and the figures under it.
 */
function BandPosition({ min, target, max, actual, status }: { min: number; target: number; max: number; actual: number; status: string }) {
  const end = Math.max(max, target, actual) * 1.25 || 1;
  const at = (value: number) => `${Math.min(100, Math.max(0, (value / end) * 100))}%`;
  const dot = status === "DEVIATION" ? "bg-red-600" : status === "NEAR_EDGE" ? "bg-amber-500"
    : status === "NOT_HELD" || status === "NOTHING_HELD" ? "bg-slate-400" : "bg-emerald-600";
  return (
    <span className="block min-w-36" title={`${STATUS[status]?.[0] ?? status} · ${pct(actual)} against a band of ${pct(min)} – ${pct(max)}, target ${pct(target)}`}>
      <span className="relative block h-4" aria-hidden="true">
        <span className="absolute top-[7px] right-0 left-0 h-0.5 rounded-full bg-slate-200" />
        <span className="absolute top-1 h-2 min-w-0.5 rounded-sm bg-emerald-100 ring-1 ring-emerald-300"
          style={{ left: at(min), width: `calc(${at(max)} - ${at(min)})` }} />
        <span className="absolute top-0 h-4 w-0.5 -translate-x-1/2 bg-ink" style={{ left: at(target) }} />
        <span className={cn("absolute top-[3px] size-2.5 -translate-x-1/2 rounded-full ring-2 ring-white", dot)} style={{ left: at(actual) }} />
      </span>
      <span className="mt-0.5 block text-2xs font-normal text-ink-muted tabular-nums">{pct(actual)} vs {pct(min)} – {pct(max)}</span>
    </span>
  );
}

function AllocationLine({ row, basis, currency, file, onOwned }: {
  row: ShownRow; basis: "investable" | "total"; currency: string; file?: boolean; onOwned?: () => void;
}) {
  const drill = useDrill();
  const investable = basis === "investable";
  const actual = investable ? row.actual : row.actualOfTotal;
  return (
    <tr className={cn(row.assetClass && "bg-slate-50 font-semibold")}>
      <th scope="row" className={cn("py-2 pr-3 text-left", row.assetClass ? "pl-5" : "pl-9 font-normal")}>
        {row.key === "OWNED_OUTRIGHT" && onOwned ? (
          <button type="button" className="text-left hover:text-primary-700 hover:underline" onClick={onOwned}>{row.name}</button>
        ) : row.key === "OWNED_OUTRIGHT" || (file && !row.assetClass) ? row.name : (
          <button type="button" className="text-left hover:text-primary-700 hover:underline"
            onClick={() => drill?.(row.assetClass ? { by: "class", key: row.key, name: row.name } : { by: "subClass", key: row.name, name: row.name })}>
            {row.name}
          </button>
        )}
      </th>
      <td className="px-2 py-2 text-right tabular-nums">{investable ? pct(row.min) : "—"}</td>
      <td className="px-2 py-2 text-right tabular-nums">{investable ? pct(row.target) : "—"}</td>
      <td className="px-2 py-2 text-right tabular-nums">{investable ? pct(row.max) : "—"}</td>
      <td className="px-2 py-2 text-right tabular-nums">{pct(actual)}</td>
      <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">
        {row.value != null && (row.assetClass ? compact(row.value, currency) : `${currency} ${row.value.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`)}
        {row.asSent?.map((one) => <span key={one} className={cn("block", row.value != null && "text-2xs font-normal text-ink-muted")}>{one}</span>)}
        {row.value == null && !row.asSent?.length && "—"}
      </td>
      <td className={cn("px-2 py-2 text-right whitespace-nowrap tabular-nums", row.status === "DEVIATION" && "text-red-700")}>
        {investable && row.deviationPoints != null ? `${row.deviationPoints > 0 ? "+" : ""}${row.deviationPoints.toFixed(2)} pp` : "—"}
      </td>
      <td className={cn("px-2 py-2 text-right whitespace-nowrap tabular-nums", toneOf(row.deviationValue ?? 0))}>
        {investable && row.deviationValue != null ? signedCompact(row.deviationValue, currency) : "—"}
      </td>
      <td className="px-2 py-2">
        {investable && !row.assetClass && (row.max ?? 0) === 0 && (row.target ?? 0) === 0 ? (
          <span className="text-xs text-ink-muted">Not in model</span>
        ) : investable && row.min != null && row.max != null && row.target != null && actual != null ? (
          <BandPosition min={row.min} target={row.target} max={row.max} actual={actual} status={row.status} />
        ) : <span className="text-xs text-ink-muted">{investable && row.assetClass && row.target == null ? "Not set by the model" : ""}</span>}
      </td>
      <td className="py-2 pr-5 pl-2 whitespace-nowrap">
        {row.status === "NOT_SET" || row.status === "NOTHING_HELD" ? <span className="text-xs text-ink-muted">—</span>
          : <span className={cn("text-xs font-semibold", row.status === "DEVIATION" ? "text-red-700" : row.status === "NEAR_EDGE" ? "text-amber-700"
            : row.status === "NOT_HELD" ? "text-ink-muted" : "text-emerald-700")}>{STATUS[row.status]?.[0] ?? row.status}</span>}
      </td>
    </tr>
  );
}

function SubDeviations({ data, chart }: { data: ClientIps; chart: CardChart }) {
  const drill = useDrill();
  const rows = data.subDeviations;
  return (
    <Card title="Sub-class Deviations" lead="Where the portfolio sits furthest from policy" picker={!data.bankFile && rows.length > 0 && chart.picker}>
      {data.bankFile ? <FileBlock /> : rows.length === 0 ? <Empty>The model sets no sub-class targets for this client.</Empty> : !chart.own ? (
        <KindChart kind={chart.kind!} format={(value) => `${value > 0 ? "+" : ""}${value.toFixed(2)} pp`} height={chart.kind === "bar" ? 260 : 60 + rows.length * 24}
          label="Each sub-class's distance from its target"
          data={{ shape: "series", categories: rows.map((one) => one.name), series: [{ name: "Deviation", values: rows.map((one) => one.deviationPoints) }] }}
          onPick={(at) => { const one = rows[at]; if (one) drill?.({ by: "subClass", key: one.name, name: one.name }); }} />
      ) : (
        <GroupedDeviations data={data} />
      )}
      {!data.bankFile && (
        <p className="mt-2 text-3xs text-ink-muted italic">
          Percentage points vs the model's target · red under target, blue over · grey: held in groups the model doesn't name (click to list them)
        </p>
      )}
    </Card>
  );
}

/**
 * Each asset class's sub-assets against the model (2 Dec 2026, mockup approved, the user's "ye bhut confusing hai"):
 * grouped under their class, the model's own sub-assets as bars from their target, and everything the model does not
 * name (a country, an ISIN group) on one grey line per class that lists them on a click.
 */
function GroupedDeviations({ data }: { data: ClientIps }) {
  const drill = useDrill();
  const [open, setOpen] = useState<Set<string>>(new Set());
  const classes = data.allocation.filter((one) => one.assetClass).map((cls) => {
    const subs = data.allocation.filter((one) => !one.assetClass && one.parent === cls.key);
    const named = (one: (typeof subs)[number]) => (one.max ?? 0) > 0 || (one.target ?? 0) > 0;
    const model = subs.filter(named).sort((a, b) => (a.deviationPoints ?? 0) - (b.deviationPoints ?? 0));
    const outside = subs.filter((one) => !named(one)).sort((a, b) => (b.deviationPoints ?? 0) - (a.deviationPoints ?? 0));
    const outsidePoints = outside.reduce((sum, one) => sum + (one.deviationPoints ?? 0), 0);
    return { cls, model, outside, outsidePoints };
  }).filter((one) => one.model.length > 0 || one.outside.length > 0);
  const largest = Math.max(0.01, ...classes.flatMap((one) => [...one.model.map((row) => Math.abs(row.deviationPoints ?? 0)), Math.abs(one.outsidePoints)]));
  const bar = (points: number, tone: string) => (
    <span className="relative block h-2.5" aria-hidden="true">
      <span className="absolute -top-1 left-1/2 h-4.5 w-px bg-ink-muted/40" />
      <span className={cn("absolute top-0 h-2.5", points >= 0 ? "left-1/2 rounded-r-sm" : "right-1/2 rounded-l-sm", tone)}
        style={{ width: `${(Math.abs(points) / largest) * 50}%` }} />
    </span>
  );
  const value = (points: number, muted = false) => (
    <span className={cn("text-right tabular-nums", muted ? "text-ink-muted" : toneOf(points))}>{points > 0 ? "+" : ""}{points.toFixed(2)}</span>
  );
  return (
    <div className="space-y-3">
      {classes.map(({ cls, model, outside, outsidePoints }) => {
        const shown = open.has(cls.key);
        return (
          <section key={cls.key}>
            <h4 className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-1 text-xs font-semibold">
              {cls.name}
              <span className="font-normal text-ink-muted">{pct(cls.actual)} held vs {pct(cls.target)} target</span>
            </h4>
            <ul>
              {model.map((one) => (
                <li key={one.key} className="grid min-h-7 grid-cols-[17rem_1fr_4rem] items-center gap-4 py-1 text-xs">
                  <button type="button" className="text-left leading-snug break-words hover:text-primary-700 hover:underline"
                    onClick={() => drill?.({ by: "subClass", key: one.name, name: one.name })}>{one.name}</button>
                  {bar(one.deviationPoints ?? 0, (one.deviationPoints ?? 0) >= 0 ? "bg-primary-600" : "bg-red-600")}
                  {value(one.deviationPoints ?? 0)}
                </li>
              ))}
              {outside.length > 0 && (
                <li className="grid min-h-7 grid-cols-[17rem_1fr_4rem] items-center gap-4 py-1 text-xs">
                  <button type="button" aria-expanded={shown} className="flex items-center gap-1 text-left text-ink-muted hover:text-primary-700"
                    onClick={() => setOpen((was) => { const next = new Set(was); if (next.has(cls.key)) next.delete(cls.key); else next.add(cls.key); return next; })}>
                    <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", !shown && "-rotate-90")} aria-hidden="true" />
                    Not in model · {outside.length} {outside.length === 1 ? "group" : "groups"}
                  </button>
                  {bar(outsidePoints, "bg-slate-300")}
                  {value(outsidePoints, true)}
                </li>
              )}
              {shown && outside.map((one) => (
                <li key={one.key} className="grid min-h-6 grid-cols-[17rem_1fr_4rem] items-center gap-4 py-0.5 pl-5 text-2xs text-ink-muted">
                  <button type="button" className="text-left hover:text-primary-700 hover:underline"
                    onClick={() => drill?.({ by: "subClass", key: one.name, name: one.name })}>{one.name}</button>
                  {bar(one.deviationPoints ?? 0, "bg-slate-200")}
                  {value(one.deviationPoints ?? 0, true)}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function HistoryCard({ data, chart }: { data: ClientIps; chart: CardChart }) {
  const drill = useDrill();
  const series = data.history;
  const option = useMemo(() => {
    const colours = ink();
    const days = [...new Set(series.flatMap((one) => one.points.map((point) => point.on)))].sort();
    const equity = series.find((one) => one.assetClass === "EQUITIES") ?? series[0];
    const band = equity?.band ?? 0;
    const flagged = days.filter((day) => series.some((one) => one.points.some((point) => point.on === day && point.outside)));
    const marked = flagged[flagged.length - 1];
    // Symmetric about the target in round steps — at most three each side, e.g. −10, −5, 0, +5, +10 — wide enough for
    // the furthest class and the band, so no line is pressed flat and no odd extra tick crowds the axis.
    const furthest = Math.max(2, band, ...series.flatMap((one) => one.points.map((point) => Math.abs(point.deviation))));
    const step = [1, 2, 5, 10, 20, 50, 100].find((one) => Math.ceil(furthest / one) <= 3) ?? 100;
    const edge = step * Math.ceil(furthest / step);
    const bandName = band > 0 && equity ? `${equity.name} band ±${band} pp` : null;
    return {
      textStyle: { fontFamily: colours.font },
      // The key is the page's own list under the chart, so it wraps below the month labels at any width.
      grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
      legend: { show: false },
      tooltip: { trigger: "axis", valueFormatter: (value: number) => (value == null ? "—" : `${value.toFixed(2)} pp`) },
      xAxis: { type: "category", boundaryGap: days.length === 1, data: days, axisLabel: { color: colours.muted, formatter: (value: string) => monthLabel(value) },
        axisLine: { lineStyle: { color: colours.line } }, axisTick: { show: false } },
      yAxis: { type: "value", min: -edge, max: edge, interval: step, axisLabel: { color: colours.muted, formatter: (value: number) => `${value > 0 ? "+" : ""}${value}` },
        splitLine: { lineStyle: { color: colours.line } } },
      series: [
        ...series.map((one, at) => {
          const byDay = new Map(one.points.map((point) => [point.on, point.deviation]));
          return { type: "line", name: one.name, data: days.map((day) => byDay.get(day) ?? null), showSymbol: true, symbolSize: 4,
            lineStyle: { color: INK[at % INK.length], width: 2 }, itemStyle: { color: INK[at % INK.length] } };
        }),
        ...(band > 0 && equity ? [
          { type: "line", name: bandName, data: days.map(() => band), showSymbol: false,
            lineStyle: { color: colours.danger, type: "dashed", width: 1 }, itemStyle: { color: colours.danger },
            ...(marked ? { markLine: { symbol: "none", silent: true, lineStyle: { color: colours.danger, type: "solid", width: 1 },
              // Drawn leftwards from the line, so on the last month it is not cut off at the plot's right edge.
              label: { formatter: `${monthLabel(marked)} deviation`, color: colours.danger, fontSize: 10, position: "end", align: "right" },
              data: [{ xAxis: marked }] } } : {}) },
          { type: "line", name: "", data: days.map(() => -band), showSymbol: false,
            lineStyle: { color: colours.danger, type: "dashed", width: 1 }, itemStyle: { color: colours.danger } },
        ] : []),
      ],
    };
  }, [series]);
  const hasPoints = series.some((one) => one.points.length > 0);
  const days = [...new Set(series.flatMap((one) => one.points.map((point) => point.on)))].sort();
  const single = !series.some((one) => one.points.length > 1);
  const equityRow = series.find((one) => one.assetClass === "EQUITIES") ?? series[0];
  const bandLabel = equityRow && (equityRow.band ?? 0) > 0 ? `${equityRow.name} band ±${equityRow.band} pp` : null;
  const openMonth = (day: string | undefined) => { if (day && drill) drill({ by: "figure", key: day, name: `Deviation · ${formatDate(day)}`, figure: monthFigure(data, day) }); };
  return (
    <Card title="Deviation from Target · 12 Months" lead="Percentage points vs strategic target · month-end" picker={!data.bankFile && hasPoints && chart.picker}>
      {data.bankFile ? <FileBlock /> : !hasPoints ? <Empty>Not enough month-end valuations to draw yet.</Empty> : !chart.own ? (
        <KindChart kind={chart.kind!} format={(value) => `${value > 0 ? "+" : ""}${value.toFixed(2)} pp`} height={chart.kind === "heatmap" ? 80 + series.length * 34 : 240}
          label="Each class's distance from target at each month end"
          data={{ shape: "series", categories: days.map((day) => monthLabel(day)), series: series.map((one) => {
            const byDay = new Map(one.points.map((point) => [point.on, point.deviation]));
            return { name: one.name, values: days.map((day) => byDay.get(day) ?? null) };
          }) }}
          onPick={drill ? (at) => openMonth(days[at]) : undefined} />
      ) : (
        <>
          <Chart option={option} height={220} label="Each class's distance from target at each month end"
            onPick={drill ? (_, index) => openMonth(days[index]) : undefined} />
          {single && <p className="mt-1 text-3xs text-ink-muted italic">One reading on file so far: it is marked as a point, and the line starts with the next.</p>}
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
            {series.map((one, at) => (
              <li key={one.name}>
                <button type="button" className="flex items-center gap-1.5 text-left hover:text-primary-700 hover:underline"
                  onClick={() => drill?.({ by: "class", key: one.assetClass, name: one.name })}>
                  <span className="relative inline-block h-2 w-4" aria-hidden="true">
                    <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded-full" style={{ background: INK[at % INK.length] }} />
                    <span className="absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: INK[at % INK.length] }} />
                  </span>
                  {one.name}
                </button>
              </li>
            ))}
            {bandLabel && (
              <li className="flex items-center gap-1.5">
                <span className="inline-block w-4 border-t border-dashed border-red-500" aria-hidden="true" />
                {bandLabel}
              </li>
            )}
          </ul>
        </>
      )}
    </Card>
  );
}

function ObjectiveCard({ data, chart }: { data: ClientIps; chart: CardChart }) {
  const drill = useDrill();
  const o = data.objective;
  const openQuarter = (on: string | undefined) => { if (on) drill?.({ by: "period", key: on.slice(0, 7), name: periodName(on) }); };
  const openObjective = (key: "return" | "objective" | "status") => {
    if (o && drill) drill({ by: "figure", key: `objective.${key}`, name: "Objective Tracking", figure: objectiveFigure(o, key) });
  };
  const option = useMemo(() => {
    const colours = ink();
    const points = o?.rolling ?? [];
    return {
      textStyle: { fontFamily: colours.font },
      grid: { left: 8, right: 12, top: 24, bottom: 8, containLabel: true },
      legend: { top: 0, textStyle: { color: colours.muted, fontSize: 11 } },
      tooltip: { trigger: "axis", valueFormatter: (value: number) => `${value.toFixed(1)}%` },
      xAxis: { type: "category", boundaryGap: false, data: points.map((one) => one.on), axisLabel: { color: colours.muted, formatter: (value: string) => quarterLabel(value) },
        axisLine: { lineStyle: { color: colours.line } }, axisTick: { show: false } },
      yAxis: { type: "value", scale: true, axisLabel: { color: colours.muted, formatter: "{value}%" }, splitLine: { lineStyle: { color: colours.line } } },
      series: [
        { type: "line", name: `Rolling ${o?.rollingWindow ?? "5Y"} annualised return`, data: points.map((one) => one.annualised), showSymbol: false,
          lineStyle: { color: colours.text, width: 1.5 }, itemStyle: { color: colours.text } },
        ...(o?.objectivePercent == null ? [] : [{ type: "line", name: `${o.objective ?? "Policy"} objective`, data: points.map(() => o.objectivePercent),
          showSymbol: false, lineStyle: { color: colours.danger, type: "dashed", width: 1.5 }, itemStyle: { color: colours.danger } }]),
      ],
    };
  }, [o]);
  return (
    <Card title="Objective Tracking" picker={!data.bankFile && !!o && o.rolling.length >= 2 && chart.picker}>
      {data.bankFile ? <FileBlock /> : !o ? <Empty>No objective is recorded.</Empty> : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-4">
            <div {...tileProps(drill ? () => openObjective("return") : undefined, "Open the annualised return")}>
              <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">
                {o.rollingWindow == null || o.rollingWindow === "5Y" ? "5Y" : "Since inception"} ann. return
              </p>
              <p className="text-2xl font-bold tabular-nums">{o.windowAnnualised == null ? "—" : `${o.windowAnnualised}%`}</p>
              {o.rollingWindow && o.rollingWindow !== "5Y" && o.firstClose && <p className="text-xs text-ink-muted">since {formatDate(o.firstClose)}</p>}
            </div>
            <div {...tileProps(drill ? () => openObjective("objective") : undefined, "Open the objective")}>
              <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Objective{o.objective && ` ${o.objective}`}</p>
              <p className="text-2xl font-bold tabular-nums">{o.objectivePercent == null ? "—" : `${o.objectivePercent}%`}</p>
            </div>
          </div>
          <div {...tileProps(drill ? () => openObjective("status") : undefined, "Open the objective's status")}>
            <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Status</p>
            {o.windowAnnualised == null || o.margin == null ? (
              <p className="mt-1 text-sm">
                <Pill tone="bg-slate-100 text-ink-soft">Not enough history</Pill>
                <span className="ml-2 text-xs text-ink-muted">{o.firstClose ? `Measured since ${formatDate(o.firstClose)}; twelve months are needed.` : "No valuation history yet."}</span>
              </p>
            ) : (
              <Pill tone={(o.margin ?? 0) >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}>
                {(o.margin ?? 0) >= 0 ? "On track" : "Behind"} · {(o.margin ?? 0) > 0 ? "+" : ""}{o.margin} pp
              </Pill>
            )}
          </div>
          {o.rolling.length < 2 ? (
            <Empty>{o.rollingWindow == null ? "Not measured: fewer than twelve monthly returns on file." : "Not enough quarter ends to draw yet."}</Empty>
          ) : chart.own ? (
            <Chart option={option} height={180} label="Rolling annualised return at each quarter end, against the policy's objective"
              onPick={drill ? (_, index) => openQuarter(o.rolling[index]?.on) : undefined} />
          ) : chart.kind === "gauge" ? (
            <KindChart kind="gauge" format={(value) => `${value.toFixed(1)}%`} height={200} label="The annualised return against the policy's objective"
              data={{ shape: "gauge", name: "Annualised return", value: o.windowAnnualised ?? o.rolling[o.rolling.length - 1]!.annualised,
                max: Math.max(1, (o.objectivePercent ?? 0) * 2, Math.abs(o.windowAnnualised ?? 0) * 1.2), target: o.objectivePercent }} />
          ) : (
            <KindChart kind={chart.kind!} format={(value) => `${value.toFixed(1)}%`} height={180} label="Rolling annualised return at each quarter end, against the policy's objective"
              data={{ shape: "series", categories: o.rolling.map((one) => quarterLabel(one.on)), series: [
                { name: `Rolling ${o.rollingWindow ?? "5Y"} annualised`, values: o.rolling.map((one) => one.annualised) },
                ...(o.objectivePercent == null ? [] : [{ name: "Objective", values: o.rolling.map(() => o.objectivePercent), colour: ink().danger }]),
              ] }}
              onPick={drill ? (index) => openQuarter(o.rolling[index]?.on) : undefined} />
          )}
        </div>
      )}
    </Card>
  );
}

function ChecksCard({ data }: { data: ClientIps }) {
  const drill = useDrill();
  const [only, setOnly] = useState<"all" | "exceptions">("all");
  const shown = data.checks.filter((one) => only === "all" || ["NEAR_LIMIT", "WARNING", "DEVIATION"].includes(one.status));
  return (
    <Card title="Constraint Checks" lead={`${shown.length} of ${data.checks.length} rules shown`}
      action={<>{data.bankFile && data.checks.length > 0 && <StaffEntered />}<Toggle label="Rules shown" value={only} onChange={setOnly} options={[["all", "All"], ["exceptions", "Exceptions"]]} /></>}>
      {data.bankFile && data.checks.length === 0 ? <FileBlock /> : shown.length === 0 ? <Empty>{data.checks.length === 0 ? "No constraint is recorded in the policy." : "Every rule is compliant."}</Empty> : (
        <div className="-mx-5 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-y border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
                <th scope="col" className="py-2 pr-3 pl-5">Rule</th>
                <th scope="col" className="px-2 py-2">Limit</th>
                <th scope="col" className="px-2 py-2 text-right">Current</th>
                <th scope="col" className="px-2 py-2">Utilisation</th>
                <th scope="col" className="px-2 py-2">Status</th>
                <th scope="col" className="py-2 pr-5 pl-2">Checked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((one) => (
                <tr key={one.key} className="align-top">
                  <th scope="row" className="py-2 pr-3 pl-5 text-left font-normal">
                    <button type="button" className="text-left hover:text-primary-700 hover:underline"
                      onClick={() => drill?.({ by: "rule", key: one.key, name: one.label })}>{one.label}</button>
                    {one.note && <span className="block text-3xs text-ink-muted">{one.note}</span>}
                  </th>
                  <td className="px-2 py-2 whitespace-nowrap">{one.limit}</td>
                  <td className="px-2 py-2 text-right font-semibold whitespace-nowrap tabular-nums">
                    {one.currentText ?? (one.current == null ? "—" : one.key === "EXCLUSIONS" ? `${one.current} holdings` : `${one.current}%`)}
                  </td>
                  <td className="px-2 py-2">
                    {one.usedPercent == null ? <span className="text-xs text-ink-muted">—</span> : (
                      <span className="flex items-center gap-2">
                        <span className="block h-1.5 w-20 rounded-full bg-slate-100" aria-hidden="true">
                          <span className="block h-full rounded-full" style={{ width: `${Math.min(100, one.usedPercent)}%`, background: STATUS[one.status]?.[2] }} />
                        </span>
                        <span className="text-xs tabular-nums">{one.usedPercent}%</span>
                      </span>
                    )}
                  </td>
                  <td className="px-2 py-2"><Pill tone={STATUS[one.status]?.[1] ?? ""}>{STATUS[one.status]?.[0] ?? one.status}</Pill></td>
                  <td className="py-2 pr-5 pl-2 text-xs whitespace-nowrap text-ink-muted">
                    {one.measuredOn ? formatDate(one.measuredOn) : formatDateTime(data.checkedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function LogCard({ data }: { data: ClientIps }) {
  const drill = useDrill();
  const tone = (status: string) => (status === "OPEN" ? "bg-red-50 text-red-700" : status === "WAIVED" ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700");
  return (
    <Card title="Deviation & Exception Log" lead="Last 12 months · audit trail">
      {data.bankFile ? <FileBlock /> : data.log.length === 0 ? <Empty>Nothing recorded in the last twelve months.</Empty> : (
        <div className="-mx-5 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-y border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
                <th scope="col" className="py-2 pr-3 pl-5">Date</th>
                <th scope="col" className="px-2 py-2">Rule</th>
                <th scope="col" className="px-2 py-2">Observed</th>
                <th scope="col" className="px-2 py-2">Status</th>
                <th scope="col" className="px-2 py-2">Resolution</th>
                <th scope="col" className="py-2 pr-5 pl-2">Approved by</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.log.map((one, at) => (
                <tr key={`${one.on}-${at}`} className="align-top">
                  <td className="py-2 pr-3 pl-5 whitespace-nowrap text-ink-muted">{formatDate(one.on)}</td>
                  <td className="px-2 py-2">
                    <button type="button" className="text-left hover:text-primary-700 hover:underline"
                      onClick={() => drill?.({ by: "rule", key: one.rule, name: one.rule })}>{one.rule}</button>
                  </td>
                  <td className="px-2 py-2">{one.observed}</td>
                  <td className="px-2 py-2"><Pill tone={tone(one.status)}>{titleCase(one.status)}</Pill></td>
                  <td className="px-2 py-2 text-ink-soft">{one.resolution ?? "—"}</td>
                  <td className="py-2 pr-5 pl-2 text-ink-soft">{one.approvedBy ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------------------------------------------------ */

/** His bank's lines, by the bank's own class within each currency, with the value as sent and nothing else. */
function FileAllocation({ data, toggle }: { data: ClientIps; toggle?: ReactNode }) {
  const drill = useDrill();
  return (
    <Card title="Strategic Asset Allocation · Target vs Actual" lead="His lines by the bank's own class within each currency, as the bank's files state them"
      action={toggle}>
      {data.fileLines.length === 0 ? <FileBlock /> : (
        <div className="-mx-5 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-y border-line text-left text-2xs font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase">
                <th scope="col" className="py-2 pr-3 pl-5">Asset class / sub-class</th>
                <th scope="col" className="px-2 py-2 text-right">Min</th>
                <th scope="col" className="px-2 py-2 text-right">Target</th>
                <th scope="col" className="px-2 py-2 text-right">Max</th>
                <th scope="col" className="px-2 py-2 text-right">Actual</th>
                <th scope="col" className="px-2 py-2 text-right">Value</th>
                <th scope="col" className="px-2 py-2 text-right">Deviation</th>
                <th scope="col" className="px-2 py-2">Position in band</th>
                <th scope="col" className="py-2 pr-5 pl-2">Status</th>
              </tr>
            </thead>
            {data.fileLines.map((group) => (
              <tbody key={`${group.currency}-${group.assetClass}`} className="divide-y divide-line">
                <tr className="bg-slate-50 font-semibold">
                  <th scope="row" className="py-2 pr-3 pl-5 text-left">
                    <button type="button" className="text-left hover:text-primary-700 hover:underline"
                      onClick={() => drill?.({ by: "class", key: group.assetClass, name: group.assetClass })}>{group.assetClass} · {group.currency}</button>
                  </th>
                  <td colSpan={4} className="px-2 py-2 text-right"><NotInFile /></td>
                  <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">{exact(group.total, group.currency)}</td>
                  <td colSpan={3} className="py-2 pr-5 pl-2"><NotInFile /></td>
                </tr>
                {group.lines.map((one, at) => (
                  <tr key={`${one.name}-${at}`}>
                    <th scope="row" className="py-2 pr-3 pl-9 text-left font-normal">{one.name}</th>
                    <td className="px-2 py-2 text-right"><NotInFile /></td>
                    <td className="px-2 py-2 text-right"><NotInFile /></td>
                    <td className="px-2 py-2 text-right"><NotInFile /></td>
                    <td className="px-2 py-2 text-right"><NotInFile /></td>
                    <td className="px-2 py-2 text-right whitespace-nowrap tabular-nums">{exact(one.value, group.currency)}</td>
                    <td className="px-2 py-2 text-right"><NotInFile /></td>
                    <td className="px-2 py-2"><NotInFile /></td>
                    <td className="py-2 pr-5 pl-2"><NotInFile /></td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      )}
    </Card>
  );
}

/**
 * Says a bank-file client's card is the firm's own record (the policy staff put on file and the measures recorded
 * against it), so nobody reads it as something the bank sent.
 */
function StaffEntered() {
  return (
    <span className="inline-block w-fit rounded-sm border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-3xs font-semibold whitespace-nowrap text-amber-800">
      Entered by staff · not from the bank file
    </span>
  );
}

/** A card his bank's files hold nothing for: it stays in its place and says so. */
function FileBlock() {
  return <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center"><NotInFile /></p>;
}

/** A tile that opens its figure in the breakdown panel: clicked, or Enter on it. */
function tileProps(onOpen: (() => void) | undefined, title: string) {
  if (!onOpen) return {};
  return { role: "button", tabIndex: 0, title, onClick: onOpen, className: "cursor-pointer rounded-lg hover:bg-slate-50",
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => { if (event.key === "Enter") onOpen(); } };
}

/**
 * The rules the scorecard counts in one status, as the server counted them: every constraint check in it, and each
 * asset class whose band status the server set (near edge counts as near limit; any other measured band as compliant).
 */
function statusTarget(data: ClientIps, key: string) {
  const s = data.scorecard;
  const count = key === "COMPLIANT" ? s.compliant : key === "NEAR_LIMIT" ? s.nearLimit : key === "WARNING" ? s.warning : s.deviation;
  const bandStatus = (status: string) => (status === "NOT_SET" || status === "NOTHING_HELD" ? null : status === "DEVIATION" ? "DEVIATION" : status === "NEAR_EDGE" ? "NEAR_LIMIT"
    : data.bankFile ? (status === "WITHIN" ? "COMPLIANT" : null) : "COMPLIANT");
  const checks = data.checks.filter((one) => one.status === key);
  const bands = data.allocation.filter((one) => one.assetClass && bandStatus(one.status) === key);
  const figure: FigureDetail = {
    label: "Compliance",
    value: `${count} of ${s.rules} rules`,
    note: `The rules ${STATUS[key]![0].toLowerCase()} at the last check, ${formatDateTime(data.checkedAt)} IST: the policy's constraint checks and each asset class's band, as the server measured them.`,
    facts: [
      { label: "Rules monitored", value: String(s.rules) },
      { label: STATUS[key]![0], value: String(count) },
      { label: "Constraint checks", value: String(checks.length) },
      { label: "Asset-class bands", value: String(bands.length) },
      ...(s.notMeasured > 0 ? [{ label: "Not measured", value: String(s.notMeasured) }] : []),
    ],
    table: checks.length + bands.length === 0 ? undefined : {
      title: `Rules ${STATUS[key]![0].toLowerCase()}`,
      columns: ["Rule", "Limit", "Current", "Utilisation"],
      rows: [
        ...checks.map((one) => [one.label, one.limit,
          one.currentText ?? (one.current == null ? null : one.key === "EXCLUSIONS" ? `${one.current} holdings` : `${one.current}%`),
          one.usedPercent == null ? null : `${one.usedPercent}%`]),
        ...bands.map((one) => [`${one.name} band`, one.min == null || one.max == null ? null : `${pct(one.min)} – ${pct(one.max)}`, pct(one.actual),
          one.deviationPoints == null ? null : `${one.deviationPoints > 0 ? "+" : ""}${one.deviationPoints.toFixed(2)} pp`]),
      ],
    },
  };
  return { by: "figure" as const, key: `status.${key}`, name: STATUS[key]![0], figure };
}

/** What is held outright: outside the policy, so off every band. */
function ownedFigure(data: ClientIps, total: number): FigureDetail {
  const owned = data.ownedOutright ?? 0;
  return {
    label: "Outside the policy",
    value: compact(owned, data.currency),
    note: "Held outright and outside the policy's scope: excluded from the investable portfolio and from every band and limit the IPS measures.",
    facts: [
      { label: "Share of total", value: pct((owned * 100) / (total || 1)) },
      ...(data.investable != null ? [{ label: "Investable", value: compact(data.investable, data.currency) }] : []),
      { label: "Total incl. owned outright", value: compact(total, data.currency) },
    ],
    link: { to: "collectibles", label: "Open Collectibles" },
  };
}

/** Every class's distance from its target at one month end, as the twelve-month history holds it. */
function monthFigure(data: ClientIps, day: string): FigureDetail {
  const rows = data.history.flatMap((one) => {
    const point = one.points.find((each) => each.on === day);
    return point ? [{ name: one.name, band: one.band, point }] : [];
  });
  const outside = rows.filter((one) => one.point.outside).length;
  return {
    label: "Deviation from target",
    value: `${outside} of ${rows.length} outside band`,
    note: `Each asset class's weight against its strategic target at the month end of ${formatDate(day)}, in percentage points.`,
    chart: rows.length === 0 ? undefined : { title: "Deviation by class, pp", kind: "horizontal-bar", format: "number",
      data: { shape: "series", categories: rows.map((one) => one.name), series: [{ name: "Deviation (pp)", values: rows.map((one) => one.point.deviation) }] } },
    table: rows.length === 0 ? undefined : {
      columns: ["Asset class", "Deviation", "Band", "Outside band"],
      rows: rows.map((one) => [one.name, `${one.point.deviation > 0 ? "+" : ""}${one.point.deviation.toFixed(2)} pp`, one.band > 0 ? `±${one.band} pp` : null, one.point.outside ? "Yes" : "No"]),
    },
  };
}

/** The return objective: what was achieved against the policy's target, with the rolling series behind it. */
function objectiveFigure(o: NonNullable<ClientIps["objective"]>, key: "return" | "objective" | "status"): FigureDetail {
  const window = o.rollingWindow == null || o.rollingWindow === "5Y" ? "5Y" : "Since inception";
  const value = key === "objective" ? (o.objectivePercent == null ? undefined : `${o.objectivePercent}%`)
    : key === "status" ? (o.margin == null ? "Not enough history" : `${o.margin >= 0 ? "On track" : "Behind"} · ${o.margin > 0 ? "+" : ""}${o.margin} pp`)
    : (o.windowAnnualised == null ? undefined : `${o.windowAnnualised}%`);
  return {
    label: key === "objective" ? `Objective${o.objective ? ` ${o.objective}` : ""}` : key === "status" ? "Objective status" : `${window} annualised return`,
    value,
    note: `The ${window === "5Y" ? "five-year" : "since-inception"} annualised return against the policy's return objective; the margin is the one less the other, in percentage points.`,
    facts: [
      { label: `${window} ann. return`, value: o.windowAnnualised == null ? "—" : `${o.windowAnnualised}%` },
      { label: "Objective", value: o.objectivePercent == null ? "—" : `${o.objectivePercent}%` },
      { label: "Margin", value: o.margin == null ? "—" : `${o.margin > 0 ? "+" : ""}${o.margin} pp` },
      ...(o.firstClose ? [{ label: "Measured since", value: formatDate(o.firstClose) }] : []),
    ],
    chart: o.rolling.length < 2 ? undefined : { title: `Rolling ${o.rollingWindow ?? "5Y"} annualised return by quarter`, kind: "line", format: "percent",
      data: { shape: "series", categories: o.rolling.map((one) => quarterLabel(one.on)), series: [
        { name: `Rolling ${o.rollingWindow ?? "5Y"} annualised`, values: o.rolling.map((one) => one.annualised) },
        ...(o.objectivePercent == null ? [] : [{ name: "Objective", values: o.rolling.map(() => o.objectivePercent) }]),
      ] } },
  };
}

/** The design's gauge captions: the share of a budget or a ceiling, and the status once it is near the limit. */
function gaugeCaption(check: IpsCheck) {
  if (check.usedPercent == null) return check.note ?? "Not measured";
  if (check.status !== "COMPLIANT") return STATUS[check.status]?.[0] ?? check.status;
  return `${check.usedPercent}% of ${check.key === "EX_ANTE_VOLATILITY" ? "budget" : "ceiling"}`;
}

function exact(amount: number, currency: string) {
  return `${currency} ${amount.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 })}`;
}

function symbolOf(currency: string) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).formatToParts(0).find((part) => part.type === "currency")?.value ?? currency;
  } catch {
    return currency;
  }
}

function quarterLabel(day: string) {
  const date = new Date(day);
  return `Q${Math.floor(date.getMonth() / 3) + 1} ${String(date.getFullYear()).slice(2)}`;
}

/** What IPS Monitoring offers for a card of the reader's own: its compliance, budgets, allocation and objective. */
function ipsFigures(data: ClientIps): Figures {
  const pc = (value: number) => `${value.toFixed(1)}%`;
  const s = data.scorecard;
  const o = data.objective;
  const days = [...new Set(data.history.flatMap((one) => one.points.map((point) => point.on)))].sort();
  return {
    "compliance.passing": singleFigure("Rules passing", "Compliance", s.rules ? s.compliant + s.nearLimit : null, (value) => String(Math.round(value)),
      { gauge: true, max: s.rules, target: s.rules }),
    "compliance.status": sharesFigure("Rules by status", "Compliance", [
      { name: "Compliant", value: s.compliant }, { name: "Near limit", value: s.nearLimit }, { name: "Warning", value: s.warning }, { name: "Deviation", value: s.deviation },
    ].filter((one) => one.value > 0), (value) => String(Math.round(value)), ["donut", "horizontal-bar", "bar", "table"]),
    ...Object.fromEntries(data.gauges.map((check) => [`budget.${check.key.toLowerCase()}`,
      singleFigure(`${check.label}, % of the limit used`, "Budgets", check.usedPercent, (value) => `${value.toFixed(0)}%`, { gauge: true, max: 120, target: 100 })])),
    "allocation.bands": seriesFigure("Strategic allocation, actual against target", "Allocation", data.allocation.filter((one) => one.assetClass).map((one) => one.name), [
      { name: "Actual", values: data.allocation.filter((one) => one.assetClass).map((one) => one.actual) },
      { name: "Target", values: data.allocation.filter((one) => one.assetClass).map((one) => one.target) },
    ], pc, ["grouped-bar", "horizontal-bar", "radar", "table"]),
    "allocation.subclasses": seriesFigure("Sub-class deviations from target", "Allocation", data.subDeviations.map((one) => one.name),
      [{ name: "Deviation", values: data.subDeviations.map((one) => one.deviationPoints) }], (value) => `${value > 0 ? "+" : ""}${value.toFixed(2)} pp`,
      ["horizontal-bar", "bar", "table"]),
    "allocation.history": seriesFigure("Deviation from target by month", "Allocation", days.map((day) => monthLabel(day)), data.history.map((one) => {
      const byDay = new Map(one.points.map((point) => [point.on, point.deviation]));
      return { name: one.name, values: days.map((day) => byDay.get(day) ?? null) };
    }), (value) => `${value > 0 ? "+" : ""}${value.toFixed(2)} pp`, ["line", "heatmap", "bar", "table"]),
    "objective.return": singleFigure("Annualised return against the objective", "Objective", o?.windowAnnualised, pc,
      { gauge: true, max: Math.max(1, (o?.objectivePercent ?? 0) * 2, Math.abs(o?.windowAnnualised ?? 0) * 1.2), target: o?.objectivePercent,
        policy: o?.objectivePercent != null ? { value: o.objectivePercent, label: "return objective" } : null }),
    "objective.rolling": seriesFigure("Rolling annualised return by quarter", "Objective", (o?.rolling ?? []).map((one) => quarterLabel(one.on)),
      [{ name: "Annualised", values: (o?.rolling ?? []).map((one) => one.annualised) }], pc, ["line", "area", "table"]),
  };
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

function Pill({ tone, children }: { tone: string; children: ReactNode }) {
  return <span className={cn("inline-block rounded-md px-2 py-0.5 text-2xs font-semibold whitespace-nowrap", tone)}>{children}</span>;
}

function NotInFile() {
  return (
    <span className="inline-block w-fit rounded-sm border border-dashed border-line px-1 text-3xs font-medium whitespace-nowrap text-ink-muted">
      not in bank file
    </span>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-ink-muted">{children}</p>;
}

function pct(value: number | null | undefined) {
  return value == null ? "—" : `${value.toFixed(1)}%`;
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

function toneOf(value: number) {
  return value > 0 ? "text-emerald-700" : value < 0 ? "text-red-700" : undefined;
}

function titleCase(text: string) {
  return text.toLowerCase().replace(/_/g, " ").replace(/^\w/, (first) => first.toUpperCase());
}

function monthLabel(day: string) {
  const date = new Date(day);
  return date.getMonth() === 0 ? `Jan ${String(date.getFullYear()).slice(2)}` : date.toLocaleString("en-GB", { month: "short" });
}
