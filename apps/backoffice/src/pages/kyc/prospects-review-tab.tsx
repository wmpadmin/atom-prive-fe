import type { ProspectQueue, ProspectReviewRow } from "@atomprive/api-client/backoffice";
import { Avatar, Badge, Button, SelectInput, TextInput, cn } from "@atomprive/ui";
import { ChevronRight, Search } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router";
import { ColumnPicker } from "../../components/column-picker";
import { ViewTabs } from "../../components/view-tabs";
import { useColumnDrag } from "../../lib/column-drag";
import { formatRelative } from "../../lib/labels";
import { defaultPageSize } from "../../lib/page-sizes";
import { PagedFooter } from "../../lib/paged-rows";
import { useTableView } from "../../lib/table-view";
import { reviewStateLabels, reviewStateTones } from "./kyc-labels";
import { ProspectDecisionPanel } from "./prospect-decision-panel";
import { useKycNews } from "./kyc-news";
import { NewTag } from "./kyc-news-marks";
import { formsWaitingOf, prospectWaits } from "./compliance-waiting";
import { spreadOver } from "./column-spread";

/** Only what waits on Compliance's decision (12 Dec 2026); what was decided is on KYC document review. */
const STANDINGS = [
  { id: "", label: "Every prospect waiting" },
  { id: "PAPERS", label: "Papers to check" },
  { id: "WEALTH_FORMS", label: "Wealth or forms" },
  { id: "READY", label: "Ready for your decision" },
] as const;

/** What a cell may open (8 Dec 2026): one holder's KYC file, from the row's status. */
type Acts = { open: (row: ProspectReviewRow, holder: string | null) => void };

type Column = { id: string; label: string; nowrap?: boolean; cell: (row: ProspectReviewRow, act: Acts) => ReactNode };

/** One holder's papers with nothing on file (8 Dec 2026). Read by shape until the API client is next generated. */
type HolderStill = { customerId: string; name: string; papers: string[]; wealth?: string | null };
const stillOf = (row: ProspectReviewRow) => (row as ProspectReviewRow & { stillByHolder?: HolderStill[] }).stillByHolder ?? [];

/**
 * One status for the whole prospect, every holder's papers and wealth tables together (8 Dec 2026, the user): Pending
 * while anything sent waits on Compliance, else Rejected while a paper's latest copy is turned down, else Approved; with
 * the holder it is about, whose file it opens.
 */
function standingOf(row: ProspectReviewRow): { label: string; tone: "warning" | "danger" | "success"; holder: string | null } | null {
  // Whose paper it is, read by shape until the API client is next generated.
  const whose = (paper: ProspectReviewRow["papers"][number]) =>
    (paper as { customerId?: string | null }).customerId ?? row.customerId ?? null;
  const waiting = row.papers.find((paper) => paper.reviewState === "AWAITING_REVIEW");
  if (waiting || row.wealthWaiting) return { label: "Pending", tone: "warning", holder: waiting ? whose(waiting) : row.customerId ?? null };
  const latest = new Map<string, ProspectReviewRow["papers"][number]>();
  for (const paper of row.papers) {
    const was = latest.get(paper.title);
    if (!was || (paper.sentAt ?? "") > (was.sentAt ?? "")) latest.set(paper.title, paper);
  }
  const back = [...latest.values()].find((paper) => paper.reviewState === "REJECTED" || paper.reviewState === "RE_UPLOAD_REQUESTED");
  if (back) return { label: "Rejected", tone: "danger", holder: whose(back) };
  // A wealth table Compliance rejected (8 Dec 2026), back with the desk.
  const table = stillOf(row).find((one) => one.wealth === "Rejected");
  if (table) return { label: "Rejected", tone: "danger", holder: table.customerId };
  return row.papers.length > 0 ? { label: "Approved", tone: "success", holder: row.customerId ?? null } : null;
}

const state = (value: string) => value as keyof typeof reviewStateTones;

