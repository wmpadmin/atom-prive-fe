import type { ReviewCashInput, ReviewCashLine, ReviewCashPlan, ReviewLines, ReviewPlan } from "@atomprive/api-client/backoffice";
import { Field, SelectInput, TextArea, TextInput } from "@atomprive/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { formatDate } from "../../lib/labels";
import { fullNumber } from "../../lib/money";
import { cashName, checkedLines, HEADINGS, months, numberOf, reviewPlanQuery, totalOf, useSettled, writtenOut, type ShownIn } from "./client-review-lines";
import { Cell, Foot, Heading, LineActions, LineRows, Reading, Segments, SidePanel } from "./client-review-parts";

/**
 * The Cash & deposits tab of a client's Portfolio Review (25 Dec 2026, the client's design in tabs): deposits placed and
 * broken, and currency converted. What each line comes to and every check on it is the server's; a figure no source
 * holds (a deposit's rate, a bank's rating and limit) says so.
 */

const KINDS = [["PLACE_DEPOSIT", "Place deposit"], ["BREAK_DEPOSIT", "Break deposit"], ["CONVERT_FX", "Convert FX"]] as const;
const TENORS = [1, 2, 3, 6, 9, 12, 18, 24];
const NONE = "Not on file";

const rateText = (rate: number) => rate >= 0.1 ? fixed(rate, 4) : rate.toLocaleString("en-US", { maximumSignificantDigits: 5 });
const fixed = (value: number, places: number) => value.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places });

function notesOf(line: ReviewCashLine) {
  if (line.kind === "PLACE_DEPOSIT") return `Counts towards the liquidity buffer: ${line.inBuffer ? "yes, up to 12 months" : "no, over 12 months"}`;
  return line.kind === "CONVERT_FX" ? "Bank spread: not on file" : null;
}

export function CashTab({ customerId, params, plan, lines, mayChange, onChange }: {
  customerId: string;
  params: ShownIn;
  plan: ReviewPlan;
  /** Every line of the review as typed: what the others bring in or spend is read with these. */
  lines: ReviewLines;
  mayChange: boolean;
  /** The cash lines as they now stand, not saved yet. */
  onChange: (cash: ReviewCashInput[]) => void;
}) {
  // Which line the panel is open on; the length of the list is a new one.
  const [open, setOpen] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const show = (at: number, from: HTMLElement) => {
    opener.current = from;
    setOpen(at);
  };
  const close = () => {
    setOpen(null);
    opener.current?.focus();
  };
  const cash = plan.cash;
  return (
    <section data-report-card data-report-title="Cash & deposits" className="rounded-2xl border border-line bg-white p-5">
      {cash.lines.length === 0 ? <p className="py-6 text-center text-sm text-ink-muted">No cash or deposit lines yet.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[62rem] text-sm">
            <thead>
              <tr className={HEADINGS}>
                <Heading>Instruction</Heading>
                <Heading>Bank</Heading>
                <Heading right>Rate</Heading>
                <Heading>Term</Heading>
                <Heading right>Result</Heading>
                <Heading right>Value, {plan.currency}</Heading>
                <Heading>Check</Heading>
              </tr>
            </thead>
            {cash.lines.map((line, at) => (
              <LineRows key={at} name={cashName(line)} status={line.status} rationale={line.rationale} findings={line.findings} notes={notesOf(line)}
                cells={<Cells line={line} shownIn={plan.currency} />} onOpen={mayChange ? (from) => show(at, from) : undefined} />
            ))}
          </table>
        </div>
      )}
      <Foot add="Add cash or deposit" onAdd={mayChange ? (from) => show(cash.lines.length, from) : undefined} total={`${plan.currency} ${fullNumber(totalOf(cash.lines))}`} />
      {open != null && (
        <LinePanel customerId={customerId} params={params} plan={cash} shownIn={plan.currency} lines={lines} at={open} onClose={close}
          onDone={(done) => { onChange(done); close(); }} />
      )}
    </section>
  );
}

