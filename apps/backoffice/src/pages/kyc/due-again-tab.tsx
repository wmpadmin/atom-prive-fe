import { Alert, SelectInput, TextInput, cn } from "@atomprive/ui";
import { Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { ColumnPicker } from "../../components/column-picker";
import { useColumnDrag } from "../../lib/column-drag";
import { formatDate } from "../../lib/labels";
import { useTableView } from "../../lib/table-view";
import { MODEL_GROUP, RENEWAL_OFTEN, type ClientRenewal } from "./document-renewals";
import { dueStatus, HOW_OFTEN, type FreshCopy } from "./fresh-copies";
import { spreadOver } from "./column-spread";

/**
 * A line of the list: a client whose documents are all due again by the model they are on (30 Dec 2026), or one paper
 * Compliance chose to ask for on its own under What KYC asks for.
 */
type DueLine = ClientRenewal | FreshCopy;

const isPaper = (line: DueLine): line is FreshCopy => "paper" in line;

const TONE: Record<FreshCopy["due"], string> = {
  NONE: "",
  UPCOMING: "",
  DUE_SOON: "bg-amber-50 text-amber-800",
  OVERDUE: "bg-red-50 text-red-700",
  AFTER_ONBOARDING: "bg-primary-50 text-primary-700",
};

type Standing = "" | "OVERDUE" | "SOON" | "AFTER_ONBOARDING";

/** What the dropdown and the cards count by (12 Dec 2026). */
const STANDINGS: { id: Standing; label: string }[] = [
  { id: "", label: "Every client due" },
  { id: "OVERDUE", label: "Overdue" },
  { id: "SOON", label: "Due in 30 days" },
  { id: "AFTER_ONBOARDING", label: "After onboarding" },
];

function stands(line: DueLine, standing: Standing) {
  if (standing === "") return true;
  if (standing === "SOON") return line.due === "DUE_SOON" || line.due === "UPCOMING";
  return line.due === standing;
}

type Column = { id: string; label: string; nowrap?: boolean; cell: (line: DueLine) => ReactNode };

/** Every column but the client's, shown, hidden and moved with the Columns button (12 Dec 2026). */
const MOVABLE: Column[] = [
  { id: "model", label: "Model", nowrap: true, cell: (line) => (isPaper(line) ? "—" : <Model of={line.model} />) },
  { id: "often", label: "How often", nowrap: true, cell: (line) => (isPaper(line) ? HOW_OFTEN[line.frequency] : RENEWAL_OFTEN[line.howOften]) },
  { id: "approved", label: "Last approved", nowrap: true, cell: (line) => (line.lastApproved ? formatDate(line.lastApproved) : "—") },
  { id: "due", label: "Due", nowrap: true, cell: (line) => (line.dueOn ? formatDate(line.dueOn) : "—") },
  {
    id: "status",
    label: "Status",
    cell: (line) => (
      <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap", TONE[line.due])}>
        {dueStatus(line)}
      </span>
    ),
  },
  { id: "rm", label: "RM", nowrap: true, cell: (line) => line.rms.join(", ") || "—" },
  { id: "operations", label: "Operations", nowrap: true, cell: (line) => line.operations?.join(", ") || "—" },
  {
    id: "reminded",
    label: "Reminded",
    nowrap: true,
    cell: (line) => (
      <span className="text-ink-soft">
        {line.reminded.length > 0 ? line.reminded.map((one) => <span key={one} className="block">{formatDate(one)}</span>) : "Not yet"}
      </span>
    ),
  },
];

/** The model a client is on, and how high it is. */
function Model({ of }: { of: ClientRenewal["model"] }) {
  const { name, level, tone } = MODEL_GROUP[of];
  return (
    <>
      {name}
      {level && <span className={cn("mt-0.5 block w-fit rounded-full px-2 py-0.5 text-xs font-bold", tone)}>{level}</span>}
    </>
  );
}

/**
 * The KYC review queue's Due again tab (26 Nov 2026): since 30 Dec 2026 a line for each client whose documents are due
 * again within 30 days or overdue, by the model they are on. A paper Compliance ask for on its own, again or once the
 * client is onboarded, keeps a line of its own, named under the client. Soonest first; nothing is blocked. A client's
 * name opens their KYC file.
 *
 * Laid out as the Prospective clients tab since 12 Dec 2026 (the user: "make due again tab also like this"; chose the
 * count cards, search box, status dropdown and Columns button): the table always shows, the empty line inside it, and
 * the spare width goes to an empty last column so the others keep their own width.
 */
export function DueAgainTab({ papers, clients, failed }: {
  papers: FreshCopy[] | undefined;
  clients: ClientRenewal[] | undefined;
  failed?: string;
}) {
  const [typed, setTyped] = useState("");
  const [standing, setStanding] = useState<Standing>("");
  const view = useTableView("kyc-queue-due-again", MOVABLE.map((one) => one.id));
  const drag = useColumnDrag(view);
  const byId = new Map(MOVABLE.map((one) => [one.id, one]));
  const shownColumns = view.shown.map((id) => byId.get(id)).filter((one) => one !== undefined);
  const spread = spreadOver(shownColumns.length + 1);

  // What has been read is shown even where the other list couldn't be: the message above the cards says so.
  const lines = (papers && clients) || (failed && (papers || clients)) ? soonestFirst([...(clients ?? []), ...(papers ?? [])]) : undefined;
  const all = lines ?? [];
  const count = (one: Standing) => (lines ? all.filter((line) => stands(line, one)).length : undefined);
  const words = typed.trim().toLowerCase();
  const rows = all.filter((line) => stands(line, standing)
    && (!words || line.clientName.toLowerCase().includes(words) || line.clientCode.toLowerCase().includes(words)));

  return (
    <div className="space-y-6">
      {failed && <Alert tone="danger">{failed}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Overdue" count={count("OVERDUE")} />
        <Tile label="Due in 30 days" count={count("SOON")} />
        <Tile label="After onboarding" count={count("AFTER_ONBOARDING")} />
        <Tile label="All" count={count("")} />
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative min-w-64 flex-1">
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
          <TextInput aria-label="Search clients due again" placeholder="Search client or code" value={typed}
            onChange={(event) => setTyped(event.target.value)} className="pl-9" />
        </div>
        <SelectInput aria-label="Which clients" value={standing} className="w-56"
          onChange={(event) => setStanding(event.target.value as Standing)}>
          {STANDINGS.map((one) => <option key={one.id} value={one.id}>{one.label}</option>)}
        </SelectInput>
      </div>

      <section className="rounded-2xl border border-line bg-white" aria-labelledby="due-again-title">
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
          <h2 id="due-again-title" className="text-sm font-bold">Due again</h2>
          <ColumnPicker
            columns={MOVABLE.map((one) => ({ id: one.id, label: one.label }))}
            shown={new Set(view.shown)}
            order={view.order}
            arranged={view.arranged}
            onChange={(next) => {
              for (const one of MOVABLE) {
                if (next.has(one.id) === view.hidden.includes(one.id)) view.toggle(one.id);
              }
            }}
            onMove={view.move}
            onReset={view.reset}
          />
        </div>
        <div className="@container mt-4 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-xs font-semibold tracking-wider text-ink-muted uppercase">
                <th scope="col" className="py-3 pr-4 pl-5" style={spread}>Client</th>
                {shownColumns.map((column, at) => (
                  <th key={column.id} scope="col" {...drag.headingProps(column.id)} style={spread} title={`Drag to move ${column.label}`}
                    className={cn("cursor-grab touch-none px-4 py-3 whitespace-nowrap select-none",
                      drag.dragging === column.id && "cursor-grabbing opacity-40", drag.over === column.id && "bg-primary-50")}>
                    {column.label}
                    <span className="sr-only">, column {at + 1} of {shownColumns.length}. Use the Columns button to move or hide it.</span>
                  </th>
                ))}
                {/* The spare width, so the columns keep their own width instead of spreading out; each column about 14rem wide (less when they would not fit), so the headings read as columns (12 Dec 2026). */}
                <th scope="col" className="w-full py-3 pr-5" aria-hidden="true" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {!lines && !failed && (
                <tr><td colSpan={shownColumns.length + 2} className="px-5 py-10 text-center text-ink-muted">Reading what is due again…</td></tr>
              )}
              {lines && !failed && rows.length === 0 && (
                <tr><td colSpan={shownColumns.length + 2} className="px-5 py-10 text-center text-ink-muted">
                  {words || standing ? "No client matches that." : "Nothing is due again in the next 30 days."}
                </td></tr>
              )}
              {rows.map((line) => (
                <tr key={`${line.customerId}/${isPaper(line) ? line.paperId : "all"}`} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-4 pl-5">
                    <Link to={`/kyc/${line.customerId}`} className="font-semibold whitespace-nowrap text-ink hover:text-primary-700 hover:underline">
                      {line.clientName}
                    </Link>
                    <span className="block text-xs whitespace-nowrap text-ink-muted">
                      {line.clientCode} · {line.clientType === "ENTITY" ? "Company or trust" : "Individual"}
                    </span>
                    {isPaper(line) && <span className="block max-w-72 text-xs text-ink-soft">{line.paper}</span>}
                  </td>
                  {shownColumns.map((column) => (
                    <td key={column.id} className={cn("px-4 py-2.5", column.nowrap && "whitespace-nowrap")}>{column.cell(line)}</td>
                  ))}
                  <td aria-hidden="true" />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

/** The soonest due first, then by name; one with no date last. */
function soonestFirst(lines: DueLine[]) {
  return [...lines].sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999") || a.clientName.localeCompare(b.clientName));
}

function Tile({ label, count }: { label: string; count?: number }) {
  return (
    <div className="rounded-2xl border border-line bg-white px-5 py-4">
      <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">{label}</p>
      <p className="mt-1 text-3xl font-bold text-ink">{count ?? "—"}</p>
    </div>
  );
}
