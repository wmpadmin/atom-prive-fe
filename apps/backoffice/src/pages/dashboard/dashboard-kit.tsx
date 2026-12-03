import { cn } from "@atomprive/ui";
import {
  ChevronRight,
  FileText,
  SendHorizontal,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as KeyPress, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { Chart, ink } from "../book/overview-charts";
import { CardMenu, useViewLayout } from "../layout/custom-view";

/** The ⋮ every card of a screen has, kept with the grid that gives it; still offered from here to the dashboards. */
export { CardMenu };
import { useCardLabel } from "../layout/card-settings";
import { KindChart, useCardChart, type ChartKind } from "../layout/chart-kinds";
import { fullNumber } from "../../lib/money";

/**
 * The pieces every role's dashboard is built from: the panels, lists and rings its cards are drawn with, and each
 * card's ⋮. The cards are laid out, and Customize view works, exactly as on every other screen of cards
 * (layout/custom-view.tsx: CustomizeButton and LayoutGrid). One layout per person and dashboard, kept on the server so it follows them to any browser (12 Nov 2026).
 */

/** Something waiting, counted: the key says which screen it is worked from. */
export type Waiting = { key: string; label: string; count: number };

/** Where a card sits and what it is called: the side column holds the assistant and shortcuts. */
export type CardMeta = { title: string; area: "main" | "side"; wide?: boolean; group?: string; charts?: ChartKind[] };

/** The cards on one role's dashboard as the reader laid them out, kept on the server under dashboard.{key}. */
export function useDashboardCards<Id extends string>(key: string, meta: Record<Id, CardMeta>, defaults: Id[]) {
  return useViewLayout(`dashboard.${key}`, meta, defaults);
}

/** Closes a pop-over when somebody clicks anywhere outside it, or presses Escape. */
export function useDismiss(open: boolean, close: () => void) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, close]);
  return box;
}




export function money(amount: number, currency: string) {
  return `${currency} ${fullNumber(amount)}`;
}






export function Panel({ icon: Icon, title, to, children }: {
  icon: LucideIcon;
  title: string;
  /** Where the whole card leads: its title opens it, and so does "View all" beside it. */
  to?: string;
  children: ReactNode;
}) {
  // The reader's own name and line for the card, where they set them through Add card, and its chart type switcher.
  const label = useCardLabel(title);
  const chart = useCardChart();
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-line bg-white">
      <div className="flex items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Icon className="size-4.5 text-primary-600" aria-hidden="true" />
            {to ? <Link to={to} className="hover:text-primary-700 hover:underline">{label.title}</Link> : label.title}
          </h2>
          {label.lead && <p className="mt-0.5 text-xs text-ink-muted">{label.lead}</p>}
        </div>
        <div className="flex items-center gap-1">
          {chart?.picker}
          {to && (
            <Link to={to} data-view-all className="inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap text-primary-700 hover:underline">
              View all
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </Link>
          )}
          <CardMenu to={to} />
        </div>
      </div>
      <div className="flex-1 px-5 pb-4">{children}</div>
    </section>
  );
}

export function Loading() {
  return <p className="py-10 text-center text-sm text-ink-muted">Loading…</p>;
}

export function SoonTag() {
  return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-2xs font-semibold text-ink-muted">Coming soon</span>;
}

export function ComingSoon({ children }: { children: ReactNode }) {
  return (
    <div className="grid h-full min-h-32 place-items-center rounded-xl border border-dashed border-line px-4 py-6 text-center">
      <div>
        <SoonTag />
        <p className="mt-2 text-sm text-ink-muted">{children}</p>
      </div>
    </div>
  );
}


/** The size a ring's total is written at, so the whole figure fits inside the ring. */
function centreSize(text: string) {
  return text.length <= 11 ? "text-sm" : text.length <= 14 ? "text-xs" : "text-2xs";
}

export const SLICE_COLOURS = ["#1d6ee8", "#0f9d8a", "#f2a01c", "#8b5cf6", "#e5484d", "#64748b", "#0ea5e9", "#a3a3a3"];