function Cells({ line, shownIn }: { line: ReviewCashLine; shownIn: string }) {
  const place = line.kind === "PLACE_DEPOSIT";
  const convert = line.kind === "CONVERT_FX";
  return (
    <>
      <th scope="row" className="pt-5 pr-4 pb-3 text-left align-top font-normal">
        <span className="block font-semibold">{cashName(line)}</span>
        <span className="mt-0.5 block text-xs text-ink-muted">{KINDS.find((one) => one[0] === line.kind)?.[1]}</span>
      </th>
      <Cell under={place ? "Rating not on file" : undefined}>{line.bank ?? "—"}</Cell>
      {convert ? (
        <Cell right under={`${line.toCurrency} for 1 ${line.currency}`} title={line.rateOn ? `FX rates of ${formatDate(line.rateOn)}` : undefined}>
          {line.rate == null ? "—" : rateText(line.rate)}
        </Cell>
      ) : <Cell right under={NONE}>—</Cell>}
      {place ? <Cell under={line.matures && `Matures ${formatDate(line.matures)}`}>{months(line.tenorMonths ?? 0)}</Cell>
        : convert ? <Cell under="Indicative">Spot FX</Cell> : <Cell under="Maturity not on file">—</Cell>}
      {convert ? <Cell right under={`${line.toCurrency} received`}>{line.received == null ? "—" : `≈ ${fullNumber(line.received)}`}</Cell>
        : place ? <Cell right under="Interest not on file">—</Cell>
          : <Cell right under={`${line.currency} released`}>{line.amount == null ? "—" : fullNumber(line.amount)}</Cell>}
      <Cell right under={line.currency !== shownIn && line.amount != null && `${line.currency} ${fullNumber(line.amount)}`}>
        <span className="font-bold">{line.value == null ? "—" : fullNumber(line.value)}</span>
      </Cell>
    </>
  );
}

/** What the panel holds while it is being typed: every box as text, whichever kind is picked. */
type Form = { kind: string; currency: string; toCurrency: string; amount: string; tenor: string; bank: string; deposit: string; rationale: string };

const depositKey = (of: { name: string | null; bank: string | null; currency: string }) => JSON.stringify([of.name, of.bank, of.currency]);

function formOf(line: ReviewCashLine | undefined, plan: ReviewCashPlan, shownIn: string): Form {
  const usual = plan.held.find((one) => one.currency === shownIn)?.currency ?? plan.held[0]?.currency ?? shownIn;
  if (!line) return { kind: "PLACE_DEPOSIT", currency: usual, toCurrency: "", amount: "", tenor: "", bank: "", deposit: "", rationale: "" };
  const broken = line.kind === "BREAK_DEPOSIT";
  return {
    kind: line.kind, currency: broken ? usual : line.currency, toCurrency: line.toCurrency ?? "",
    amount: broken || line.amount == null ? "" : fullNumber(line.amount), tenor: line.tenorMonths == null ? "" : String(line.tenorMonths),
    bank: broken ? "" : line.bank ?? "", rationale: line.rationale,
    deposit: broken ? depositKey({ name: line.depositName, bank: line.bank, currency: line.currency }) : "",
  };
}

function inputOf(form: Form): ReviewCashInput {
  const line = { kind: form.kind, currency: null, toCurrency: null, amount: null, tenorMonths: null, bank: null, depositName: null, rationale: form.rationale };
  if (form.kind === "BREAK_DEPOSIT") {
    const [name, bank, currency] = form.deposit ? (JSON.parse(form.deposit) as [string, string | null, string]) : [null, null, null];
    return { ...line, depositName: name, bank, currency };
  }
  const typed = { ...line, currency: form.currency || null, amount: numberOf(form.amount) };
  return form.kind === "CONVERT_FX" ? { ...typed, toCurrency: form.toCurrency || null }
    : { ...typed, tenorMonths: form.tenor ? Number(form.tenor) : null, bank: form.bank || null };
}

