import type { ApiError } from "@atomprive/api-client";
import { getGetClientRebalanceLinesQueryKey, useGetClientHoldingsBook, useGetClientRebalanceLines, useSendClientRebalanceLines, type ClientHoldingsBook, type ClientRebalance, type ModelRow, type RebalanceLine, type RebalanceLines, type ReviewPlan, type SentList } from "@atomprive/api-client/backoffice";
import { Alert, Badge, Button, IconButton, cn } from "@atomprive/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Trash2 } from "lucide-react";
import { useState } from "react";
import { useStaffUser } from "../../auth/session";
import { Findings } from "../client-workspace/client-review-parts";
import { ClientHoldingsTable } from "./client-holdings-table";
import { RebalanceAddDialog } from "./rebalance-add-dialog";
import { AddButton, RebalanceCards } from "./rebalance-cards";
import { RebalanceEmailDialog } from "./rebalance-email-dialog";
import { emptyRecommendations, madeWorse, modelNote, namesOf, positions, rebalancePlanQuery, toSend, unitsText, wholeMoney, withChecks, type Recommendations } from "./rebalance-lines";
import { OutsideAlert, Under } from "./rebalance-parts";

type Tab = "HOLDINGS" | "BUY" | "SELL";

/**
 * A client's own screen under Bulk rebalancing (29 Dec 2026, the user's design), in three tabs: everything they hold, what
 * is below their model to buy, and what is above it to sell, in units. What is added is sent to their relationship manager
 * as one proposal, or becomes an email to copy; what is not sent is not kept once the page is left.
 */
