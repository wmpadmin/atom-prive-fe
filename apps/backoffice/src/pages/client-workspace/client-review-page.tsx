import { ApiError } from "@atomprive/api-client";
import {
  getGetClientReviewQueryKey,
  useGetClientReview,
  useSaveClientReview,
  type ClientReview,
  type IpsAllocationRow,
  type ReviewLines,
  type ReviewPlan,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, cn, Field, TextArea, TextInput } from "@atomprive/ui";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, SlidersHorizontal, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useLocation, useNavigationType, useParams, useSearchParams } from "react-router";
import { useStaffUser } from "../../auth/session";
import { LeaveWithoutSaving } from "../../components/leave-without-saving";
import { useCurrencyParam, useShownCurrency } from "../../components/shown-currency";
import { formatDate, formatDayTime } from "../../lib/labels";
import { fullNumber } from "../../lib/money";
import { ReportButton } from "../layout/report";
import { CashTab } from "./client-review-cash";
import { ChecksTab, RulesTab } from "./client-review-checks";
import { EmailTab, PreviousTab } from "./client-review-email";
import { emailFormOf, reviewPlanQuery, sectionOf, typedLines } from "./client-review-lines";
import { Suggestions } from "./client-review-suggestions";
import { TradesTab } from "./client-review-trades";
import { workspaceOf } from "./workspace-screens";

/**
 * A client's Portfolio Review (25 Dec 2026, the client's design in tabs): where the portfolio stands and the draft the
 * desk is writing on it. Every figure and band is the server's, read from the same place as the Overview's and IPS
 * Monitoring's; nothing here measures a band or a limit again.
 */
export function ClientReviewPage() {
  const { customerId = "" } = useParams();
  const picked = useCurrencyParam();
  const shown = useShownCurrency();
  // The server restates this screen itself, for a client read from their bank's files too.
  const params = picked ?? (shown.code === "USD" ? undefined : { currency: shown.code });
  const review = useGetClientReview<ClientReview, ApiError>(customerId, params);

  if (review.isError) return <Alert tone="danger">{review.error.message}</Alert>;
  if (!review.data) return <p className="py-16 text-center text-sm text-ink-muted">Reading the review…</p>;
  // Another client's page starts with their own draft, never with what was typed on this one's.
  return <Review key={customerId} data={review.data} params={params} />;
}

type Typed = { preparedBy: string; commentary: string };

const TABS = [["overview", "Overview"], ["cash", "Cash & deposits"], ["sell", "Sell"], ["buy", "Buy"], ["structured", "Structured products"], ["checks", "Checks"],
  ["rules", "Check rules"], ["email", "Email"], ["previous", "Previous reviews"]] as const;

/** How many lines stand on a tab; nothing for a tab that holds none. */
function countOn(tab: string, plan: ReviewPlan) {
  return tab === "cash" ? plan.cash.lines.length : plan.trades.lines.filter((one) => sectionOf(one) === tab).length;
}

