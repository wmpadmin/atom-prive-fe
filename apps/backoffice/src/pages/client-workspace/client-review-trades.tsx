import {
  useFindReviewSecurities,
  type ReviewLines,
  type ReviewPlan,
  type ReviewSecurity,
  type ReviewTradeInput,
  type ReviewTradeLine,
} from "@atomprive/api-client/backoffice";
import { cn, Field, TextArea, TextInput } from "@atomprive/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { formatDate } from "../../lib/labels";
import { fullNumber, priceText } from "../../lib/money";
import {
  checkedLines, HEADINGS, numberOf, quantityText, reviewPlanQuery, sectionOf, totalOf, tradeName, UNITS, useSettled, writtenOut, type Section, type ShownIn,
} from "./client-review-lines";
import { Cell, Foot, Heading, LineActions, LineRows, Reading, Segments, SidePanel } from "./client-review-parts";

/**
 * The Sell, Buy and Structured products tabs of a client's Portfolio Review (25 Dec 2026, the client's design in tabs).
 * What each line comes to and every check on it is the server's. A sale picks from what the client holds; a purchase
 * from the Security master, by name, ISIN or ticker, or from the Structured product master, by name or ISIN.
 */

const NONE = "Not on file";

const SECTIONS: Record<Section, { title: string; tag: string; add: string; none: string }> = {
  sell: { title: "Sell", tag: "Sell", add: "Add sell", none: "No sells yet." },
  buy: { title: "Buy", tag: "Buy", add: "Add buy", none: "No buys yet." },
  structured: { title: "Structured products", tag: "Structured product", add: "Add structured product", none: "No structured products yet." },
};

export function TradesTab({ customerId, params, plan, lines, section, mayChange, onChange }: {
  customerId: string;
  params: ShownIn;
  plan: ReviewPlan;
  /** Every line of the review as typed: a sale on one tab pays for a purchase on another. */
  lines: ReviewLines;
  section: Section;
  mayChange: boolean;
  /** Every sell, buy and structured product line as it now stands, not saved yet. */
  onChange: (trades: ReviewTradeInput[]) => void;
}) {
  // Which line the panel is open on; the length of the whole list is a new one.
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
  const said = SECTIONS[section];
  const its = plan.trades.lines.map((line, at) => ({ line, at })).filter((one) => sectionOf(one.line) === section);
  return (
    <section data-report-card data-report-title={said.title} className="rounded-2xl border border-line bg-white p-5">
      {its.length === 0 ? <p className="py-6 text-center text-sm text-ink-muted">{said.none}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[66rem] text-sm">
            <thead>
              <tr className={HEADINGS}>
                <Heading>Security</Heading>
                <Heading>ISIN</Heading>
                <Heading right>Quantity</Heading>
                <Heading right>Price</Heading>
                <Heading right>Holding</Heading>
                <Heading right>Value, {plan.currency}</Heading>
                <Heading>Check</Heading>
              </tr>
            </thead>
            {its.map(({ line, at }) => (
              <LineRows key={at} name={tradeName(line)} status={line.status} rationale={line.rationale} findings={line.findings}
                cells={<Cells line={line} shownIn={plan.currency} />} onOpen={mayChange ? (from) => show(at, from) : undefined} />
            ))}
          </table>
        </div>
      )}
      <Foot add={said.add} onAdd={mayChange ? (from) => show(plan.trades.lines.length, from) : undefined} total={`${plan.currency} ${fullNumber(totalOf(its.map((one) => one.line)))}`} />
      {open != null && (
        <LinePanel customerId={customerId} params={params} plan={plan} lines={lines} section={section} at={open} onClose={close}
          onDone={(done) => { onChange(done); close(); }} />
      )}
    </section>
  );
}

