import { ApiError } from "@atomprive/api-client";
import {
  useGetClientPortfolio,
  useGetClientRebalanceLines,
  useListModelPortfolios,
  useListRebalancing,
  useRaiseProposalsFromRebalancing,
  useRecordBulkRebalance,
  type BulkProposalsRaised,
  type BulkRebalancing,
  type ClientRebalance,
  type ModelsPage,
  type PortfolioStanding,
  type RebalanceLines,
} from "@atomprive/api-client/backoffice";
import { Alert, Avatar, Badge, Button, DateInput, Dialog, RequiredMark, SelectInput, cn } from "@atomprive/ui";
import { ChevronRight, Receipt } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useStaffUser } from "../../auth/session";
import { useBookPanel } from "../../components/book-panel";
import type { FigureDetail } from "../client-workspace/figure-panel";
import { ColumnPicker } from "../../components/column-picker";
import { ListPageHeader } from "../../components/record-list";
import { ViewTabs } from "../../components/view-tabs";
import { useColumnDrag } from "../../lib/column-drag";
import { useTableView } from "../../lib/table-view";
import { hasAnyAuthority, WRITES_PROPOSALS } from "../../lib/permissions";
import { formatDate } from "../../lib/labels";
import { PagedFooter, usePagedRows } from "../../lib/paged-rows";
import { driftLabel, driftTones, standingLabels, standingTones, underManagementLabel } from "./portfolio-labels";
import { StaffStack } from "../clients/staff-stack";
import { ClientScreenHeader } from "./client-screen-header";
import { measuredName } from "./own-copy";
import { OwnCopyStrip } from "./own-copy-strip";
import { OPENS, clientsTable, opens } from "./figure-opens";
import { ClientStandingMore } from "./portfolio-figures";
import { wholeMoney, type Recommendations } from "./rebalance-lines";
import { RebalancePanel } from "./rebalance-panel";

/** The columns whose figure opens the client's breakdown. */
const OPENS_FIGURE = new Set(["aum", "drift", "standing"]);

/**
 * A client on the model as the side panel shows it, from the list's own row; the portfolio class by class is read
 * when the panel opens, the list's own reading drawn until it does.
 */
function clientFigure(client: ClientRebalance, modelName: string): FigureDetail {
  const drift = client.drift == null ? "—" : driftLabel(client.drift);
  return {
    label: "Drift",
    value: drift,
    note: `How far this portfolio has wandered from ${modelName}, class by class below.`,
    facts: [
      { label: "AUM", value: underManagementLabel(client.underManagement, client.currency) },
      { label: "Drift", value: drift },
      { label: "Standing", value: client.standing ? standingLabels[client.standing] : "Nothing written down" },
      { label: "Last put back", value: client.lastRebalancedOn ? formatDate(client.lastRebalancedOn) : "—" },
    ],
    link: { to: `/client-workspace/${client.customerId}`, label: "Open the client" },
    more: <ClientStandingMore customerId={client.customerId} held={client} />,
  };
}

/** What a client's classes ask them to buy, in their own currency: the buys of the list's own suggestions. */
function buying(client: ClientRebalance) {
  return client.classes.reduce((sum, one) => sum + (one.suggestion > 0 ? one.suggestion : 0), 0);
}