/** A ring of what makes up a whole, with each part listed beside it. */
export function Breakdown({ rows, centre, centreLabel, currency, onPick }: {
  rows: { name: string; value: number; share?: number; apart?: boolean; colour?: string }[];
  centre: string;
  centreLabel: string;
  currency?: string;
  /** Opens what a part is made of, by its place in rows: a slice of the ring, or its line beside it. */
  onPick?: (index: number) => void;
}) {
  const ringed = rows.filter((one) => !one.apart);
  const chart = useCardChart();
  const option = useMemo(() => {
    const c = ink();
    return {
      textStyle: { fontFamily: c.font },
      tooltip: { trigger: "item", valueFormatter: (value: number) => currency ? money(value, currency) : String(value) },
      series: [{
        type: "pie", radius: ["62%", "88%"], avoidLabelOverlap: true, label: { show: false },
        itemStyle: { borderColor: c.surface, borderWidth: 2 },
        data: ringed.map((one, index) => ({ name: one.name, value: Number(one.value),
          itemStyle: { color: one.colour ?? SLICE_COLOURS[index % SLICE_COLOURS.length] } })),
      }],
    };
  }, [ringed, currency]);
  if (rows.length === 0) {
    return <p className="py-10 text-center text-sm text-ink-muted">Nothing on file yet.</p>;
  }
  if (chart && !chart.own) {
    return (
      <KindChart kind={chart.kind!} height={220} label={centreLabel}
        format={(value) => (currency ? money(value, currency) : String(Math.round(value)))}
        data={{ shape: "shares", items: rows.map((one) => ({ name: one.name, value: Number(one.value) })) }}
        onPick={onPick} />
    );
  }
  return (
    // The ring on the left and what makes it up beside it; one above the other when narrow.
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="relative mx-auto w-48 shrink-0 sm:mx-0">
        <Chart option={option} height={192} label={`${centreLabel}: ${ringed.map((one) => `${one.name} ${one.value}`).join(", ")}`}
          onPick={onPick ? (name) => { const at = rows.findIndex((one) => one.name === name); if (at >= 0) onPick(at); } : undefined} />
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <span>
            <span className="block text-2xs text-ink-muted">{centreLabel}</span>
            {/* The total in full (2 Dec 2026), stepped down in size so a long one stays inside the ring. */}
            <span className={cn("block font-bold tabular-nums", centreSize(centre.replace(`${currency ?? ""} `, "")))}>
              {centre.replace(`${currency ?? ""} `, "")}
            </span>
          </span>
        </div>
      </div>
      <ul className="min-w-0 flex-1 space-y-2 text-sm">
        {rows.map((one, index) => (
          <li key={one.name} className={cn("flex items-center gap-2", one.apart && "mt-2 border-t border-line pt-2",
            onPick && "cursor-pointer hover:text-primary-700")}
            {...(onPick ? {
              role: "button", tabIndex: 0, onClick: () => onPick(index),
              onKeyDown: (event: KeyPress<HTMLLIElement>) => { if (event.key === "Enter") onPick(index); },
            } : {})}>
            <span className="size-2.5 shrink-0 rounded-full"
              style={{ background: one.apart ? "var(--color-slate-300)" : one.colour ?? SLICE_COLOURS[index % SLICE_COLOURS.length] }} />
            <span className="min-w-0 flex-1 leading-tight">{one.name}</span>
            {one.share !== undefined && <span className="text-xs text-ink-muted tabular-nums">{one.share}%</span>}
            <span className="font-semibold tabular-nums">
              {currency ? fullNumber(one.value) : one.value}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}


export function Counts({ rows, linkFor, iconFor = {}, countFirst = false, limit, more, onPick }: {
  rows: Waiting[];
  /** Opens a line that has no screen of its own in the side panel; a line with a link keeps it. */
  onPick?: (row: Waiting) => void;
  /** The icon each line is drawn with, by its key; a line not named gets a plain document. */
  iconFor?: Record<string, LucideIcon>;
  linkFor: (key: string) => string | undefined;
  /** "21 KYC renewals due" rather than "KYC renewals due … 21", where the number is the point of the line. */
  countFirst?: boolean;
  /** How many lines the card shows: the ones with something waiting first, the rest left to View all. */
  limit?: number;
  /** Where the lines left out are read. */
  more?: string;
}) {
  const chart = useCardChart();
  const navigate = useNavigate();
  const ordered = limit === undefined ? rows
    : [...rows.filter((one) => one.count > 0), ...rows.filter((one) => one.count === 0)];
  // Drawn as another kind, the counts are a chart of what is waiting; a click opens where it is worked.
  if (chart && !chart.own) {
    const waiting = rows.filter((one) => one.count > 0);
    if (waiting.length === 0) return <p className="py-8 text-center text-sm text-ink-muted">Nothing waiting.</p>;
    return (
      <KindChart kind={chart.kind!} height={Math.max(180, 40 + waiting.length * 28)} label="What is waiting, counted"
        format={(value) => String(Math.round(value))}
        data={{ shape: "shares", items: waiting.map((one) => ({ name: one.label, value: one.count })) }}
        onPick={(at) => {
          const one = waiting[at];
          const to = one && linkFor(one.key);
          if (to) navigate(to);
          else if (one && onPick) onPick(one);
        }} />
    );
  }
  const shown = limit === undefined ? ordered : ordered.slice(0, limit);
  const left = ordered.length - shown.length;
  return (
    <>
    <ul className="divide-y divide-line text-sm">
      {shown.map((one) => {
        const to = linkFor(one.key);
        const Icon = iconFor[one.key] ?? FileText;
        const count = (
          <span className={cn("font-bold tabular-nums", one.count === 0 && "font-normal text-ink-muted")}>{one.count}</span>
        );
        const inner = (
          <>
            <Icon className="size-4 shrink-0 text-primary-600" aria-hidden="true" />
            {countFirst && count}
            <span className="min-w-0 flex-1 leading-tight">{one.label}</span>
            {!countFirst && count}
            {to && <ChevronRight className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />}
          </>
        );
        return (
          <li key={one.label}>
            {to ? <Link to={to} className="flex items-center gap-3 py-2 hover:text-primary-700">{inner}</Link>
              : onPick ? (
                <div role="button" tabIndex={0} onClick={() => onPick(one)}
                  onKeyDown={(event) => { if (event.key === "Enter") onPick(one); }}
                  className="flex cursor-pointer items-center gap-3 py-2 hover:text-primary-700">{inner}</div>
              ) : <div className="flex items-center gap-3 py-2">{inner}</div>}
          </li>
        );
      })}
    </ul>
    {left > 0 && (
      more ? (
        <Link to={more} className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline">
          {left} more in View all
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      ) : <p className="mt-1 text-xs text-ink-muted">{left} more</p>
    )}
    </>
  );
}


export function Row({ label, children, onClick }: {
  label: string;
  children: ReactNode;
  /** Opens what the line is made of in the side panel. */
  onClick?: () => void;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-3 py-2.5", onClick && "cursor-pointer hover:bg-canvas")}
      {...(onClick ? {
        role: "button", tabIndex: 0, onClick,
        onKeyDown: (event: KeyPress<HTMLDivElement>) => { if (event.key === "Enter") onClick(); },
      } : {})}>
      <dt className="text-ink-muted">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}


/** A way into the Firm Assistant from here: a suggested question, or one typed, opens it already asked. */
export function AskTheAssistant({ questions, blurb }: { questions: string[]; blurb: string }) {
  const navigate = useNavigate();
  const [draft, setDraft] = useState("");
  // Set when Ask is pressed with nothing typed; the box goes red until a question is in it.
  const [tried, setTried] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const missing = tried && !draft.trim();
  const ask = (question: string) => {
    if (!question.trim()) return;
    void navigate(`/assistant?ask=${encodeURIComponent(question.trim())}`);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) {
      setTried(true);
      input.current?.focus();
      return;
    }
    ask(draft);
  };
  return (
    <section className="rounded-2xl border border-violet-200 bg-violet-500/5 p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-500/10 text-violet-600">
          <Sparkles className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold">AI Assistant</h2>
          <p className="text-xs text-ink-muted">{blurb}</p>
        </div>
        <CardMenu to="/assistant" />
      </div>
      <ul className="mt-3 space-y-1.5">
        {questions.map((question) => (
          <li key={question}>
            <button type="button" onClick={() => ask(question)}
              className="w-full rounded-xl border border-line bg-white px-3 py-2 text-left text-xs font-medium hover:border-violet-300">
              {question}
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={onSubmit} className="mt-3 flex gap-2">
        <label htmlFor="dashboard-ask" className="sr-only">Ask the assistant</label>
        <input id="dashboard-ask" ref={input} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask anything…"
          aria-invalid={missing || undefined} aria-describedby={missing ? "dashboard-ask-error" : undefined}
          className="min-w-0 flex-1 rounded-xl border border-line bg-white px-3 py-2 text-sm focus:border-violet-400 focus:outline-none aria-invalid:border-red-500" />
        <button type="submit"
          className="grid size-9 shrink-0 place-items-center rounded-xl bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-40">
          <SendHorizontal className="size-4" aria-hidden="true" />
          <span className="sr-only">Ask</span>
        </button>
      </form>
      {missing && <p id="dashboard-ask-error" className="mt-1 text-xs text-red-600">Type a question first.</p>}
    </section>
  );
}

/** A row of figures under a ring, each opening the screen it was counted from. */
export function Strip({ figures }: {
  /** onClick opens the figure in the side panel, for a figure with no screen of its own to open. */
  figures: { label: string; value: ReactNode; change?: number | null; danger?: boolean; to?: string; onClick?: () => void }[];
}) {
  return (
    <dl className="grid auto-cols-fr grid-flow-col divide-x divide-line rounded-xl bg-slate-50 px-1 py-2.5">
      {figures.map((one) => {
        const body = (
          <>
            <dt className="text-xs text-ink-muted">{one.label}</dt>
            <dd className={cn("mt-0.5 flex items-baseline gap-1.5 text-lg font-bold tabular-nums", one.danger && "text-red-600")}>
              {one.value}
              {one.change != null && (
                <span className={cn("text-xs font-semibold", one.change < 0 ? "text-red-600" : "text-emerald-600")}>
                  {one.change > 0 ? "+" : ""}{one.change}%
                </span>
              )}
            </dd>
          </>
        );
        return one.to ? (
          <Link key={one.label} to={one.to} className="px-3 hover:[&_dd]:text-primary-700">{body}</Link>
        ) : one.onClick ? (
          <div key={one.label} role="button" tabIndex={0} onClick={one.onClick}
            onKeyDown={(event) => { if (event.key === "Enter") one.onClick?.(); }}
            className="cursor-pointer px-3 hover:[&_dd]:text-primary-700">{body}</div>
        ) : (
          <div key={one.label} className="px-3">{body}</div>
        );
      })}
    </dl>
  );
}
