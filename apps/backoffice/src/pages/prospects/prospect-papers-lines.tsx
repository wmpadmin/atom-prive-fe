import { Badge, cn } from "@atomprive/ui";
import { CircleCheck, CircleDashed, CircleX, Clock, Download, ExternalLink, Link2 } from "lucide-react";
import type { ExtraRow } from "./wealth-and-agreement";
import type { DocLineData } from "./prospect-papers-data";

function toneOf(row: ExtraRow) {
  return (row.done ? "success" : row.label === "Rejected" ? "danger"
    : row.label === "With Compliance" ? "warning" : "neutral") as "success" | "danger" | "warning" | "neutral";
}

/** A heading row between the list's groups (12 Dec 2026, mockup approved: Documents, World-Check, Wealth, Forms…). */
export function GroupHeading({ title }: { title: string }) {
  return (
    <li className="bg-canvas px-2 pt-2.5 pb-1.5 text-2xs font-bold tracking-wider text-ink-muted uppercase">{title}</li>
  );
}

/** One line in the Documents list's columns. */
export function DocLine({ line }: { line: DocLineData }) {
  const StateIcon = line.row.done ? CircleCheck : line.row.label === "Rejected" ? CircleX : line.row.started ? Clock : CircleDashed;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
      <StateIcon aria-hidden="true" className={cn("size-5 shrink-0", line.row.done ? "text-emerald-600"
        : line.row.label === "Rejected" ? "text-red-600" : line.row.started ? "text-amber-600" : "text-slate-400")} />
      <span className="w-64 truncate text-base font-semibold" title={line.title}>{line.title}</span>
      <span className="w-60 min-w-0">
        {line.href ? (
          <a href={line.href} target="_blank" rel="noopener noreferrer nofollow" title={line.href}
            className="inline-flex max-w-full items-center gap-1.5 text-sm text-primary-700 hover:underline">
            <Link2 aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{line.file ?? line.href}</span>
          </a>
        ) : line.file && line.view ? (
          <button type="button" onClick={line.view}
            className="inline-flex max-w-full items-center gap-1.5 text-sm text-primary-700 hover:underline">
            <line.icon aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{line.file}</span>
          </button>
        ) : line.file ? (
          // Downloaded only: nothing to view in place.
          <span className="inline-flex max-w-full items-center gap-1.5 text-sm text-ink-soft" title={line.file}>
            <line.icon aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{line.file}</span>
          </span>
        ) : <span className="text-sm text-ink-muted">No file</span>}
      </span>
      <span className="w-44 text-sm text-ink-muted">{line.href ? "—" : line.file ? "No expiry" : ""}</span>
      <span className="w-40"><Badge tone={toneOf(line.row)}>{line.row.done ? "Approved" : line.row.label}</Badge></span>
      <span className="flex min-w-0 flex-1 items-center gap-2">
        <span className="text-xs text-ink-muted">{line.when}</span>
        {line.href ? (
          <a href={line.href} target="_blank" rel="noopener noreferrer nofollow" aria-label={`Open ${line.href}`} title="Open"
            className="-my-1.5 ml-auto rounded p-1.5 text-ink-muted hover:bg-canvas hover:text-ink">
            <ExternalLink aria-hidden="true" className="size-4" />
          </a>
        ) : line.file && line.save && (
          <button type="button" aria-label={`Download ${line.file}`} title="Download" onClick={line.save} disabled={line.busy}
            className="-my-1.5 ml-auto rounded p-1.5 text-ink-muted hover:bg-canvas hover:text-ink disabled:opacity-50">
            <Download aria-hidden="true" className="size-4" />
          </button>
        )}
      </span>
    </li>
  );
}