const about = (line: ReviewTradeLine) => [line.kind, line.currency, line.detail, line.structured ? null : line.rating].filter(Boolean).join(" · ");
const placeOf = (line: { bank: string | null; account: string | null }) => [line.bank, line.account].filter(Boolean).join(" · ");
const priceOf = (line: ReviewTradeLine) => line.price == null ? null : line.percent ? `${priceText(line.price)}%` : priceText(line.price);

function Cells({ line, shownIn }: { line: ReviewTradeLine; shownIn: string }) {
  return (
    <>
      <th scope="row" className="pt-5 pr-4 pb-3 text-left align-top font-normal">
        {line.structured && <span className="mb-1 block text-2xs font-semibold tracking-wider text-ink-muted uppercase">{line.side === "BUY" ? "Buy" : "Sell"}</span>}
        <span className="block font-semibold">{tradeName(line)}</span>
        <span className="mt-0.5 block text-xs text-ink-muted">{about(line)}</span>
        {line.terms && <span className="mt-0.5 block text-xs text-ink-muted">{line.terms}</span>}
      </th>
      <Cell>{line.isin ?? "—"}</Cell>
      <Cell right under={UNITS[line.unit]?.[1]}>{line.quantity == null ? "—" : quantityText(line.quantity)}</Cell>
      <Cell right title={line.priceOn ? `Price of ${formatDate(line.priceOn)}` : undefined}
        under={line.price == null ? NONE : line.structured ? "Issuer bid" : line.percent ? "of face value" : line.currency}>
        {priceOf(line) ?? "—"}
      </Cell>
      <Cell right under={placeOf(line)}>{!line.isHeld ? "Not held" : line.held == null ? NONE : quantityText(line.held)}</Cell>
      <Cell right under={line.currency !== shownIn && line.traded != null && `${line.currency} ${fullNumber(line.traded)}`}>
        <span className="font-bold">{line.value == null ? "—" : fullNumber(line.value)}</span>
      </Cell>
    </>
  );
}

/** The security a line is of, as picked or as the line already has it. */
type Picked = Pick<ReviewSecurity, "isin" | "name" | "bank" | "account" | "kind" | "unit" | "currency" | "quantity">;

type Form = { side: "BUY" | "SELL"; security: Picked | null; by: "QUANTITY" | "AMOUNT"; much: string; rationale: string };

function formOf(line: ReviewTradeLine | undefined, section: Section): Form {
  if (!line) return { side: section === "sell" ? "SELL" : "BUY", security: null, by: "QUANTITY", much: "", rationale: "" };
  const byAmount = line.amount != null;
  return {
    side: line.side === "BUY" ? "BUY" : "SELL",
    security: { isin: line.isin, name: tradeName(line), bank: line.bank, account: line.account, kind: line.kind, unit: line.unit, currency: line.currency ?? "", quantity: line.held },
    by: byAmount ? "AMOUNT" : "QUANTITY",
    much: byAmount ? writtenOut(line.amount!) : line.quantity == null ? "" : quantityText(line.quantity),
    rationale: line.rationale,
  };
}

/** How a line of this security can be sized: a bond by face value and a structured product by quantity alone, a holding with no units by amount alone. */
function waysOf(form: Form): Form["by"][] {
  if (!form.security) return ["QUANTITY"];
  if (form.side === "SELL" && form.security.quantity == null) return ["AMOUNT"];
  if (form.security.kind === "Structured product") return ["QUANTITY"];
  return form.security.unit === "SHARES" || form.security.unit === "UNITS" ? ["QUANTITY", "AMOUNT"] : ["QUANTITY"];
}

function inputOf(form: Form, structured: boolean): ReviewTradeInput {
  const { security } = form;
  const much = numberOf(form.much);
  const byAmount = waysOf(form).includes(form.by) ? form.by === "AMOUNT" : waysOf(form)[0] === "AMOUNT";
  return {
    side: form.side, structured, isin: security?.isin ?? null, name: security?.name ?? null, bank: security?.bank ?? null, account: security?.account ?? null,
    quantity: byAmount ? null : much, amount: byAmount ? much : null, rationale: form.rationale,
  };
}

