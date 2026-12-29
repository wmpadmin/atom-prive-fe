import type { ReviewFinding } from "@atomprive/api-client/backoffice";
import { Alert, Button, cn } from "@atomprive/ui";
import { Ban, CircleCheck, CircleDashed, Pencil, Plus, TriangleAlert, X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { worstFirst } from "./client-review-lines";

/** What every tab of a client's Portfolio Review draws alike: a line's result, its rows, and the side panel it is written in. */

const STATUS: Record<string, [label: string, tone: string, text: string, Icon: typeof Ban]> = {
  PASSED: ["Passed", "bg-emerald-50 text-emerald-700", "text-emerald-700", CircleCheck],
  CHECK: ["Check", "bg-amber-100 text-amber-800", "text-amber-800", TriangleAlert],
  BLOCKED: ["Blocked", "bg-red-50 text-red-700", "text-red-700", Ban],
  NOT_CHECKED: ["Not checked", "bg-slate-100 text-ink-soft", "text-ink-soft", CircleDashed],
};

export function Status({ status, label }: { status: string; label?: string }) {
  const [said, tone, , Icon] = STATUS[status] ?? STATUS.NOT_CHECKED;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap", tone)}>
      <Icon className="size-3.5" aria-hidden="true" />
      {label ?? said}
    </span>
  );
}

export function Findings({ findings }: { findings: ReviewFinding[] }) {
  return worstFirst(findings).map((one, at) => (
    <span key={at} title={one.rule} className={cn("block", one.status !== "NOT_CHECKED" && "font-semibold", (STATUS[one.status] ?? STATUS.NOT_CHECKED)[2])}>
      {one.status === "NOT_CHECKED" && "Not checked: "}{one.text}
    </span>
  ));
}

export function Heading({ children, right }: { children: ReactNode; right?: boolean }) {
  return <th scope="col" className={cn("py-2 font-semibold", right ? "pr-6 text-right" : "pr-4 text-left")}>{children}</th>;
}

/** What a cell says, with the smaller line under it. */
export function Cell({ children, under, right, title }: { children: ReactNode; under?: ReactNode; right?: boolean; title?: string }) {
  return (
    <td title={title} className={cn("pt-5 pb-3 align-top", right ? "pr-6 text-right tabular-nums" : "pr-4")}>
      <span className="block font-medium">{children}</span>
      {under && <span className="mt-0.5 block text-xs text-ink-muted">{under}</span>}
    </td>
  );
}

/** A line of the review: its own row, and what is said of it in rows of their own under it. */
export function LineRows({ name, status, cells, rationale, findings, notes, onOpen }: {
  name: string;
  status: string;
  cells: ReactNode;
  rationale: string;
  findings: ReviewFinding[];
  notes?: string | null;
  onOpen?: (from: HTMLElement) => void;
}) {
  return (
    <tbody className={cn("border-b border-line", onOpen && "cursor-pointer hover:bg-canvas/60")}
      onClick={onOpen && ((event) => onOpen(event.currentTarget.querySelector("button") ?? event.currentTarget))}>
      <tr>
        {cells}
        <td className="pt-4 pb-3 align-top">
          <span className="flex items-center justify-between gap-3">
            <Status status={status} />
            {onOpen && (
              <button type="button" aria-label={`Edit ${name}`} className="rounded-md p-1.5 text-ink-muted hover:bg-canvas hover:text-ink"
                onClick={(event) => { event.stopPropagation(); onOpen(event.currentTarget); }}>
                <Pencil className="size-4" aria-hidden="true" />
              </button>
            )}
          </span>
        </td>
      </tr>
      <Said label="Rationale">{rationale || "—"}</Said>
      {findings.length > 0 && <Said label="Check"><Findings findings={findings} /></Said>}
      {notes && <Said label="Notes">{notes}</Said>}
    </tbody>
  );
}

