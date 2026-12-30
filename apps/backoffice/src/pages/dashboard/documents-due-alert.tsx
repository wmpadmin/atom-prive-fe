import { Alert, Button, cn } from "@atomprive/ui";
import { TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { formatDate } from "../../lib/labels";
import { useMyClientsDueAgain } from "../kyc/document-renewals";
import { dueStatus } from "../kyc/fresh-copies";

/** How many are shown before Show all. */
const FIRST = 5;

/**
 * The clients whose documents are due again within 30 days or overdue, across the top of the dashboard (30 Dec 2026, the
 * user: "notification k sath sath dashboard po bhi aye alert ki trah"): every client for Compliance and the Head of
 * Operations, their own for a relationship manager and the rest of Operations. Nothing is drawn when none are due.
 */
export function DocumentsDueAlert() {
  const due = useMyClientsDueAgain();
  const [all, setAll] = useState(false);
  // Nothing where the reader may not open clients' documents (403) or the API is not yet updated (404); anything else that
  // goes wrong is said, as a missed reminder is not nothing.
  if (due.isError && due.error.status !== 403 && due.error.status !== 404) {
    return <Alert tone="danger">The client documents due again couldn&apos;t be read. {due.error.message}</Alert>;
  }
  const lines = due.data ?? [];
  if (lines.length === 0) return null;
  return (
    <section aria-labelledby="documents-due-title" className="overflow-hidden rounded-2xl border border-red-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-red-200 bg-red-50 px-5 py-3 text-red-800">
        <h2 id="documents-due-title" className="flex items-center gap-2.5 text-sm font-bold">
          <TriangleAlert aria-hidden="true" className="size-4.5" />
          Client documents due again ({lines.length})
        </h2>
        {lines.length > FIRST && (
          <Button variant="secondary" size="sm" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? "Show fewer" : `Show all ${lines.length}`}
          </Button>
        )}
      </div>
      <ul className="divide-y divide-line">
        {(all ? lines : lines.slice(0, FIRST)).map((line) => (
          <li key={line.customerId} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-5 py-2.5 text-sm md:grid-cols-[2fr_1.3fr_1.3fr_auto]">
            <span className="min-w-0">
              <span className="font-semibold text-ink">{line.clientName}</span>
              <span className="ml-2 text-ink-muted">{line.clientCode}</span>
            </span>
            <span className="col-start-1 md:col-start-auto">Due {formatDate(line.dueOn)}</span>
            <span className="col-start-1 md:col-start-auto">
              <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap",
                line.due === "OVERDUE" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800")}>
                {dueStatus(line)}
              </span>
            </span>
            <Link to={`/kyc/${line.customerId}?from=dashboard`} aria-label={`Open ${line.clientName}`}
              className="col-start-2 row-span-3 row-start-1 inline-flex h-8 items-center rounded-lg border border-line bg-white px-3 text-xs font-semibold text-ink shadow-xs hover:bg-slate-50 md:col-start-auto md:row-span-1 md:row-start-auto">
              Open
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
