import type { ClientReview, ReviewCashLine, ReviewPlan, ReviewTradeLine } from "@atomprive/api-client/backoffice";
import { Button, Field, TextArea, TextInput } from "@atomprive/ui";
import { Check, Copy, Mail } from "lucide-react";
import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { formatDate } from "../../lib/labels";
import { fullNumber } from "../../lib/money";
import { cashName, months, quantityText, sectionOf, tradeName, UNITS, worstFirst, type EmailForm, type Section } from "./client-review-lines";
import { Segments, SidePanel } from "./client-review-parts";

/**
 * The Email tab of a client's Portfolio Review (25 Dec 2026, the client's design in tabs). It writes the email from the
 * review's own lines, to be copied; the platform sends nothing from here.
 */

const GROUPS: [Section | "cash", string][] = [["cash", "Cash & deposits"], ["sell", "Sell"], ["buy", "Buy"], ["structured", "Structured products"]];

type Line = { group: Section | "cash"; blocked: boolean; text: string; rationale: string; checks: string[] };

function linesOf(plan: ReviewPlan): Line[] {
  const checks = (line: ReviewCashLine | ReviewTradeLine) => worstFirst(line.findings).map((one) => (one.status === "NOT_CHECKED" ? `Not checked: ${one.text}` : one.text));
  return [
    ...plan.cash.lines.map((one): Line => ({ group: "cash", blocked: one.status === "BLOCKED", text: cashText(one), rationale: one.rationale, checks: checks(one) })),
    ...plan.trades.lines.map((one): Line => ({ group: sectionOf(one), blocked: one.status === "BLOCKED", text: tradeText(one, plan.currency), rationale: one.rationale, checks: checks(one) })),
  ];
}

function cashText(line: ReviewCashLine) {
  const amount = line.amount == null ? "" : `${line.currency} ${fullNumber(line.amount)}`;
  return line.kind === "PLACE_DEPOSIT" ? `Place ${amount} on deposit at ${line.bank} for ${months(line.tenorMonths ?? 0)}${line.matures ? `, maturing ${formatDate(line.matures)}` : ""}`
    : line.kind === "CONVERT_FX" ? `Convert ${amount} to ${line.toCurrency}${line.received == null ? "" : `, about ${line.toCurrency} ${fullNumber(line.received)}`}`
      : `Break the deposit ${cashName(line)}${line.bank ? ` at ${line.bank}` : ""}${amount && `, ${amount}`}`;
}

function tradeText(line: ReviewTradeLine, shownIn: string) {
  const size = line.quantity == null ? "" : line.unit === "FACE_VALUE" || line.unit === "NOTIONAL"
    ? `${line.currency ?? ""} ${quantityText(line.quantity)} ${UNITS[line.unit][1]} of ` : `${quantityText(line.quantity)} ${UNITS[line.unit]?.[1] ?? "units"} of `;
  return `${line.side === "BUY" ? "Buy" : "Sell"} ${size}${tradeName(line)}${line.isin && line.isin !== line.name ? ` (${line.isin})` : ""}${line.value == null ? "" : `, about ${shownIn} ${fullNumber(line.value)}`}`;
}

function written(data: ClientReview, plan: ReviewPlan, form: EmailForm, commentary: string, preparedBy: string) {
  const internal = form.audience === "INTERNAL";
  const lines = linesOf(plan).filter((one) => !(form.withoutBlocked && one.blocked));
  const groups = GROUPS.map(([key, title]) => [title, lines.filter((one) => one.group === key)] as const).filter(([, its]) => its.length > 0);
  return [
    `Dear ${form.greeting.trim() || data.name},`,
    commentary.trim(),
    ...groups.map(([title, its]) => [title, ...its.flatMap((one) => [
      `- ${one.text}`,
      ...(one.rationale ? [`  ${one.rationale}`] : []),
      ...(internal ? [...(one.blocked ? ["  Blocked"] : []), ...one.checks.map((said) => `  ${said}`)] : []),
    ])].join("\n")),
    `Regards,\n${preparedBy.trim()}`,
  ].filter(Boolean).join("\n\n");
}

