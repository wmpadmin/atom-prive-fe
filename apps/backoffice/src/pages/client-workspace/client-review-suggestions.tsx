import type { ApiError } from "@atomprive/api-client";
import {
  getSuggestClientReviewLinesUrl,
  suggestClientReviewLines,
  type ClientReview,
  type ReviewChoice,
  type ReviewLines,
  type ReviewSecurity,
  type ReviewSuggestion,
  type ReviewSuggestions,
  type ReviewTradeInput,
  type ReviewTradeLine,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, cn, Dialog, SelectInput, TextInput } from "@atomprive/ui";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { fullNumber } from "../../lib/money";
import { checkedLines, HEADINGS, numberOf, quantityText, reviewPlanQuery, totalOf, UNITS, useSettled, worstFirst, writtenOut, type ShownIn } from "./client-review-lines";
import { Heading } from "./client-review-parts";
import { SecuritySearch } from "./client-review-trades";

/**
 * The pop-up a client's Portfolio Review greets its manager with (25 Dec 2026, the user's request): what to sell, then
 * what to buy, to bring each asset class back to the client's model. Which holdings, how much of each, and every value and
 * check are the server's; the manager changes, unticks, and takes them into the review.
 */

type Side = "SELL" | "BUY";

type Taking = {
  data: ClientReview;
  params: ShownIn;
  /** Every line of the review as it stands, saved or not: the suggestions come on top of them. */
  lines: ReviewLines;
  onClose: () => void;
  /** Every sell, buy and structured product line with the ticked ones added, to be saved at once or not yet. */
  onTake: (trades: ReviewTradeInput[], side: Side, saved: boolean) => void;
};

