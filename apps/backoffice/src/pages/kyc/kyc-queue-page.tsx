import { ApiError } from "@atomprive/api-client";
import {
  useListExpiredClients,
  useListOnboardingCases,
  useListProspectsForReview,
  type CasePage,
  type ProspectQueue,
  type ExpiredClient,
  type ReviewRow,
} from "@atomprive/api-client/backoffice";
import { Alert, Avatar, Badge, SelectInput, TextInput, cn } from "@atomprive/ui";
import { keepPreviousData } from "@tanstack/react-query";
import { ChevronRight, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useStaffUser } from "../../auth/session";
import { ColumnPicker } from "../../components/column-picker";
import { ViewTabs } from "../../components/view-tabs";
import { useColumnDrag } from "../../lib/column-drag";
import { useTableView } from "../../lib/table-view";
import { formatRelative } from "../../lib/labels";
import { defaultPageSize } from "../../lib/page-sizes";
import { PagedFooter } from "../../lib/paged-rows";
import { hasAuthority } from "../../lib/permissions";
import { useDebouncedValue } from "../../lib/use-debounced-value";
import { clientTypeLabels } from "../clients/client-labels";
import { countryName } from "../../lib/countries";
import { standingLabels, standings } from "./kyc-labels-review";
import { reviewStateLabels, reviewStateTones } from "./kyc-labels";
import { ProspectsReviewTab } from "./prospects-review-tab";
import { DueAgainTab } from "./due-again-tab";
import { useDueAgain } from "./fresh-copies";
import { useKycNews } from "./kyc-news";
import { DecisionsPending, NewOnTab, NewTag } from "./kyc-news-marks";
import { useWorldCheckDecided, useWorldCheckWaiting } from "./world-check";
import { WorldCheckTab } from "./world-check-tab";
import { prospectWaits, useClientsWaiting, useDecisionsPending } from "./compliance-waiting";
import { spreadOver } from "./column-spread";

/**
 * The queue Compliance work through: the clients whose KYC is pending.
 *
 * <p>Pending means somebody has sent something in and the firm has not decided yet, which is what there is to
 * work through. A client who has sent nothing is not here — there is nothing to decide on — and nor is one
 * already settled.
 *
 * <p>The papers themselves are decided on one by one on KYC document review; a form is read rather than decided
 * on here, since a filled-in form goes to the client's relationship manager to be signed.
 */
/** One column of the queue a reader may move: its heading, and what it draws on a row. */
type Column = {
  id: string;
  label: string;
  nowrap?: boolean;
  tone?: string;
  cell: (row: ReviewRow) => ReactNode;
};

/**
 * The columns a reader may move and take off, in the order the firm wrote them.
 *
 * <p>The client is not among them, and neither is the way in at the end: a row with no client on it does
 * not say whose KYC is waiting, and an action with no heading cannot be dragged or found in a list.
 */
