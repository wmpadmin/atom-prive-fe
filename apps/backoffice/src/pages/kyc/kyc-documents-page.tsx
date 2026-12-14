import { getReadKycDocumentUrl } from "@atomprive/api-client/backoffice";
import { Alert, Avatar, Badge, Button, Pagination, SelectInput, TextInput, cn } from "@atomprive/ui";
import { ChevronRight, Search } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useStaffUser } from "../../auth/session";
import { ColumnEdge } from "../../components/column-edge";
import { useColumnWidth } from "../../lib/column-width";
import { ColumnPicker } from "../../components/column-picker";
import { ViewTabs } from "../../components/view-tabs";
import { useColumnDrag } from "../../lib/column-drag";
import { openApiFile } from "../../lib/download";
import { formatDateTime } from "../../lib/labels";
import { PAGE_SIZES } from "../../lib/page-sizes";
import { hasAnyAuthority, UPLOADS_CLIENT_DOCUMENTS } from "../../lib/permissions";
import { useDebouncedValue } from "../../lib/use-debounced-value";
import { useTableView } from "../../lib/table-view";
import { ListReportButton, saidFilters } from "../layout/list-report";
import {
  decisionLabels,
  decisionTones,
  everyDecision,
  subjectLabels,
  useKycDecisions,
  type DecisionTab,
  type DecisionTaken,
  type KycDecisionRow,
} from "./kyc-decisions";
import { PickClientDialog } from "./pick-client-dialog";

/** The KYC review queue's four tabs, in its order. */
const TABS: { id: DecisionTab; label: string; param: string }[] = [
  { id: "WORLD_CHECK", label: "World-Check", param: "world-check" },
  { id: "PROSPECTS", label: "Prospective clients", param: "pc" },
  { id: "CLIENTS", label: "All clients", param: "clients" },
  { id: "DUE_AGAIN", label: "Due again", param: "due" },
];

/** One column a reader may move and take off. */
type Column = {
  id: string;
  label: string;
  nowrap?: boolean;
  tone?: string;
  /** Only on these tabs; every tab when not given. */
  tabs?: DecisionTab[];
  /** The width the reader dragged the column to, where it may be dragged. */
  cell: (row: KycDecisionRow, width?: number) => ReactNode;
};

/** The Paper column's narrowest and widest, in pixels, and the room its cell's padding takes. */
const PAPER_NARROWEST = 128;
const PAPER_WIDEST = 768;
const CELL_PADDING = 32;

/** A heading held in view while the rows scroll, its line under it drawn with it. */
const STUCK = "sticky z-10 shadow-[inset_0_-1px_0_var(--color-line)]";

const MOVABLE: Column[] = [
  {
    id: "what",
    // "Paper" (13 Dec 2026, the user: "what was decides ko renmae krk paper kro"); the reader may drag it wider.
    label: "Paper",
    cell: (row, width) => (
      <div className="min-w-0" style={width ? { maxWidth: width - CELL_PADDING } : undefined}>
        {row.documentId ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              void openApiFile(fileHref(row.documentId ?? ""), row.fileName ?? row.what);
            }}
            title={row.fileName ?? undefined}
            // A button is only as wide as its text, not its cell: held to the cell, a long name is cut short instead of
            // running over Holder and Decision once the column is narrower than it (14 Dec 2026).
            className={cn("block max-w-full truncate text-left font-semibold text-ink hover:text-primary-600", !width && "max-w-72")}
          >
            {row.what}
          </button>
        ) : (
          <span className={cn("block truncate font-semibold text-ink", !width && "max-w-72")} title={row.what}>{row.what}</span>
        )}
        <span className="block truncate text-xs text-ink-muted">{subjectLabels[row.subject]}</span>
      </div>
    ),
  },
  {
    id: "holder",
    label: "Holder",
    tabs: ["PROSPECTS"],
    cell: (row) => row.holder ?? <span className="text-ink-muted">—</span>,
  },
  {
    id: "decision",
    label: "Decision",
    nowrap: true,
    cell: (row) => <Badge tone={decisionTones[row.decision]}>{decisionLabels[row.decision]}</Badge>,
  },
  {
    id: "remark",
    label: "Remark",
    tone: "text-ink-soft",
    cell: (row) => row.remark
      ? <span className="block max-w-80 truncate" title={row.remark}>{row.remark}</span>
      : <span className="text-ink-muted">—</span>,
  },
  {
    id: "decidedBy",
    label: "Decided by",
    nowrap: true,
    tone: "text-ink-soft",
    cell: (row) => row.decidedBy ?? <span className="text-ink-muted">—</span>,
  },
  {
    id: "decidedOn",
    label: "Decided on",
    nowrap: true,
    tone: "text-ink-soft tabular-nums",
    cell: (row) => formatDateTime(row.decidedAt),
  },
];