export function EmailTab({ data, plan, commentary, preparedBy, form, onChange }: {
  data: ClientReview;
  plan: ReviewPlan;
  commentary: string;
  preparedBy: string;
  form: EmailForm;
  onChange: Dispatch<SetStateAction<EmailForm>>;
}) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  const lines = linesOf(plan);
  const blocked = lines.filter((one) => one.blocked).length;
  const ready = lines.length - (form.withoutBlocked ? blocked : 0);
  const set = (part: Partial<EmailForm>) => onChange((now) => ({ ...now, ...part }));
  return (
    <section className="rounded-2xl border border-line bg-white p-5">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <Segments label="Who the email is for" options={[["CLIENT", "To client"], ["INTERNAL", "Internal (RM / IC)"]] as const} value={form.audience} onPick={(audience) => set({ audience })} />
        <label className="flex items-center gap-2.5 text-sm font-medium">
          <input type="checkbox" className="size-4 rounded border-line text-primary-600" checked={form.withoutBlocked} onChange={(event) => set({ withoutBlocked: event.target.checked })} />
          Leave blocked lines out of the email
        </label>
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        <Field id="email-to" label="To">
          <TextInput id="email-to" type="email" autoComplete="off" placeholder="Client or RM email" value={form.to} onChange={(event) => set({ to: event.target.value })} />
        </Field>
        <Field id="email-cc" label="CC">
          <TextInput id="email-cc" autoComplete="off" placeholder="Investment desk" value={form.cc} onChange={(event) => set({ cc: event.target.value })} />
        </Field>
        <Field id="email-greeting" label="Greeting">
          <TextInput id="email-greeting" autoComplete="off" maxLength={200} value={form.greeting} onChange={(event) => set({ greeting: event.target.value })} />
        </Field>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
        <p className="text-sm">
          {ready} {ready === 1 ? "recommendation" : "recommendations"} ready
          {form.withoutBlocked && blocked > 0 && ` · ${blocked} blocked ${blocked === 1 ? "line" : "lines"} left out`}
        </p>
        <Button disabled={ready === 0} onClick={(event) => { opener.current = event.currentTarget; setOpen(true); }}>
          <Mail aria-hidden="true" />
          Generate email
        </Button>
      </div>
      {open && (
        <WrittenPanel form={form} subject={`Portfolio Review · ${data.name} · ${formatDate(data.reviewOn)}`} body={written(data, plan, form, commentary, preparedBy)}
          onClose={() => { setOpen(false); opener.current?.focus(); }} />
      )}
    </section>
  );
}

function WrittenPanel({ form, subject, body, onClose }: { form: EmailForm; subject: string; body: string; onClose: () => void }) {
  const [text, setText] = useState(body);
  const [copied, setCopied] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const copy = () => void navigator.clipboard.writeText(`${subject}\n\n${text}`)
    .then(() => { setCopied(true); setWrong(null); }, () => setWrong("The email couldn't be copied. Select the text and copy it."));
  return (
    <SidePanel tag={form.audience === "INTERNAL" ? "Internal email" : "Client email"} title={subject}
      under={[form.to.trim() && `To ${form.to.trim()}`, form.cc.trim() && `CC ${form.cc.trim()}`].filter(Boolean).join(" · ")} touched={text !== body} wrong={wrong} onClose={onClose}
      actions={(
        <>
          <Button variant="secondary" onClick={onClose}>Close</Button>
          <Button onClick={copy}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{copied ? "Copied" : "Copy email"}</Button>
        </>
      )}>
      <Field id="email-text" label="Email">
        <TextArea id="email-text" rows={24} value={text} onChange={(event) => { setText(event.target.value); setCopied(false); }} />
      </Field>
    </SidePanel>
  );
}

/** The client's earlier reviews. A review is only ever a draft today, so there is none to list yet. */
export function PreviousTab() {
  return (
    <section className="rounded-2xl border border-line bg-white p-5">
      <p className="py-6 text-center text-sm text-ink-muted">No previous reviews yet.</p>
    </section>
  );
}