/** Each fact over the list, opened with the clients behind it. Every figure is the page's own. */
function factFigure(fact: "clients" | "aum" | "buy" | "breached", data: BulkRebalancing): FigureDetail {
  const total = (amount: number) => underManagementLabel(amount, data.currency);
  const within = data.clients.filter((one) => one.standing === "WITHIN_BAND").length;
  const deviating = data.clients.filter((one) => one.standing === "BREACHED").length;
  const unread = data.clients.length - within - deviating;
  const standings = {
    title: "Clients by standing",
    data: {
      shape: "shares" as const,
      items: [
        { name: "Within band", value: within },
        { name: "Deviation", value: deviating },
        { name: "Nothing written down", value: unread },
      ].filter((one) => one.value > 0),
    },
    kind: "donut" as const,
    format: "number" as const,
  };
  const unconverted = data.unconverted > 0
    ? ` ${data.unconverted} held in a currency with no rate on file ${data.unconverted === 1 ? "is" : "are"} not in it.`
    : "";
  if (fact === "clients") {
    return {
      label: "On this model",
      value: String(data.clients.length),
      note: `Everyone measured against ${data.modelName}.`,
      facts: [
        { label: "Within band", value: String(within) },
        { label: "Deviations", value: String(deviating) },
        { label: "Nothing written down", value: String(unread) },
      ],
      chart: data.clients.length > 0 ? standings : undefined,
      table: clientsTable(data.clients, "The clients behind it"),
    };
  }
  if (fact === "aum") {
    const sameCurrency = data.clients.length > 0 && data.clients.every((one) => one.currency === data.currency);
    return {
      label: "Under management",
      value: total(data.underManagement),
      note: `What the clients on ${data.modelName} hold, in ${data.currency}. Each client's line stays in their own currency.${unconverted}`,
      facts: [
        { label: "Under management", value: total(data.underManagement) },
        { label: "Clients", value: String(data.clients.length) },
        { label: "Not converted", value: String(data.unconverted) },
      ],
      chart: sameCurrency
        ? {
            title: "By client",
            data: { shape: "shares", items: data.clients.map((one) => ({ name: one.clientName, value: one.underManagement })) },
            kind: "donut",
            format: "money",
            currency: data.currency,
          }
        : undefined,
      table: clientsTable(data.clients, "The clients behind it"),
    };
  }
  if (fact === "buy") {
    const buyers = data.clients.filter((one) => buying(one) > 0);
    return {
      label: "To buy",
      value: total(data.toBuy),
      note: `What putting everyone on ${data.modelName} back would buy, in ${data.currency}. Each client's line is in their own currency.${unconverted}`,
      facts: [
        { label: "To buy", value: total(data.toBuy) },
        { label: "To sell", value: total(data.toSell) },
        { label: "Clients buying", value: String(buyers.length) },
      ],
      table: {
        title: "The clients behind it",
        columns: ["Client", "AUM", "To buy", "Standing"],
        rows: buyers.map((one) => [
          one.clientName,
          underManagementLabel(one.underManagement, one.currency),
          underManagementLabel(buying(one), one.currency),
          one.standing ? standingLabels[one.standing] : "Nothing written down",
        ]),
        links: buyers.map((one) => `/client-workspace/${one.customerId}`),
      },
    };
  }
  const breached = data.clients.filter((one) => one.standing === "BREACHED");
  return {
    label: "Deviations",
    value: String(data.breached),
    note: `Clients on ${data.modelName} past the range it allows.`,
    facts: [
      { label: "Deviations", value: String(data.breached) },
      { label: "On this model", value: String(data.clients.length) },
    ],
    chart: data.clients.length > 0 ? standings : undefined,
    table: clientsTable(breached, "The clients behind it"),
  };
}

/** Today, as the calendar writes it, so a rebalance can be dated today but no later. */
function today() {
  const day = new Date();
  return new Date(day.getFullYear(), day.getMonth(), day.getDate());
}

function yearsAgo(years: number) {
  const day = new Date();
  return new Date(day.getFullYear() - years, day.getMonth(), day.getDate());
}

/**
 * Putting a whole model back in one sitting (#R88 in the firm's own sheet: "apply model changes across all
 * clients assigned to a model, generate individualised trade lists").
 *
 * <p>Individualised is the point. A model says what share goes where, not what sum, so the same 30% equities
 * is a different cheque for a client with ten million and one with one. The list is worked down client by
 * client, and what is recorded is that each was put back — the platform never places the trade.
 */
/**
 * The columns a reader may move and take off, in the order the firm wrote them.
 *
 * <p>The tick box and the client stay where they are, and so does the arrow that opens the row at the
 * end: a row that cannot be identified cannot be ticked for anything, and an action with no heading
 * cannot be dragged or found in a list.
 */