const MOVABLE: Column[] = [
  // The first two are different questions, and a row that answered only one of them read as though a
  // client who had sent something had sent nothing. What is here to be looked at, and what is still to
  // come — so either may be taken off, but neither stands for the other.
  // Three columns read across one another — "Uploaded" and "This paper" here, "Put on file" at the end
  // of the row — each drawing one line per paper in the same order, so a row says what arrived, what
  // became of it, and when. Three rather than one because they are three questions, a reader wants to
  // run their eye down any one of them, and the firm can take off the ones it does not use. The dates
  // sit last at the firm's asking: what a paper is and where it has got to are what the queue is worked
  // on, and the day it landed is read once those two have been.
  {
    id: "uploaded",
    label: "Uploaded",
    cell: (row) => (row.papers.length > 0 ? (
      <ul className="space-y-0.5">
        {row.papers.map((paper, at) => (
          <li key={`${paper.kindTitle}-${at}`} className="font-semibold whitespace-nowrap text-ink-soft">
            {paper.kindTitle}
          </li>
        ))}
      </ul>
    ) : (
      <span className="text-ink-muted">Nothing sent yet</span>
    )),
  },
  {
    id: "review",
    // Named for what it is about rather than for what it is. Headed "Review" it sat two columns from
    // "Status" and the two read as one fact told twice: a reader cannot see from the words that one is
    // this paper and the other is the client. Most of the time they agree, which is what made it look
    // like a repeat; the times they do not are the times somebody needs the row.
    label: "This paper",
    cell: (row) => (row.papers.length > 0 ? (
      <ul className="space-y-0.5">
        {row.papers.map((paper, at) => (
          <li key={`${paper.kindTitle}-${at}`}>
            {/* Approved but past its date: it no longer counts as in, so it must not read as plain Approved. */}
            {paper.reviewState === "APPROVED" && paper.expired ? (
              <Badge tone="danger">Approved · expired</Badge>
            ) : (
              <Badge tone={reviewStateTones[paper.reviewState]}>{reviewStateLabels[paper.reviewState]}</Badge>
            )}
          </li>
        ))}
      </ul>
    ) : (
      <span className="text-ink-muted">Nothing to look at</span>
    )),
  },
  {
    // How far off the client is, beside what they owe next. One paper named says nothing about whether it
    // is the last of three or the first of six, and reading that off the row is the whole reason somebody
    // opens a client they then have nothing to do on.
    id: "checklist",
    label: "Papers in",
    nowrap: true,
    cell: (row) => {
      const done = row.papersRequired > 0 && row.papersIn === row.papersRequired;
      return (
        <span className="flex items-center gap-2 whitespace-nowrap">
          <span className={cn("font-semibold tabular-nums", done ? "text-emerald-700" : "text-ink-soft")}>
            {row.papersIn} of {row.papersRequired}
          </span>
          {/* Said as a bar as well as a figure, because a queue is scanned rather than read: three rows
              at "1 of 3" and one at "3 of 3" is a shape before it is a number. */}
          <span aria-hidden="true" className="flex gap-0.5">
            {Array.from({ length: row.papersRequired }, (_, at) => (
              <span
                key={at}
                className={cn("h-1.5 w-3 rounded-full", at < row.papersIn ? "bg-emerald-500" : "bg-slate-200")}
              />
            ))}
          </span>
        </span>
      );
    },
  },
  {
    id: "putOnFile",
    label: "Put on file",
    nowrap: true,
    cell: (row) => (row.papers.length > 0 ? (
      <ul className="space-y-0.5">
        {row.papers.map((paper, at) => (
          <li key={`${paper.kindTitle}-${at}`} className="whitespace-nowrap text-ink-soft tabular-nums">
            {formatRelative(paper.uploadedAt)}
          </li>
        ))}
      </ul>
    ) : (
      <span className="text-ink-muted">—</span>
    )),
  },
];