export function Suggestions(props: Taking) {
  const { data, params, onClose } = props;
  // Worked out once, on the lines the review had as it was opened, and never kept: each opening asks again.
  const [lines] = useState(props.lines);
  const suggested = useQuery<ReviewSuggestions, ApiError>({
    queryKey: [getSuggestClientReviewLinesUrl(data.customerId, params), lines],
    queryFn: () => suggestClientReviewLines(data.customerId, lines, params),
    retry: false, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  // A server that has no suggestions yet: the review opens as it did before there were any.
  if (suggested.isPending || (suggested.isError && [404, 405].includes(suggested.error.status))) return null;
  if (suggested.isError || suggested.data.lines.length === 0) {
    return (
      <Dialog open title="Suggested sells and buys" description={whose(data)} size="lg" onClose={onClose}>
        {suggested.isError ? <Alert tone="danger">{suggested.error.message}</Alert>
          : <p className="py-8 text-center text-sm text-ink-muted">No suggestions now</p>}
      </Dialog>
    );
  }
  return <Steps {...props} suggested={suggested.data} />;
}

const whose = (data: ClientReview) => [data.name, data.mandate && `${data.mandate} model`].filter(Boolean).join(" · ");

/** One suggested line as the manager has it now. */
type Row = {
  of: ReviewSuggestion;
  on: boolean;
  security: ReviewSecurity;
  /** Picked from the Security master, so it is offered beside the client's own holdings. */
  found: ReviewSecurity | null;
  searching: boolean;
  byAmount: boolean;
  much: string;
  /** What it came to when it was last ticked, which an unticked line goes on showing. */
  was: ReviewTradeLine | null;
};

const sameSecurity = (one: { isin: string | null; name: string | null; bank: string | null; account: string | null }, other: typeof one) =>
  one.isin === other.isin && one.name === other.name && one.bank === other.bank && one.account === other.account;

const sideOf = (row: Row): Side => (row.of.line.side === "BUY" ? "BUY" : "SELL");

/** How much of a holding does what the line does, as its box says it; empty where the server found no size for it. */
function sized({ security, quantity, amount }: ReviewChoice, side: Side): Pick<Row, "byAmount" | "much"> {
  if (amount != null) return { byAmount: true, much: writtenOut(amount) };
  return { byAmount: quantity == null && side === "SELL" && security.quantity == null, much: quantity == null ? "" : quantityText(quantity) };
}

function rowOf(of: ReviewSuggestion): Row {
  const { line } = of;
  const picked = of.choices.find((one) => sameSecurity(one.security, line));
  const security = picked?.security ?? {
    isin: line.isin, name: line.name ?? "", bank: line.bank, account: line.account, kind: line.kind, unit: line.unit, currency: line.currency ?? "",
    structured: false, quantity: line.held, value: null,
  };
  return {
    of, on: true, security, found: null, searching: false, was: line,
    ...sized({ security, quantity: line.amount == null ? line.quantity : null, amount: line.amount }, line.side === "BUY" ? "BUY" : "SELL"),
  };
}

function inputOf(row: Row): ReviewTradeInput {
  const { security } = row;
  const much = numberOf(row.much);
  return {
    side: sideOf(row), structured: false, isin: security.isin, name: security.name, bank: security.bank, account: security.account,
    quantity: row.byAmount ? null : much, amount: row.byAmount ? much : null, rationale: row.of.line.rationale,
  };
}

const whole = (input: ReviewTradeInput) => (input.quantity ?? input.amount ?? 0) > 0;

/** Whether the server's line is the one this row now asks for: what was read a moment ago may be of other figures. */
const answers = (line: ReviewTradeLine | null | undefined, input: ReviewTradeInput) => line != null && line.side === input.side && sameSecurity(line, input)
  && (input.amount != null ? line.amount === input.amount : line.amount == null && line.quantity === input.quantity);

function Steps({ data, params, lines, suggested, onClose, onTake }: Taking & { suggested: ReviewSuggestions }) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState(() => suggested.lines.map(rowOf));
  const sides = (["SELL", "BUY"] as const).filter((side) => rows.some((row) => sideOf(row) === side));
  const [side, setSide] = useState<Side>(sides[0]);
  const [sending, setSending] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);

  const inputs = rows.map(inputOf);
  const taken = rows.flatMap((row, at) => (row.on && whole(inputs[at]) ? [inputs[at]] : []));
  // Read again a moment after the typing stops, after the lines the review already has: a sale pays for a purchase.
  const settled = useSettled(JSON.stringify(taken), 350);
  const all = { cash: lines.cash, trades: [...(lines.trades ?? []), ...(JSON.parse(settled) as ReviewTradeInput[])] };
  const reading = useQuery({ ...reviewPlanQuery(data.customerId, params, all), enabled: settled !== "[]", placeholderData: keepPreviousData });
  const fresh = reading.data?.trades.lines.slice(lines.trades?.length ?? 0) ?? [];
  const reads = rows.map((row, at) => {
    const read = row.on ? fresh.find((line) => answers(line, inputs[at])) : undefined;
    return read ?? (answers(row.was, inputs[at]) ? row.was : null);
  });
  const troubles = rows.map((row, at) => {
    if (!row.on) return null;
    if (!whole(inputs[at])) return row.byAmount ? "Enter an amount" : "Enter a quantity";
    const read = reads[at];
    return read?.status === "BLOCKED" ? worstFirst(read.findings).filter((one) => one.status === "BLOCKED").map((one) => one.text).join(". ") : null;
  });

  const change = (at: number, part: Partial<Row>) => {
    setRows((now) => now.map((row, index) => (index === at ? { ...row, ...part } : row)));
    setWrong(null);
  };
  const comesTo = (which: Side) => totalOf(rows.map((row, at) => (row.on && sideOf(row) === which ? reads[at] : null)));
  const sells = comesTo("SELL");
  const buys = comesTo("BUY");
  const troubled = (which?: Side) => rows.some((row, at) => troubles[at] != null && (which == null || sideOf(row) === which));

  const take = async (saved: boolean) => {
    setSending(true);
    setWrong(null);
    try {
      const wanted = { cash: lines.cash, trades: [...(lines.trades ?? []), ...taken] };
      const checked = await checkedLines(queryClient, data.customerId, params, wanted);
      const plan = queryClient.getQueryData(reviewPlanQuery(data.customerId, params, checked).queryKey);
      const blocked = plan?.trades.lines.slice(lines.trades?.length ?? 0).find((line) => line.status === "BLOCKED");
      if (!blocked) {
        onTake(checked.trades ?? [], taken.some((one) => one.side === "SELL") ? "SELL" : "BUY", saved);
        return;
      }
      // Changed and pressed before it was read: the line itself says what is wrong with it.
      setSide(blocked.side === "BUY" ? "BUY" : "SELL");
    } catch (error) {
      setWrong(error instanceof Error ? error.message : "The lines couldn't be checked. Try again.");
    }
    setSending(false);
  };

  const last = side === sides[sides.length - 1];
  const money = (amount: number) => `${suggested.currency} ${fullNumber(amount)}`;
  return (
    <Dialog open size="2xl" title={side === "SELL" ? "Suggested sells" : "Suggested buys"} description={whose(data)} onClose={onClose}
      aside={sides.length > 1 && <Stepper on={side} />}
      footer={
        <div className="space-y-3">
          {wrong && <Alert tone="danger">{wrong}</Alert>}
          <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
            <dl className="flex flex-wrap gap-x-8 gap-y-3">
              {side === "SELL" ? <Total label="Total sells">{money(sells)}</Total> : (
                <>
                  <Total label="Total buys">{money(buys)}</Total>
                  <Total label="From sells">{money(Math.min(sells, buys))}</Total>
                  {buys >= sells ? <Total label="From cash">{money(buys - sells)}</Total> : <Total label="Left in cash">{money(sells - buys)}</Total>}
                </>
              )}
            </dl>
            <div className="ml-auto flex flex-wrap justify-end gap-2">
              {side === "BUY" && sides.length > 1 && <Button variant="secondary" disabled={sending} onClick={() => setSide("SELL")}>Back: Sell</Button>}
              {!last && <Button disabled={troubled("SELL")} onClick={() => setSide("BUY")}>Next: Buy</Button>}
              {last && (
                <>
                  <Button variant="secondary" disabled={sending || troubled() || taken.length === 0} onClick={() => void take(false)}>Add to review</Button>
                  <Button disabled={sending || troubled() || taken.length === 0} onClick={() => void take(true)}>{sending ? "Checking…" : "Save as draft"}</Button>
                </>
              )}
            </div>
          </div>
        </div>
      }>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[56rem] text-sm">
          <thead>
            <tr className={HEADINGS}>
              <th scope="col" className="w-10 py-2"><span className="sr-only">Take</span></th>
              <Heading>Security</Heading>
              <Heading>Reason</Heading>
              <Heading right>Quantity</Heading>
              <th scope="col" className="py-2 text-right font-semibold">Value, {suggested.currency}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row, at) => sideOf(row) === side && (
              <SuggestedRow key={at} id={`suggested-${at}`} customerId={data.customerId} row={row} read={reads[at]} trouble={troubles[at]}
                taken={rows.filter((other, index) => index !== at && sideOf(other) === side).map((other) => other.security)}
                onChange={(part) => change(at, { ...(part.on === false ? { was: reads[at] } : {}), ...part })} />
            ))}
          </tbody>
        </table>
      </div>
    </Dialog>
  );
}

