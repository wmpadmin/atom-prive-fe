import { ApiError } from "@atomprive/api-client";
import {
  listProposals,
  useListProposals,
  useListProposalsAwaitingMyAnswer,
  type ListProposalsStatus,
  type ProposalPage,
  type ProposalRow,
  type ProposalRowStatus,
} from "@atomprive/api-client/backoffice";
import { Alert, Avatar, Badge, Button, cn, type FilterOption } from "@atomprive/ui";
import { Pagination } from "@atomprive/ui";
import { keepPreviousData } from "@tanstack/react-query";

import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useStaffUser } from "../../auth/session";
import { ColumnPicker } from "../../components/column-picker";
import { ViewTabs } from "../../components/view-tabs";
import { useColumnDrag } from "../../lib/column-drag";
import { useTableView } from "../../lib/table-view";
import { APPROVES_PROPOSALS, hasAnyAuthority, readsEveryAdvisors } from "../../lib/permissions";
import { formatDate } from "../../lib/labels";
import { PAGE_SIZES, defaultPageSize } from "../../lib/page-sizes";
import { QueueBar } from "../portfolios/queue-bar";
import { QueueFilters } from "../portfolios/queue-filters";
import { wholeMoney } from "../portfolios/rebalance-lines";
import { saidFilters } from "../layout/list-report";
import { csvOf, EXPORT_LIMIT } from "./proposal-export";
import { ProposalsHeader } from "./proposals-header";
import {
  answeredLabel,
  formatValue,
  proposalStanding,
  proposalStatusTones,
  standingLabel,
  tradesStanding,
} from "./proposal-labels";

/**
 * What the list can be narrowed to.
 *
 * <p>Four states and one question that is not a state: "Waiting on me" asks whose desk a proposal is on
 * rather than what state it is in, which is why it reads from its own queue and not from the status
 * filter. There were ten of these when a proposal travelled between three desks with a clock on the last
 * leg; six of them named steps that no longer happen.
 */
type Tab = "waitingOnMe" | "all" | "draft" | "pending" | "approved" | "rejected" | "expired";

/** The one that is answered rather than watched, so it is offered first and only to whoever answers. */
const WAITING_ON_ME: Tab = "waitingOnMe";

const TABS: { id: Tab; label: string; status?: ListProposalsStatus }[] = [
  { id: "waitingOnMe", label: "Waiting on me" },
  { id: "all", label: "All" },
  { id: "draft", label: "Drafts", status: "DRAFT" },
  { id: "pending", label: "Waiting for an answer", status: "PENDING" },
  { id: "approved", label: "Approved", status: "APPROVED" },
  { id: "rejected", label: "Rejected", status: "REJECTED" },
  { id: "expired", label: "Expired", status: "EXPIRED" },
];

/** One column of the queue: its heading, and what it draws on a row. */
type Column = {
  id: string;
  label: string;
  nowrap?: boolean;
  tone?: string;
  cell: (proposal: ProposalRow) => ReactNode;
};

/** Sent to the client and not yet answered: what has a day the client has until. */
function waitingOnClient(proposal: ProposalRow) {
  return proposal.status === "PENDING" && !!proposal.answerBy;
}

/** What a list of sells and buys comes to on one side; a dash where it has none. */
function traded({ trades }: ProposalRow, side: "sell" | "buy") {
  return trades && (side === "sell" ? trades.sells : trades.buys) > 0 ? `${trades.currency} ${wholeMoney(trades[side])}` : "—";
}

/**
 * The columns a reader may move and take off, in the order the firm wrote them.
 *
 * <p>Built rather than written out, because three of these cells need what only the screen knows: which
 * door a row was opened from, who is reading, and what their part in the row is.
 *
 * <p>Two columns are not here. The client is the row — a line with no client on it names nothing — and
 * the answer at the end has no heading, so there is nothing to drag and nothing to find in a list.
 *
 * <p>Whether the relationship manager is among them is the firm's rule and not the reader's: on a list that
 * is all your own work, a column repeating your name down every row says nothing, so it is not offered. A
 * reader who later gains somebody else's clients finds it back where the firm put it.
 */