const whole = (line: ReviewTradeInput) => line.name != null && (line.quantity ?? line.amount ?? 0) > 0;

function LinePanel({ customerId, params, plan, lines, section, at, onClose, onDone }: {
  customerId: string;
  params: ShownIn;
  plan: ReviewPlan;
  lines: ReviewLines;
  section: Section;
  at: number;
  onClose: () => void;
  onDone: (trades: ReviewTradeInput[]) => void;
}) {
  const queryClient = useQueryClient();
  const line = plan.trades.lines[at] as ReviewTradeLine | undefined;
  const structured = section === "structured";
  const [form, setForm] = useState(() => formOf(line, section));
  const [touched, setTouched] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const set = (part: Partial<Form>) => {
    setForm((now) => ({ ...now, ...part }));
    setTouched(true);
    setWrong(null);
  };

  const others = lines.trades;
  const withThis = (input: ReviewTradeInput) => (line ? others.map((one, index) => (index === at ? input : one)) : [...others, input]);
  // Read again a moment after the typing stops, among the other lines: a sale pays for a purchase.
  const settled = inputOf(useSettled(form, 350), structured);
  const reading = useQuery({ ...reviewPlanQuery(customerId, params, { ...lines, trades: withThis(settled) }), enabled: whole(settled) });
  const now = inputOf(form, structured);
  const read = whole(now) ? reading.data?.trades.lines[at] : undefined;

  const send = async (trades: ReviewTradeInput[]) => {
    setSending(true);
    setWrong(null);
    try {
      onDone((await checkedLines(queryClient, customerId, params, { ...lines, trades })).trades);
    } catch (error) {
      setWrong(error instanceof Error ? error.message : "The line couldn't be checked. Try again.");
      setSending(false);
    }
  };

  const said = SECTIONS[section];
  const { security } = form;
  const [unit, units] = UNITS[security?.unit ?? "UNITS"] ?? UNITS.UNITS;
  const ways = waysOf(form);
  const byAmount = now.amount != null || (ways.includes(form.by) ? form.by : ways[0]) === "AMOUNT";
  // An ISIN typed whole has no currency until the server knows the security.
  const inIts = security?.currency ? ` (${security.currency})` : "";
  const muchLabel = byAmount ? `Amount${inIts}` : security?.unit === "FACE_VALUE" || security?.unit === "NOTIONAL" ? `${unit}${inIts}` : unit;
  const comesTo = byAmount && read?.quantity != null && read.price != null
    ? `≈ ${quantityText(read.quantity)} ${units} at ${read.percent ? priceOf(read) : `${read.currency} ${priceOf(read)}`}` : undefined;

  return (
    <SidePanel tag={said.tag} title={line ? tradeName(line) : said.add} under={line && [about(line), line.terms].filter(Boolean).join(" · ")}
      touched={touched} wrong={wrong} onClose={onClose}
      actions={<LineActions sending={sending} onDone={() => void send(withThis(now))} onRemove={line && (() => void send(others.filter((_, index) => index !== at)))} />}>
      {structured && (
        <Segments label="What this line does" options={[["BUY", "Buy"], ["SELL", "Sell"]] as const} value={form.side}
          onPick={(side) => set({ side, ...(side === "SELL" && security?.bank == null && security?.quantity == null ? { security: null } : {}) })} />
      )}
      <SecurityBox key={form.side} customerId={customerId} holdings={plan.trades.holdings} side={form.side} structured={structured} picked={security}
        onPick={(picked) => set({ security: picked })} />
      {security && (
        <div className="space-y-3">
          {ways.length > 1 && (
            <Segments label="Sized by" options={[["QUANTITY", unit], ["AMOUNT", "Amount"]] as const} value={byAmount ? "AMOUNT" : "QUANTITY"}
              onPick={(by) => set({ by, much: "" })} />
          )}
          <Field id="trade-much" label={muchLabel} hint={comesTo}>
            <TextInput id="trade-much" inputMode="decimal" autoComplete="off" className="tabular-nums" value={form.much}
              onChange={(event) => set({ much: event.target.value })}
              onBlur={() => {
                const much = numberOf(form.much);
                if (much != null) setForm((was) => ({ ...was, much: byAmount ? writtenOut(much) : quantityText(much) }));
              }} />
          </Field>
        </div>
      )}
      <Field id="trade-rationale" label="Rationale">
        <TextArea id="trade-rationale" rows={2} maxLength={1000} value={form.rationale} onChange={(event) => set({ rationale: event.target.value })} />
      </Field>
      {read && read.side === form.side && (
        <Reading value={read.value == null ? "—" : `${plan.currency} ${fullNumber(read.value)}`} status={read.status} findings={read.findings} facts={factsOf(read)} />
      )}
    </SidePanel>
  );
}