function standingBadge(client: ClientRebalance) {
  return client.standing && <Badge tone={standingTones[client.standing]}>{standingLabels[client.standing]}</Badge>;
}

/** Where the client's own request has got to; nothing where none was asked. */
function requestBadge(client: ClientRebalance) {
  if (client.requestStanding === "BEING_PLACED") return <Badge tone="success">Agreed · being placed</Badge>;
  return client.requestStanding === "WAITING" ? <Badge tone="info">Waiting on their manager</Badge> : null;
}

/** What share of the table each column is given, kept beside the list it belongs to. */
const WIDTHS: Record<string, string> = {
  advisors: "w-[18%]",
  aum: "w-[12%]",
  drift: "w-[10%]",
  standing: "w-[13%]",
  request: "w-[13%]",
};

const MOVABLE: {
  id: string;
  label: string;
  align: "left" | "right";
  pad?: string;
  cell: (client: ClientRebalance) => ReactNode;
  tone?: (client: ClientRebalance) => string | undefined;
}[] = [
  {
    id: "advisors",
    label: "Relationship managers",
    align: "left",
    /*
     * Who is about to be asked. Raising a rebalance sends each of these clients to their own manager to
     * answer, and a list with no sign of who that is hides what the press does.
     */
    cell: (client) => <StaffStack people={client.advisors} desk="relationship managers" />,
  },
  {
    id: "aum",
    label: "AUM",
    align: "right",
    cell: (client) => (
      <span className="font-semibold">
        {underManagementLabel(client.underManagement, client.currency)}
      </span>
    ),
  },
  {
    id: "drift",
    label: "Drift",
    align: "right",
    /*
     * A figure read from the right meeting a badge read from the left: without a gutter of their own
     * the two sat against each other and read as one column.
     *
     * Coloured by where the portfolio stands, not by the sign of the figure: drift is how far it has
     * wandered either way, so it is never negative and used to read green at its very worst.
     */
    pad: "pr-6 pl-4",
    tone: (client) => (client.standing == null ? "text-ink-muted" : driftTones[client.standing]),
    cell: (client) => (
      <span className="font-semibold">{client.drift == null ? "—" : driftLabel(client.drift)}</span>
    ),
  },
  {
    id: "standing",
    label: "Standing",
    align: "left",
    pad: "pr-4 pl-6",
    cell: (client) => standingBadge(client) ?? <span className="text-ink-muted">Nothing written down</span>,
  },
  {
    id: "request",
    label: "Request",
    align: "left",
    /*
     * Where their request has got to. Said on the row because the row is where somebody decides whether
     * to tick them, and a client whose manager has already agreed still reads as deviating with the same
     * trades beside them — the money does not move until the desk places it.
     */
    cell: (client) => requestBadge(client) ?? <span className="text-ink-muted">—</span>,
  },
];

