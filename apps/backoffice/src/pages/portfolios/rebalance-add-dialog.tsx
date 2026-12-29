import type { ApiError } from "@atomprive/api-client";
import type { ModelRow, RebalanceLine, ReviewPlan } from "@atomprive/api-client/backoffice";
import { Button, Dialog, Field, TextArea, TextInput, cn } from "@atomprive/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { priceText } from "../../lib/money";
import { numberOf, quantityText, UNITS, useSettled } from "../client-workspace/client-review-lines";
import { Findings } from "../client-workspace/client-review-parts";
import { OutsideAlert, RangeBar } from "./rebalance-parts";
import { madeWorse, modelNote, namesOf, percentText, rangeOf, rangeText, rebalancePlanQuery, shareText, unitsText, wholeMoney, type Recommended } from "./rebalance-lines";

const CASH = "CASH";

/** A price as the holding is priced: per 100 of face value for a bond, else in its currency. */
export const priceOf = (price: number, line: RebalanceLine) => (line.percent ? `${priceText(price)}%` : priceText(price, line.security.currency));

/** What a holding has gained or lost since it was bought; a dash where no buying price is on file. */
export function ChangeText({ change }: { change: number | null }) {
  const said = change == null ? "—" : `${Math.abs(change).toFixed(1)}%`;
  if (change == null || said === "0.0%") return <span className="text-ink-muted">{said}</span>;
  return <span className={cn("font-semibold whitespace-nowrap", change < 0 ? "text-red-700" : "text-emerald-700")}>{change < 0 ? "▼" : "▲"} {said}</span>;
}

/**
 * How many units of one holding to recommend. What it would do to the portfolio is the Portfolio Review's own check,
 * read on top of the list. It only warns: any number of units can be added.
 */
export function RebalanceAddDialog({ customerId, clientName, currency, model, models, line, lines, plan, cash, onAdd, onClose }: {
  customerId: string;
  clientName: string;
  currency: string;
  model: { id: string; name: string };
  models: ModelRow[];
  line: RebalanceLine;
  lines: Recommended[];
  /** What the list already comes to; nothing where it is empty. */
  plan: ReviewPlan | null;
  /** What a purchase can be paid from, the list done. */
  cash: number;
  onAdd: (one: Recommended) => void;
  onClose: () => void;
}) {
  const buys = line.side === "BUY";
  const word = buys ? "Buy" : "Sell";
  // Shares are said as units here; a bond is typed by its face value and a note by its notional.
  const [label, said] = UNITS[line.security.unit === "SHARES" ? "UNITS" : line.security.unit] ?? UNITS.UNITS;
  const each = line.unitValue ?? 0;
  const most = buys ? (each > 0 ? Math.max(0, Math.floor(cash / each)) : 0) : line.security.quantity ?? 0;
  const [text, setText] = useState(line.units == null ? "" : quantityText(line.units));
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const queryClient = useQueryClient();
  // Once the dialog has opened, which puts the cursor on its close button.
  useEffect(() => document.getElementById("rebalance-units")?.focus(), []);

  const units = numberOf(text);
  const typed = units != null && units > 0 ? units : null;
  const asked = (amount: number) => rebalancePlanQuery(customerId, [...lines, { line, units: amount }]);
  const settled = useSettled(typed, 300);
  const read = useQuery({ ...asked(settled ?? 0), enabled: settled != null });
  const after = settled != null && settled === typed ? read.data ?? null : null;

  // Cash is left out here: a sale or a purchase always moves it, and the list says where it ends.
  const worse = (it: ReviewPlan) => madeWorse(it, plan).filter((one) => one.key !== CASH);
  const outside = after ? worse(after) : [];
  const moved = after?.after.allocation.find((one) => one.key === line.assetClass);
  const was = moved && (plan?.after.allocation.find((one) => one.key === line.assetClass)?.after ?? moved.actual);
  const mine = after?.trades.lines.at(-1);
  const findings = (mine?.findings ?? []).filter((one) => one.status !== "NOT_CHECKED");

  const wrong = tried && typed == null ? `Enter the ${said}.` : undefined;

  async function add() {
    setTried(true);
    setFailed(null);
    if (typed == null) {
      document.getElementById("rebalance-units")?.focus();
      return;
    }
    setAdding(true);
    try {
      // Read before it is added, so a line the check cannot read is said here and never reaches the list.
      await queryClient.fetchQuery(asked(typed));
      onAdd({ line, units: typed, reason: reason.trim() });
    } catch (error) {
      setFailed((error as ApiError).message);
    } finally {
      setAdding(false);
    }
  }

  return (
    <Dialog open title={`${word} ${namesOf(line)[0]}`} description={[namesOf(line)[1], clientName].filter(Boolean).join(" · ")} onClose={onClose}
      footer={(
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={adding} onClick={() => void add()}>Add</Button>
        </div>
      )}>
      <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void add(); }}>
        <dl className="grid grid-cols-3 gap-3 rounded-xl bg-canvas/60 px-4 py-3 text-sm">
          <Fact label="Change"><ChangeText change={line.change} /></Fact>
          <Fact label={buys ? "Should buy" : "Should sell"}>{line.units == null ? "Nothing" : unitsText(line.units, line.security)}</Fact>
          <Fact label={buys ? "Can buy" : `${label} held`}>{unitsText(most, line.security)}</Fact>
        </dl>
        <Field id="rebalance-units" label={label} required error={wrong}
          hint={mine?.value != null && typed != null ? `${unitsText(typed, line.security)}${line.priceNow == null ? "" : ` at ${priceOf(line.priceNow, line)}`} = ${currency} ${wholeMoney(mine.value)}` : undefined}>
          <TextInput id="rebalance-units" inputMode="decimal" autoComplete="off" required value={text}
            aria-invalid={wrong ? true : undefined} aria-describedby={wrong ? "rebalance-units-error" : mine ? "rebalance-units-hint" : undefined}
            onChange={(event) => setText(event.target.value)} onBlur={() => { if (units != null) setText(quantityText(units)); }} />
        </Field>
        {moved && was != null && moved.target != null && moved.band != null && (
          <div className="space-y-1 rounded-xl border border-line px-4 py-3 text-sm">
            <p className="flex justify-between gap-3">
              <span>{moved.name}</span>
              <span className="tabular-nums">{percentText(was)} → <b>{shareText(moved.after, rangeOf(moved.target, moved.band))}</b></span>
            </p>
            <RangeBar name={moved.name} now={moved.after} was={was} target={moved.target} range={rangeOf(moved.target, moved.band)} out={moved.status === "DEVIATION"} />
            <p className="text-xs text-ink-muted">{model.name} allows {rangeText(rangeOf(moved.target, moved.band))}</p>
          </div>
        )}
        {findings.length > 0 && <div className="text-sm"><Findings findings={findings} /></div>}
        {after && outside.length > 0 && (
          <>
            <OutsideAlert title="This makes the portfolio deviate" model={model.name} outside={outside}
              note={modelNote(outside, after.after.allocation.map((one) => ({ key: one.key, name: one.name, share: one.after })), model, models)} />
            <Field id="rebalance-reason" label="Reason">
              <TextArea id="rebalance-reason" rows={2} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
            </Field>
          </>
        )}
        {(failed ?? (settled != null && read.isError ? read.error.message : null)) && (
          <p role="alert" className="text-sm text-red-700">{failed ?? read.error?.message}</p>
        )}
      </form>
    </Dialog>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</dt>
      <dd className="mt-0.5 font-semibold tabular-nums">{children}</dd>
    </div>
  );
}
