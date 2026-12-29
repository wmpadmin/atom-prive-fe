import type { ClientIps, IpsAllocationRow } from "@atomprive/api-client/backoffice";
import { cn } from "@atomprive/ui";
import { useState, type ReactNode } from "react";
import { FileViewToggle, type FileView } from "../../components/converted-usd";
import { KindChart, type CardChart } from "../layout/chart-kinds";
import { useDrill } from "./drill-panel";
import type { FigureDetail } from "./figure-panel";
import { compact, pct, signedCompact, STATUS, toneOf } from "./ips-format";
import { Card, Empty, FileBlock, NotInFile, Toggle } from "./ips-parts";

/** Each asset class and sub-class against its band, as IPS Monitoring reads it: every figure and status is the server's. */
export function AllocationCard({ data, chart }: { data: ClientIps; chart: CardChart }) {
  const drill = useDrill();
  const [expanded, setExpanded] = useState(true);
  const [basis, setBasis] = useState<"investable" | "total">("investable");
  // A bank-file client's lines either in dollars against his model's bands, or as the bank's files state them: the
  // same rows and columns both ways, each house class with the bank's lines in it, so switching moves only figures.
  const [fileView, setFileView] = useState<FileView>("converted");
  const toggle = data.bankFile && <FileViewToggle value={fileView} onChange={setFileView} />;
  const allRows: ShownRow[] = data.bankFile && data.converted ? fileRows(data, fileView) : data.allocation;
  const rows = allRows.filter((one) => expanded || one.assetClass);
  const total = (data.investable ?? 0) + (data.ownedOutright ?? 0);
  if (data.bankFile && !data.converted) return <FileAllocation data={data} toggle={toggle} />;
  return (
    <Card title="Strategic Asset Allocation · Target vs Actual"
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

/** His bank's lines, by the bank's own class within each currency, with the value as sent and nothing else. */
function FileAllocation({ data, toggle }: { data: ClientIps; toggle?: ReactNode }) {
  const drill = useDrill();
  return (
    <Card title="Strategic Asset Allocation · Target vs Actual"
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