function movableFor({ fromRebalance, showAdvisor, openedFrom, onMe, reader, theirPart }: {
  /** Whether the list is the bulk rebalances. */
  fromRebalance: boolean;
  showAdvisor: boolean;
  openedFrom: string;
  onMe: boolean;
  reader: string;
  theirPart: (row: ProposalRow) => { review: boolean; said: string | null };
}): Column[] {
  return [
    {
      id: "proposal",
      label: "Proposal",
      cell: (proposal) => (
        <>
          <Link
            to={`/proposals/${proposal.id}${openedFrom}`}
            onClick={(event) => event.stopPropagation()}
            className="font-semibold hover:text-primary-600"
          >
            {proposal.title}
          </Link>
          {fromRebalance && <span className="block text-xs text-ink-muted">{proposal.reference}</span>}
        </>
      ),
    },
    // The firm's own advice, where Bulk rebalancing sends its sells and buys (29 Dec 2026).
    ...(fromRebalance ? [] : [
      { id: "reference", label: "Reference", nowrap: true, cell: (proposal: ProposalRow) => proposal.reference },
      { id: "sell", label: "Sell", nowrap: true, tone: "tabular-nums", cell: (proposal: ProposalRow) => traded(proposal, "sell") },
      { id: "buy", label: "Buy", nowrap: true, tone: "tabular-nums", cell: (proposal: ProposalRow) => traded(proposal, "buy") },
    ]),
    ...(showAdvisor
      ? [{
          id: "advisor",
          // Who wrote it, which on the portfolio desk's work is the manager who raised it. It was called
          // the relationship manager and is not: that is whoever the row says it is waiting on, and they
          // are the one person who may never have written it.
          label: "Written by",
          nowrap: true,
          tone: "text-ink-soft",
          cell: (proposal: ProposalRow) => (
            <>
              {proposal.advisorName}
              {/* Said on the row rather than left out of the queue: a queue that quietly dropped your own
                  work would have you hunting for a proposal that never arrived. */}
              {onMe && proposal.advisorId === reader && <Badge tone="neutral">Yours</Badge>}
            </>
          ),
        }]
      : []),
    {
      id: "sent",
      label: "Sent",
      nowrap: true,
      tone: "text-ink-soft",
      cell: (proposal) => (proposal.sentAt ? formatDate(proposal.sentAt) : "—"),
    },
    {
      id: "value",
      label: "Value",
      nowrap: true,
      tone: "tabular-nums",
      cell: (proposal) => formatValue(proposal.valueAmount, proposal.valueCurrency),
    },
    {
      id: "standing",
      label: "Standing",
      nowrap: true,
      tone: "text-ink-soft",
      cell: (proposal) => standingLabel(proposal.status as ProposalRowStatus, proposal.sentAt,
        proposal.decidedAt, proposal.fromRebalance, proposal.openForPlacing),
    },
    {
      id: "status",
      label: "Status",
      cell: (proposal) => {
        const part = theirPart(proposal);
        if (proposal.trades && proposal.status === "PENDING") {
          const { said, tone } = tradesStanding(proposal);
          return <Badge tone={tone}>{said}</Badge>;
        }
        return (
          <>
            {/* Sent to the client, the badge says only "Waiting on client": the client is the row's first
                column, and their name again here made the badge longer than the column. The day they
                have until sits under it, as who answered sits under an answer. */}
            <Badge tone={proposalStatusTones[proposal.status as ProposalRowStatus]}>
              {waitingOnClient(proposal)
                ? "Waiting on client"
                : proposalStanding(proposal.status as ProposalRowStatus, proposal.waitingOn, proposal.answerBy)}
            </Badge>
            {waitingOnClient(proposal)
              && <span className="mt-1 block text-xs text-ink-muted">Until {formatDate(proposal.answerBy!)}</span>}
            {/* Who answered it sits under the answer, where it belongs. It used to sit in the last
                column — the one the Review button is in — so on an answered row it was a sentence
                floating at the far right of the table under no heading at all. */}
            {!part.review && part.said
              && <span className="mt-1 block text-xs text-ink-muted">{part.said}</span>}
          </>
        );
      },
    },
  ];
}

