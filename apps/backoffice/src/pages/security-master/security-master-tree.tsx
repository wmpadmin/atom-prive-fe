import { ApiError } from "@atomprive/api-client";
import type { SecurityMasterColumn, SecurityMasterRow } from "@atomprive/api-client/backoffice";
import { Alert, Button, cn } from "@atomprive/ui";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, Search } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { formatDate } from "../../lib/labels";
import type { MasterKind } from "./master-kinds";
import { applies, cellText, COUNTRY_COLUMNS, countryGroup, countryName, isNumeric } from "./security-master-format";

const NOT_STATED = "Not stated in the file";

/** The most the server sends at a time; the tree reads every page of the day. */
const PAGE = 200;

type Group = { key: string; name: string; level: number; rows: SecurityMasterRow[]; children: Group[] };

/**
 * One upload's rows as a tree, the way Bank holdings groups a bank's file: the class, then the one level its kind groups
 * by, each group counting its rows. Every page of the day is read, so the tree is the whole file.
 */
export function SecurityTree({ kind, uploadId, columns }: { kind: MasterKind; uploadId: string; columns: SecurityMasterColumn[] }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const all = useQuery<SecurityMasterRow[], ApiError>({
    queryKey: [kind.path, uploadId, "every-row"],
    queryFn: async () => {
      const first = await kind.rows(uploadId, { page: 0, size: PAGE });
      const rows = [...first.rows];
      for (let page = 1; page * PAGE < first.total; page++) {
        rows.push(...(await kind.rows(uploadId, { page, size: PAGE })).rows);
      }
      return rows;
    },
    staleTime: 60_000,
  });
  const byKey = useMemo(() => new Map(columns.map((one) => [one.key, one])), [columns]);
  const shown = kind.tree.shown.map((key) => byKey.get(key)).filter((one): one is SecurityMasterColumn => one !== undefined);
  const needle = query.trim().toLowerCase();
  const rows = useMemo(() => (all.data ?? []).filter((row) => needle === ""
    || kind.search.keys.some((key) => (row.cells[key] ?? "").toLowerCase().includes(needle))),
  [all.data, needle, kind]);

  const tree = useMemo<Group[]>(() => kind.classes.map((cls) => {
    const own = rows.filter((row) => row.cells[kind.classKey] === cls.id);
    // Every level the file has a column for, whatever the template says it applies to: the export fills Country of
    // Domicile for bonds and funds too. A level no security of the class states is skipped further down.
    const levels = [kind.tree.level].filter((key) => byKey.has(key));
    function group(some: SecurityMasterRow[], level: number, parent: string): Group[] {
      if (level >= levels.length) return [];
      const key = levels[level]!;
      const named = new Map<string, SecurityMasterRow[]>();
      for (const row of some) {
        const said = (row.cells[key] ?? "").trim();
        // A country is named with its class (China Equities, US Fixed Income), so a code and the same country's name
        // are one group; the file's own sub-assets ("US Equities - S&P 500") are kept as written.
        const label = !said ? NOT_STATED : key === "country_domicile" ? countryGroup(said, cls.id)
          : COUNTRY_COLUMNS.has(key) ? countryName(said) : said;
        named.set(label, [...(named.get(label) ?? []), row]);
      }
      // A level the file states for none of these is no level: their securities sit under the group above it.
      if (named.size === 1 && named.has(NOT_STATED)) return [];
      return [...named.entries()]
        .map(([label, mine]) => {
          const at = `${parent}/${label}`;
          return { key: at, name: label, level: level + 1, rows: mine, children: group(mine, level + 1, at) };
        })
        .sort((a, b) => (a.name === NOT_STATED ? 1 : b.name === NOT_STATED ? -1 : b.rows.length - a.rows.length || a.name.localeCompare(b.name)));
    }
    return { key: cls.id, name: cls.label, level: 0, rows: own, children: group(own, 0, cls.id) };
  }).filter((one) => one.rows.length > 0), [rows, byKey, kind]);

  const everyKey = useMemo(() => {
    const keys: string[] = [];
    const walk = (groups: Group[]) => groups.forEach((one) => { keys.push(one.key); walk(one.children); });
    walk(tree);
    return keys;
  }, [tree]);
  const shownOpen = needle !== "" ? new Set(everyKey) : open;

  function toggle(key: string) {
    const next = new Set(open);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setOpen(next);
  }

  /** A group's figure under a column, or nothing where it cannot be totalled or none of its securities has one. */
  const summary = (column: SecurityMasterColumn, some: SecurityMasterRow[]) => {
    const values = some.map((row) => (row.cells[column.key] ?? "").trim()).filter((value) => value !== "");
    if (values.length === 0) return "";
    const shared = kind.tree.shared[column.key];
    if (shared) {
      const named = COUNTRY_COLUMNS.has(column.key) ? values.map(countryName) : values;
      const distinct = new Set(named);
      return distinct.size === 1 ? named[0]! : `${distinct.size} ${shared[1]}`;
    }
    // Market Cap is in each security's own currency: a group of several currencies has no one total (2 Dec 2026).
    if (column.key === "mkt_cap" && new Set(some.map((row) => (row.cells.currency ?? "").trim()).filter(Boolean)).size > 1) {
      return "—";
    }
    const numbers = values.map(Number).filter((value) => Number.isFinite(value));
    if (numbers.length === 0) return "";
    const total = numbers.reduce((sum, value) => sum + value, 0);
    if (kind.tree.added.has(column.key)) return cellText(column, String(Math.round(total * 100) / 100), (iso) => formatDate(iso)) ?? "";
    if (kind.tree.averaged.has(column.key)) return cellText(column, (total / numbers.length).toFixed(2), (iso) => formatDate(iso)) ?? "";
    return "";
  };
  const right = (column: SecurityMasterColumn) => isNumeric(column.type);

  const text = (column: SecurityMasterColumn, row: SecurityMasterRow) =>
    cellText(column, row.cells[column.key], (iso) => formatDate(iso)) ?? (applies(column, row.cells[kind.classKey] ?? "") ? "—" : "");

  function groupRows(groups: Group[]): ReactNode[] {
    return groups.flatMap((group) => {
      const isOpen = shownOpen.has(group.key);
      const head = (
        <tr key={group.key} onClick={() => toggle(group.key)}
          className={cn("cursor-pointer hover:bg-primary-50/60", group.level === 0 ? "bg-canvas font-bold" : "font-semibold")}>
          <th scope="row" className="py-2.5 pr-3 text-left" style={{ paddingLeft: `${1.25 + group.level * 1.5}rem` }}>
            <button type="button" aria-expanded={isOpen} className="inline-flex items-center gap-1.5 text-left whitespace-nowrap hover:text-primary-700">
              {isOpen ? <ChevronDown aria-hidden="true" className="size-4 shrink-0" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0" />}
              {group.name}
              <span className="font-medium text-ink-muted tabular-nums">{group.rows.length}</span>
            </button>
          </th>
          {shown.map((column) => (
            <td key={column.key} className={cn("px-3 py-2.5 whitespace-nowrap", right(column) ? "text-right tabular-nums" : "text-left")}>
              {summary(column, group.rows)}
            </td>
          ))}
        </tr>
      );
      if (!isOpen) return [head];
      if (group.children.length > 0) return [head, ...groupRows(group.children)];
      return [head, ...group.rows.map((row) => (
        <tr key={`${group.key}#${row.rowNo}`}>
          <th scope="row" className="py-2 pr-3 text-left font-normal" style={{ paddingLeft: `${1.25 + (group.level + 1) * 1.5 + 1.375}rem` }}>
            {row.cells[kind.nameKey] || "—"}
          </th>
          {shown.map((column) => (
            <td key={column.key} className={cn("px-3 py-2 whitespace-nowrap", right(column) ? "text-right tabular-nums" : "text-left")}>
              {text(column, row)}
            </td>
          ))}
        </tr>
      ))];
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start gap-3">
        <label className="relative min-w-64">
          <span className="sr-only">{kind.search.label}</span>
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
          <input type="search" value={query} placeholder={kind.search.placeholder}
            onChange={(event) => setQuery(event.target.value)}
            className="h-10 w-full rounded-xl border border-line bg-white pr-3 pl-9 text-sm placeholder:text-ink-muted focus-visible:ring-2 focus-visible:ring-primary-200 focus-visible:outline-none" />
        </label>
        <Button variant="secondary" onClick={() => setOpen(new Set(everyKey))}>Expand all</Button>
        <Button variant="secondary" onClick={() => setOpen(new Set())}>Collapse all</Button>
      </div>
      {all.isError && <Alert tone="danger">{all.error.message}</Alert>}
      <section className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-line bg-canvas text-left text-2xs font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase">
                <th scope="col" className="min-w-72 py-3 pr-3 pl-5">{kind.nameHeading}</th>
                {shown.map((column) => (
                  <th key={column.key} scope="col" className={cn("px-3 py-3", right(column) ? "text-right" : "text-left")}>{kind.tree.headings[column.key] ?? column.label}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {all.isPending && (
                <tr><td colSpan={shown.length + 1} className="px-5 py-10 text-center text-ink-muted">Reading the day's {kind.noun[1]}…</td></tr>
              )}
              {all.data && tree.length === 0 && (
                <tr><td colSpan={shown.length + 1} className="px-5 py-10 text-center text-ink-muted">
                  {needle ? `No ${kind.noun[0]} matches “${query}”.` : `No ${kind.noun[1]} in this file.`}
                </td></tr>
              )}
              {groupRows(tree)}
            </tbody>
            {all.data && (
              <tfoot>
                <tr className="border-t-2 border-line font-bold">
                  <th scope="row" className="py-3 pr-3 pl-5 text-left">Total <span className="font-medium text-ink-muted tabular-nums">{rows.length}</span></th>
                  {shown.map((column) => (
                    <td key={column.key} className={cn("px-3 py-3 whitespace-nowrap", right(column) ? "text-right tabular-nums" : "text-left")}>
                      {summary(column, rows)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
      {kind.tree.note && <p className="text-xs text-ink-muted">{kind.tree.note}</p>}
    </div>
  );
}
