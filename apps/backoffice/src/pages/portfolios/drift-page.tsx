import type { ApiError } from "@atomprive/api-client";
import { useListClientDrifts, type ClientDrift, type ClientDriftMark, type DriftBoard, type DriftLine } from "@atomprive/api-client/backoffice";
import { Alert, Avatar, Badge, cn } from "@atomprive/ui";
import { ChevronRight } from "lucide-react";
import { useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ListPageHeader } from "../../components/record-list";
import { useListAddress } from "../../lib/use-list-address";
import { actionWords, heldText, markLabels, markTones, mustDo, shortMoney } from "./drift-lines";
import { worthLabel } from "./portfolio-labels";
import { HEAD_ROW, Head, Under } from "./rebalance-parts";

const MARKS: ClientDriftMark[] = ["DEVIATING", "SUB_ASSET_OUT", "IN_RANGE"];

/** How far down the list was when a client was opened from it, by the visit it belongs to, so Back returns there. */
const leftAt = new Map<string, number>();

/** Every client against their model, with the room to buy and to sell in each asset class. A client opens on a screen of its own. */
export function DriftPage() {
  const { key } = useLocation();
  const { params, update } = useListAddress();
  const board = useListClientDrifts<DriftBoard, ApiError>();
  const read = board.data !== undefined;
  useEffect(() => {
    const at = leftAt.get(key);
    if (!read || at === undefined) return;
    // After the app's own effect, which opens every screen at its top.
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: at });
      leftAt.delete(key);
    });
    return () => cancelAnimationFrame(frame);
  }, [key, read]);

  const clients = board.data?.clients ?? [];
  const show = MARKS.find((one) => one === params.get("show")) ?? null;
  const shown = show ? clients.filter((one) => one.mark === show) : clients;
  const tabs = [{ mark: null, label: "All clients", count: clients.length },
    ...MARKS.map((mark) => ({ mark, label: markLabels[mark], count: clients.filter((one) => one.mark === mark).length }))];

  return (
    <div className="space-y-6">
      <ListPageHeader title="Drift & deviations">
        {read && (
          <div role="group" aria-label="Clients shown" className="flex flex-wrap rounded-xl border border-line bg-white p-1 text-sm">
            {tabs.map(({ mark, label, count }) => (
              <button key={label} type="button" aria-pressed={mark === show} onClick={() => update({ show: mark })}
                className={cn("rounded-lg px-3.5 py-1.5 font-semibold", mark === show ? "bg-primary-600 text-white" : "text-ink-soft hover:text-ink")}>
                {label} <span className="ml-1 tabular-nums opacity-80">{count}</span>
              </button>
            ))}
          </div>
        )}
      </ListPageHeader>

      {board.isError && <Alert tone="danger">{board.error.message}</Alert>}
      {board.isPending && <p className="text-sm text-ink-muted">Loading…</p>}
      {board.data && (shown.length === 0 ? (
        <p className="rounded-2xl border border-line bg-white px-5 py-10 text-center text-sm text-ink-muted">No clients</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-line bg-white">
          <table className="w-full min-w-[60rem] table-fixed text-sm">
            <colgroup>
              <col className="w-[27%]" />
              {board.data.classes.map((one) => <col key={one.assetClass} />)}
              <col className="w-13" />
            </colgroup>
            <thead>
              <tr className={HEAD_ROW}>
                <Head className="pl-5">Client</Head>
                {board.data.classes.map((one) => <Head key={one.assetClass}>{one.name}</Head>)}
                <Head><span className="sr-only">Open</span></Head>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((client) => (
                <ClientRow key={client.customerId} client={client} classes={board.data.classes.map((one) => one.assetClass)}
                  onLeave={() => leftAt.set(key, window.scrollY)} />
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function ClientRow({ client, classes, onLeave }: { client: ClientDrift; classes: string[]; onLeave: () => void }) {
  const navigate = useNavigate();
  const to = `/drift/${client.customerId}`;
  return (
    <tr onClick={() => { onLeave(); void navigate(to, { state: { fromList: true } }); }} className="cursor-pointer align-top hover:bg-slate-50/60">
      <th scope="row" className="py-3 pr-3 pl-5 text-left font-normal">
        <div className="flex items-start gap-3">
          <Avatar name={client.clientName} photo={client.clientPhoto} />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <span className="font-semibold text-ink">{client.clientName}</span>
              <Badge tone={markTones[client.mark]}>{markLabels[client.mark]}</Badge>
            </div>
            <Under>{client.clientCode} · {client.modelName}</Under>
            <Under>{worthLabel(client.underManagement, client.currency)}</Under>
          </div>
        </div>
      </th>
      {classes.map((one) => <ClassCell key={one} line={client.lines.find((line) => line.assetClass === one)} />)}
      <td className="py-3 pr-3 text-right align-middle">
        {/* The row opens the client too, so the link keeps its own press to itself. */}
        <Link to={to} state={{ fromList: true }} aria-label={`Open ${client.clientName}`} onClick={(event) => { event.stopPropagation(); onLeave(); }}
          className="inline-grid size-8 place-items-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink">
          <ChevronRight aria-hidden="true" className="size-5" />
        </Link>
      </td>
    </tr>
  );
}

function ClassCell({ line }: { line: DriftLine | undefined }) {
  if (!line) return <td className="px-4 py-3 text-ink-muted">—</td>;
  const [buy, sell] = actionWords(line.assetClass);
  const must = mustDo(line);
  return (
    <td className={cn("px-4 py-3 tabular-nums", line.out ? "bg-red-50" : line.insideOut > 0 && "bg-amber-50/60")}>
      <b className={cn("text-base", line.out ? "text-red-700" : "text-ink")}>{heldText(line)}</b>
      {must ? (
        <>
          <span className="block text-xs font-semibold whitespace-nowrap text-red-700">Must {must.action.toLowerCase()} {shortMoney(must.least)}</span>
          <Under>up to <b className="font-semibold text-ink">{shortMoney(must.most)}</b></Under>
        </>
      ) : (
        <>
          <Under>{buy} <b className="font-semibold text-ink">{shortMoney(line.roomToBuy)}</b></Under>
          <Under>{sell} <b className="font-semibold text-ink">{shortMoney(line.roomToSell)}</b></Under>
        </>
      )}
    </td>
  );
}
