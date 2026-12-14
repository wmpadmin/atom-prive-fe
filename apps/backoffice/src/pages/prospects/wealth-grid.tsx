import {
  addWealthPeriod,
  changeWealthPeriod,
  removeWealthPeriod,
  saveWealthProfile,
  type HolderWealth,
  type WealthPeriod,
  type WealthTotals,
  type WealthView,
} from "@atomprive/api-client/backoffice";
import { cn } from "@atomprive/ui";
import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toFormErrors } from "../../lib/api-errors";
import { countries, countryName } from "../../lib/countries";
import { tablesOf, type TypedPeriod, type WealthTable, type WorkedOutPeriod } from "./wealth-work-out-api";

const usd = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });

type Key = "fromYear" | "toYear" | "employmentDetails" | "country" | "turnover" | "salary" | "expensePercent" | "equity"
  | "realEstate";
type Row = {
  id: string | null; key: string; values: Record<Key, string>; errors: Record<string, string>; saving: boolean;
  /** What the server last had for the row (sent, or read): a cell typed into since is kept when its copy comes back. */
  sent: Record<Key, string> | null;
  /** Taken off on screen, gone from the server on Save (13 Dec 2026). */
  removed?: boolean;
  /** Copied from another holder and not saved yet (14 Dec 2026): who from, and the figures as copied. */
  copied?: { holderId: string; name: string; values: Record<Key, string> };
};

/** Whose table a saved row was copied from, and whether it was changed since (14 Dec 2026); read by hand until the API client is next generated. */
function copiedOf(period: WealthPeriod) {
  const marked = period as WealthPeriod & { copiedFrom?: string | null; copiedChanged?: boolean };
  return marked.copiedFrom ? { from: marked.copiedFrom, changed: Boolean(marked.copiedChanged) } : undefined;
}

const MONEY: Key[] = ["turnover", "salary", "equity", "realEstate"];
const PERCENT: Key[] = ["expensePercent"];

function money(value: number) {
  return value === 0 ? "" : usd.format(value);
}

function rowOf(period: WealthPeriod): Row {
  const pct = (value: number) => (value === 0 ? "" : String(value));
  const values = {
    fromYear: String(period.fromYear), toYear: String(period.toYear), employmentDetails: period.employmentDetails ?? "",
    country: period.country ?? "", turnover: money(period.turnover), salary: money(period.salary),
    expensePercent: pct(period.expensePercent),
    equity: money(period.equity), realEstate: money(period.realEstate),
  };
  return { id: period.id, key: period.id, errors: {}, saving: false, values, sent: values };
}

let fresh = 0;
const blank = (): Row => ({
  id: null, key: `new-${++fresh}`, errors: {}, saving: false, sent: null,
  values: { fromYear: "", toYear: "", employmentDetails: "", country: "", turnover: "", salary: "", expensePercent: "",
    equity: "", realEstate: "" },
});

/**
 * The firm's wealth template as a sheet (23 Nov 2026): the same columns as the Excel, typed straight into. Yellow cells
 * are the ones to fill; years, income, earnings, expenses and savings are worked out on the server with the corrected
 * formulas. What is typed is kept on screen until Save (13 Dec 2026, the user: "Wealth waits for Save too"; until then a
 * row saved when its cell was left), a new row once it has its years and an income; problems show on the row.
 */
/**
 * Hands the Save button one way to save what is on screen (it says whether everything saved), and the Save or discard
 * question whether anything is unsaved and how to put it back (13 Dec 2026).
 */
export type SaveEntry = { save: () => Promise<boolean>; dirty: () => boolean; discard: () => void };
export type SaveRegister = (entry: SaveEntry) => () => void;

/** A row on screen as typed, for the holder's tables to be worked out together. */
export type TypedRow = { key: string; typed: TypedPeriod };
/** What the server worked out for a table's typed rows: each row by its key, and the table's totals. */
export type LiveTable = { byKey: Map<string, WorkedOutPeriod | undefined>; totals: WealthTotals };