/** How many paper names a row shows before "+N more" (24 Nov 2026). */
const FOLDED_NAMES = 2;

/** One thing the prospect sent: each paper, and the wealth table while it waits. */
type Sent = { title: string; reviewState: string; sentAt?: string | null };

/** The wealth table's own state in the lists (8 Dec 2026): sent, not a paper awaiting review. */
const WEALTH_SENT = "WEALTH_SENT";

function sentBy(row: ProspectReviewRow): Sent[] {
  // The latest sent first (13 Dec 2026, the user: "uploaded col should show the recent doc", then "Only papers, latest
  // first"), so the two names shown are what came in last; the list behind "+N more" in the same order.
  const papers: Sent[] = row.papers.map((paper) => ({ title: paper.title, reviewState: paper.reviewState, sentAt: paper.sentAt }))
    .sort((one, other) => (other.sentAt ?? "").localeCompare(one.sentAt ?? ""));
  return row.wealthWaiting ? [...papers, { title: "Wealth table", reviewState: WEALTH_SENT, sentAt: null }] : papers;
}

/**
 * A small list floating over the table (24 Nov 2026), so the row keeps its height however long the list is. Fixed to the
 * page rather than to the cell, so the table's own scrolling does not cut it off; closed by a press elsewhere, Escape or
 * a scroll of the page. Opening it does not open the row. Its own list scrolls (13 Dec 2026, the user: "these are not
 * scrollable": a scroll inside it used to close it).
 */
function Floating({ trigger, triggerClass, label, children }: {
  trigger: ReactNode;
  triggerClass: string;
  label: string;
  children: ReactNode;
}) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null);
    const away = (event: PointerEvent) => { if (!box.current?.contains(event.target as Node)) close(); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    const scrolled = (event: Event) => { if (!box.current?.contains(event.target as Node)) close(); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", scrolled, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", scrolled, true);
    };
  }, [at]);
  return (
    <>
      <button type="button" aria-expanded={at !== null}
        onClick={(event) => {
          event.stopPropagation();
          const place = event.currentTarget.getBoundingClientRect();
          setAt((was) => (was ? null : { left: Math.min(place.left, window.innerWidth - 440), top: place.bottom + 6 }));
        }}
        className={triggerClass}>
        {trigger}
      </button>
      {at && createPortal(
        <div ref={box} role="dialog" aria-label={label} onClick={(event) => event.stopPropagation()}
          style={{ left: Math.max(8, at.left), top: at.top }}
          className="fixed z-50 max-h-80 w-[26rem] overflow-y-auto overscroll-contain rounded-xl border border-line bg-white p-3 shadow-lg">
          {children}
        </div>,
        document.body,
      )}
    </>
  );
}

