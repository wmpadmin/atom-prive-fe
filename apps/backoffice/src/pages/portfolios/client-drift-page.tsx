import type { ApiError } from "@atomprive/api-client";
import { useGetClientDrift, type ClientDrift, type DriftLine } from "@atomprive/api-client/backoffice";
import { Alert, Badge, cn } from "@atomprive/ui";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useParams } from "react-router";
import { ClientScreenHeader } from "./client-screen-header";
import { allowedText, barTop, heldText, markLabels, markTones, roomShare, targetText } from "./drift-lines";
import { standingLabels, standingTones, worthLabel } from "./portfolio-labels";
import { HEAD_ROW, Head, RangeBar, Under } from "./rebalance-parts";
import { wholeMoney } from "./rebalance-lines";

/** One client against their model, each asset class with the sub-assets inside it. Opened from Drift & deviations. */
export function ClientDriftPage() {
  const { customerId = "" } = useParams();
  const read = useGetClientDrift<ClientDrift, ApiError>(customerId);
  const client = read.data;
  return (
    <div className="space-y-6">
      <ClientScreenHeader to="/drift" list="Drift & deviations" client={client}
        badges={client && <Badge tone={markTones[client.mark]}>{markLabels[client.mark]}</Badge>}>
        {client && `${client.clientCode} · ${client.modelName} · ${worthLabel(client.underManagement, client.currency)}`}
      </ClientScreenHeader>
      {read.isError && <Alert tone="danger">{read.error.message}</Alert>}
      {read.isPending && <p className="text-sm text-ink-muted">Loading…</p>}
      {client && <ClassLines client={client} />}
    </div>
  );
}

const RIGHT = "px-4 py-3 text-right tabular-nums whitespace-nowrap";

function ClassLines({ client }: { client: ClientDrift }) {
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const fold = (assetClass: string) => setClosed((was) => {
    const next = new Set(was);
    if (!next.delete(assetClass)) next.add(assetClass);
    return next;
  });
  return (
    <div className="overflow-x-auto rounded-2xl border border-line bg-white">
      <table className="w-full min-w-[56rem] text-sm">
        <thead>
          <tr className={HEAD_ROW}>
            <Head>Asset class</Head>
            <Head className="w-[27%]">Held against the allowed range</Head>
            <Head right>Held</Head>
            <Head right>Target</Head>
            <Head right>Allowed</Head>
            <Head right>Room to buy</Head>
            <Head right>Room to sell</Head>
          </tr>
        </thead>
        {client.lines.map((line) => (
          <ClassGroup key={line.assetClass} client={client} line={line} open={!closed.has(line.assetClass)} onFold={() => fold(line.assetClass)} />
        ))}
      </table>
    </div>
  );
}

function ClassGroup({ client, line, open, onFold }: { client: ClientDrift; line: DriftLine; open: boolean; onFold: () => void }) {
  const folds = line.inside.length > 0;
  return (
    <tbody className="border-t border-line first-of-type:border-t-0">
      {/* The whole row folds; its button is there for the keyboard, and its press reaches the row. */}
      <tr onClick={folds ? onFold : undefined} className={cn(folds && "cursor-pointer hover:bg-slate-50/60")}>
        <th scope="row" className="px-4 py-3 text-left font-semibold text-ink">
          <div className="flex items-center gap-1.5">
            {folds ? (
              <button type="button" aria-expanded={open} aria-label={`${line.name}, sub-assets`} className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink">
                <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
              </button>
            ) : <span className="size-7 shrink-0" />}
            <div>
              {line.name}
              {line.out && <span className="ml-2 font-normal"><Badge tone={standingTones.BREACHED}>{standingLabels.BREACHED}</Badge></span>}
              {line.insideOut > 0 && <span className="block text-xs font-semibold text-amber-700">{line.insideOut} of {line.insideCount} sub-assets out</span>}
            </div>
          </div>
        </th>
        <Figures client={client} line={line} top={100} />
      </tr>
      {open && <SubAssets client={client} lines={line.inside} top={barTop(line.inside)} depth={0} />}
    </tbody>
  );
}

function SubAssets({ client, lines, top, depth }: { client: ClientDrift; lines: DriftLine[]; top: number; depth: number }) {
  return lines.map((line, at) => [
    <tr key={`${line.name}-${at}`} className="border-t border-line/60">
      <th scope="row" className="py-2.5 pr-4 text-left font-medium text-ink-soft" style={{ paddingLeft: `${3.125 + depth * 1.25}rem` }}>{line.name ?? "Not grouped"}</th>
      <Figures client={client} line={line} top={top} subAsset />
    </tr>,
    <SubAssets key={`${line.name}-${at}-inside`} client={client} lines={line.inside} top={top} depth={depth + 1} />,
  ]);
}

function Figures({ client, line, top, subAsset }: { client: ClientDrift; line: DriftLine; top: number; subAsset?: boolean }) {
  const held = line.value === 0 ? "Not held" : `${heldText(line, subAsset)} held`;
  const cell = cn(RIGHT, subAsset && "py-2.5");
  const room = (most: number, least: number) => (most === 0 ? <span className="text-ink-muted">None</span> : (
    <>
      <b className="font-semibold text-ink">{wholeMoney(most)}</b>
      <Under>{roomShare(most, client, subAsset)}</Under>
      {least > 0 && <span className="block text-xs font-semibold text-red-700">at least {wholeMoney(least)}</span>}
    </>
  ));
  return (
    <>
      <td className="px-2 py-2.5">
        <RangeBar name={line.name ?? "Not grouped"} now={line.share} target={line.targetShare} range={{ from: line.lowestShare, to: line.highestShare }} out={line.out} top={top}
          said={`${line.name ?? "Not grouped"}: ${held}, ${allowedText(line)} allowed, target ${targetText(line)}`} />
      </td>
      <td className={cn(cell, line.out && "text-red-700")}>
        {line.value === 0 ? <span className="text-ink-muted">Not held</span> : <><b className="font-semibold">{heldText(line, subAsset)}</b><Under>{wholeMoney(line.value)}</Under></>}
      </td>
      <td className={cell}>{targetText(line)}<Under>{wholeMoney(line.targetValue)}</Under></td>
      <td className={cell}>{allowedText(line)}</td>
      <td className={cell}>{room(line.roomToBuy, line.mustBuy)}</td>
      <td className={cell}>{room(line.roomToSell, line.mustSell)}</td>
    </>
  );
}