export function BulkRebalancingPage() {
  // The client whose own screen is open; none on the list.
  const { customerId = "" } = useParams();
  const { key } = useLocation();
  const [picked, setPicked] = useState("");
  const panel = useBookPanel();
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  /** How far down the list was when a client was opened from it, by the visit it belongs to, so Back returns there. */
  const left = useRef<{ key: string; top: number } | null>(null);
  // What is recommended for each client, kept while the page is open so going back to the list loses nothing.
  const [recommended, setRecommended] = useState<Record<string, Recommendations>>({});
  const view = useTableView("bulk-rebalancing", MOVABLE.map((one) => one.id));
  const drag = useColumnDrag(view);
  const byId = new Map(MOVABLE.map((one) => [one.id, one]));
  const shownColumns = view.shown.map((id) => byId.get(id)).filter((one) => one !== undefined);
  const [on, setOn] = useState<string>(new Date().toISOString().slice(0, 10));
  /** Whether the dialog that asks for the date, and writes it, is open. */
  const [recording, setRecording] = useState(false);
  // Set when Record is pressed with nobody ticked, or with no date in the dialog; what is missing stays red until it is in.
  const [triedRecord, setTriedRecord] = useState(false);
  const [triedDate, setTriedDate] = useState(false);

  const models = useListModelPortfolios<ModelsPage, ApiError>();
  // The screen opens on a plan rather than on an empty picker. Nobody arrives here to choose nothing, and
  // a page whose every figure reads "—" until a dropdown is touched looks broken rather than unanswered.
  // The first live plan, in the order the list already sorts them; a draft takes no clients, so a screen
  // opening on one would be a screen opening on nobody.
  const live = (models.data?.items ?? []).filter((one) => one.status === "LIVE");
  const opensOn = live[0]?.id ?? "";
  // The model the opened client is on.
  const opened = useGetClientPortfolio<PortfolioStanding, ApiError>(customerId, {
    query: { enabled: customerId !== "" },
  });
  // A client's own screen is read against the model they are on. Reached by its address, that model is listed on the way back.
  const openedModel = (customerId !== "" && opened.data?.modelPortfolioId) || "";
  const modelId = openedModel || picked || (customerId === "" ? opensOn : "");
  useEffect(() => {
    if (picked === "" && modelId !== "") {
      setPicked(modelId);
    }
  }, [picked, modelId]);
  const rebalancing = useListRebalancing<BulkRebalancing, ApiError>(modelId, {
    query: { enabled: modelId !== "" },
  });
  const record = useRecordBulkRebalance<ApiError>({
    mutation: {
      onSuccess: () => {
        setChosen(new Set());
        setRecording(false);
        void rebalancing.refetch();
      },
    },
  });
  const [raised, setRaised] = useState<BulkProposalsRaised | null>(null);
  // One proposal a client, each carrying every sell that client's rebalance calls for, sent to the person
  // who looks after them. It used to write trade orders straight to the blotter, which sold a client's
  // holdings without their relationship manager ever having agreed to it.
  const proposals = useRaiseProposalsFromRebalancing<ApiError>({
    mutation: { onSuccess: (result) => setRaised(result) },
  });

  const lines = useGetClientRebalanceLines<RebalanceLines, ApiError>(customerId, { query: { enabled: customerId !== "" } });

  const user = useStaffUser();
  const mayAsk = hasAnyAuthority(user, ...WRITES_PROPOSALS);

  const clients = rebalancing.data?.clients ?? [];
  const client = clients.find((one) => one.customerId === customerId);
  useEffect(() => {
    const from = left.current;
    if (customerId !== "" || from?.key !== key) return;
    // After the app's own effect, which opens every screen at its top.
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: from.top });
      left.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [customerId, key]);
  // The model's whole list arrives in one piece, so the page is taken here rather than asked for.
  const paged = usePagedRows(clients);
  // Only a portfolio that has actually wandered is worth putting back, so only those can be chosen. Counted
  // over everyone on the model and not the page: ticking the box in the heading is a decision about the
  // model's clients, and one that reached only as far as the page would quietly ask for fewer rebalances
  // than the button beside it says.
  const worthDoing = clients.filter((client) => client.standing !== null && client.standing !== "WITHIN_BAND");
  const allChosen = worthDoing.length > 0 && worthDoing.every((client) => chosen.has(client.customerId));
  const noneChosen = triedRecord && chosen.size === 0;
  const noDate = triedDate && !on;

  function toggle(customerId: string) {
    const next = new Set(chosen);
    if (next.has(customerId)) next.delete(customerId);
    else next.add(customerId);
    setChosen(next);
  }

  if (customerId !== "") {
    const failed = opened.error ?? rebalancing.error ?? models.error;
    return (
      <div className="space-y-6">
        <ClientScreenHeader to="/bulk-rebalancing" list="Bulk rebalancing" client={client}
          badges={client && <>{standingBadge(client)}{requestBadge(client)}</>}
          tile={lines.data && (
            <dl className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white px-4 py-3">
              <dt className="text-base font-bold">Net AUM</dt>
              <dd className="text-2xl font-bold whitespace-nowrap tabular-nums">{lines.data.currency} {wholeMoney(lines.data.netAum)}</dd>
            </dl>
          )}>
          {client && `${client.clientCode} · ${measuredName(rebalancing.data?.modelName ?? "", client.ownCopy)} · ${underManagementLabel(client.underManagement, client.currency)}`}
        </ClientScreenHeader>
        {failed && <Alert tone="danger">{failed.message}</Alert>}
        {client && mayAsk && <OwnCopyStrip customerId={customerId} />}
        {client ? (
          <RebalancePanel
            key={customerId}
            client={client}
            model={{ id: modelId, name: measuredName(rebalancing.data?.modelName ?? "the model", client.ownCopy) }}
            models={models.data?.items ?? []}
            mayRecommend={mayAsk}
            kept={recommended[customerId]}
            onKeep={(next) => setRecommended((all) => ({ ...all, [customerId]: next }))}
          />
        ) : !failed && (
          <p className="text-sm text-ink-muted">
            {opened.isPending || rebalancing.isLoading ? "Loading…" : "This client is not on a model."}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <ListPageHeader
        title="Bulk rebalancing"
      />

      <div className="flex flex-wrap items-end gap-3">
        <label>
          <span className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Model</span>
          <SelectInput
            id="bulk-model"
            value={modelId}
            // One width, whatever is chosen. Sized to its contents it was narrower than the word above
            // it, and it changed width every time the model changed — the one control on the screen, and
            // it moved as you used it.
            className="w-64"
            onChange={(event) => {
              setPicked(event.target.value);
              setChosen(new Set());
              setRaised(null);
            }}
          >
            {/* Drawn only while nothing is chosen: the moment before the list arrives, and the case
                where no plan is live to open on. Once the screen has settled on a plan it is the one
                control on the page that does nothing — choosing it empties the picker, and the screen
                puts the same plan straight back. */}
            {modelId === "" && <option value="">Choose a model</option>}
            {(models.data?.items ?? []).map((model) => (
              <option key={model.id} value={model.id}>
                {model.name}
              </option>
            ))}
          </SelectInput>
        </label>

        {/* Beside the plan being worked, because arranging the table is the same kind of act as choosing
            what is in front of you. */}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <ViewTabs
            views={view.views}
            current={view.current}
            edited={view.current === null ? view.arranged : view.changed}
            onPick={(name) => (name === null ? view.reset() : view.apply(name))}
            onSave={view.saveAs}
            onDelete={view.remove}
            firstLabel="Everyone on the plan"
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

      {modelId === "" && (
        <Alert tone="info">Choose a model to see everyone measured against it and what each would need.</Alert>
      )}

      {rebalancing.isError && <Alert tone="danger">{rebalancing.error.message}</Alert>}

      {rebalancing.data && (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label="On this model" onOpen={() => rebalancing.data && panel?.({ name: rebalancing.data.modelName, figure: factFigure("clients", rebalancing.data) })}>{rebalancing.data.clients.length}</Fact>
            {/* Totals are in the currency the firm reports in. Each client's row below stays in theirs,
                because that is the cheque somebody actually writes. */}
            <Fact label="Under management" onOpen={() => rebalancing.data && panel?.({ name: rebalancing.data.modelName, figure: factFigure("aum", rebalancing.data) })}>
              {underManagementLabel(rebalancing.data.underManagement, rebalancing.data.currency)}
            </Fact>
            <Fact label="To buy" onOpen={() => rebalancing.data && panel?.({ name: rebalancing.data.modelName, figure: factFigure("buy", rebalancing.data) })}>
              {underManagementLabel(rebalancing.data.toBuy, rebalancing.data.currency)}
            </Fact>
            <Fact label="Deviations" onOpen={() => rebalancing.data && panel?.({ name: rebalancing.data.modelName, figure: factFigure("breached", rebalancing.data) })} tone={rebalancing.data.breached > 0 ? "danger" : undefined}>
              {rebalancing.data.breached}
            </Fact>
          </dl>

          {rebalancing.data.unconverted > 0 && (
            <Alert tone="warning">
              {rebalancing.data.unconverted === 1
                ? "One client is held in a currency with no rate on file, so they are missing from the totals above."
                : `${rebalancing.data.unconverted} clients are held in a currency with no rate on file, so they are missing from the totals above.`}{" "}
              Their own rows below are unaffected.
            </Alert>
          )}

          <section className="rounded-2xl border border-line bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <h2 className="text-sm font-semibold">{rebalancing.data.modelName}</h2>
              <div className="flex flex-wrap items-end gap-3">
                {/* One question a client, to the person who speaks to them. Answered whole: agreed to,
                    every sell the model asks of that client is carried out into cash; turned down, none of
                    them is. Where the money goes afterwards is this desk's to decide. */}
                {mayAsk && (
                  <Button
                    variant="secondary"
                    disabled={proposals.isPending}
                    onClick={() =>
                      proposals.mutate({
                        data: {
                          modelPortfolioId: modelId,
                          // Whoever is ticked, or everybody on the model when nobody is.
                          customerIds: [...chosen],
                          // The server writes why on each one; the screen does not ask for a reason twice.
                          reason: null,
                        },
                      })
                    }
                  >
                    <Receipt aria-hidden="true" />
                    {proposals.isPending
                      ? "Asking…"
                      : chosen.size === 0
                        ? "Ask every manager"
                        : `Ask for ${chosen.size}`}
                  </Button>
                )}
                {/* The date is asked for inside the dialog, not over the table.
                    Standing in the toolbar it read as a filter over the rows below — and choosing a day
                    and watching the "Last put back" column stay where it was read as a filter that did not
                    work. Asked when the button is pressed, it can only be the date being written. */}
                <Button
                  className="border-l border-line pl-3"
                  disabled={record.isPending}
                  onClick={() => {
                    if (chosen.size === 0) {
                      setTriedRecord(true);
                      document.querySelector<HTMLElement>("[aria-label='Choose everyone that has wandered']")?.focus();
                      return;
                    }
                    setTriedDate(false);
                    setRecording(true);
                  }}
                >
                  {chosen.size === 0
                    ? "Record rebalances"
                    : `Record ${chosen.size} rebalance${chosen.size === 1 ? "" : "s"}`}
                </Button>
              </div>
            </div>

            {noneChosen && (
              <p id="record-chosen-error" className="px-5 pt-4 text-xs text-red-600">
                Tick at least one client to record.
              </p>
            )}

            {proposals.isError && (
              <div className="px-5 pt-4">
                <Alert tone="danger">{proposals.error.message}</Alert>
              </div>
            )}

            {raised && (
              <div className="space-y-2 px-5 pt-4">
                {/* Only what was asked. Why somebody was NOT asked is said on their own row, in the
                    Request column, where the decision to tick them is made — said twice it was a banner
                    repeating what the table already showed. */}
                {raised.raised.length > 0 && (
                  <Alert tone="success">
                    {`${raised.raised.length} proposal${raised.raised.length === 1 ? "" : "s"} sent, one a client, each to the person who looks after them. Nothing sells until they agree.`}{" "}
                    <Link to="/proposals" className="font-semibold underline">
                      Open the proposals
                    </Link>
                  </Alert>
                )}
                {/* Who was asked, and for how much. A line a client each, because "four proposals sent"
                    over a table of twelve clients is a sentence somebody has to do arithmetic on. */}
                {raised.raised.length > 0 && (
                  <ul className="space-y-1 text-xs text-ink-soft">
                    {raised.raised.map((one) => (
                      <li key={one.id}>
                        <span className="font-semibold">{one.customerName}</span>{" "}
                        — {one.reference}, selling out of {one.classes}{" "}
                        {one.classes === 1 ? "class" : "classes"}, {one.currency}{" "}
                        {one.total.toLocaleString("en-US", { minimumFractionDigits: 2,
                          maximumFractionDigits: 2 })} in all
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="overflow-x-auto">
              {/* Laid out to a fixed grid. Sized to their contents, a list of one client crowded six
                  columns into the left third of the card and parked the button a hand's width away from
                  the row it belongs to. */}
              <table className="w-full table-fixed text-sm">
                {/* The widths travel with their columns: a fixed table whose widths stay put while its
                    columns move is a table rearranged into the wrong shape. */}
                <colgroup>
                  <col className="w-12" />
                  <col className="w-[22%]" />
                  {shownColumns.map((column) => <col key={column.id} className={WIDTHS[column.id]} />)}
                  <col className="w-[12%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
                    <th scope="col" className="py-3 pr-3 pl-5">
                      <input
                        type="checkbox"
                        aria-label="Choose everyone that has wandered"
                        aria-invalid={noneChosen || undefined}
                        aria-describedby={noneChosen ? "record-chosen-error" : undefined}
                        className={noneChosen ? "outline-2 outline-red-500" : undefined}
                        checked={allChosen}
                        disabled={worthDoing.length === 0}
                        onChange={() =>
                          setChosen(allChosen ? new Set() : new Set(worthDoing.map((one) => one.customerId)))
                        }
                      />
                    </th>
                    <th scope="col" className="px-4 py-3">Client</th>
                    {/* Who is about to be asked. Raising a rebalance sends each of these clients to their
                        own manager to answer, and a list with no sign of who that is hides what the
                        press does. */}
                    {shownColumns.map((column, at) => (
                      <th
                        key={column.id}
                        scope="col"
                        {...drag.headingProps(column.id)}
                        className={cn(
                          "cursor-grab touch-none py-3 select-none",
                          column.pad ?? "px-4",
                          column.align === "right" ? "text-right" : "text-left",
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
                    <th scope="col" className="py-3 pr-5 pl-4 text-right">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {clients.length === 0 && (
                    <tr>
                      <td colSpan={shownColumns.length + 3} className="px-5 py-10 text-center text-ink-muted">
                        Nobody is measured against this model yet.
                      </td>
                    </tr>
                  )}
                  {paged.shown.map((client) => (
                    <Row
                      key={client.customerId}
                      client={client}
                      columns={shownColumns}
                      chosen={chosen.has(client.customerId)}
                      onFigure={() => panel?.({ name: client.clientName, figure: clientFigure(client, rebalancing.data?.modelName ?? "the model") })}
                      onToggle={() => toggle(client.customerId)}
                      onLeave={() => { left.current = { key, top: window.scrollY }; }}
                    />
                  ))}
                </tbody>
              </table>
            </div>
            {/* Outside the scrolling box, so the way through the list does not slide sideways with the
                columns. What is ticked survives turning the page — the count on the buttons above is
                everyone chosen, not everyone chosen here. */}
            {clients.length > 0 && <PagedFooter paged={paged} noun={["client", "clients"]} />}
          </section>
        </>
      )}

      {/* Asked at the moment of writing it, so the date can only be read as part of what is being written.
          "Put back on" sitting over the table was taken for a filter three times over. */}
      <Dialog
        open={recording}
        title={`Record ${chosen.size} rebalance${chosen.size === 1 ? "" : "s"}?`}
        onClose={() => setRecording(false)}
      >
        <div className="space-y-4">
          <p className="text-sm text-ink-muted">
            This writes the date onto {chosen.size === 1 ? "that client" : "those clients"}, so drift is read
            as how far {chosen.size === 1 ? "their portfolio has" : "their portfolios have"} wandered since.
            It is a record of trades somebody has already done — it places nothing.
          </p>
          <label className="block">
            <span className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">
              The day the trades were done
              <RequiredMark />
            </span>
            <DateInput
              id="rebalanced-on"
              name="on"
              value={on}
              min={yearsAgo(20)}
              max={today()}
              onChange={(next) => setOn(next ?? "")}
              aria-invalid={noDate || undefined}
              aria-describedby={noDate ? "rebalanced-on-error" : undefined}
            />
            {noDate && <span id="rebalanced-on-error" className="mt-1 block text-xs text-red-600">Choose the day the trades were done.</span>}
          </label>
          {record.isError && <Alert tone="danger">{record.error.message}</Alert>}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setRecording(false)}>
              Cancel
            </Button>
            <Button
              disabled={record.isPending}
              onClick={() => {
                if (!on) {
                  setTriedDate(true);
                  document.getElementById("rebalanced-on")?.focus();
                  return;
                }
                record.mutate({ id: modelId, data: { customerIds: [...chosen], on } });
              }}
            >
              {record.isPending ? "Recording…" : `Record ${on ? formatDate(on) : "…"}`}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

function Row({
  client,
  chosen,
  columns,
  onToggle,
  onLeave,
  onFigure,
}: {
  client: ClientRebalance;
  /** Opens the client's breakdown in the side panel, from their AUM, drift or standing. */
  onFigure: () => void;
  chosen: boolean;
  /** The columns to draw, in the reader's own order, passed down so head and body cannot disagree. */
  columns: typeof MOVABLE;
  onToggle: () => void;
  /** Called as the client's own screen opens, so the list can be put back where it was. */
  onLeave: () => void;
}) {
  const navigate = useNavigate();
  const to = `/bulk-rebalancing/${client.customerId}`;
  // A portfolio where its model wants it has nothing to put back, so it cannot be chosen.
  const settled = client.standing === null || client.standing === "WITHIN_BAND";
  // Nor one already asked about. The money has not moved yet, so they still read as deviating with the
  // same trades beside them — and without this the screen offers a press the server then refuses.
  const asked = client.requestStanding !== "NONE";
  return (
    <tr onClick={() => { onLeave(); void navigate(to, { state: { fromList: true } }); }} className={cn("cursor-pointer hover:bg-slate-50/60", chosen && "bg-primary-50/40")}>
      <td className="py-3 pr-3 pl-5" onClick={(event) => event.stopPropagation()}>
        <input
          type="checkbox"
          aria-label={`Put ${client.clientName} back`}
          checked={chosen && !asked}
          disabled={settled || asked}
          onChange={onToggle}
        />
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-3">
          <Avatar name={client.clientName} photo={client.clientPhoto} />
          <div className="min-w-0">
            <span className="block truncate font-medium">{client.clientName}</span>
            <span className="block font-mono text-xs text-ink-muted">{client.clientCode}</span>
          </div>
        </div>
      </td>
      {/* The same faces and the same one name the clients list draws, so a reader who has learnt one
          has learnt the other. */}
      {/* The cells in the order the headings are in, out of the one list that holds both. */}
      {columns.map((column) => (
        <td
          key={column.id}
          className={cn(
            "py-3",
            column.pad ?? "px-4",
            column.align === "right" && "text-right whitespace-nowrap",
            column.id === "request" && "whitespace-nowrap",
            column.tone?.(client),
          )}
        >
          {OPENS_FIGURE.has(column.id) ? (
            <span {...opens(onFigure)} className={OPENS}>{column.cell(client)}</span>
          ) : column.cell(client)}
        </td>
      ))}
      <td className="py-3 pr-5 pl-4 text-right">
        {/* The row opens the client too, so the link keeps its own press to itself. */}
        <Link to={to} state={{ fromList: true }} aria-label={`Open ${client.clientName}`} onClick={(event) => { event.stopPropagation(); onLeave(); }}
          className="inline-grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-slate-100 hover:text-ink">
          <ChevronRight aria-hidden="true" className="size-5" />
        </Link>
      </td>
    </tr>
  );
}

function Fact({ label, children, tone, onOpen }: { label: string; children: React.ReactNode; tone?: "danger"; onOpen: () => void }) {
  return (
    <div {...opens(onOpen)} className="cursor-pointer rounded-xl border border-line bg-white px-4 py-3 hover:border-primary-200 hover:bg-slate-50/60">
      <dt className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</dt>
      <dd className={cn("mt-0.5 text-lg font-bold tabular-nums", tone === "danger" ? "text-red-700" : "text-ink")}>
        {children}
      </dd>
    </div>
  );
}