/** "+N more" (24 Nov 2026): every paper the prospect sent, with its state and when it came. */
function MorePapers({ sent, more }: { sent: Sent[]; more: number }) {
  return (
    <Floating trigger={`+${more} more`} label="Every paper sent"
      triggerClass="shrink-0 font-semibold whitespace-nowrap text-primary-700 hover:underline">
      <ul className="divide-y divide-line text-sm">
        {sent.map((one, index) => (
          <li key={`${one.title}-${index}`} className="flex items-center justify-between gap-3 py-1.5">
            <span className="min-w-0 truncate font-medium text-ink-soft" title={one.title}>{one.title}</span>
            <span className="flex shrink-0 items-center gap-2">
              {one.reviewState === WEALTH_SENT ? <Badge tone="info">Sent</Badge> : (
                <Badge tone={reviewStateTones[state(one.reviewState)] ?? "info"}>
                  {reviewStateLabels[state(one.reviewState)] ?? one.reviewState}
                </Badge>
              )}
              <span className="w-20 text-right text-xs whitespace-nowrap text-ink-muted tabular-nums">
                {one.sentAt ? formatRelative(one.sentAt) : "—"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Floating>
  );
}

/**
 * Still to upload (8 Dec 2026): each holder with papers that have nothing on file, and how many; every joint holder owes
 * the whole checklist of their own. The list floats over the table, holder by holder.
 */
function StillToUpload({ still }: { still: HolderStill[] }) {
  // Each holder's own wealth table is owed too (8 Dec 2026): it comes first in their list.
  const one = (holder: HolderStill, short: boolean) => {
    const count = holder.papers.length;
    const papers = count === 0 ? "" : short ? `${count}` : `${count} paper${count === 1 ? "" : "s"}`;
    const wealth = holder.wealth ? (short ? "wealth" : "wealth table") : "";
    return `${holder.name} · ${[papers, wealth].filter(Boolean).join(" + ")}`;
  };
  const said = still.length === 1 ? one(still[0], false) : still.map((holder) => one(holder, true)).join(", ");
  return (
    <Floating trigger={said} label="Papers still to upload"
      triggerClass="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-amber-800 underline decoration-dotted underline-offset-2 hover:bg-amber-100">
      <div className="space-y-3">
        {still.map((holder) => (
          <div key={holder.customerId}>
            <p className="flex justify-between text-2xs font-semibold tracking-wider text-ink-muted uppercase">
              <span>Still to upload · {holder.name}</span><span className="tabular-nums">{holder.papers.length + (holder.wealth ? 1 : 0)}</span>
            </p>
            <ul className="mt-1 divide-y divide-line text-sm">
              {holder.wealth && (
                <li className="flex items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 truncate font-medium text-ink-soft">Wealth table</span>
                  <Badge tone="warning">{holder.wealth}</Badge>
                </li>
              )}
              {holder.papers.map((title, index) => (
                <li key={`${title}-${index}`} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 truncate font-medium text-ink-soft" title={title}>{title}</span>
                  <Badge tone="warning">Not uploaded</Badge>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Floating>
  );
}

/**
 * The same columns as the clients in review, read off what the prospect sent to Compliance. One line a prospect
 * (24 Nov 2026), whatever they sent: the first two names with "+N more", a count per state and when the latest came in.
 */
const MOVABLE: Column[] = [
  {
    id: "uploaded",
    label: "Uploaded",
    cell: (row) => {
      const sent = sentBy(row);
      if (sent.length === 0) return <span className="text-ink-muted">Nothing sent yet</span>;
      const more = sent.length - FOLDED_NAMES;
      return (
        <span className="flex max-w-xs items-center gap-1.5 xl:max-w-sm">
          <span className="truncate font-semibold text-ink-soft">{sent.slice(0, FOLDED_NAMES).map((one) => one.title).join(", ")}</span>
          {more > 0 && <MorePapers sent={sent} more={more} />}
        </span>
      );
    },
  },
  {
    id: "review",
    label: "This paper",
    cell: (row, act) => {
      // One status for every holder together (8 Dec 2026); it opens the holder it is about.
      const stands = standingOf(row);
      if (!stands) return <span className="text-ink-muted">Nothing to look at</span>;
      return (
        <button type="button" onClick={(event) => { event.stopPropagation(); act.open(row, stands.holder); }}
          className="rounded-md hover:opacity-80">
          <Badge tone={stands.tone}>{stands.label}</Badge>
        </button>
      );
    },
  },
  {
    id: "still",
    label: "Still to upload",
    nowrap: true,
    cell: (row) => {
      const still = stillOf(row);
      return still.length === 0 ? <span className="text-ink-muted">—</span> : <StillToUpload still={still} />;
    },
  },
  {
    id: "putOnFile",
    label: "Put on file",
    nowrap: true,
    cell: (row) => {
      const latest = row.papers.map((paper) => paper.sentAt).filter((at): at is string => !!at).sort().at(-1);
      return latest ? <span className="whitespace-nowrap text-ink-soft tabular-nums">latest {formatRelative(latest)}</span>
        : <span className="text-ink-muted">—</span>;
    },
  },
];

// Opened as a client's KYC file is (24 Nov 2026): what the KYC waits on and every paper sent, decided there.
const documentsOf = (row: ProspectReviewRow) =>
  row.customerId ? `/kyc/${row.customerId}?from=queue` : `/prospective-clients/${row.prospectId}?tab=documents`;

/** Under the name, only what kind of client (8 Dec 2026, the user: the name and its category, nothing more). */
function who(row: ProspectReviewRow) {
  return row.clientType === "ENTITY" ? "Entity" : "Individual";
}

/**
 * The Prospective clients tab of the KYC review queue (24 Nov 2026), laid out exactly as the All clients tab: the
 * counts, search and a filter, then the prospects in review with the same columns, views and column picker. A row opens
 * the prospect's Documents tab, where each paper is decided. Since 12 Dec 2026 only the prospects waiting on
 * Compliance's decision (the user: the queue holds what is still to decide); the approved ones and the papers turned
 * down are on KYC document review.
 *
 * Above them (24 Nov 2026), the prospects ready for Compliance's final decision: Review and decide opens a side panel
 * with their papers, the wealth sheet and Approve everything, since Compliance do not see the prospect's own tabs.
 */
export function ProspectsReviewTab({ data, failed }: { data?: ProspectQueue; failed?: string }) {
  const navigate = useNavigate();
  const [deciding, setDeciding] = useState<ProspectReviewRow | null>(null);
  // Prospects with something new to this Compliance reader (9 Dec 2026).
  const fresh = new Set(useKycNews().data?.prospects ?? []);
  const acts: Acts = { open: (row, holder) => void navigate(holder ? `/kyc/${holder}?from=queue` : documentsOf(row)) };
  const [typed, setTyped] = useState("");
  const [standing, setStanding] = useState("");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<number>(defaultPageSize);
  const view = useTableView("kyc-queue-prospects", MOVABLE.map((one) => one.id));
  const drag = useColumnDrag(view);
  const byId = new Map(MOVABLE.map((one) => [one.id, one]));
  const shownColumns = view.shown.map((id) => byId.get(id)).filter((one) => one !== undefined);
  // The first column, the ones chosen, and Open at the end (12 Dec 2026).
  const spread = spreadOver(shownColumns.length + 2);

  const all = (data?.items ?? []).filter(prospectWaits);
  const words = typed.trim().toLowerCase();
  const matches = all.filter((row) =>
    (!words || row.fullName.toLowerCase().includes(words) || row.reference.toLowerCase().includes(words))
    && (standing === "" || (standing === "PAPERS" ? row.toCheck > 0
      : standing === "WEALTH_FORMS" ? row.wealthWaiting || formsWaitingOf(row) > 0
      : row.readyToDecide)));
  // Every paper approved and the wealth sent (24 Nov 2026): the server says so, by the rule Approve everything checks.
  const ready = matches.filter((row) => row.readyToDecide);
  const inReview = matches.filter((row) => !row.readyToDecide);
  const rows = inReview.slice(page * size, page * size + size);

  return (
    <div className="space-y-6">
      {failed && <p className="rounded-2xl border border-red-200 bg-red-50 px-5 py-3 text-sm text-red-700">{failed}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Waiting" count={data ? all.length : undefined} hint="On your decision" />
        <Tile label="Papers to check" count={data?.toCheck} hint="Sent and not decided yet" />
        <Tile label="Wealth or forms" count={data ? all.filter((row) => row.wealthWaiting || formsWaitingOf(row) > 0).length : undefined}
          hint="Sent and not decided yet" />
        <Tile label="Ready" count={data ? all.filter((row) => row.readyToDecide).length : undefined} hint="For your final decision" />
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

      {ready.length > 0 && (
        <section className="rounded-2xl border-2 border-primary-300 bg-white" aria-labelledby="ready-to-decide">
          <div className="px-5 pt-5">
            {/* No line under the heading (10 Dec 2026): it still offered "ask for documents", gone from the decision box since 8 Dec. */}
            <h2 id="ready-to-decide" className="text-sm font-bold">Ready for your decision</h2>
          </div>
          <ul className="mt-3 divide-y divide-line">
            {ready.map((row) => (
              <li key={row.prospectId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={row.fullName} />
                  <div className="min-w-0">
                    <span className="block font-semibold">{row.fullName}</span>
                    <span className="block text-xs text-ink-muted">
                      {row.reference} · {row.papersIn} of {row.papersRequired} papers approved
                      {row.wealthWaiting ? " · wealth sheet waiting" : ""}
                    </span>
                  </div>
                </div>
                <Button size="sm" onClick={() => setDeciding(row)}>Review and decide</Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
          <div>
            <h2 className="text-sm font-bold">Waiting on your decision</h2>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ViewTabs
              views={view.views}
              current={view.current}
              edited={view.current === null ? view.arranged : view.changed}
              onPick={(name) => (name === null ? view.reset() : view.apply(name))}
              onSave={view.saveAs}
              onDelete={view.remove}
              firstLabel="Everyone in review"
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
            <thead>
              <tr className="border-b border-line text-left text-xs font-semibold tracking-wider text-ink-muted uppercase">
                <th scope="col" className="py-3 pr-4 pl-5" style={spread}>Prospect</th>
                {shownColumns.map((column, at) => (
                  <th key={column.id} scope="col" {...drag.headingProps(column.id)} style={spread} title={`Drag to move ${column.label}`}
                    className={cn("cursor-grab touch-none px-4 py-3 select-none", column.nowrap && "whitespace-nowrap",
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
              {!data && !failed && (
                <tr><td colSpan={shownColumns.length + 2} className="px-5 py-10 text-center text-ink-muted">Loading the queue…</td></tr>
              )}
              {data && rows.length === 0 && (
                <tr><td colSpan={shownColumns.length + 2} className="px-5 py-10 text-center text-ink-muted">
                  {words || standing ? "No prospect matches that."
                    : "No prospect is waiting on your decision."}
                </td></tr>
              )}
              {rows.map((row) => (
                <tr key={row.prospectId} onClick={() => void navigate(documentsOf(row))} className="cursor-pointer align-middle hover:bg-canvas/60">
                  <td className="py-3 pr-4 pl-5">
                    <div className="flex items-center gap-3">
                      <Avatar name={row.fullName} />
                      <div className="min-w-0">
                        <span className="flex items-center gap-2 font-semibold whitespace-nowrap">
                          {row.fullName}
                          {fresh.has(row.prospectId) && <NewTag />}
                        </span>
                        <span className="block text-xs text-ink-muted">{who(row)}</span>
                      </div>
                    </div>
                  </td>
                  {shownColumns.map((column) => (
                    <td key={column.id} className={cn("px-4 py-3", column.nowrap && "whitespace-nowrap")}>{column.cell(row, acts)}</td>
                  ))}
                  <td className="py-3 pr-5 pl-4 text-right">
                    <span className="inline-flex items-center gap-0.5 text-sm font-semibold whitespace-nowrap text-primary-700">
                      Open<ChevronRight aria-hidden="true" className="size-4" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {inReview.length > 0 && (
          <PagedFooter noun={["prospect", "prospects"]}
            paged={{ page, size, total: inReview.length, onPage: setPage, onSize: (next) => { setSize(next); setPage(0); } }} />
        )}
      </section>

      {deciding && <ProspectDecisionPanel row={deciding} onClose={() => setDeciding(null)} />}
    </div>
  );
}

function Tile({ label, count, hint }: { label: string; count?: number; hint: string }) {
  return (
    <div className="rounded-2xl border border-line bg-white px-5 py-4">
      <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</p>
      <p className="mt-1 text-3xl font-bold text-ink">{count ?? "—"}</p>
      <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>
    </div>
  );
}