/** One row under a line, each its own, so a report prints it whole. */
function Said({ label, children }: { label: string; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={7} className="pb-2 [tr:last-child>&]:pb-5">
        <span className="grid grid-cols-[6rem_minmax(0,1fr)] items-baseline">
          <span className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</span>
          <span className="min-w-0 break-words whitespace-pre-line">{children}</span>
        </span>
      </td>
    </tr>
  );
}

/** Two or three choices side by side, one of them picked. */
export function Segments<T extends string>({ label, options, value, onPick }: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg bg-slate-100 p-1">
      {options.map(([key, said]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onPick(key)}
          className={cn("rounded-md px-3 py-1.5 text-sm font-semibold whitespace-nowrap", value === key ? "bg-white text-ink shadow-xs" : "text-ink-soft hover:text-ink")}>
          {said}
        </button>
      ))}
    </div>
  );
}

/** The panel at the side a line is written in. A click outside leaves only a panel nothing was typed in. */
export function SidePanel({ tag, title, under, touched, wrong, onClose, children, actions }: {
  tag: ReactNode;
  title: string;
  under?: string;
  touched: boolean;
  wrong: string | null;
  onClose: () => void;
  children: ReactNode;
  actions: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => panel.current?.focus(), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-slate-900/40" onClick={() => !touched && onClose()} aria-hidden="true" />
      <section ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className="absolute inset-y-0 right-0 flex w-[33rem] max-w-full flex-col bg-white shadow-2xl outline-none">
        <header className="flex items-start justify-between gap-3 border-b border-line px-6 pt-5 pb-4">
          <div className="min-w-0">
            <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{tag}</p>
            <h2 className="mt-1 text-xl font-bold break-words">{title}</h2>
            {under && <p className="mt-1 text-sm break-words text-ink-soft">{under}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-ink-muted hover:bg-canvas hover:text-ink" aria-label="Close">
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">{children}</div>
        <footer className="space-y-3 border-t border-line px-6 py-4">
          {wrong && <Alert tone="danger">{wrong}</Alert>}
          <div className="flex justify-end gap-2">{actions}</div>
        </footer>
      </section>
    </div>
  );
}

/** Remove, for a line already there, and Done. */
export function LineActions({ sending, onRemove, onDone }: { sending: boolean; onRemove?: () => void; onDone: () => void }) {
  return (
    <>
      {onRemove && <Button variant="secondary" disabled={sending} onClick={onRemove}>Remove</Button>}
      <Button disabled={sending} onClick={onDone}>{sending ? "Checking…" : "Done"}</Button>
    </>
  );
}

/** What the line comes to, under its form. */
export function Reading({ value, status, findings, facts }: {
  value: string;
  status: string;
  findings: ReviewFinding[];
  facts: [string, string][];
}) {
  return (
    <div className="space-y-4 border-t border-line pt-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-xl font-bold tabular-nums">{value}</p>
        <Status status={status} />
      </div>
      {findings.length > 0 && <p className="text-sm"><Findings findings={findings} /></p>}
      <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
        {facts.map(([label, said]) => (
          <div key={label} className="min-w-0">
            <dt className="text-2xs font-semibold tracking-wider break-words text-ink-muted uppercase">{label}</dt>
            <dd className="mt-0.5 text-sm font-semibold break-words tabular-nums">{said}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The foot of a tab's table: what adds a line, and what its lines come to. */
export function Foot({ add, onAdd, total }: { add: string; onAdd?: (from: HTMLElement) => void; total: string }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      {onAdd ? (
        <Button variant="secondary" onClick={(event) => onAdd(event.currentTarget)}>
          <Plus aria-hidden="true" />
          {add}
        </Button>
      ) : <span />}
      <p data-figure className="flex items-baseline gap-2.5 text-sm text-ink-soft">
        <span>Total</span>
        <span className="text-lg font-bold text-ink tabular-nums">{total}</span>
      </p>
    </div>
  );
}