/**
 * Every proposal of one kind, with the same table and the same screen behind each row.
 *
 * <p>Two screens are this component. The proposals tab is the firm's own advice, where agreeing moves the
 * money. Trade logs is the bulk rebalances, where agreeing opens the client to the portfolio desk and the
 * money moves as they place it. They are different acts and they are answered differently, so they are
 * read apart — but a reader works them the same way, so the table, the filters and the row that opens are
 * the same table, filters and row.
 */
export function ProposalsPage({ fromRebalance }: { fromRebalance?: boolean }) {
  const navigate = useNavigate();
  const user = useStaffUser();
  // Whoever answers gets the one view that is theirs to act on. To everybody else it is not a filter that
  // comes back empty — it is not offered at all, because an empty queue of other people's work reads as a
  // queue you are failing to clear.
  const answers = hasAnyAuthority(user, ...APPROVES_PROPOSALS);
  // Whose list this is, which is a different question from whether you may write one. A relationship
  // manager reads what was written for their clients and writes none, so the author is worth a column of
  // its own and an empty list is not "you haven't written one yet".
  const everyAdvisors = readsEveryAdvisors(user);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<number>(defaultPageSize);
  // Seeded from the address, so searching from an open proposal lands here already filtered.
  const [params] = useSearchParams();
  const fromAddress = params.get("q") ?? "";
  // And the tab, so a count somewhere else can link to the proposals it counted rather than to all of them.
  // A tab nobody has heard of is the whole list, which is what somebody arriving at this screen expects.
  const named = params.get("tab");
  const [tab, setTab] = useState<Tab>(() =>
    TABS.some((one) => one.id === named) ? (named as Tab) : "all",
  );
  const [typed, setTyped] = useState(fromAddress);
  const [search, setSearch] = useState(fromAddress);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [newestFirst, setNewestFirst] = useState(true);
  const chosen = TABS.find((one) => one.id === tab) ?? TABS[0]!;
  const filtered = search !== "" || from !== "" || to !== "";

  // Searching as it is typed, but a beat behind, so a request doesn't go out per keystroke.
  useEffect(() => {
    const waiting = setTimeout(() => {
      setSearch(typed.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(waiting);
  }, [typed]);

  function changeTab(next: Tab) {
    setTab(next);
    setPage(0);
  }

  const asked = {
    status: chosen.status,
    query: search || undefined,
    from: from ? new Date(from).toISOString() : undefined,
    // A date range people read as "up to and including", so the day asked for is counted in whole.
    to: to ? new Date(new Date(to).getTime() + 86_400_000).toISOString() : undefined,
    newestFirst,
    // Which kind this screen is. Left off nowhere: both screens name it, so neither can quietly show the
    // other's rows.
    fromRebalance,
  };
  // Whose desk it is on is a different question from what state it is in, so it is a different endpoint:
  // the queue already knows which proposals may be answered by whoever is reading, and works that out from
  // the client's relationship managers rather than from a status anybody could filter to.
  // Held to whoever answers, because the address can be typed. Without this, somebody who answers nothing
  // would ask for a queue the server will not give them and sit on "Loading proposals…" for ever.
  const onMe = tab === WAITING_ON_ME && answers;
  // Which screen this row was opened from, so the menu keeps its highlight on it and the way back leads
  // there. A proposal has three doors into it now and the address is the only thing that knows which.
  const openedFrom = onMe ? "?from=review" : fromRebalance ? "?from=trade-logs" : "";
  const mineToAnswer = useListProposalsAwaitingMyAnswer<ProposalPage, ApiError>(
    { page, size: pageSize, fromRebalance },
    // Asked for even when the list is showing something else, because the count beside it is the whole
    // point: somebody reading their drafts should be able to see that three proposals are waiting on
    // them without first going and looking.
    { query: { placeholderData: keepPreviousData, enabled: answers } },
  );
  const listed = useListProposals<ProposalPage, ApiError>(
    { ...asked, page, size: pageSize },
    { query: { placeholderData: keepPreviousData, enabled: !onMe } },
  );
  const proposals = onMe ? mineToAnswer : listed;

  /**
   * Everything the filters select, every page, not only the one being looked at — a list exported a page at a
   * time is the kind of thing somebody takes to a meeting without noticing what is missing.
   */
  async function wholeList() {
    const rows: ProposalPage["items"] = [];
    for (let at = 0; ; at++) {
      const one = await listProposals({ ...asked, page: at, size: EXPORT_LIMIT });
      rows.push(...one.items);
      if (one.items.length === 0 || rows.length >= one.totalItems) break;
    }
    return csvOf(rows, everyAdvisors);
  }

  // Whose work it is matters on any list holding more than one person's, and the queue is other people's
  // work by definition — a relationship manager answering for their own clients is always reading
  // something somebody else wrote.
  const showAdvisor = everyAdvisors || onMe;
  const movable = movableFor({ fromRebalance: fromRebalance === true, showAdvisor, openedFrom, onMe, reader: user.id, theirPart });
  // Read before anything can return early, and kept apart for the two screens this component is: the
  // proposals a reader arranges are not the bulk rebalances, and one saved view over both would be a
  // view of whichever list they last touched.
  const view = useTableView(fromRebalance ? "trade-logs" : "proposals", movable.map((one) => one.id),
    fromRebalance ? [] : ["advisor", "value", "standing"]);
  const drag = useColumnDrag(view);
  const byId = new Map(movable.map((one) => [one.id, one]));
  const shownColumns = view.shown.map((id) => byId.get(id)).filter((one) => one !== undefined);

  if (proposals.isError) {
    return <Alert tone="danger">{proposals.error.message}</Alert>;
  }
  const counts = proposals.data?.counts;
  const countFor: Record<Tab, number | undefined> = {
    // Counted by the queue it comes from, not by a status, so it is filled in beside the others below.
    waitingOnMe: undefined,
    all: counts?.all,
    draft: counts?.draft,
    pending: counts?.pending,
    approved: counts?.approved,
    rejected: counts?.rejected,
    expired: counts?.expired,
  };
  const total = proposals.data?.totalItems ?? 0;
  const rows = proposals.data?.items ?? [];
  // Counted over this page rather than the whole queue: the API gives no firm-wide figure, and claiming
  // one from a single page would understate it on every page but the last.
  const yoursHere = onMe ? rows.filter((row) => row.advisorId === user.id).length : 0;
  /**
   * What the filter offers. The queue is left off for anybody who answers nothing, and its count comes
   * from the queue itself rather than from the status counts — "waiting on the relationship manager" is
   * every client's, and "waiting on me" is the part of it this person may answer.
   */
  /**
   * What this reader's part in a row is: a button, or the reason there is none.
   *
   * <p>Whether they may answer it is the server's own answer, asked the way the answering itself asks it:
   * this screen can see a permission, but not who looks after the client, which is what the rule turns on.
   * Worked out here it offered a button to whoever wrote the proposal — the one person who may never
   * answer it — and none to the client's second relationship manager, who may.
   */
  function theirPart(row: ProposalRow) {
    if (row.mayAnswer) {
      return { review: true, said: null };
    }
    // Who answered it: on a client with two relationship managers, the one who comes second finds the
    // buttons gone and is owed the name of whoever was there first. The date is not repeated — the
    // column beside this one carries it — and a proposal answered before the firm recorded the name
    // says nothing here rather than "by their relationship manager", which is a column's width of
    // words for no fact at all.
    if (row.status === "APPROVED" || row.status === "REJECTED" || row.status === "EXPIRED") {
      return {
        review: false,
        said: row.answeredByName || row.status === "EXPIRED"
          ? answeredLabel(row.status, row.answeredByName, null, row.fromRebalance, row) : null,
      };
    }
    if (row.status !== "PENDING" || !answers) {
      return { review: false, said: null };
    }
    return {
      review: false,
      said: row.toClient ? "Waiting on the client"
        : row.advisorId === user.id ? "You wrote this one" : "Waiting on their relationship manager",
    };
  }
  const shown: FilterOption<Tab>[] = TABS
    .filter((one) => one.id !== WAITING_ON_ME || answers)
    .map((one) => ({
      id: one.id,
      label: one.label,
      count: one.id === WAITING_ON_ME
        ? (answers ? mineToAnswer.data?.totalItems : undefined)
        : countFor[one.id],
    }));

  return (
    <div className="space-y-6">
      <ProposalsHeader report={{
        list: fromRebalance ? "Trade logs" : "Proposals", load: wholeList,
        // The summary is the one column a printed page can do without; Excel keeps it.
        columns: ["Reference", "Proposal", "Client", "Client code", "Written by", "Sent", "Value", "Currency", "Answered", "Answered by", "Status"],
        filters: saidFilters({ Showing: tab === "all" ? undefined : chosen.label, Search: search, From: from, To: to }),
      }} />

      {onMe && yoursHere > 0 && (
        <Alert tone="info">
          {yoursHere === 1 ? "One of these is yours" : `${yoursHere} of these are yours`}, so somebody else
          answers {yoursHere === 1 ? "it" : "them"}. You can read {yoursHere === 1 ? "it" : "them"}, but not
          answer your own.
        </Alert>
      )}

      {/* Above the card, beside the search, where every other queue on the approvals screens puts them.
          Inside the card's heading row these four pushed the card's own name to the far left of four tall
          controls and read as part of the table below. */}
      <QueueFilters
        search={typed}
        onSearch={setTyped}
        searchPlaceholder="Search by proposal, reference or client"
        show={{ value: tab, options: shown, onChange: changeTab }}
        dated={onMe
          ? undefined
          : {
              verb: "Sent",
              from,
              to,
              onFrom: (day) => { setFrom(day); setPage(0); },
              onTo: (day) => { setTo(day); setPage(0); },
            }}
        newestFirst={newestFirst}
        // The queue of what is waiting on you comes from its own endpoint, which is not asked which end to
        // read from, so it is not offered a control that would do nothing.
        onNewestFirst={onMe ? undefined : (next) => { setNewestFirst(next); setPage(0); }}
      />

      <section className="rounded-2xl border border-line bg-white">
        <QueueBar name={fromRebalance ? "Bulk rebalancing" : "Proposals"}>
          <ViewTabs
            views={view.views}
            current={view.current}
            edited={view.current === null ? view.arranged : view.changed}
            onPick={(name) => (name === null ? view.reset() : view.apply(name))}
            onSave={view.saveAs}
            onDelete={view.remove}
            firstLabel={fromRebalance ? "Every rebalance" : "Every proposal"}
          />
          <ColumnPicker
            columns={movable.map((one) => ({ id: one.id, label: one.label }))}
            shown={new Set(view.shown)}
            order={view.order}
            arranged={view.arranged}
            onChange={(next) => {
              for (const one of movable) {
                if (next.has(one.id) === view.hidden.includes(one.id)) view.toggle(one.id);
              }
            }}
            onMove={view.move}
            onReset={view.reset}
          />
        </QueueBar>
        <div className="overflow-x-auto">
          <table className="w-full table-fixed text-sm">
            <thead>
              {/* Every column the same width, fixed rather than left to the longest cell: a proposal's
                  title or a waiting-on line otherwise took the width from every other column. Long text
                  wraps inside its own column; only the answer column is narrower, as it holds one button. */}
              <tr className="border-b border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
                <th scope="col" className="py-3 pr-4 pl-5">Client</th>
                {shownColumns.map((column, at) => (
                  <th
                    key={column.id}
                    scope="col"
                    {...drag.headingProps(column.id)}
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
                <th scope="col" className="w-28 py-3 pr-5 pl-4 text-right"><span className="sr-only">Answer</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {!proposals.data && (
                <tr>
                  <td colSpan={shownColumns.length + 2} className="px-5 py-8 text-center text-ink-muted">
                    Loading proposals…
                  </td>
                </tr>
              )}
              {proposals.data?.items.length === 0 && (
                <tr>
                  <td colSpan={shownColumns.length + 2} className="px-5 py-10 text-center text-ink-muted">
                    {onMe
                      ? "Nothing is waiting on you."
                      : filtered
                        ? "No proposal matches what you searched for."
                        : tab === "all"
                          ? everyAdvisors
                            ? "No proposal has been written yet."
                            : "You haven't written a proposal yet."
                          : "Nothing in this tab."}
                  </td>
                </tr>
              )}
              {rows.map((proposal) => (
                // The row opens the proposal, the same as its name does. Opened from the queue it says so,
                // which is how the proposal knows to offer the way back to it.
                <tr
                  key={proposal.id}
                  onClick={() => void navigate(`/proposals/${proposal.id}${openedFrom}`)}
                  className="cursor-pointer hover:bg-slate-50/60"
                >
                  <td className="py-3 pr-4 pl-5">
                    <div className="flex items-center gap-3">
                      <Avatar name={proposal.customerName} photo={proposal.customerPhoto} />
                      {/* A name is read as one thing, so it is kept on one line and cut where it will not
                          fit — broken across two it reads as two people. */}
                      <div className="min-w-0">
                        <span className="block truncate" title={proposal.customerName}>{proposal.customerName}</span>
                        <span className="block font-mono text-xs text-ink-muted">{proposal.customerCode}</span>
                      </div>
                    </div>
                  </td>
                  {shownColumns.map((column) => (
                    <td
                      key={column.id}
                      className={cn("px-4 py-3 break-words", column.nowrap && "whitespace-nowrap",
                        column.id === "status" && "[&_.inline-flex]:whitespace-normal", column.tone)}
                    >
                      {column.cell(proposal)}
                    </td>
                  ))}
                  {/* The way in to answering it, and the only one: a proposal is answered on its own page,
                      where the legs, the reason and the client's position against their plan are. Saying
                      yes here moves the money, and a queue that took that answer off a row would be taking
                      it without any of that in front of the person giving it.

                      Said as a button because a row that is waiting on somebody should tell them what to
                      do about it. The row and its name open the same screen; a reader who never discovers
                      that a row is clickable was being shown a queue with nothing to press. */}
                  <td className="py-3 pr-5 pl-4 text-right">
                    {(() => {
                      const part = theirPart(proposal);
                      return part.review
                        ? (
                            <Button
                              size="sm"
                              onClick={(event) => {
                                event.stopPropagation();
                                void navigate(`/proposals/${proposal.id}${openedFrom}`);
                              }}
                            >
                              Review
                            </Button>
                          )
                        : null;
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {total > 0 && (
          <div className="border-t border-line px-5 py-3">
            <Pagination
              page={page}
              pageSize={pageSize}
              totalItems={total}
              onPageChange={setPage}
              pageSizes={PAGE_SIZES}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setPage(0);
              }}
              noun={["proposal", "proposals"]}
            />
          </div>
        )}
      </section>
    </div>
  );
}