function factsOf(line: ReviewTradeLine): [string, string][] {
  const price = priceOf(line);
  return [
    ["Type", line.kind],
    [line.structured ? "Issuer bid" : "Price", price == null ? NONE : `${line.percent ? price : `${line.currency} ${price}`}${line.priceOn ? ` · ${formatDate(line.priceOn)}` : ""}`],
    ["Bank account", placeOf(line) || (line.isHeld ? NONE : "—")],
    ["Holding", !line.isHeld ? "Not held" : line.held == null ? NONE : `${quantityText(line.held)} ${UNITS[line.unit]?.[1] ?? ""}`],
    ...(line.structured ? [["Issuer rating", line.rating ?? NONE], ["Terms", line.terms ?? NONE]] as [string, string][] : line.kind === "Bond" ? [["Rating", line.rating ?? NONE]] as [string, string][] : []),
  ];
}

/** An ISIN typed whole: two letters for the country, nine letters or figures, one check figure. */
const ISIN = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

const SHOWN = 30;

/** Picks the security a line is of: from the client's holdings for a sale, and from the masters too for a purchase. */
function SecurityBox({ customerId, holdings, side, structured, picked, onPick }: {
  customerId: string;
  holdings: ReviewSecurity[];
  side: "BUY" | "SELL";
  structured: boolean;
  picked: Picked | null;
  onPick: (picked: Picked | null) => void;
}) {
  const [typing, setTyping] = useState(false);
  const holding = picked?.quantity != null && `Holds ${quantityText(picked.quantity)} ${UNITS[picked.unit]?.[1] ?? ""}`;
  return (
    <Field id="trade-security" label="Security" hint={picked && !typing ? [picked.isin, placeOf(picked), holding].filter(Boolean).join(" · ") || undefined : undefined}>
      <SecuritySearch id="trade-security" customerId={customerId} holdings={holdings} side={side} structured={structured} shown={picked?.name ?? ""}
        onTyping={setTyping} onPick={onPick} />
    </Field>
  );
}