function Review({ data, params }: { data: ClientReview; params: { currency: string } | undefined }) {
  const user = useStaffUser();
  const queryClient = useQueryClient();
  const kept: Typed = { preparedBy: data.draft?.preparedBy ?? user.fullName, commentary: data.draft?.commentary ?? "" };
  // Only what has been typed since the last save; the rest is the draft on file.
  const [typed, setTyped] = useState<Partial<Typed>>({});
  const form = { ...kept, ...typed };
  // The lines since the last save, cash and trades each on its own; what is missing here is as it is on file.
  const [lines, setLines] = useState<Partial<ReviewLines>>({});
  const onFile = typedLines(data.plan);
  const all: ReviewLines = { ...onFile, ...lines };
  const linesChanged = JSON.stringify(all) !== JSON.stringify(onFile);
  const unsaved = useQuery({ ...reviewPlanQuery(data.customerId, params, all), enabled: linesChanged, placeholderData: keepPreviousData });
  const plan = (linesChanged && unsaved.data) || data.plan;
  const changed = form.preparedBy !== kept.preparedBy || form.commentary !== kept.commentary || linesChanged;
  const [email, setEmail] = useState(() => emailFormOf(data.name));
  const [search, setSearch] = useSearchParams();
  const tab = TABS.find((one) => one[0] === search.get("tab"))?.[0] ?? "overview";
  const showTab = (to: string) => setSearch((now) => {
    const next = new URLSearchParams(now);
    if (to === "overview") next.delete("tab");
    else next.set("tab", to);
    return next;
  }, { replace: true });
  const save = useSaveClientReview<ApiError>({
    mutation: {
      onSuccess: (saved, sent) => {
        queryClient.setQueryData(getGetClientReviewQueryKey(data.customerId, params), saved);
        void queryClient.invalidateQueries({ queryKey: getGetClientReviewQueryKey(data.customerId) });
        // What was typed while the save was on its way is not on file yet, so it stays.
        setTyped((now) => Object.fromEntries(Object.entries(now).filter(([key, value]) => sent.data[key as keyof Typed] !== value)));
        setLines((now) => Object.fromEntries(Object.entries(now).filter(([key, value]) => sent.data[key as keyof ReviewLines] !== value)));
      },
    },
  });
  // Every click on Portfolio Review in the menu opens the suggestions, one on this very page too; the browser's own back and reload do not.
  const { key: visit, state: from } = useLocation();
  const arrived = useNavigationType();
  const [greeted, setGreeted] = useState<string | null>(null);
  const greets = data.mayChange && arrived !== "POP" && (from as { fromMenu?: boolean } | null)?.fromMenu === true && greeted !== visit;
  const client = [data.name, data.code, data.mandate].filter(Boolean).join(" · ");
  const saveDraft = (now: Partial<ReviewLines> = lines) => save.mutate({
    customerId: data.customerId, params,
    data: { preparedBy: form.preparedBy, commentary: form.commentary, version: data.draft?.version ?? 0, cash: now.cash ?? null, trades: now.trades ?? null },
  });

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">
            <Link to="/client-directory" className="hover:text-primary-700">Clients</Link> / {data.name} / Portfolio Review
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-[1.625rem] leading-tight font-bold">Portfolio Review</h1>
            <span className="rounded-md bg-slate-50 px-2.5 py-1 text-xs font-semibold text-ink-soft" title={data.draft ? `Saved by ${data.draft.savedBy}` : undefined}>
              Draft · {data.draft ? `saved ${formatDayTime(data.draft.savedAt)}` : "not saved yet"}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <HeaderLink to={workspaceOf(data.customerId)} icon={<Users className="size-4" aria-hidden="true" />}>Client overview</HeaderLink>
          <HeaderLink to="/approvals?queue=proposals" icon={<SlidersHorizontal className="size-4" aria-hidden="true" />}>Rebalancing proposals</HeaderLink>
          <ReportButton />
          {data.mayChange && (
            <Button variant="secondary" disabled={save.isPending || (data.draft != null && !changed)} onClick={() => saveDraft()}>
              <Check aria-hidden="true" />
              {save.isPending ? "Saving…" : "Save draft"}
            </Button>
          )}
        </div>
      </header>
      {save.isError && <Alert tone="danger">{save.error.message}</Alert>}
      <div role="tablist" aria-label="Portfolio Review" className="flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => showTab(key)}
            className={cn("-mb-px flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap",
              tab === key ? "border-primary-600 text-primary-700" : "border-transparent text-ink-soft hover:text-ink")}>
            {label}
            {countOn(key, plan) > 0 && (
              <span className={cn("rounded-md px-1.5 py-0.5 text-xs tabular-nums", tab === key ? "bg-primary-50" : "bg-slate-100")}>{countOn(key, plan)}</span>
            )}
          </button>
        ))}
      </div>
      {tab === "cash" && (
        <CashTab customerId={data.customerId} params={params} plan={plan} lines={all} mayChange={data.mayChange} onChange={(cash) => setLines((now) => ({ ...now, cash }))} />
      )}
      {(tab === "sell" || tab === "buy" || tab === "structured") && (
        <TradesTab key={tab} customerId={data.customerId} params={params} plan={plan} lines={all} section={tab} mayChange={data.mayChange}
          onChange={(trades) => setLines((now) => ({ ...now, trades }))} />
      )}
      {tab === "checks" && <ChecksTab plan={plan} />}
      {tab === "rules" && <RulesTab />}
      {tab === "email" && <EmailTab data={data} plan={plan} commentary={form.commentary} preparedBy={form.preparedBy} form={email} onChange={setEmail} />}
      {tab === "previous" && <PreviousTab />}
      {tab === "overview" && <>
      <Figures data={data} />
      <Allocation rows={data.allocation} />
      <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1fr)_18.75rem]">
        <Card title="Review details">
          {/* What the boxes hold, as text: a report reads a card's text, and a box has none. */}
          <dl className="sr-only" aria-hidden="true">
            {[["Client", client], ["Review date", formatDate(data.reviewOn)], ["Prepared by", form.preparedBy], ["Review commentary", form.commentary]].map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value || "—"}</dd></div>
            ))}
          </dl>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <Field id="review-client" label="Client">
              <TextInput id="review-client" readOnly className="bg-slate-50" value={client} />
            </Field>
            <Field id="review-date" label="Review date">
              <TextInput id="review-date" readOnly className="bg-slate-50" value={formatDate(data.reviewOn)} />
            </Field>
            <Field id="review-prepared-by" label="Prepared by">
              <TextInput id="review-prepared-by" maxLength={120} readOnly={!data.mayChange} className={cn(!data.mayChange && "bg-slate-50")}
                value={form.preparedBy} onChange={(event) => setTyped({ ...typed, preparedBy: event.target.value })} />
            </Field>
          </div>
          <Field id="review-commentary" label="Review commentary · opens the email" className="mt-4">
            <TextArea id="review-commentary" rows={4} maxLength={4000} readOnly={!data.mayChange} className={cn(!data.mayChange && "bg-slate-50")}
              value={form.commentary} onChange={(event) => setTyped({ ...typed, commentary: event.target.value })} />
          </Field>
        </Card>
        <Card title="House view">
          {/* No source holds the firm's house view yet, so neither side is filled in. */}
          <dl className="space-y-4">
            {["Add", "Reduce"].map((side) => (
              <div key={side}>
                <dt className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{side}</dt>
                <dd className="mt-1 text-sm text-ink-muted">Not on file</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
      </>}
      <LeaveWithoutSaving when={data.mayChange && changed} what="This review" saving={save.isPending} onSave={() => saveDraft()} onDiscard={() => { setTyped({}); setLines({}); }} />
      {greets && (
        <Suggestions key={visit} data={data} params={params} lines={all} onClose={() => setGreeted(visit)}
          onTake={(trades, side, saved) => {
            const now = { ...lines, trades };
            setLines(now);
            setGreeted(visit);
            showTab(side === "SELL" ? "sell" : "buy");
            if (saved) saveDraft(now);
          }} />
      )}
    </div>
  );
}

