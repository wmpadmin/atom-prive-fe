import { Alert, Avatar, Badge, SelectInput, TextInput, cn } from "@atomprive/ui";
import { ChevronRight, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { ColumnPicker } from "../../components/column-picker";
import { ViewTabs } from "../../components/view-tabs";
import { useColumnDrag } from "../../lib/column-drag";
import { kindOfClient } from "../../lib/client-kind";
import { countryName } from "../../lib/countries";
import { formatDate } from "../../lib/labels";
import { defaultPageSize } from "../../lib/page-sizes";
import { PagedFooter } from "../../lib/paged-rows";
import { useTableView } from "../../lib/table-view";
import { NewTag } from "./kyc-news-marks";
import { linesOf, useWorldCheckDecided, waitedFor, type WorldCheckLine as Line, type WorldCheckWaiting } from "./world-check";
import type { WorldCheckNotice } from "./world-check-page";
import { spreadOver } from "./column-spread";

/** Only what waits on Compliance (12 Dec 2026); the decisions taken are on KYC document review's World-Check tab. */
const STANDINGS = [
  { id: "", label: "Every prospect waiting" },
  { id: "WAITING", label: "Waiting" },
  { id: "FILES", label: "Files waiting" },
] as const;

type Column = { id: string; label: string; cell: (line: Line) => ReactNode };

const MOVABLE: Column[] = [
  { id: "reference", label: "P-Number", cell: ({ row }) => <span className="font-mono text-xs text-ink-soft">{row.reference}</span> },
  {
    id: "worldCheck",
    label: "World-Check",
    cell: ({ decided, filesWaiting }) => decided ? (
      <span className="inline-flex items-center gap-1.5">
        <Badge tone={decided.decision === "GO_AHEAD" ? "success" : "danger"}>{decided.decision === "GO_AHEAD" ? "Approved" : "Rejected"}</Badge>
        <span className="text-ink-muted">· {formatDate(decided.decidedAt)}</span>
        {(filesWaiting ?? 0) > 0 && <Badge tone="warning">{filesWaiting === 1 ? "1 file waiting" : `${filesWaiting} files waiting`}</Badge>}
      </span>
    ) : <Badge tone="warning">Waiting</Badge>,
  },
  { id: "country", label: "Country", cell: ({ row }) => row.country ? countryName(row.country) : <span className="text-ink-muted">—</span> },
  { id: "addedBy", label: "Added by", cell: ({ row }) => row.addedBy },
  { id: "addedOn", label: "Added on", cell: ({ row }) => formatDate(row.addedAt) },
];

/**
 * The World-Check tab of the KYC review queue (10 Dec 2026), laid out as the prospects in review are (11 Dec 2026, the
 * user, mockup approved): the counts, search and a filter, then one table with its views and column picker. The
 * prospects waiting come first, the one added last first (13 Dec 2026, the user: "Yes, newest first"; until then the
 * one waiting longest); then those cleared whose files from the desk wait for an answer, the latest decision first (12
 * Dec 2026: only what waits; the decisions taken are on KYC document review). A row opens the prospect's World-Check on
 * a page of its own (11 Dec 2026).
 */
export function WorldCheckTab({ rows, failed }: {
  rows: WorldCheckWaiting[] | undefined;
  failed?: string;
}) {
  const decidedOnes = useWorldCheckDecided(true);
  const navigate = useNavigate();
  // Said once a decision brings Compliance back here from the prospect's page.
  const notice = (useLocation().state as WorldCheckNotice | null)?.worldCheckNotice;
  const [typed, setTyped] = useState("");
  const [standing, setStanding] = useState("");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<number>(defaultPageSize);
  const view = useTableView("kyc-world-check", MOVABLE.map((one) => one.id));
  const drag = useColumnDrag(view);
  const byId = new Map(MOVABLE.map((one) => [one.id, one]));
  const shownColumns = view.shown.map((id) => byId.get(id)).filter((one) => one !== undefined);
  // The first column, the ones chosen, and Open at the end (12 Dec 2026).
  const spread = spreadOver(shownColumns.length + 2);
  const open = (line: Line) => void navigate(`/kyc/world-check/${line.row.id}`);

  // The server sends the one waiting longest first; newest first here (13 Dec 2026).
  const waiting = [...(rows ?? [])].reverse();
  const loaded = rows !== undefined && decidedOnes.data !== undefined;
  const all: Line[] = linesOf(waiting, (decidedOnes.data ?? []).filter((one) => one.filesWaiting > 0));
  const words = typed.trim().toLowerCase();
  const matches = all.filter(({ row, decided: decision, filesWaiting }) =>
    (!words || row.fullName.toLowerCase().includes(words) || row.reference.toLowerCase().includes(words))
    && (standing === "" || (standing === "WAITING" ? !decision : (filesWaiting ?? 0) > 0)));
  const shown = matches.slice(page * size, page * size + size);
  const oldest = waiting.at(-1);
  const wrong = failed ?? (decidedOnes.isError ? decidedOnes.error.message : undefined);

  return (
    <div className="space-y-6">
      {wrong && <Alert tone="danger">{wrong}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label="Waiting" count={rows?.length} hint={rows ? `${waiting.filter((row) => row.isNew).length} new to you` : ""} />
        <Tile label="Oldest waiting" count={rows ? (oldest ? waitedFor(oldest.addedAt) : "—") : undefined}
          hint={oldest ? `Added ${formatDate(oldest.addedAt)}` : rows ? "Nobody waiting" : ""} />
        <Tile label="Files waiting" count={decidedOnes.data?.filter((one) => one.filesWaiting > 0).length}
          hint="Approved, the desk sent more files" />
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-64 flex-1">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
          <TextInput aria-label="Search prospects" placeholder="Search prospects" value={typed}
            onChange={(event) => { setTyped(event.target.value); setPage(0); }} className="pl-9" />
        </div>
        <SelectInput aria-label="Which prospects" value={standing} className="w-56"
          onChange={(event) => { setStanding(event.target.value); setPage(0); }}>
          {STANDINGS.map((one) => <option key={one.id} value={one.id}>{one.label}</option>)}
        </SelectInput>
      </div>

      <section className="rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
          <div>
            <h2 className="text-sm font-bold">Waiting on your decision</h2>
            {rows && <p className="mt-0.5 text-xs text-ink-muted">{waiting.length} waiting, newest first.</p>}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ViewTabs
              views={view.views}
              current={view.current}
              edited={view.current === null ? view.arranged : view.changed}
              onPick={(name) => (name === null ? view.reset() : view.apply(name))}
              onSave={view.saveAs}
              onDelete={view.remove}
              firstLabel="Everyone"
            />
            <ColumnPicker
              columns={MOVABLE.map((one) => ({ id: one.id, label: one.label }))}
              shown={new Set(view.shown)}
              order={view.order}
              arranged={view.arranged}
              onChange={(next) => {
                for (const one of MOVABLE) {
                  if (next.has(one.id) === view.hidden.includes(one.id)) view.toggle(one.id);
                }
              }}
              onMove={view.move}
              onReset={view.reset}
            />
          </div>
        </div>
        <div className="@container mt-4 overflow-x-auto">
          <table className="min-w-full text-sm">
            <caption className="sr-only">Prospects for World-Check: those waiting, newest first, then those with files waiting</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs font-semibold tracking-wider text-ink-muted uppercase">
                <th scope="col" className="py-3 pr-4 pl-5" style={spread}>Prospect</th>
                {shownColumns.map((column, at) => (
                  <th key={column.id} scope="col" {...drag.headingProps(column.id)} style={spread} title={`Drag to move ${column.label}`}
                    className={cn("cursor-grab touch-none px-4 py-3 whitespace-nowrap select-none",
                      drag.dragging === column.id && "cursor-grabbing opacity-40", drag.over === column.id && "bg-primary-50")}>
                    {column.label}
                    <span className="sr-only">, column {at + 1} of {shownColumns.length}. Use the Columns button to move or hide it.</span>
                  </th>
                ))}
                {/* The spare width goes to this last column, so the others keep their own width instead of spreading out (12 Dec 2026, the user: "why is it too wide?" → "Columns too spread out"); each column about 14rem wide (less when they would not fit), so the headings read as columns, not run together (same day: "yeh sab ek sath kyu hai yeh col hai" → "Wider gaps, from the left"). */}
                <th scope="col" className="w-full py-3 pr-5 pl-4"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {!loaded && !wrong && (
                <tr><td colSpan={shownColumns.length + 2} className="px-5 py-10 text-center text-ink-muted">Loading…</td></tr>
              )}
              {loaded && shown.length === 0 && (
                <tr><td colSpan={shownColumns.length + 2} className="px-5 py-10 text-center text-ink-muted">
                  {words || standing ? "No prospect matches that." : "No prospect is waiting for World-Check."}
                </td></tr>
              )}
              {loaded && shown.map((line) => (
                <tr key={line.row.id} onClick={() => open(line)} className="cursor-pointer align-middle hover:bg-canvas/60">
                  <td className="py-3 pr-4 pl-5">
                    <div className="flex items-center gap-3">
                      <Avatar name={line.row.fullName} />
                      <div className="min-w-0">
                        <span className="flex items-center gap-2 font-semibold whitespace-nowrap">
                          {line.row.fullName}
                          {line.row.isNew && <NewTag />}
                        </span>
                        <span className="block text-xs text-ink-muted">{kindOfClient(line.row)}</span>
                      </div>
                    </div>
                  </td>
                  {shownColumns.map((column) => (
                    <td key={column.id} className="px-4 py-3 whitespace-nowrap">{column.cell(line)}</td>
                  ))}
                  <td className="py-3 pr-5 pl-4 text-right">
                    <button type="button" onClick={(event) => { event.stopPropagation(); open(line); }}
                      className="inline-flex items-center gap-0.5 text-sm font-semibold whitespace-nowrap text-primary-700 hover:underline">
                      Open<ChevronRight aria-hidden="true" className="size-4" />
                      <span className="sr-only"> {line.row.fullName}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {matches.length > 0 && (
          <PagedFooter noun={["prospect", "prospects"]}
            paged={{ page, size, total: matches.length, onPage: setPage, onSize: (next) => { setSize(next); setPage(0); } }} />
        )}
      </section>

    </div>
  );
}

function Tile({ label, count, hint }: { label: string; count?: number | string; hint: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white px-5 py-4">
      <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</p>
      <p className="mt-1 text-3xl font-bold text-ink">{count ?? "—"}</p>
      <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>
    </div>
  );
}