export function WealthGrid({ prospectId, holder, table, editable, onSaved, register, latestFirst, onTyped, live: given, seed, copiedFrom }: {
  prospectId: string;
  holder: HolderWealth;
  /** One of the holder's tables (14 Dec 2026): its rows are typed and saved in it, with its own Total. */
  table: WealthTable;
  editable: boolean;
  onSaved: (next: WealthView) => void;
  register?: SaveRegister;
  /** Latest years on top, for Compliance's reading (13 Dec 2026); the server sends the oldest first. */
  latestFirst?: boolean;
  /** The rows as typed while they differ from what is saved, null once they don't, to be worked out with the others. */
  onTyped?: (rows: TypedRow[] | null) => void;
  /** Those rows worked out on the server; shown while they differ from what is saved. */
  live?: LiveTable | null;
  /**
   * Copied from another holder (14 Dec 2026, "Yes, editable copy"): their rows in place of this table's, as new rows
   * to change and save; this table's own rows are taken off on Save.
   */
  seed?: WealthPeriod[];
  /** The holder the seed was copied from: each of its rows is saved marked with them (14 Dec 2026). */
  copiedFrom?: { holderId: string; name: string };
}) {
  const [rows, setRows] = useState<Row[]>(() => (seed
    ? [...table.periods.map((period) => ({ ...rowOf(period), removed: true })),
      ...seed.map((period): Row => {
        const row = rowOf(period);
        return { ...row, id: null, key: `new-${++fresh}`, sent: null,
          copied: copiedFrom && { ...copiedFrom, values: row.values } };
      })]
    : table.periods.map(rowOf)));
  // What the server holds comes back after every save. Each row keeps its place (a new row stays where it was typed,
  // in year order once the page is opened again: the user's choice, 25 Nov 2026), and a cell typed into while a save
  // was on its way stays as typed rather than being put back to what the server had.
  useEffect(() => {
    setRows((was) => {
      const fromServer = new Map(table.periods.map((period) => [period.id, period]));
      const kept = was.flatMap((one): Row[] => {
        if (one.id === null) return [one];
        const period = fromServer.get(one.id);
        if (!period) return [];
        fromServer.delete(one.id);
        const server = rowOf(period).values;
        const values = { ...server };
        for (const field of Object.keys(values) as Key[]) {
          if (one.sent && one.values[field] !== one.sent[field]) values[field] = one.values[field];
        }
        return [{ ...one, values, sent: server }];
      });
      return [...kept, ...[...fromServer.values()].map(rowOf)];
    });
  }, [table.periods]);
  const periodOf = (row: Row) => table.periods.find((one) => one.id === row.id);
  // What the server last sent, for saves that finish after the screen has moved on.
  const latest = useRef(table);
  useEffect(() => {
    latest.current = table;
  }, [table]);
  const change = (key: string, field: Key, value: string) =>
    setRows((was) => was.map((one) => (one.key === key ? { ...one, values: { ...one.values, [field]: value } } : one)));

  // Save (23 Nov 2026): every row on screen, a half-typed new one told what it still needs.
  const current = useRef(rows);
  current.current = rows;
  const saveAll = useRef<() => Promise<boolean>>(async () => true);
  saveAll.current = async () => {
    let ok = true;
    for (const row of current.current) ok = (await (row.removed ? drop(row) : commit(row, true))) && ok;
    return ok;
  };
  // Unsaved: a row taken off, a new row with anything typed, or a row that differs from what the server has.
  const unsaved = () => current.current.some((row) => {
    if (row.removed) return true;
    const id = row.id ?? created.current.get(row.key) ?? null;
    const saved = id === null ? undefined : latest.current.periods.find((one) => one.id === id);
    if (!saved) return Object.values(row.values).some((one) => one.trim() !== "");
    return JSON.stringify(rowOf(saved).values) !== JSON.stringify(row.values);
  });
  const discard = () => {
    created.current.clear();
    setRows(latest.current.periods.map(rowOf));
  };
  useEffect(() => register?.({ save: () => saveAll.current(), dirty: () => unsaved(), discard: () => discard() }), [register]);

  // The formulas fill in as the rows are typed, before Save (14 Dec 2026, the user: "the formulas should come auto even
  // if i dont click n save"): the server works out what is on screen, saving nothing, with the saved table's formula.
  // Since the holder may have several tables, the rows go up to be worked out with the other tables' (the cards are
  // all of them), and come back here. Shown only while something on screen differs from what is saved.
  const differs = rows.some((row) => {
    if (row.removed) return true;
    const saved = row.id === null ? undefined : table.periods.find((one) => one.id === row.id);
    if (!saved) return Object.values(row.values).some((one) => one.trim() !== "");
    return JSON.stringify(rowOf(saved).values) !== JSON.stringify(row.values);
  });
  const live = editable && differs ? given ?? null : null;
  useEffect(() => {
    onTyped?.(editable && differs
      ? rows.filter((row) => !row.removed).map((row) => ({ key: row.key, typed: typedOf(row.values) })) : null);
  }, [rows, editable, differs]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onTyped?.(null), []); // eslint-disable-line react-hooks/exhaustive-deps
  const t = live?.totals ?? table.totals;

  // A row's saves go one after another (25 Nov 2026). Each cell left used to send its own save at once, so a new row
  // was added again for every cell left before the first add came back: five cells, five copies of the row. Now a
  // new row is added once, and what is typed in it after that changes the row it became.
  const queue = useRef(new Map<string, Promise<boolean>>());
  const created = useRef(new Map<string, string>());
  function commit(row: Row, asked = false): Promise<boolean> {
    const next = (queue.current.get(row.key) ?? Promise.resolve(true)).catch(() => false).then(() => send(row, asked));
    queue.current.set(row.key, next);
    return next;
  }

  async function send(row: Row, asked: boolean): Promise<boolean> {
    const id = row.id ?? created.current.get(row.key) ?? null;
    const v = row.values;
    const num = (field: Key) => (v[field].trim() === "" ? null : Number(v[field].replace(/[,%\s]/g, "")));
    if (id === null && (!v.fromYear.trim() || !v.toYear.trim() || (!v.salary.trim() && !v.turnover.trim()))) {
      const typed = Object.values(v).some((one) => one.trim() !== "");
      if (asked && typed) {
        setRows((was) => was.map((one) => (one.key === row.key
          ? { ...one, errors: { form: "Enter From, To and a salary or turnover to save this row." } } : one)));
        return false;
      }
      return true;
    }
    const saved = id === null ? undefined : latest.current.periods.find((one) => one.id === id);
    if (saved && JSON.stringify(rowOf(saved).values) === JSON.stringify(v)) return true;
    const body = {
      holderId: holder.holderId, fromYear: num("fromYear"), toYear: num("toYear"),
      employmentDetails: v.employmentDetails.trim() || null, country: v.country || null,
      salary: num("salary"), turnover: num("turnover"), expensePercent: num("expensePercent"), equity: num("equity"),
      realEstate: num("realEstate"), tableNo: table.number,
      // A copied row says whose it was, and whether it was changed before Save (14 Dec 2026).
      ...(id === null && row.copied
        ? { copiedFrom: row.copied.holderId, copiedChanged: JSON.stringify(v) !== JSON.stringify(row.copied.values) } : {}),
    };
    setRows((was) => was.map((one) => (one.key === row.key ? { ...one, saving: true } : one)));
    try {
      let next: WealthView;
      if (id !== null) {
        next = await changeWealthPeriod(prospectId, id, body);
      } else {
        const known = new Set(latest.current.periods.map((one) => one.id));
        const claimed = new Set(created.current.values());
        next = await addWealthPeriod(prospectId, body);
        const theirs = next.holders.find((one) => one.holderId === holder.holderId);
        const mine = (theirs && tablesOf(theirs).find((one) => one.number === table.number))?.periods.find((one) =>
          !known.has(one.id) && !claimed.has(one.id) && one.fromYear === body.fromYear && one.toYear === body.toYear);
        if (mine) created.current.set(row.key, mine.id);
      }
      const now = id ?? created.current.get(row.key) ?? null;
      setRows((was) => (now === null
        // Not found in what came back: shown as the server has it rather than risk adding it twice.
        ? was.filter((one) => one.key !== row.key)
        : was.map((one) => (one.key === row.key ? { ...one, id: now, saving: false, errors: {}, sent: v } : one))));
      onSaved(next);
      return true;
    } catch (caught) {
      const said = toFormErrors(caught);
      setRows((was) => was.map((one) => (one.key === row.key
        ? { ...one, saving: false, errors: { ...said.fields, ...(said.form ? { form: said.form } : {}) } } : one)));
      return false;
    }
  }

  // Taken off on screen (13 Dec 2026): a row never saved goes at once; a saved one goes from the server on Save, and
  // Discard brings it back.
  function remove(row: Row) {
    const id = row.id ?? created.current.get(row.key) ?? null;
    setRows((was) => (id === null ? was.filter((one) => one.key !== row.key)
      : was.map((one) => (one.key === row.key ? { ...one, removed: true } : one))));
  }

  async function drop(row: Row): Promise<boolean> {
    // A save on its way finishes first, so a row being added is removed once it has been.
    await queue.current.get(row.key);
    const id = row.id ?? created.current.get(row.key) ?? null;
    if (id === null) {
      setRows((was) => was.filter((one) => one.key !== row.key));
      return true;
    }
    try {
      onSaved(await removeWealthPeriod(prospectId, id));
      return true;
    } catch (caught) {
      const said = toFormErrors(caught);
      setRows((was) => was.map((one) => (one.key === row.key
        ? { ...one, removed: false, errors: { form: said.form ?? "This row couldn't be removed." } } : one)));
      return false;
    }
  }

  const input = (row: Row, field: Key, align: "left" | "right" | "center" = "right", after?: ReactNode) => {
    const wrong = row.errors[field];
    const shown = row.values[field];
    return (
      // Boxes to fill are white like every other input, no longer yellow (12 Dec 2026, the user: "inke color normal rkho
      // jaise hum jab desc add krte hai ... white grey kind of"); worked-out cells stay grey.
      <td className={cn("border border-line bg-white p-0", wrong && "bg-red-50 ring-1 ring-red-400 ring-inset")}>
        {editable ? (
          <span className="flex items-center">
            <input aria-label={`${LABELS[field]}, ${row.values.fromYear || "new"} row`} title={wrong} value={shown}
              inputMode={field === "employmentDetails" ? "text" : "decimal"}
              onChange={(event) => change(row.key, field, event.target.value)}
              onBlur={(event) => {
                // Written out with thousands when left; kept on screen until Save (13 Dec 2026).
                if (MONEY.includes(field)) {
                  const n = Number(event.target.value.replace(/[,\s]/g, ""));
                  if (event.target.value.trim() && Number.isFinite(n)) change(row.key, field, usd.format(n));
                }
              }}
              className={cn("h-9 w-full min-w-0 bg-transparent px-2 text-sm text-ink tabular-nums outline-none focus:bg-white focus:ring-2 focus:ring-primary-600 focus:ring-inset",
                align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left")} />
            {PERCENT.includes(field) && shown && <span className="pr-2 text-xs text-ink-muted">%</span>}
            {after}
          </span>
        ) : (
          <span className={cn("block px-2 py-2 text-sm tabular-nums", align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left")}>
            {field === "country" ? (shown ? countryName(shown) : "") : shown}{PERCENT.includes(field) && shown ? "%" : ""}
            {after && <span className="ml-1.5 inline-block align-middle">{after}</span>}
          </span>
        )}
      </td>
    );
  };

  const worked = (value: number | null | undefined, strong?: boolean) => (
    <td className={cn("border border-line bg-slate-50 px-2 py-2 text-right text-sm tabular-nums", strong ? "font-semibold text-ink" : "text-ink-soft")}>
      {value == null ? "" : usd.format(value)}
    </td>
  );

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[1000px] border-collapse">
          <colgroup>
            <col className="w-16" /><col className="w-16" /><col className="w-12" /><col className="w-52" /><col className="w-40" />
            <col className="w-32" /><col className="w-32" /><col className="w-32" /><col className="w-20" /><col className="w-28" />
            <col className="w-32" /><col className="w-32" /><col className="w-28" />{editable && <col className="w-10" />}
          </colgroup>
          <thead>
            <tr className="bg-slate-100 text-center text-xs font-bold text-ink">
              <th scope="colgroup" colSpan={5} className="border border-line px-2 py-1.5">Particulars</th>
              <th scope="colgroup" colSpan={2} className="border border-line px-2 py-1.5">Source of income</th>
              <th scope="colgroup" colSpan={1} className="border border-line px-2 py-1.5">Earnings</th>
              <th scope="colgroup" colSpan={2} className="border border-line px-2 py-1.5">Expense</th>
              <th scope="colgroup" colSpan={3} className="border border-line px-2 py-1.5">Wealth accumulation</th>
              {editable && <th className="border border-line" />}
            </tr>
            <tr className="bg-slate-50 text-xs font-semibold text-ink-soft">
              {(["From", "To", "Yrs", "Employment details", "Country", "Business turnover p.a.", "Avg salary p.a.",
                "Total earnings", "% expense", "Total expenses", "Total savings", "Equity / fixed income", "Real estate"]).map((label) => (
                <th key={label} scope="col" className="border border-line px-2 py-1.5 text-center leading-tight">{label}</th>
              ))}
              {editable && <th scope="col" className="border border-line"><span className="sr-only">Remove</span></th>}
            </tr>
          </thead>
          <tbody>
            {(latestFirst ? [...rows].reverse() : rows).filter((row) => !row.removed).map((row) => {
              const p = live ? live.byKey.get(row.key) : periodOf(row);
              const country = row.values.country;
              // Whose table the row came from (14 Dec 2026, the user chose "Tag on each copied row").
              const saved = periodOf(row);
              const savedCopy = saved ? copiedOf(saved) : undefined;
              const from = savedCopy?.from ?? row.copied?.name;
              const changedSince = savedCopy
                ? savedCopy.changed || JSON.stringify(rowOf(saved as WealthPeriod).values) !== JSON.stringify(row.values)
                : row.copied !== undefined && JSON.stringify(row.values) !== JSON.stringify(row.copied.values);
              const fromTag = from ? (
                <span className="mr-1.5 shrink-0 whitespace-nowrap rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-semibold text-primary-700">
                  From {from}{changedSince ? " · changed" : ""}
                </span>
              ) : undefined;
              return [
                <tr key={row.key} className={cn(row.saving && "opacity-60")}>
                  {input(row, "fromYear", "center")}
                  {input(row, "toYear", "center")}
                  <td className="border border-line bg-slate-50 px-2 py-2 text-center text-sm tabular-nums text-ink-soft">{p?.years ?? ""}</td>
                  {input(row, "employmentDetails", "left", fromTag)}
                  {editable ? (
                    <td className={cn("border border-line bg-white p-0", row.errors.country && "bg-red-50")}>
                      <select aria-label={`Country, ${row.values.fromYear || "new"} row`} value={country}
                        onChange={(event) => change(row.key, "country", event.target.value)}
                        className="h-9 w-full bg-transparent px-1.5 text-sm text-ink outline-none focus:bg-white focus:ring-2 focus:ring-primary-600 focus:ring-inset">
                        <option value="">—</option>
                        {countries.map((one) => <option key={one.code} value={one.code}>{one.name}</option>)}
                      </select>
                    </td>
                  ) : input(row, "country", "left")}
                  {input(row, "turnover")}
                  {input(row, "salary")}
                  {worked(p?.earnings)}
                  {input(row, "expensePercent")}
                  {worked(p?.expenses)}
                  {worked(p?.savings, true)}
                  {input(row, "equity")}
                  {input(row, "realEstate")}
                  {editable && (
                    <td className="border border-line text-center">
                      {/* Taking off a saved row asks "Override what was saved?" first (14 Dec 2026, point 9). */}
                      <button type="button" aria-label={`Remove ${row.values.fromYear || "new"} row`} onClick={() => remove(row)}
                        data-override={row.id ? "" : "off"}
                        className="rounded p-1 text-ink-muted hover:bg-red-50 hover:text-red-700"><X aria-hidden="true" className="size-4" /></button>
                    </td>
                  )}
                </tr>,
                Object.keys(row.errors).length > 0 && (
                  <tr key={`${row.key}-errors`}>
                    <td colSpan={editable ? 14 : 13} className="border border-line bg-red-50 px-3 py-1.5 text-xs text-red-700">
                      {Object.values(row.errors).join(" ")}
                    </td>
                  </tr>
                ),
              ];
            })}
            {editable && (
              <tr>
                <td colSpan={14} className="border border-line p-0">
                  <button type="button" onClick={() => setRows((was) => [...was, blank()])}
                    className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-sm font-semibold text-primary-700 hover:bg-primary-50">
                    <Plus aria-hidden="true" className="size-4" />Add a row
                  </button>
                </td>
              </tr>
            )}
            {rows.every((row) => row.removed) && !editable && (
              <tr><td colSpan={13} className="border border-line px-3 py-6 text-center text-sm text-ink-muted">No periods yet{table.number === 1 ? ` for ${holder.name}` : ""}.</td></tr>
            )}
            <tr className="bg-slate-100 text-sm font-bold">
              <td colSpan={2} className="border border-line px-2 py-2">Total</td>
              <td className="border border-line px-2 py-2 text-center tabular-nums">{t.years || ""}</td>
              <td colSpan={4} className="border border-line" />
              <td className="border border-line px-2 py-2 text-right tabular-nums">{usd.format(t.earnings)}</td>
              <td className="border border-line" />
              <td className="border border-line px-2 py-2 text-right tabular-nums">{usd.format(t.expenses)}</td>
              <td className="border border-line px-2 py-2 text-right tabular-nums">{usd.format(t.savings)}</td>
              <td className="border border-line px-2 py-2 text-right tabular-nums">{usd.format(t.equity)}</td>
              <td className="border border-line px-2 py-2 text-right tabular-nums">{usd.format(t.realEstate)}</td>
              {editable && <td className="border border-line" />}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** A row's typed figures as numbers, for working it out; what isn't a number yet counts as not typed. */
function typedOf(values: Record<Key, string>): TypedPeriod {
  const num = (field: Key) => {
    const n = Number(values[field].replace(/[,%\s]/g, ""));
    return values[field].trim() === "" || !Number.isFinite(n) ? null : n;
  };
  return { fromYear: num("fromYear"), toYear: num("toYear"), salary: num("salary"), turnover: num("turnover"),
    expensePercent: num("expensePercent"), equity: num("equity"), realEstate: num("realEstate") };
}

const LABELS: Record<Key, string> = {
  fromYear: "From", toYear: "To", employmentDetails: "Employment details", country: "Country", turnover: "Business turnover",
  salary: "Avg salary", expensePercent: "% expense",
  equity: "Equity / fixed income", realEstate: "Real estate",
};

/** The brief profile and note as they stand on screen, read and written by the two boxes. */
export type TypedTexts = { get: (field: "briefProfile" | "note") => string | undefined; set: (field: "briefProfile" | "note", value: string) => void };

/** The brief profile and note, typed in place and saved with Save (13 Dec 2026; until then when the box was left). */
export function WealthText({ prospectId, holder, field, editable, onSaved, register, texts, seed }: {
  prospectId: string;
  holder: HolderWealth;
  field: "briefProfile" | "note";
  editable: boolean;
  onSaved: (next: WealthView) => void;
  register?: SaveRegister;
  /** Both boxes as typed: they are saved in one request, so each sends the other as typed (14 Dec 2026). */
  texts?: TypedTexts;
  /** Copied from another holder, not saved yet (14 Dec 2026). */
  seed?: string;
}) {
  const [value, setValue] = useState(seed ?? holder[field] ?? "");
  const [problem, setProblem] = useState<string>();
  // Put back to what the server has only when that changes, so a save elsewhere on the table keeps what is typed here.
  const stored = holder[field] ?? "";
  const storedWas = useRef(stored);
  useEffect(() => {
    if (storedWas.current === stored) return;
    storedWas.current = stored;
    setValue(stored);
  }, [stored]);
  const now = useRef({ value, stored });
  useEffect(() => {
    now.current = { value, stored };
    texts?.set(field, value);
  });
  const save = useRef<() => Promise<boolean>>(async () => true);
  save.current = async () => {
    if ((holder[field] ?? "") === value.trim()) return true;
    setProblem(undefined);
    try {
      // The other box as typed, not as saved: saving one doesn't put the other back.
      const other = (name: "briefProfile" | "note") => (texts?.get(name) ?? holder[name] ?? "").trim() || null;
      onSaved(await saveWealthProfile(prospectId, holder.holderId, {
        briefProfile: field === "briefProfile" ? value.trim() || null : other("briefProfile"),
        note: field === "note" ? value.trim() || null : other("note"),
      }));
      return true;
    } catch (caught) {
      setProblem(toFormErrors(caught).form ?? Object.values(toFormErrors(caught).fields).join(" "));
      return false;
    }
  };
  useEffect(() => register?.({
    save: () => save.current(),
    dirty: () => now.current.value.trim() !== now.current.stored,
    discard: () => setValue(now.current.stored),
  }), [register]);
  const label = field === "briefProfile" ? "Brief profile" : "Note";
  if (!editable) {
    return (
      <div className="grid gap-1 sm:grid-cols-[8rem_1fr]">
        <p className="text-sm text-ink-muted">{label}</p>
        <p className="text-sm whitespace-pre-wrap">{holder[field] ?? <span className="text-ink-muted">None</span>}</p>
      </div>
    );
  }
  return (
    <label className="grid gap-1 sm:grid-cols-[8rem_1fr] sm:items-start">
      <span className="pt-2 text-sm text-ink-muted">{label}</span>
      <span>
        <textarea rows={2} maxLength={1000} value={value} onChange={(event) => setValue(event.target.value)}
          placeholder={field === "briefProfile" ? "Engineer, then runs a logistics business in Dubai." : "Audited accounts 2020 to 2025."}
          className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none placeholder:text-slate-400 focus:border-primary-600 focus:ring-2 focus:ring-primary-600/15" />
        {problem && <span className="block text-xs text-red-700">{problem}</span>}
      </span>
    </label>
  );
}