/** Whether every box its kind needs is filled, so there is something for the server to read. */
function whole(line: ReviewCashInput) {
  if (line.kind === "BREAK_DEPOSIT") return line.depositName != null;
  return line.currency != null && (line.amount ?? 0) > 0
    && (line.kind === "CONVERT_FX" ? line.toCurrency != null && line.toCurrency !== line.currency : line.tenorMonths != null && line.bank != null);
}

function LinePanel({ customerId, params, plan, shownIn, lines, at, onClose, onDone }: {
  customerId: string;
  params: ShownIn;
  plan: ReviewCashPlan;
  shownIn: string;
  lines: ReviewLines;
  at: number;
  onClose: () => void;
  onDone: (cash: ReviewCashInput[]) => void;
}) {
  const queryClient = useQueryClient();
  const line = plan.lines[at];
  const [form, setForm] = useState(() => formOf(line, plan, shownIn));
  const [touched, setTouched] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const set = (part: Partial<Form>) => {
    setForm((now) => ({ ...now, ...part }));
    setTouched(true);
    setWrong(null);
  };

  const others = lines.cash;
  const withThis = (input: ReviewCashInput) => (line ? others.map((one, index) => (index === at ? input : one)) : [...others, input]);
  // Read again a moment after the typing stops, among the other lines: cash one line brings in can cover the next.
  const settled = inputOf(useSettled(form, 350));
  const reading = useQuery({ ...reviewPlanQuery(customerId, params, { ...lines, cash: withThis(settled) }), enabled: whole(settled) });
  const read = whole(inputOf(form)) ? reading.data?.cash.lines[at] : undefined;

  const send = async (cash: ReviewCashInput[]) => {
    setSending(true);
    setWrong(null);
    try {
      onDone((await checkedLines(queryClient, customerId, params, { ...lines, cash })).cash);
    } catch (error) {
      setWrong(error instanceof Error ? error.message : "The line couldn't be checked. Try again.");
      setSending(false);
    }
  };

  const kind = KINDS.find((one) => one[0] === form.kind)?.[1];
  const tenors = [...new Set([...TENORS, ...(form.tenor ? [Number(form.tenor)] : [])])].sort((first, second) => first - second);
  const deposits = plan.deposits.map((one) => ({ key: depositKey(one), label: [one.name, one.bank, `${one.currency} ${fullNumber(one.amount)}`].filter(Boolean).join(" · ") }));
  const picked = form.deposit && !deposits.some((one) => one.key === form.deposit)
    ? [{ key: form.deposit, label: `${(JSON.parse(form.deposit) as string[])[0]} · no longer held` }] : [];

  return (
    <SidePanel tag={kind} title={line ? cashName(line) : "Add cash or deposit"} touched={touched} wrong={wrong} onClose={onClose}
      actions={<LineActions sending={sending} onDone={() => void send(withThis(inputOf(form)))}
        onRemove={line && (() => void send(others.filter((_, index) => index !== at)))} />}>
      <Segments label="What this line does" options={KINDS} value={form.kind as (typeof KINDS)[number][0]} onPick={(picked) => set({ kind: picked })} />
      {form.kind === "BREAK_DEPOSIT" ? (
        <Field id="cash-deposit" label="Deposit">
          <SelectInput id="cash-deposit" value={form.deposit} onChange={(event) => set({ deposit: event.target.value })}>
            <option value="" disabled>{deposits.length === 0 ? "No deposit held" : "Pick a deposit"}</option>
            {[...picked, ...deposits].map((one) => <option key={one.key} value={one.key}>{one.label}</option>)}
          </SelectInput>
        </Field>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {form.kind === "CONVERT_FX" ? (
            <>
              <Field id="cash-from" label="From">
                <SelectInput id="cash-from" value={form.currency} onChange={(event) => set({ currency: event.target.value })}>
                  {currenciesHeld(plan, form.currency).map((one) => <option key={one} value={one}>{one}</option>)}
                </SelectInput>
              </Field>
              <Field id="cash-to" label="To">
                <SelectInput id="cash-to" value={form.toCurrency} onChange={(event) => set({ toCurrency: event.target.value })}>
                  <option value="" disabled>Pick a currency</option>
                  {plan.currencies.filter((one) => one !== form.currency).map((one) => <option key={one} value={one}>{one}</option>)}
                </SelectInput>
              </Field>
            </>
          ) : (
            <>
              <Field id="cash-currency" label="Currency">
                <SelectInput id="cash-currency" value={form.currency} onChange={(event) => set({ currency: event.target.value })}>
                  {plan.currencies.map((one) => <option key={one} value={one}>{one}</option>)}
                </SelectInput>
              </Field>
              <Field id="cash-tenor" label="Tenor">
                <SelectInput id="cash-tenor" value={form.tenor} onChange={(event) => set({ tenor: event.target.value })}>
                  <option value="" disabled>Pick a tenor</option>
                  {tenors.map((one) => <option key={one} value={one}>{months(one)}</option>)}
                </SelectInput>
              </Field>
              <Field id="cash-bank" label="Bank">
                <SelectInput id="cash-bank" value={form.bank} onChange={(event) => set({ bank: event.target.value })}>
                  <option value="" disabled>Pick a bank</option>
                  {[...new Set([...plan.banks, ...(form.bank ? [form.bank] : [])])].map((one) => <option key={one} value={one}>{one}</option>)}
                </SelectInput>
              </Field>
            </>
          )}
          <Field id="cash-amount" label={`Amount (${form.currency})`}>
            <TextInput id="cash-amount" inputMode="decimal" autoComplete="off" className="tabular-nums" value={form.amount}
              onChange={(event) => set({ amount: event.target.value })}
              onBlur={() => {
                const amount = numberOf(form.amount);
                if (amount != null) setForm((now) => ({ ...now, amount: writtenOut(amount) }));
              }} />
          </Field>
        </div>
      )}
      <Field id="cash-rationale" label="Rationale">
        <TextArea id="cash-rationale" rows={2} maxLength={1000} value={form.rationale} onChange={(event) => set({ rationale: event.target.value })} />
      </Field>
      {read && read.kind === form.kind && (
        <Reading value={read.value == null ? "—" : `${shownIn} ${fullNumber(read.value)}`} status={read.status} findings={read.findings} facts={factsOf(read, shownIn)} />
      )}
    </SidePanel>
  );
}