/**
 * KYC document review (12 Dec 2026, the user: "kyc doc review me sari history honge jispe decision liye gye hai sare
 * tabs k related", mockup approved): every decision Compliance has taken, by the KYC review queue's four tabs, one row a
 * decision, the latest first. What still waits is the queue's. The counts across the top choose what the table shows.
 * The paper's name opens the file; View opens the decision where it was taken.
 */
export function KycDocumentReviewPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<DecisionTab>(() => {
    const said = new URLSearchParams(window.location.search);
    const asked = said.get("tab") ?? (said.get("whose") === "pc" ? "pc" : null);
    return TABS.find((one) => one.param === asked)?.id ?? "PROSPECTS";
  });
  const [decision, setDecision] = useState<DecisionTaken | undefined>(() => {
    const asked = new URLSearchParams(window.location.search).get("decision");
    return asked === "APPROVED" || asked === "REJECTED" || asked === "RE_UPLOAD" ? asked : undefined;
  });
  const [search, setSearch] = useState("");
  const [newestFirst, setNewestFirst] = useState(true);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [picking, setPicking] = useState(false);
  // Offered to whoever may put a paper on file, as before (Compliance decide, they don't collect).
  const mayAdd = hasAnyAuthority(useStaffUser(), ...UPLOADS_CLIENT_DOCUMENTS);
  const words = useDebouncedValue(search.trim(), 300);
  const history = useKycDecisions({ tab, decision, query: words || undefined, newestFirst, page, size });
  const shown = history.data?.items ?? [];
  const view = useTableView("kyc-decisions", MOVABLE.map((one) => one.id));
  const drag = useColumnDrag(view);
  const byId = new Map(MOVABLE.map((one) => [one.id, one]));
  const shownColumns = view.shown.map((id) => byId.get(id))
    .filter((one): one is Column => one !== undefined && (!one.tabs || one.tabs.includes(tab)));
  const tabLabel = TABS.find((one) => one.id === tab)?.label ?? "";
  const heading = decision ? decisionLabels[decision] : "Every decision";
  const whose = tab === "WORLD_CHECK" || tab === "PROSPECTS" ? "Prospect" : "Client";
  // The Paper column as wide as the reader dragged it (13 Dec 2026, the user: "us col extendable kr sku").
  const paper = useColumnWidth("kyc-decisions", "what");
  // The column headings stay put while the rows scroll, just under the screen's own heading (13 Dec 2026, the user:
  // "table col na scroll ho", then "Yes, fixed headings"). The heading is pinned 5.75rem from the top and its
  // background reaches 0.75rem below it.
  const screenHeading = useRef<HTMLElement>(null);
  const [headingHeight, setHeadingHeight] = useState(0);
  useEffect(() => {
    const at = screenHeading.current;
    if (!at) return;
    const watch = new ResizeObserver(() => setHeadingHeight(at.offsetHeight));
    watch.observe(at);
    return () => watch.disconnect();
  }, []);
  const stuckAt = `calc(5.75rem + ${headingHeight}px + 0.75rem)`;
  // A table scrolling sideways can't keep its headings in view, so it fits the page: the Paper column is never dragged
  // wider than the room left. Only a window too narrow for the table at all scrolls it sideways.
  const box = useRef<HTMLDivElement>(null);
  const table = useRef<HTMLTableElement>(null);
  const [sideways, setSideways] = useState(false);
  const { width: paperWidth, drag: dragPaper } = paper;
  useLayoutEffect(() => {
    const room = box.current;
    const laid = table.current;
    if (!room || !laid) return;
    // Read when either is first laid out and whenever either changes size: the window, or the column dragged.
    const watch = new ResizeObserver(() => {
      const over = laid.offsetWidth - room.clientWidth;
      if (over > 1 && paperWidth && paperWidth > PAPER_NARROWEST) {
        dragPaper(Math.max(PAPER_NARROWEST, paperWidth - over));
        return;
      }
      setSideways(over > 1);
    });
    watch.observe(room);
    watch.observe(laid);
    return () => watch.disconnect();
  }, [paperWidth, dragPaper]);

  function choose(next: DecisionTaken | undefined) {
    setDecision(next);
    setPage(0);
  }

  /** Where a decision is read again: the paper with its decision, the holder's KYC page, or the World-Check page. */
  function open(row: KycDecisionRow) {
    if (row.subject === "WORLD_CHECK" || row.subject === "WORLD_CHECK_FILE") {
      if (row.prospectId) void navigate(`/kyc/world-check/${row.prospectId}`);
    }
    else if (row.subject === "PAPER" && row.documentId && row.customerId) {
      void navigate(`/kyc/${row.customerId}/documents/${row.documentId}?from=review`);
    }
    else if (row.customerId) {
      void navigate(`/kyc/${row.customerId}?from=review`);
    }
  }

  /** The tab as filtered, every page of it, as CSV: the list report's rows. */
  async function wholeTab() {
    const rows = await everyDecision({ tab, decision, query: words || undefined, newestFirst });
    const header = [whose, "Reference", "Paper", "Kind", "Holder", "Decision", "Remark", "Decided by",
      "Decided on"];
    const lines = rows.map((row) => [row.name, row.reference ?? "", row.what, subjectLabels[row.subject], row.holder ?? "",
      decisionLabels[row.decision], row.remark ?? "", row.decidedBy ?? "", row.decidedAt]);
    return [header, ...lines]
      .map((line) => line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
      .join("\r\n");
  }

  return (
    <div className="space-y-6">
      <header ref={screenHeading} className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-[1.625rem] font-bold">KYC document review</h1>
        <div className="flex flex-wrap items-center gap-3">
          <ListReportButton list={`KYC document review · ${tabLabel}`} load={wholeTab}
            filters={saidFilters({ Decision: decision ? decisionLabels[decision] : "", Search: words })} />
          {mayAdd && tab === "CLIENTS" && <Button onClick={() => setPicking(true)}>Add a document</Button>}
        </div>
      </header>

      <div role="tablist" aria-label="Whose decisions" className="flex w-fit rounded-lg border border-line bg-white p-0.5 text-sm font-semibold">
        {TABS.map((one) => (
          <button key={one.id} type="button" role="tab" aria-selected={tab === one.id}
            onClick={() => {
              setTab(one.id);
              setPage(0);
              if (one.id === "WORLD_CHECK" && decision === "RE_UPLOAD") setDecision(undefined);
            }}
            className={cn("rounded-md px-4 py-1.5", tab === one.id ? "bg-primary-600 text-white" : "text-ink-soft hover:bg-canvas")}>
            {one.label}
          </button>
        ))}
      </div>

      <PickClientDialog
        open={picking}
        onClose={() => setPicking(false)}
        onChoose={(client) => void navigate(`/kyc/${client.id}?from=review`)}
      />

      {history.isError && <Alert tone="danger">{history.error.message}</Alert>}

      <div className={cn("grid gap-4 sm:grid-cols-2", tab === "WORLD_CHECK" ? "xl:grid-cols-3" : "xl:grid-cols-4")}>
        <Tile label="Every decision" count={history.data?.every} note={newestFirst ? "Latest first" : "Oldest first"}
          dot="bg-primary-600" chosen={decision === undefined} onChoose={() => choose(undefined)} />
        <Tile label="Approved" count={history.data?.approved} note="Signed off by Compliance" dot="bg-emerald-500"
          chosen={decision === "APPROVED"} onChoose={() => choose("APPROVED")} />
        <Tile label="Rejected" count={history.data?.rejected} note="Returned with a reason" dot="bg-red-500"
          chosen={decision === "REJECTED"} onChoose={() => choose("REJECTED")} />
        {tab !== "WORLD_CHECK" && (
          <Tile label="Re-upload" count={history.data?.reUpload} note="A better copy asked for" dot="bg-amber-500"
            chosen={decision === "RE_UPLOAD"} onChoose={() => choose("RE_UPLOAD")} />
        )}
      </div>

      <section className="rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
          <h2 className="text-base font-bold">{heading}</h2>
          <div className="flex flex-wrap items-center gap-3">
            <ViewTabs
              views={view.views}
              current={view.current}
              edited={view.current === null ? view.arranged : view.changed}
              onPick={(name) => (name === null ? view.reset() : view.apply(name))}
              onSave={view.saveAs}
              onDelete={view.remove}
              firstLabel="Every decision"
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
            <div className="w-44">
              <label htmlFor="kyc-decisions-order" className="sr-only">Order</label>
              <SelectInput
                id="kyc-decisions-order"
                value={newestFirst ? "newest" : "oldest"}
                onChange={(event) => {
                  setNewestFirst(event.target.value === "newest");
                  setPage(0);
                }}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </SelectInput>
            </div>
            <div className="relative w-72 max-w-full">
              <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
              <TextInput
                aria-label="Search name, paper or person"
                placeholder="Search name, paper or person…"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(0);
                }}
                className="pl-9"
              />
            </div>
          </div>
        </div>

        <div ref={box} className={cn("mt-4", sideways && "overflow-x-auto")}>
          <table ref={table} className="min-w-full text-sm">
            <thead>
              <tr className="text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
                <th scope="col" className={cn(STUCK, "bg-white py-3 pr-4 pl-5")} style={{ top: stuckAt }}>{whose}</th>
                {shownColumns.map((column, at) => (
                  <th
                    key={column.id}
                    scope="col"
                    {...drag.headingProps(column.id)}
                    style={{ top: stuckAt, ...(column.id === "what" && paperWidth ? { width: paperWidth } : {}) }}
                    className={cn(
                      STUCK,
                      "cursor-grab touch-none px-4 py-3 select-none",
                      column.nowrap && "whitespace-nowrap",
                      drag.dragging === column.id && "cursor-grabbing opacity-40",
                      drag.over === column.id ? "bg-primary-50" : "bg-white",
                    )}
                    title={`Drag to move ${column.label}`}
                  >
                    {column.label}
                    <span className="sr-only">
                      , column {at + 1} of {shownColumns.length}. Use the Columns button to move or hide it.
                    </span>
                    {column.id === "what" && (
                      <ColumnEdge label="How wide the Paper column is" width={paperWidth} narrowest={PAPER_NARROWEST}
                        widest={PAPER_WIDEST} onDrag={dragPaper} onSettled={paper.settle} />
                    )}
                  </th>
                ))}
                <th scope="col" className={cn(STUCK, "bg-white py-3 pr-5 pl-4")} style={{ top: stuckAt }}>
                  <span className="sr-only">View</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {history.isPending && (
                <tr>
                  <td colSpan={shownColumns.length + 2} className="px-5 py-10 text-center text-ink-muted">Loading the decisions…</td>
                </tr>
              )}
              {history.data && shown.length === 0 && (
                <tr>
                  <td colSpan={shownColumns.length + 2} className="px-5 py-10 text-center text-ink-muted">
                    {words ? "No decision matches that." : "No decision here yet."}
                  </td>
                </tr>
              )}
              {shown.map((row) => (
                <tr key={row.id} onClick={() => open(row)} className="cursor-pointer align-middle hover:bg-slate-50/60">
                  <td className="py-3 pr-4 pl-5">
                    <div className="flex items-center gap-3">
                      <Avatar name={row.name} />
                      <div className="min-w-0">
                        <span className="block truncate font-semibold">{row.name}</span>
                        {row.reference && <span className="block truncate text-xs text-ink-muted">{row.reference}</span>}
                      </div>
                    </div>
                  </td>
                  {shownColumns.map((column) => (
                    <td key={column.id} className={cn("px-4 py-3", column.nowrap && "whitespace-nowrap", column.tone)}>
                      {column.cell(row, column.id === "what" ? paperWidth : undefined)}
                    </td>
                  ))}
                  <td className="py-3 pr-5 pl-4 text-right">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        open(row);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-slate-50"
                    >
                      View
                      <ChevronRight aria-hidden="true" className="size-3.5" />
                      <span className="sr-only"> {row.what} for {row.name}</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {(history.data?.totalItems ?? 0) > 0 && (
          <div className="border-t border-line px-5 py-3">
            <Pagination
              page={page}
              pageSize={size}
              totalItems={history.data?.totalItems ?? 0}
              onPageChange={setPage}
              pageSizes={PAGE_SIZES}
              onPageSizeChange={(next) => {
                setSize(next);
                setPage(0);
              }}
              noun={["decision", "decisions"]}
            />
          </div>
        )}
      </section>
    </div>
  );
}

/** Where a paper is read. It is served through the API, so every look is recorded against the client. */
function fileHref(documentId: string) {
  return `/api${getReadKycDocumentUrl(documentId).replace("/api", "")}`;
}

/** One of the counts across the top, which also chooses what the table below shows. */
function Tile({
  label,
  count,
  note,
  dot,
  chosen,
  onChoose,
}: {
  label: string;
  count: number | undefined;
  note: string;
  dot: string;
  chosen: boolean;
  onChoose: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onChoose}
      className={cn(
        "rounded-2xl border bg-white px-6 py-5 text-left transition-colors",
        chosen ? "border-primary-600 ring-1 ring-primary-600/20" : "border-line hover:border-primary-100",
      )}
    >
      <div className="flex items-center justify-between">
        <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</p>
        <span aria-hidden="true" className={cn("size-2 rounded-full", dot)} />
      </div>
      <p className="mt-1 text-2xl font-bold tabular-nums">{count ?? "—"}</p>
      <p className="mt-0.5 text-xs text-ink-muted">{note}</p>
    </button>
  );
}