/** A way to another screen, drawn as the Report button beside it is. */
function HeaderLink({ to, icon, children }: { to: string; icon: ReactNode; children: ReactNode }) {
  return (
    <Link to={to} className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-4 text-sm font-semibold text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600">
      {icon}
      {children}
    </Link>
  );
}

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section data-report-card className="rounded-2xl border border-line bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

const BUFFER: Record<string, [string, string]> = {
  COMPLIANT: ["Within policy", "bg-emerald-50 text-emerald-700"],
  NEAR_LIMIT: ["Near limit", "bg-amber-50 text-amber-700"],
  WARNING: ["IPS warning", "bg-amber-100 text-amber-800"],
  DEVIATION: ["IPS deviation", "bg-red-50 text-red-700"],
};

function Figures({ data }: { data: ClientReview }) {
  const buffer = data.liquidityBuffer;
  const said = buffer && BUFFER[buffer.status];
  const money = (amount: number | null) => (amount == null ? (data.bankFile ? "Not in bank file" : "—") : fullNumber(amount));
  return (
    <section data-report-card data-report-title="Key figures" className="rounded-2xl border border-line bg-white p-5">
      <div data-figure-strip className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4 xl:divide-x xl:divide-line">
        <Figure label={`Net worth, ${data.currency}`}>{money(data.netWorth)}</Figure>
        <Figure label={`Investable, ${data.currency}`}>{money(data.investable)}</Figure>
        <Figure label={`Cash available, ${data.currency}`}>{money(data.cashAvailable)}</Figure>
        <Figure label="Liquidity buffer" beside={said && (
          <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap", said[1])}>
            {said[0]} · floor {buffer.limit.replace("≥", "").trim()}
          </span>
        )}>
          {buffer?.current == null ? (buffer ? "Not measured" : "Not set") : `${buffer.current.toFixed(2)}%`}
        </Figure>
      </div>
    </section>
  );
}