function SuggestedRow({ id, customerId, row, read, trouble, taken, onChange }: {
  id: string;
  customerId: string;
  row: Row;
  read: ReviewTradeLine | null;
  trouble: string | null;
  /** What the other lines of this side are of: one holding is not offered twice. */
  taken: ReviewSecurity[];
  onChange: (part: Partial<Row>) => void;
}) {
  const side = sideOf(row);
  const { security } = row;
  const offered: ReviewChoice[] = [...row.of.choices, ...(row.found ? [{ security: row.found, quantity: null, amount: null }] : [])]
    .filter((one) => !taken.some((other) => sameSecurity(one.security, other)));
  const pick = (one: ReviewChoice) => onChange({ security: one.security, searching: false, ...sized(one, side) });
  const verb = side === "SELL" ? "sell" : "buy";
  const about = [security.kind, security.currency, security.bank, security.account].filter(Boolean).join(" · ");
  const under = row.byAmount ? `Amount, ${security.currency}`
    : security.quantity == null ? null : `${quantityText(security.quantity)} ${UNITS[security.unit]?.[1] ?? "units"} held`;
  return (
    <tr className={cn("align-top", !row.on && "text-ink-muted")}>
      <td className="pt-7 pr-4">
        <input type="checkbox" className="size-4.5 accent-primary-600" aria-label={`${side === "SELL" ? "Sell" : "Buy"} ${security.name}`}
          checked={row.on} onChange={(event) => onChange({ on: event.target.checked, searching: false })} />
      </td>
      <td className="w-[40%] py-4 pr-4">
        {row.searching ? (
          <SecuritySearch id={`${id}-search`} label="Search the Security master" customerId={customerId} holdings={[]} side="BUY" structured={false} shown="" inPlace
            onTyping={(typing) => !typing && onChange({ searching: false })}
            onPick={(found) => onChange({ found, ...(sameSecurity(found, security) ? {} : { security: found, byAmount: false, much: "" }), searching: false })} />
        ) : (
          <>
            <SelectInput aria-label={`Security to ${verb}`} className="font-medium" disabled={!row.on}
              value={String(offered.findIndex((one) => sameSecurity(one.security, security)))}
              onChange={(event) => {
                const to = event.target.value;
                if (to === "search") onChange({ searching: true });
                else if (offered[Number(to)]) pick(offered[Number(to)]);
              }}>
              {offered.map((one, index) => <option key={index} value={index}>{one.security.name}</option>)}
              {side === "BUY" && <option value="search">Search the Security master…</option>}
            </SelectInput>
            <span className="mt-1.5 block text-xs text-ink-muted">{about}</span>
          </>
        )}
      </td>
      <td className="pt-5 pr-4 pb-4">
        <span className="block font-semibold">{row.of.assetClass} {row.of.share.toFixed(1)}%</span>
        <span className="mt-0.5 block text-xs text-ink-muted">Target {row.of.target.toFixed(1)}%</span>
      </td>
      <td className="w-56 py-4 pr-6">
        <TextInput inputMode="decimal" autoComplete="off" className="text-right tabular-nums" aria-label={row.byAmount ? `Amount to ${verb}, ${security.currency}` : `Quantity to ${verb}`}
          aria-invalid={trouble != null || undefined} aria-describedby={`${id}-said`} disabled={!row.on} value={row.much}
          onChange={(event) => onChange({ much: event.target.value })}
          onBlur={() => {
            const much = numberOf(row.much);
            if (much != null) onChange({ much: row.byAmount ? writtenOut(much) : quantityText(much) });
          }} />
        <span id={`${id}-said`} className={cn("mt-1.5 block text-right text-xs", trouble ? "font-semibold text-red-700" : "text-ink-muted")}>{trouble ?? under}</span>
      </td>
      <td className={cn("pt-6 pb-4 text-right whitespace-nowrap tabular-nums", row.on && "font-bold")}>{read?.value == null ? "—" : fullNumber(read.value)}</td>
    </tr>
  );
}

function Total({ label, children }: { label: string; children: string }) {
  return (
    <div>
      <dt className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</dt>
      <dd className="mt-0.5 font-bold tabular-nums">{children}</dd>
    </div>
  );
}

function Stepper({ on }: { on: Side }) {
  return (
    <ol className="flex items-center gap-2.5 text-sm font-semibold" aria-label="Steps">
      {([["SELL", "Sell"], ["BUY", "Buy"]] as const).map(([side, label], at) => {
        const done = on === "BUY" && side === "SELL";
        return (
          <li key={side} aria-current={on === side ? "step" : undefined} className={cn("flex items-center gap-2.5", on !== side && "text-ink-soft")}>
            {at > 0 && <span className={cn("h-0.5 w-7 rounded-full", on === "BUY" ? "bg-emerald-200" : "bg-slate-200")} aria-hidden="true" />}
            <span className={cn("grid size-7 place-items-center rounded-full text-xs tabular-nums",
              on === side ? "bg-primary-600 text-white" : done ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200" : "bg-slate-50 ring-1 ring-line")}>
              {done ? <Check className="size-4" aria-label="Done" /> : at + 1}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}