/** The box a security is looked for in, with what is found under it. */
export function SecuritySearch({ id, label, customerId, holdings, side, structured, shown, inPlace, onTyping, onPick }: {
  id: string;
  /** Its name, where no label stands over it. */
  label?: string;
  customerId: string;
  holdings: ReviewSecurity[];
  side: "BUY" | "SELL";
  structured: boolean;
  /** What the box says while nothing is being typed. */
  shown: string;
  /** Pushes down what is under it instead of lying over it, for a box in a dialog that would cut the list off; it takes the cursor as it appears. */
  inPlace?: boolean;
  onTyping?: (typing: boolean) => void;
  onPick: (picked: ReviewSecurity) => void;
}) {
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  // What is being typed; nothing while the box shows what is picked.
  const [typed, setTypedText] = useState<string | null>(null);
  const setTyped = (text: string | null) => {
    setTypedText(text);
    onTyping?.(text != null);
  };
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(-1);
  const asked = useSettled((typed ?? "").trim(), 250);
  const searches = side === "BUY";
  const found = useFindReviewSecurities<ReviewSecurity[]>(customerId, { query: asked, structured }, { query: { enabled: searches && asked.length > 1 } });

  const words = (typed ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const held = holdings.filter((one) => one.structured === structured && (side === "SELL" || structured || one.isin != null)
    && words.every((word) => [one.name, one.isin, one.bank, one.account].some((said) => said?.toLowerCase().includes(word))));
  const listed = searches && words.length > 0 && asked.length > 1 ? (found.data ?? []).filter((one) => !held.some((other) => other.isin === one.isin)) : [];
  const isin = (typed ?? "").trim().toUpperCase();
  const written: ReviewSecurity[] = side === "BUY" && ISIN.test(isin) && held.length + listed.length === 0 && !found.isFetching
    ? [{ isin, name: isin, bank: null, account: null, kind: structured ? "Structured product" : "Security", unit: structured ? "NOTIONAL" : "UNITS", currency: "", structured, quantity: null, value: null }] : [];
  const offered: ReviewSecurity[] = [...(searches && !structured && words.length === 0 ? [] : held), ...listed, ...written].slice(0, SHOWN);
  const showing = open && (offered.length > 0 || words.length > 0);

  useEffect(() => {
    if (showing && on >= 0) list.current?.children[on]?.scrollIntoView({ block: "nearest" });
  }, [showing, on]);

  const take = (one: ReviewSecurity) => {
    onPick(one);
    setTyped(null);
    setOpen(false);
    setOn(-1);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setOn((was) => (event.key === "ArrowDown" ? Math.min(was + 1, offered.length - 1) : Math.max(was - 1, 0)));
    } else if (event.key === "Enter" && showing && offered[on]) {
      event.preventDefault();
      take(offered[on]);
    } else if (event.key === "Escape" && showing) {
      // Closes the list first; a second Escape closes the panel.
      event.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <TextInput id={id} aria-label={label} autoFocus={inPlace} role="combobox" aria-expanded={showing} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={showing && on >= 0 ? `${listId}-${on}` : undefined} autoComplete="off" className="select-control pr-9"
        placeholder={!searches ? "Pick a holding" : structured ? "Name or ISIN" : "Name, ISIN or ticker"}
        value={typed ?? shown}
        onChange={(event) => { setTyped(event.target.value); setOpen(true); setOn(-1); }}
        onFocus={(event) => { setOpen(true); event.target.select(); }}
        onClick={() => setOpen(true)}
        // Closed after a moment, so a press on a row lands before the list goes; what was typed and not picked is dropped.
        onBlur={() => window.setTimeout(() => { setOpen(false); setTyped(null); }, 150)}
        onKeyDown={onKeyDown} />
      {showing && (
        <ul ref={list} id={listId} role="listbox" aria-label="Securities"
          className={cn("mt-1 overflow-auto rounded-lg border border-line bg-white py-1",
            inPlace ? "max-h-56" : "absolute top-full right-0 left-0 z-30 max-h-72 shadow-lg")}>
          {offered.length === 0 && (
            <li role="presentation" className="px-3 py-2 text-sm text-ink-muted">
              {searches && (found.isFetching || asked.length < 2 || asked !== (typed ?? "").trim()) ? "Searching…" : side === "SELL" ? "Not among the client's holdings" : "Nothing found"}
            </li>
          )}
          {offered.map((one, index) => (
            <li key={index} id={`${listId}-${index}`} role="option" aria-selected={index === on}
              onMouseDown={(event) => { event.preventDefault(); take(one); }}
              className={cn("cursor-pointer px-3 py-2 text-sm", index === on ? "bg-primary-50 text-primary-700" : "hover:bg-slate-50")}>
              <span className="block font-medium">{one.name}</span>
              <span className="block text-xs text-ink-muted">
                {[one.isin !== one.name && one.isin, one.kind, one.currency, placeOf(one), one.quantity != null && `${quantityText(one.quantity)} held`].filter(Boolean).join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