function Figure({ label, beside, children }: { label: string; beside?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0 xl:not-first:pl-5">
      <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</p>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <p className="text-xl font-bold break-words tabular-nums">{children}</p>
        {beside}
      </div>
    </div>
  );
}

const pct = (value: number | null) => (value == null ? "—" : `${value.toFixed(2)}%`);

/** Each asset class on one shared scale: the range the model allows, its target, and where it stands today. */
function Allocation({ rows }: { rows: IpsAllocationRow[] }) {
  const most = Math.max(0, ...rows.flatMap((one) => [one.max ?? 0, one.target ?? 0, one.actual ?? 0]));
  // The scale ends at the next ten above the furthest mark, and never past the whole.
  const end = Math.min(100, Math.max(10, Math.ceil(most / 10) * 10));
  const at = (value: number) => `${Math.min(100, Math.max(0, (value / end) * 100))}%`;
  return (
    <Card title="Allocation today" aside={rows.length > 0 && (
      <div className="flex flex-wrap gap-4 text-xs text-ink-soft" aria-hidden="true">
        <span className="flex items-center gap-1.5"><span className="h-2 w-5 rounded-sm bg-primary-100" />Allowed range</span>
        <span className="flex items-center gap-1.5"><span className="h-3.5 w-0.5 bg-ink" />Target</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-primary-600" />Today</span>
      </div>
    )}>
      {rows.length === 0 ? <p className="text-sm text-ink-muted">Nothing is held yet.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[42rem] text-sm">
            <thead>
              <tr className="border-b border-line text-2xs font-semibold tracking-wider text-ink-muted uppercase">
                <th scope="col" className="py-2 pr-4 text-left font-semibold">Asset class</th>
                <th scope="col" className="w-1/2 py-2">
                  <span className="sr-only">Allowed range</span>
                  {/* Marks on the scale, not a heading: kept out of the text a report reads. */}
                  <span className="flex justify-between font-normal tracking-normal" aria-hidden="true">
                    {[0, end / 2, end].map((one) => <span key={one} data-mark={`${one}%`} className="before:content-[attr(data-mark)]" />)}
                  </span>
                </th>
                <th scope="col" className="py-2 pl-4 text-right font-semibold">Today</th>
                <th scope="col" className="py-2 pl-4 text-right font-semibold">Target</th>
                <th scope="col" className="py-2 pl-4 text-right font-semibold">Deviation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((one) => (
                <tr key={one.key}>
                  <th scope="row" className="py-3.5 pr-4 text-left font-semibold">{one.name}</th>
                  <td className="py-3.5">
                    <span className="sr-only">{one.min == null || one.max == null ? "Not set by the model" : `${pct(one.min)} – ${pct(one.max)}`}</span>
                    <span className="relative block h-5" aria-hidden="true" title={one.min == null || one.max == null ? "Not set by the model" : `Allowed ${pct(one.min)} – ${pct(one.max)}`}>
                      <span className="absolute top-[9px] right-0 left-0 h-0.5 rounded-full bg-slate-200" />
                      {one.min != null && one.max != null && (
                        <span className="absolute top-[5px] h-2.5 min-w-0.5 rounded-sm bg-primary-100" style={{ left: at(one.min), width: `calc(${at(one.max)} - ${at(one.min)})` }} />
                      )}
                      {one.target != null && <span className="absolute top-0 h-5 w-0.5 -translate-x-1/2 bg-ink" style={{ left: at(one.target) }} />}
                      {one.actual != null && one.actual >= 0 && (
                        <span className={cn("absolute top-1 size-3 -translate-x-1/2 rounded-full ring-2 ring-white", one.status === "DEVIATION" ? "bg-red-600" : "bg-primary-600")} style={{ left: at(one.actual) }} />
                      )}
                    </span>
                  </td>
                  <td className="py-3.5 pl-4 text-right font-semibold tabular-nums">{pct(one.actual)}</td>
                  <td className="py-3.5 pl-4 text-right tabular-nums">{pct(one.target)}</td>
                  <td className={cn("py-3.5 pl-4 text-right whitespace-nowrap tabular-nums", one.status === "DEVIATION" && "font-semibold text-red-700")}>
                    {one.deviationPoints == null ? "—" : `${one.deviationPoints > 0 ? "+" : one.deviationPoints < 0 ? "−" : ""}${Math.abs(one.deviationPoints).toFixed(2)} pp`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