export function KycReviewQueuePage() {
  // Operations follow the same queue to see where a client has got to; the decision is Compliance's.
  const decides = hasAuthority(useStaffUser(), "APPROVE_ONBOARDING:CHANGE");
  const [typed, setTyped] = useState("");
  const [standing, setStanding] = useState("");
  const query = useDebouncedValue(typed, 250);
  // The server pages this queue itself and always had the page and the size to take; the screen asked for
  // fifty in one go and then drew no footer at all, so a fifty-first client in review was off the end of a
  // table that said nothing about having an end. The reader's own page is asked for instead.
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<number>(defaultPageSize);
  // Only the clients waiting on Compliance's decision (12 Dec 2026): what was decided is on KYC document review.
  const queue = useClientsWaiting(
    { query: query || undefined, standing: (standing || undefined) as never, page, size },
    { placeholderData: keepPreviousData },
  );
  // The cases whose papers are all in and which are waiting on the signature that activates the client.
  // A different question from the queue above, and a different table: that one is papers being reviewed,
  // this one is clients already reviewed and waiting on somebody. Asked only of whoever may sign, since
  // nobody else can act on it.
  const signing = useListOnboardingCases<CasePage, ApiError>(
    { signOff: "AWAITING", page: 0, size: 50 },
    { query: { enabled: decides, placeholderData: keepPreviousData } },
  );
  const awaiting = signing.data?.items ?? [];
  // Prospective clients whose documents or wealth table were sent to Compliance and wait on a decision
  // (24 Nov 2026). They are decided on the prospect's own Documents tab; this is the door to it.
  const prospects = useListProspectsForReview<ProspectQueue, ApiError>();
  const waitingProspects = (prospects.data?.items ?? []).filter(prospectWaits).length;
  // World-Check first (10 Dec 2026): a prospect just added waits for Compliance before anyone opens it. Compliance's
  // own tab, first, and the one the queue opens on for Compliance even when nothing waits (12 Dec 2026, the user:
  // "here by default world check tab should open").
  const atCompliance = useStaffUser().activeRole === "COMPLIANCE";
  const worldCheck = useWorldCheckWaiting(atCompliance);
  // Counted on the tab with the prospects cleared whose files from the desk wait for an answer (11 Dec 2026).
  const worldCheckDecided = useWorldCheckDecided(atCompliance);
  const worldCheckToDo = (worldCheck.data?.length ?? 0) + (worldCheckDecided.data?.filter((one) => one.filesWaiting > 0).length ?? 0);
  const location = useLocation();
  const tabIn = (search: string) => {
    const said = new URLSearchParams(search).get("tab");
    return said === "clients" ? "CLIENTS" as const : said === "due" ? "DUE" as const : said === "pc" ? "PC" as const
      : said === "world-check" ? "WC" as const : null;
  };
  const [asked, setTab] = useState<"WC" | "PC" | "CLIENTS" | "DUE" | null>(() => tabIn(location.search));
  // A bell link naming a tab (?tab=world-check) moves to it when the queue is already open (10 Dec 2026).
  const [searchSeen, setSearchSeen] = useState(location.search);
  if (location.search !== searchSeen) {
    setSearchSeen(location.search);
    const said = tabIn(location.search);
    if (said) setTab(said);
  }
  const tab = asked ?? (atCompliance ? "WC" : "PC");
  // Whose final decision waits on Compliance, for the warning sign at the top right (14 Dec 2026).
  const deciding = useDecisionsPending(true);
  // Papers due again within 30 days or overdue (26 Nov 2026), counted on the tab.
  const dueAgain = useDueAgain();
  // Clients who were approved and whose paper has since run out. Not pending, so not in the queue below, and
  // no longer settled either: without this box they were on no list anywhere.
  const expired = useListExpiredClients<ExpiredClient[], ApiError>();
  const lapsed = expired.data ?? [];
  // What is new to this Compliance reader (9 Dec 2026): counted on each tab, marked on each row.
  const news = useKycNews();
  const freshClients = new Set(news.data?.clients ?? []);

  const rows = queue.data?.items ?? [];
  const found = queue.data?.totalItems ?? 0;
  const view = useTableView("kyc-queue", MOVABLE.map((one) => one.id));
  const drag = useColumnDrag(view);
  const byId = new Map(MOVABLE.map((one) => [one.id, one]));
  const shownColumns = view.shown.map((id) => byId.get(id)).filter((one) => one !== undefined);
  // The first column, the ones chosen, and Open at the end (12 Dec 2026).
  const spread = spreadOver(shownColumns.length + 2);

  return (
    <div className="space-y-6">
      {/* Only what waits on Compliance's decision (12 Dec 2026); what was decided is on KYC document review. */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[1.625rem] font-bold">KYC review queue</h1>
        <DecisionsPending names={deciding} onOpen={() => setTab("PC")} />
      </header>

      {/* Two queues (24 Nov 2026): prospective clients, whose papers are decided before they become clients, and
          the clients themselves, whose papers are kept current afterwards; and since 26 Nov 2026 what is due again. */}
      <div role="tablist" aria-label="Whose KYC" className="flex w-fit rounded-lg border border-line bg-white p-0.5 text-sm font-semibold">
        {([
          ...(atCompliance ? [["WC", `World-Check${worldCheckToDo ? ` (${worldCheckToDo})` : ""}`, news.data?.worldCheck?.length ?? 0] as const] : []),
          ["PC", `Prospective clients${waitingProspects ? ` (${waitingProspects})` : ""}`, news.data?.prospects.length ?? 0],
          ["CLIENTS", `All clients${queue.data?.waiting ? ` (${queue.data.waiting})` : ""}`, freshClients.size],
          ["DUE", `Due again${dueAgain.data?.length ? ` (${dueAgain.data.length})` : ""}`, 0],
        ] as const).map(([id, label, fresh]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={cn("inline-flex items-center gap-2 rounded-md px-4 py-1.5",
              tab === id ? "bg-primary-600 text-white" : "text-ink-soft hover:bg-canvas")}>
            {label}
            {fresh > 0 && <NewOnTab count={fresh} on={tab === id} />}
          </button>
        ))}
      </div>

      {tab === "WC" ? (
        <WorldCheckTab rows={worldCheck.data} failed={worldCheck.isError ? worldCheck.error.message : undefined} />
      ) : tab === "DUE" ? (
        <DueAgainTab lines={dueAgain.data} failed={dueAgain.isError ? dueAgain.error.message : undefined} />
      ) : tab === "PC" ? (
        <ProspectsReviewTab data={prospects.data} failed={prospects.isError ? prospects.error.message : undefined} />
      ) : (
      <>
      {queue.isError && <Alert tone="danger">{queue.error.message}</Alert>}

      {/* Only what waits on the decision (12 Dec 2026): Rejected and Re-upload are on KYC document review. */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label="Waiting" count={queue.data?.waiting} hint="A paper in review, or ready to decide" />
        <Tile label="Ready" count={queue.data?.readyForDecision} hint="Every paper in and approved" />
        <Tile label="Expiring" count={queue.data?.expiring} hint="A paper lapses within 30 days" />
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-60 flex-1">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
          <TextInput
            id="kyc-search"
            value={typed}
            // Back to the first page, because narrowing a long queue from page four otherwise leaves the
            // reader standing past the end of what is left and reading an empty table.
            onChange={(event) => {
              setTyped(event.target.value);
              setPage(0);
            }}
            placeholder="Search clients"
            className="pl-9"
            aria-label="Search clients"
          />
        </div>
        <SelectInput
          id="kyc-standing"
          value={standing}
          onChange={(event) => {
            setStanding(event.target.value);
            setPage(0);
          }}
          aria-label="Filter by where the client stands"
          className="w-56"
        >
          <option value="">Every client waiting</option>
          {standings.filter((one) => one === "READY" || one === "IN_REVIEW").map((one) => (
            <option key={one} value={one}>
              {standingLabels[one]}
            </option>
          ))}
        </SelectInput>
      </div>

      {/* The sign-off had no door. Approving a client's papers is on this screen and reachable; signing
          their KYC off — the act that activates them — lived on a case screen with no menu entry, no link
          and no button anywhere, reached only by a bell notification somebody happened to get or by
          typing an address with a case id they had no way to look up. It is the end of the job this queue
          is the start of, so it belongs at the top of it. */}
      {decides && awaiting.length > 0 && (
        <section className="rounded-2xl border border-amber-300 bg-amber-50/60">
          <div className="px-5 pt-5">
            <h2 className="text-sm font-bold">Awaiting your sign-off</h2>
            <p className="mt-0.5 text-xs text-ink-soft">
              {awaiting.length === 1
                ? "One client has every paper in and approved, and is waiting on the signature that activates them."
                : `${awaiting.length} clients have every paper in and approved, and are waiting on the signature that activates them.`}
            </p>
          </div>
          <ul className="mt-3 divide-y divide-amber-200/70">
            {awaiting.map((one) => (
              <li key={one.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={one.clientName} photo={one.clientPhoto} />
                  <div className="min-w-0">
                    <span className="block font-semibold">{one.clientName}</span>
                    <span className="block text-xs text-ink-muted">
                      {clientTypeLabels[one.clientType]}
                      {one.relationshipManager && ` · ${one.relationshipManager.fullName}`}
                      {` · updated ${formatRelative(one.updatedAt)}`}
                    </span>
                  </div>
                </div>
                <Link
                  to={`/kyc/cases/${one.id}`}
                  className="text-sm font-semibold text-primary-700 hover:underline"
                >
                  Open and sign off
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {expired.isError && <Alert tone="danger">{expired.error.message}</Alert>}
      {lapsed.length > 0 && (
        <section className="rounded-2xl border border-red-200 bg-red-50/60">
          <div className="px-5 pt-5">
            <h2 className="text-sm font-bold">KYC expired</h2>
            <p className="mt-0.5 text-xs text-ink-soft">
              {lapsed.length === 1
                ? "One client was fully approved, but a paper has since passed its expiry date. They need a current copy before their KYC is valid again."
                : `${lapsed.length} clients were fully approved, but a paper has since passed its expiry date. They need a current copy before their KYC is valid again.`}
            </p>
          </div>
          <ul className="mt-3 divide-y divide-red-200/70">
            {lapsed.map((one) => <Lapsed key={one.customerId} client={one} />)}
          </ul>
        </section>
      )}

      <section className="rounded-2xl border border-line bg-white">
        {/* Which of their arrangements a reader is in sits on the card's own line, above the table it
            describes and beside the name of it. */}
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
          <div>
            <h2 className="text-sm font-bold">Clients in review</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              {queue.data
                ? `${queue.data.totalItems} client${queue.data.totalItems === 1 ? "" : "s"} pending. A client is ready to decide on once every paper on their checklist is in and approved.`
                : "A client is ready to decide on once every paper on their checklist is in and approved."}
            </p>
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
                <th scope="col" className="py-3 pr-4 pl-5" style={spread}>Client</th>
                {shownColumns.map((column, at) => (
                  <th
                    key={column.id}
                    scope="col"
                    {...drag.headingProps(column.id)}
                    style={spread}
                    className={cn(
                      "cursor-grab touch-none px-4 py-3 select-none",
                      column.nowrap && "whitespace-nowrap",
                      drag.dragging === column.id && "cursor-grabbing opacity-40",
                      drag.over === column.id && "bg-primary-50",
                    )}
                    title={`Drag to move ${column.label}`}
                  >
                    {column.label}
                    <span className="sr-only">
                      , column {at + 1} of {shownColumns.length}. Use the Columns button to move or hide it.
                    </span>
                  </th>
                ))}
                {/* The spare width goes to this last column, so the others keep their own width instead of spreading out (12 Dec 2026, the user: "why is it too wide?" → "Columns too spread out"); each column about 14rem wide (less when they would not fit), so the headings read as columns, not run together (same day: "yeh sab ek sath kyu hai yeh col hai" → "Wider gaps, from the left"). */}
                <th scope="col" className="w-full py-3 pr-5 pl-4">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {queue.isPending && (
                <tr>
                  <td colSpan={shownColumns.length + 2} className="px-5 py-10 text-center text-ink-muted">Loading the queue…</td>
                </tr>
              )}
              {queue.data && rows.length === 0 && (
                <tr>
                  <td colSpan={shownColumns.length + 2} className="px-5 py-10 text-center text-ink-muted">
                    {query || standing
                      ? "No client matches that."
                      : "No client is waiting on a decision."}
                  </td>
                </tr>
              )}
              {rows.map((row) => (
                <Row key={row.customerId} row={row} columns={shownColumns} decides={decides}
                  fresh={freshClients.has(row.customerId)} />
              ))}
            </tbody>
          </table>
        </div>
        {/* The server's own page, size and count rather than a second slice of them: the rows here are one
            page of the queue and not the whole of it, so counting what arrived would count the page. */}
        {found > 0 && (
          <PagedFooter
            paged={{
              page,
              size,
              total: found,
              onPage: setPage,
              onSize: (next) => {
                setSize(next);
                setPage(0);
              },
            }}
            noun={["client", "clients"]}
          />
        )}
      </section>
      </>
      )}
    </div>
  );
}

/** One count the queue is read by: what it is, how many, and what that means. */
/** How long ago a paper ran out, in days, read against today here. */
function daysSince(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  const then = new Date(year, month - 1, date);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((today.getTime() - then.getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

function formatDay(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year, month - 1, date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** One lapsed client: who, and what ran out and when (no KYC reminder here since 12 Dec 2026, at the user's word). */
function Lapsed({ client }: { client: ExpiredClient }) {
  const first = client.lapsed[0];
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-3">
      <div className="flex min-w-0 items-center gap-3 sm:w-80">
        <Avatar name={client.clientName} photo={client.clientPhoto} />
        <div className="min-w-0">
          <span className="block truncate font-semibold">{client.clientName}</span>
          <span className="block truncate text-xs text-ink-muted">
            {clientTypeLabels[client.clientType]}
            {client.countryCode && ` · ${countryName(client.countryCode)}`}
            {client.advisorName && ` · RM ${client.advisorName}`}
          </span>
        </div>
      </div>
      <div className="min-w-48 flex-1 text-sm">
        {client.lapsed.length === 0 ? (
          <span className="text-ink-muted">A paper on file has expired</span>
        ) : (
          <>
            {client.lapsed.map((paper, index) => (
              <span key={paper.kindTitle}>
                {index > 0 && ", "}
                <span className="font-semibold text-red-700">{paper.kindTitle}</span>
              </span>
            ))}
            {first?.expiredOn && (
              <>
                {` expired ${formatDay(first.expiredOn)}`}
                <span className="block text-xs text-ink-muted">{daysSince(first.expiredOn)}</span>
              </>
            )}
          </>
        )}
      </div>
      <Link
        to={`/kyc/${client.customerId}?from=queue`}
        className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline"
      >
        Open
        <ChevronRight aria-hidden="true" className="size-3.5" />
      </Link>
    </li>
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

function Row({ row, columns, decides, fresh }: { row: ReviewRow; columns: Column[]; decides: boolean; fresh: boolean }) {
  const navigate = useNavigate();
  return (
    <tr
      // The client's file is opened from both KYC screens, so it carries which one it came from: the menu
      // highlights that one, and Back returns to it.
      onClick={() => void navigate(`/kyc/${row.customerId}?from=queue`)}
      className="cursor-pointer hover:bg-slate-50/60"
    >
      <td className="py-3 pr-4 pl-5">
        <div className="flex items-center gap-3">
          <Avatar name={row.clientName} photo={row.clientPhoto} />
          <div className="min-w-0">
            <span className="flex items-center gap-2">
              <span className="truncate font-semibold">{row.clientName}</span>
              {fresh && <NewTag />}
            </span>
            <span className="block truncate text-xs text-ink-muted">
              {clientTypeLabels[row.clientType]}
              {row.countryCode && ` · ${countryName(row.countryCode)}`}
            </span>
          </div>
        </div>
      </td>
      {/* The cells in the order the headings are in, out of the one list that holds both. */}
      {columns.map((column) => (
        <td
          key={column.id}
          className={cn("px-4 py-3", column.nowrap && "whitespace-nowrap", column.tone)}
        >
          {column.cell(row)}
        </td>
      ))}
      <td className="py-3 pr-5 pl-4 text-right">
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700">
          {decides && row.standing === "READY" ? "Decide" : "Open"}
          <ChevronRight aria-hidden="true" className="size-3.5" />
        </span>
      </td>
    </tr>
  );
}