function currenciesHeld(plan: ReviewCashPlan, picked: string) {
  return [...new Set([...plan.held.filter((one) => one.amount > 0).map((one) => one.currency), ...(picked ? [picked] : [])])].sort();
}

/** What the line comes to, under its form. */
function factsOf(line: ReviewCashLine, shownIn: string): [string, string][] {
  const money = (amount: number | null) => (amount == null ? NONE : `${shownIn} ${fullNumber(amount)}`);
  return line.kind === "PLACE_DEPOSIT" ? [
    ["Rate", NONE], ["Matures", line.matures ? formatDate(line.matures) : "—"], ["Interest", NONE], ["Bank rating", NONE],
    [`${line.bank} total`, money(line.bankTotal)], ["Bank limit", NONE], ["In liquidity buffer", line.inBuffer ? "Yes, up to 12 months" : "No, over 12 months"],
  ] : line.kind === "CONVERT_FX" ? [
    ["Rate", line.rate == null ? NONE : `1 ${line.currency} = ${rateText(line.rate)} ${line.toCurrency}`],
    ["You receive", line.received == null ? "—" : `≈ ${line.toCurrency} ${fullNumber(line.received)}`], ["Bank spread", NONE], ["Type", "Spot FX, indicative"],
  ] : [["Bank", line.bank ?? NONE], ["Rate", NONE], ["Matures", NONE], ["Early-break penalty", NONE]];
}