export function RebalancePanel({ client, model, models, mayRecommend, kept, onKeep }: {
  client: ClientRebalance;
  model: { id: string; name: string };
  models: ModelRow[];
  /** Whoever may write recommendations. */
  mayRecommend: boolean;
  kept: Recommendations | undefined;
  onKeep: (next: Recommendations) => void;
}) {
  const user = useStaffUser();
  const [tab, setTab] = useState<Tab>("HOLDINGS");
  const [adding, setAdding] = useState<RebalanceLine | null>(null);
  const [mailing, setMailing] = useState(false);
  const holdings = useGetClientHoldingsBook<ClientHoldingsBook, ApiError>(client.customerId);
  const read = useGetClientRebalanceLines<RebalanceLines, ApiError>(client.customerId);
  const now = kept ?? emptyRecommendations(client.clientName, client.advisors[0]?.fullName ?? "");
  const { lines } = now;
  const checking = useQuery({ ...rebalancePlanQuery(client.customerId, lines), enabled: lines.length > 0 });
  const plan: ReviewPlan | null = lines.length > 0 ? checking.data ?? null : null;
  const checked = withChecks(lines, plan);
  const cash = (read.data?.cash ?? 0) + (plan?.after.netCash ?? 0);
  const worse = plan ? madeWorse(plan, null) : [];

  const queryClient = useQueryClient();
  const sending = useSendClientRebalanceLines<ApiError>({
    mutation: {
      onSuccess: (after) => {
        queryClient.setQueryData(getGetClientRebalanceLinesQueryKey(client.customerId), after);
        onKeep({ ...now, lines: [] });
        // The proposal lists and the drift read what is waiting too.
        void queryClient.invalidateQueries();
      },
    },
  });
  const waiting = read.data?.waiting ?? [];

  const of = (side: string) => (read.data?.lines ?? []).filter((one) => one.side === side);
  const withUnits = (side: string) => of(side).filter((one) => one.units != null).length;
  const held = holdings.data?.positions.length;
  const tabs: { id: Tab; name: string; count?: number; said?: string }[] = [
    { id: "HOLDINGS", name: "Consolidated holdings", count: held, said: held === undefined ? undefined : positions(held) },
    { id: "BUY", name: "Buy", count: read.data && withUnits("BUY"), said: read.data && `${of("BUY").length} below model, ${withUnits("BUY")} to buy` },
    { id: "SELL", name: "Sell", count: read.data && withUnits("SELL"), said: read.data && `${of("SELL").length} above model, ${withUnits("SELL")} to sell` },
  ];
  const reading = tab === "HOLDINGS" ? holdings : read;

  const remove = (at: number) => onKeep({ ...now, lines: lines.filter((_, other) => other !== at) });

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Holdings, buy and sell" className="grid gap-4 sm:grid-cols-3">
        {tabs.map((one) => {
          const open = tab === one.id;
          return (
            <button key={one.id} type="button" role="tab" id={`rebalance-${one.id}`} aria-selected={open} aria-controls="rebalance-tab" onClick={() => setTab(one.id)}
              className={cn("flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left",
                open ? "border-primary-600 bg-primary-50/40 ring-1 ring-primary-600" : "border-line bg-white hover:bg-canvas/60")}>
              <span>
                <span className={cn("block text-base font-bold", open ? "text-primary-700" : "text-ink")}>{one.name}</span>
                <span className="block min-h-4 text-xs text-ink-muted">{one.said}</span>
              </span>
              <span aria-hidden="true" className={cn("text-3xl font-bold tabular-nums", open ? "text-primary-700" : "text-ink")}>{one.count}</span>
            </button>
          );
        })}
      </div>
      {waiting.map((one) => <Sent key={one.proposalId} list={one} currency={read.data!.currency} />)}
      {mayRecommend && read.data && (lines.length > 0 || (tab !== "HOLDINGS" && waiting.length === 0)) && (
        <section aria-label="Recommendations" className="space-y-3 rounded-2xl border border-line bg-white p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-bold">Recommendations ({lines.length})</h3>
            <div className="flex flex-wrap items-center gap-4">
              <p className="text-ink-muted">{lines.length === 0 ? "Nothing added yet" : plan && <>Cash after <b className={cash < 0 ? "text-red-700" : "text-ink"}>{read.data.currency} {wholeMoney(cash)}</b></>}</p>
              <Button size="sm" variant="secondary" disabled={!plan} onClick={() => setMailing(true)}><Mail aria-hidden="true" />Email to RM or client</Button>
              <Button size="sm" disabled={!plan || sending.isPending}
                onClick={() => sending.mutate({ customerId: client.customerId, data: { lines: toSend(lines) } })}>{sending.isPending ? "Sending…" : "Send to RM"}</Button>
            </div>
          </div>
          {sending.isError && lines.length > 0 && <Alert tone="danger">{sending.error.message}</Alert>}
          {checking.isError && <Alert tone="danger">{checking.error.message}</Alert>}
          {lines.length > 0 && <ul className="divide-y divide-line rounded-xl border border-line">
            {checked.map((one, at) => (
              <li key={`${one.line.side}-${one.line.security.name}-${at}`} className="flex items-start gap-3 px-4 py-3">
                <Badge tone={one.line.side === "BUY" ? "info" : "neutral"}>{one.line.side === "BUY" ? "Buy" : "Sell"}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">{namesOf(one.line)[0]}</p>
                  {namesOf(one.line)[1] && <Under>{namesOf(one.line)[1]}</Under>}
                  {one.reason && <Under>Reason: {one.reason}</Under>}
                  <div className="text-xs"><Findings findings={(one.checked?.findings ?? []).filter((it) => it.status !== "NOT_CHECKED")} /></div>
                </div>
                <div className="text-right tabular-nums">
                  <b className="whitespace-nowrap">{unitsText(one.units, one.line.security)}</b>
                  {one.checked?.value != null && <Under>{read.data.currency} {wholeMoney(one.checked.value)}</Under>}
                </div>
                <IconButton label={`Remove ${one.line.security.name}`} disabled={!plan} onClick={() => remove(at)}><Trash2 aria-hidden="true" /></IconButton>
              </li>
            ))}
          </ul>}
          {plan && worse.length > 0 && (
            <OutsideAlert title="This makes the portfolio deviate" model={model.name} outside={worse}
              note={modelNote(worse, plan.after.allocation.map((one) => ({ key: one.key, name: one.name, share: one.after })), model, models)} />
          )}
        </section>
      )}
      <div role="tabpanel" id="rebalance-tab" aria-labelledby={`rebalance-${tab}`}>
        {reading.isPending && <p className="py-8 text-center text-sm text-ink-muted">Loading…</p>}
        {reading.isError && <Alert tone="danger">{reading.error.message}</Alert>}
        {tab === "HOLDINGS" && holdings.data && (
          <div className="overflow-hidden rounded-2xl border border-line bg-white">
            <ClientHoldingsTable data={holdings.data} classes={client.classes.map((one) => one.assetClassName)} />
          </div>
        )}
        {tab !== "HOLDINGS" && read.data && (
          <RebalanceCards side={tab} lines={of(tab)} action={(one) => mayRecommend && (
            <AddButton line={one} added={lines.some((it) => sameHolding(it.line, one))} disabled={lines.length > 0 && !plan}
              onPick={() => setAdding(one)} />
          )} />
        )}
      </div>
      {adding && read.data && (
        <RebalanceAddDialog customerId={client.customerId} clientName={client.clientName} currency={read.data.currency} model={model} models={models} line={adding}
          lines={lines} plan={plan} cash={cash} onClose={() => setAdding(null)}
          onAdd={(one) => { onKeep({ ...now, lines: [...lines, one] }); setAdding(null); setMailing(true); }} />
      )}
      {mailing && read.data && plan && (
        <RebalanceEmailDialog clientName={client.clientName} currency={read.data.currency} model={model.name} lines={checked} outside={worse} email={now.email} managers={read.data.managers} from={user.fullName}
          onChange={(email) => onKeep({ ...now, email })} onClose={() => setMailing(false)} />
      )}
    </div>
  );
}

/** A list sent and not answered yet, and whose answer it waits for. */
function Sent({ list, currency }: { list: SentList; currency: string }) {
  return (
    <section aria-label={list.reference} className="space-y-3 rounded-2xl border border-line bg-white p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-bold">{list.reference}</h3>
        <Badge tone="warning">Waiting for {list.answeredBy.join(", ") || "a relationship manager"}</Badge>
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line">
        {list.lines.map((one, at) => {
          const [name, under] = namesOf({ subAsset: one.subAsset, security: { name: one.name } });
          return (
            <li key={at} className="flex items-start gap-3 px-4 py-3">
              <Badge tone={one.side === "BUY" ? "info" : "neutral"}>{one.side === "BUY" ? "Buy" : "Sell"}</Badge>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{name}</p>
                {under && <Under>{under}</Under>}
                {one.reason && <Under>Reason: {one.reason}</Under>}
              </div>
              <div className="text-right tabular-nums">
                <b className="whitespace-nowrap">{unitsText(one.units, one)}</b>
                {one.value != null && <Under>{currency} {wholeMoney(one.value)}</Under>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Whether two lines are of one holding: the same security at the same bank and account. */
function sameHolding(one: RebalanceLine, other: RebalanceLine) {
  const [a, b] = [one.security, other.security];
  return a.name === b.name && a.isin === b.isin && a.bank === b.bank && a.account === b.account;
}
