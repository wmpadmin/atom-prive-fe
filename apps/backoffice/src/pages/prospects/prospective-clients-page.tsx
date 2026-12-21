import {
  listProspects,
  useListProspects,
  type ListProspectsStatusItem,
  type ProspectDetail,
  type StaffMember,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, SelectInput, TextInput, cn } from "@atomprive/ui";
import { Lock, UsersRound } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import { useStaffUser } from "../../auth/session";
import { BackToOverview } from "../../components/back-to-overview";
import { ColumnPicker } from "../../components/column-picker";
import { ListPageHeader, RecordList } from "../../components/record-list";
import { useTableView } from "../../lib/table-view";
import { formatDate } from "../../lib/labels";
import { hasAuthority } from "../../lib/permissions";
import { AssignOperationsDialog, type ToAssignOps } from "../clients/assign-operations-dialog";
import { operationsNotice, useOperationsAssigned } from "../clients/operations-assignments";
import { StaffStack, StaffWithName } from "../clients/staff-stack";
import { ListReportButton, saidFilters } from "../layout/list-report";
import { everyPage, toCsv } from "../layout/list-rows";
import { ProspectForm } from "./prospect-form";
import { ComplianceWaitingSign, ProspectNewsMarks } from "./compliance-waiting-sign";
import { useProspectNews, type News, type Waiting } from "./prospect-news";
import { rmsOf } from "./relationship-managers";
import { ONBOARDING_STAGE_LABELS, ONBOARDING_STAGE_PILLS, STATUS_LABELS, shownStatus, withCompliance } from "./prospect-labels";

type StatusFilter = "OPEN" | ListProspectsStatusItem;

/** The list's four tabs: the open prospects, the two ways one closes, and everybody. */
type Tab = "OPEN" | "COMPLIANCE" | "DRAFT" | "CONVERTED" | "LOST" | "ALL";

const OPEN_ONES: ListProspectsStatusItem[] = ["NEW", "IN_DISCUSSION", "FOLLOW_UP", "QUALIFIED"];

// Every prospect still a prospect (4 Dec 2026, the user: hide the converted ones): a converted one is a client, on All
// clients; its record stays on the Converted tab.
const EVERY_STATUS: ListProspectsStatusItem[] = ["DRAFT", ...OPEN_ONES, "LOST"];

/**
 * Prospective clients: people the firm hopes will become clients, with a few basic details, followed up until
 * they are converted — which starts their onboarding — or marked inactive. A row opens the prospect in a panel over the
 * list, so the list stays where it was.
 */
/**
 * The columns a reader may take off or put back (23 Nov 2026). P-Number and the name always stay; the rest open on
 * the main ones, with the others a click away under Columns.
 */
const COLUMNS = [
  { id: "type", label: "Client type" },
  { id: "assigned", label: "Assigned to" },
  { id: "operations", label: "Operations" },
  { id: "next", label: "Next follow up" },
  { id: "status", label: "Status" },
  { id: "documents", label: "Documents" },
  { id: "compliance", label: "Compliance" },
  { id: "createdBy", label: "Created by" },
  { id: "updated", label: "Last updated" },
] as const;
type ColumnId = (typeof COLUMNS)[number]["id"];
// No Email column (12 Dec 2026, the user: "remove email also"): prospects are no longer emailed from the platform.
const HIDDEN_AT_FIRST: ColumnId[] = ["type", "documents", "compliance", "createdBy", "updated"];

export function ProspectiveClientsPage() {
  const user = useStaffUser();
  const mayAdd = hasAuthority(user, "PROSPECTIVE_CLIENTS:CHANGE") || hasAuthority(user, "PROSPECTIVE_CLIENTS:OWN_CLIENTS");
  // Only a relationship manager or Operations add a prospect (23 Nov 2026, held by the server); the button shows on
  // those two desks alone, not to the Admin, who oversees (4 Dec 2026).
  const mayCreate = mayAdd && (user.activeRole === "ADVISOR" || user.activeRole === "OPERATIONS");
  const onlyMine = !hasAuthority(user, "PROSPECTIVE_CLIENTS:CHANGE");

  const [params] = useSearchParams();
  const opened = params.get("open");
  // What waits on the desk for each prospect (14 Dec 2026), and what is new on it since the reader last opened it (19 Dec
  // 2026, an RM and Operations only).
  const news = useProspectNews().data;
  const marked = new Set(news?.prospects ?? []);
  // What was said, by prospect, for the box beside each one's marks.
  const said = new Map<string, Waiting[]>();
  for (const one of news?.waiting ?? []) said.set(one.prospectId, [...(said.get(one.prospectId) ?? []), one]);
  const happened = new Map<string, News[]>();
  for (const one of news?.news ?? []) happened.set(one.prospectId, [...(happened.get(one.prospectId) ?? []), one]);
  const [query, setQuery] = useState("");
  // Opened at one stage from the overview's pipeline, which says which in the address.
  const [status, setStatus] = useState<StatusFilter>(() => {
    const asked = params.get("status");
    return asked && asked in STATUS_LABELS ? (asked as StatusFilter) : "OPEN";
  });
  // Every desk starts on Open (12 Dec 2026, the user: "by default admin ya kisi ka bhi open hi khule"), the Admin and
  // Compliance included, who started on All or With Compliance before; a link that names a tab still opens it.
  const [tab, setTab] = useState<Tab>(() => {
    const asked = params.get("status");
    return asked === "CONVERTED" || asked === "LOST" || asked === "DRAFT" ? asked
      : asked === "COMPLIANCE" ? "COMPLIANCE" : "OPEN";
  });
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const [form, setForm] = useState<{ editing: ProspectDetail | null } | null>(null);
  // Operations narrow the list to the prospects the Head of Operations gave them (26 Nov 2026).
  const atOperations = user.activeRole === "OPERATIONS";
  const [mineInOps, setMineInOps] = useState(false);
  // Prospects ticked for Assign Ops, on the page shown; a new page or tab starts afresh.
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [assigningOps, setAssigningOps] = useState<ToAssignOps[] | null>(null);
  // Said once on arriving from a prospect's page, e.g. a draft completed and gone to World-Check (10 Dec 2026).
  const location = useLocation();
  const [notice, setNotice] = useState<string | undefined>(() => (location.state as { notice?: string } | null)?.notice);
  // A bell link naming a tab (?status=LOST, a prospect stopped at World-Check) moves to it when the list is already open.
  const statusAsked = params.get("status");
  const [statusSeen, setStatusSeen] = useState(statusAsked);
  if (statusAsked !== statusSeen) {
    setStatusSeen(statusAsked);
    if (statusAsked === "CONVERTED" || statusAsked === "LOST" || statusAsked === "DRAFT" || statusAsked === "COMPLIANCE") {
      setTab(statusAsked);
      setPage(0);
    }
  }
  const view = useTableView("prospective-clients", COLUMNS.map((one) => one.id), HIDDEN_AT_FIRST);
  const show = (id: ColumnId) => view.shown.includes(id);

  const asked = {
    query: query.trim() || undefined,
    status: tab === "CONVERTED" ? ["CONVERTED" as const] : tab === "LOST" ? ["LOST" as const] : tab === "DRAFT" ? ["DRAFT" as const]
      : tab === "ALL" ? EVERY_STATUS
      : tab === "COMPLIANCE" ? undefined
      : status === "OPEN" || !OPEN_ONES.includes(status) ? undefined : [status],
    complianceStatus: tab === "COMPLIANCE" ? "TO_CHECK" : undefined,
    // Read by cast until the API client is next generated.
    ...(atOperations && mineInOps ? { operationsId: user.id } : {}),
  } as Omit<Parameters<typeof listProspects>[0] & object, "page" | "size">;
  const prospects = useListProspects({ ...asked, page, size });
  const [selectionFor, setSelectionFor] = useState("");
  const selectionKey = JSON.stringify([asked, page, size]);
  if (selectionFor !== selectionKey) {
    setSelectionFor(selectionKey);
    setSelected(new Set());
  }

  // A prospect opens on a page of its own (22 Nov 2026); the list's own address goes with it so Back returns here.
  const navigate = useNavigate();
  const open = (id: string | null, added?: "ADDED" | "DRAFT") => {
    if (!id) return;
    const kept = new URLSearchParams(params);
    kept.delete("open");
    const list = kept.toString();
    void navigate(`/prospective-clients/${id}`, { state: { list: list ? `?${list}` : "", ...(added ? { added } : {}) } });
  };
  // A link from before the page (?open=…) still lands on the prospect.
  useEffect(() => {
    if (opened) open(opened);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  const rows = prospects.data?.items ?? [];
  const filtered = query.trim() !== "" || status !== "OPEN" || (atOperations && mineInOps);
  // Who in Operations looks after the prospects on this page, and whether this reader may change it.
  const operations = useOperationsAssigned({ prospectIds: rows.map((row) => row.id) }, rows.length > 0);
  const canAssignOps = operations.data?.mayAssign ?? false;
  const operationsOn = (id: string) => operations.data?.prospects[id] ?? [];

  return (
    <div className="space-y-6">
      <BackToOverview />
      <ListPageHeader
        title="Prospective Clients"
        lead="Potential clients with their basic details. Track follow-ups and convert them to clients."
      >
        <ListReportButton list="Prospective clients" load={async () => toCsv(
          ["Reference", "Name", "Type", "Email", "Phone", "Assigned to", "Next follow-up", "Overdue", "Status"],
          (await everyPage(async (at) => { const one = await listProspects({ ...asked, page: at, size: 100 }); return { items: one.items, totalItems: one.total }; })).map((row) => [
            row.reference, row.fullName, row.clientType === "ENTITY" ? "Entity" : "Individual", row.email ?? "", row.phone ?? "",
            rmsOf(row).map((one) => one.fullName).join(", "), row.nextFollowUp ? formatDate(row.nextFollowUp) : "", row.overdue ? "Yes" : "No", shownStatus(row.status, row.worldCheck).label,
          ]),
        )} filters={saidFilters({
          Status: tab === "OPEN" ? (status === "OPEN" ? "Open" : STATUS_LABELS[status]) : tab === "ALL" ? "All" : tab === "COMPLIANCE" ? "With Compliance" : STATUS_LABELS[tab],
          Search: query.trim(),
        })} />
      </ListPageHeader>

      {notice && <Alert tone="success">{notice}</Alert>}

      <RecordList
        caption="Prospective clients"
        // No "Due soonest first" line under the heading (12 Dec 2026, the user: "remove this line").
        subtitle=""
        search={
          <label className="w-full max-w-md">
            <span className="sr-only">Search prospects</span>
            <TextInput
              id="prospect-search"
              value={query}
              placeholder="Search name, email, phone or P-number"
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(0);
              }}
            />
          </label>
        }
        // Beside the search box, as Start onboarding is on All clients: it is the work, not a way of reading it.
        action={mayCreate ? <Button onClick={() => setForm({ editing: null })}>Add Prospective Client</Button> : undefined}
        filters={
          <>
            {/* A dropdown, not a row of buttons (12 Dec 2026, the user: "instead of this give dropdown filter"), a little
                long ("make it little lengthy"). */}
            <label>
              <span className="sr-only">Which prospects</span>
              <SelectInput id="prospect-which" value={tab} className="w-auto min-w-44"
                onChange={(event) => { setTab(event.target.value as Tab); setPage(0); }}>
                {([["OPEN", "Open"], ["COMPLIANCE", "With Compliance"], ["DRAFT", "Drafts"], ["CONVERTED", "Converted"], ["LOST", "Inactive"], ["ALL", "All"]] as const).map(([id, label]) => (
                  <option key={id} value={id}>{label}</option>
                ))}
              </SelectInput>
            </label>
            {atOperations && (
              <label>
                <span className="sr-only">Operations</span>
                <SelectInput id="prospect-operations" value={mineInOps ? "me" : ""} className="w-auto"
                  onChange={(event) => { setMineInOps(event.target.value === "me"); setPage(0); }}>
                  <option value="">Every prospect</option>
                  <option value="me">Assigned to me</option>
                </SelectInput>
              </label>
            )}
            <ColumnPicker
              columns={COLUMNS.map((one) => ({ id: one.id, label: one.label }))}
              shown={new Set(view.shown)}
              onChange={(next) => {
                for (const one of COLUMNS) {
                  if (next.has(one.id) === view.hidden.includes(one.id)) view.toggle(one.id);
                }
              }}
              onReset={view.reset}
            />
          </>
        }
        filtered={filtered}
        onClear={() => {
          setQuery("");
          setStatus("OPEN");
          setMineInOps(false);
          setPage(0);
        }}
        banner={canAssignOps && selected.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-100 bg-primary-50 px-4 py-2.5">
            <p className="text-sm font-semibold text-primary-700" role="status">
              {selected.size === 1 ? "1 prospect selected" : `${selected.size} prospects selected`}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
                Clear selection
              </Button>
              <Button size="sm" onClick={() => setAssigningOps(rows.filter((row) => selected.has(row.id))
                .map((row) => ({ id: row.id, fullName: row.fullName, people: operationsOn(row.id),
                  byDefault: operations.data?.byDefault?.includes(row.id) })))}>
                <UsersRound aria-hidden="true" />
                Assign Ops
              </Button>
            </div>
          </div>
        )}
        head={
          <>
            {canAssignOps && (
              <th scope="col" className="w-10 py-3 pl-5">
                <input
                  type="checkbox"
                  aria-label="Select every prospect on this page"
                  checked={rows.length > 0 && rows.every((row) => selected.has(row.id))}
                  disabled={rows.length === 0}
                  onChange={(event) => setSelected(event.target.checked ? new Set(rows.map((row) => row.id)) : new Set())}
                  className="size-4 rounded border-line text-primary-600"
                />
              </th>
            )}
            <th scope="col" className="px-5 py-3 text-left font-semibold">P-Number</th>
            <th scope="col" className="px-4 py-3 text-left font-semibold">Client name</th>
            {show("type") && <th scope="col" className="px-4 py-3 text-left font-semibold">Client type</th>}
            {show("assigned") && <th scope="col" className="px-4 py-3 text-left font-semibold">Assigned to</th>}
            {show("operations") && <th scope="col" className="px-4 py-3 text-left font-semibold">Operations</th>}
            {show("next") && <th scope="col" className="px-4 py-3 text-left font-semibold">Next follow up</th>}
            {show("status") && <th scope="col" className="px-4 py-3 text-left font-semibold">Status</th>}
            {show("documents") && <th scope="col" className="px-4 py-3 text-left font-semibold">Documents</th>}
            {(show("compliance") || tab === "COMPLIANCE") && <th scope="col" className="px-4 py-3 text-left font-semibold">Compliance</th>}
            {show("createdBy") && <th scope="col" className="px-4 py-3 text-left font-semibold">Created by</th>}
            {show("updated") && <th scope="col" className="px-4 py-3 text-left font-semibold">Last updated</th>}
          </>
        }
        columns={2 + view.shown.length + (tab === "COMPLIANCE" && !show("compliance") ? 1 : 0) + (canAssignOps ? 1 : 0)}
        loading={prospects.isLoading}
        empty={rows.length > 0 ? undefined : filtered
          ? "No prospect matches what you searched for."
          : (mayCreate ? "No prospective clients yet. Add one with Add Prospective Client." : "No prospective clients yet.")}
        page={page}
        size={size}
        total={prospects.data?.total ?? 0}
        noun={["prospect", "prospects"]}
        onPage={setPage}
        onSize={(next) => {
          setSize(next);
          setPage(0);
        }}
      >
        {rows.map((row) => {
          // Waiting for Compliance's World-Check: listed, greyed, opened by nobody (10 Dec 2026). Stopped there, it opens
          // on its World-Check tab alone (11 Dec 2026).
          const locked = row.worldCheck === "PENDING";
          return (
          <tr
            key={row.id}
            onClick={locked ? undefined : () => open(row.id)}
            aria-disabled={locked || undefined}
            className={cn("border-t border-line", locked ? "bg-slate-50 text-ink-muted" : "cursor-pointer hover:bg-slate-50/60",
              opened === row.id && "bg-primary-50/60", selected.has(row.id) && "bg-primary-50/40")}
          >
            {canAssignOps && (
              <td className="w-10 py-3 pl-5" onClick={(event) => event.stopPropagation()}>
                <input
                  type="checkbox"
                  aria-label={`Select ${row.fullName}`}
                  checked={selected.has(row.id)}
                  onChange={(event) => {
                    const wanted = event.target.checked;
                    setSelected((current) => {
                      const next = new Set(current);
                      if (wanted) next.add(row.id);
                      else next.delete(row.id);
                      return next;
                    });
                  }}
                  className="size-4 rounded border-line text-primary-600"
                />
              </td>
            )}
            <td className="px-5 py-3 font-mono text-xs whitespace-nowrap text-ink-soft">{row.reference}</td>
            <td className={cn("px-4 py-3 font-semibold", locked ? "text-ink-muted" : "text-ink")}>
              {locked && <Lock aria-label="Locked" className="mr-1.5 inline size-3.5 -translate-y-px" />}
              {row.fullName}
              {/* Beside the name (14 Dec 2026, the user: "remove krdo ise bs esa kro red dot rdo client row p client name k
                  sath", then "the row on the dot should only come any doc asked my comp", then a warning sign in place of
                  the dot, mockup approved): something waits on the desk. Then what is new (19 Dec 2026): a green tick for
                  a go-ahead from Compliance, a red dot for the rest. */}
              {marked.has(row.id) && <ComplianceWaitingSign items={said.get(row.id) ?? []} />}
              <ProspectNewsMarks items={happened.get(row.id) ?? []} />
            </td>
            {show("type") && (
              <td className="px-4 py-3">{row.clientType === "ENTITY" ? "Entity" : "Individual"}</td>
            )}
            {show("assigned") && (
              <td className="px-4 py-3"><RmCell people={rmsOf(row)} /></td>
            )}
            {show("operations") && (
              <td className="px-4 py-3">
                <StaffWithName people={operationsOn(row.id)} desk="Operations people"
                  byDefault={operations.data?.byDefault?.includes(row.id)}
                  empty={{ label: "Not assigned", title: "No Operations person yet" }} />
              </td>
            )}
            {show("next") && (
              <td className={cn("px-4 py-3 whitespace-nowrap", row.overdue && "font-semibold text-red-700")}>
                {row.nextFollowUp ? `${formatDate(row.nextFollowUp)}${row.overdue ? " · Overdue" : ""}` : <span className="text-ink-muted">Not set</span>}
              </td>
            )}
            {show("status") && (
              <td className="px-4 py-3">
                {/* One short status (23 Nov 2026): the onboarding stage's name once documents are being collected;
                    before that the World-Check result (11 Dec 2026). */}
                {!locked && row.onboardingStage && row.onboardingStage !== "ONBOARDED" ? (
                  <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", ONBOARDING_STAGE_PILLS[row.onboardingStage])}>
                    {ONBOARDING_STAGE_LABELS[row.onboardingStage]}
                  </span>
                ) : (
                  <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", shownStatus(row.status, row.worldCheck).pill)}>
                    {shownStatus(row.status, row.worldCheck).label}
                  </span>
                )}
              </td>
            )}
            {show("documents") && (
              <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                {row.documentsRequired ? (
                  <span className={cn(row.documentsDone === row.documentsRequired ? "text-emerald-700" : "text-amber-800")}>
                    {row.documentsDone ?? 0} of {row.documentsRequired}
                  </span>
                ) : <span className="text-ink-muted">—</span>}
              </td>
            )}
            {(show("compliance") || tab === "COMPLIANCE") && (
              <td className="px-4 py-3 whitespace-nowrap">
                {row.toCheck > 0 ? <span className="font-semibold text-amber-800">{row.toCheck} to check</span>
                  : row.complianceStatus ? COMPLIANCE_LABELS[row.complianceStatus] ?? row.complianceStatus : <span className="text-ink-muted">Not sent</span>}
              </td>
            )}
            {show("createdBy") && (
              <td className="px-4 py-3 whitespace-nowrap">{row.createdBy ?? <span className="text-ink-muted">—</span>}</td>
            )}
            {show("updated") && (
              <td className="px-4 py-3 whitespace-nowrap">{row.updatedAt ? formatDate(row.updatedAt) : <span className="text-ink-muted">—</span>}</td>
            )}
          </tr>
          );
        })}
      </RecordList>

      <AssignOperationsDialog
        open={assigningOps !== null}
        records={assigningOps ?? []}
        kind="prospect"
        onClose={() => setAssigningOps(null)}
        onAssigned={(result) => {
          setAssigningOps(null);
          setSelected(new Set());
          setNotice(operationsNotice(result));
        }}
      />

      {form && (
        <ProspectForm
          open
          editing={form.editing}
          onlyMine={onlyMine}
          me={user.id}
          onClose={() => setForm(null)}
          onSaved={(saved) => {
            const added = form.editing ? undefined : saved.prospect.status === "DRAFT" ? "DRAFT" as const : "ADDED" as const;
            setForm(null);
            // Added, it goes to Compliance for World-Check and nobody opens it till then (10 Dec 2026): the list stays.
            if (saved.prospect.worldCheck === "PENDING") setNotice(withCompliance(saved.prospect.fullName));
            else open(saved.prospect.id, added);
          }}
        />
      )}
    </div>
  );
}

const COMPLIANCE_LABELS: Record<string, string> = {
  WITH_COMPLIANCE: "With Compliance",
  IN_REVIEW: "In review",
  MORE_DOCUMENTS: "Documents asked",
  REJECTED: "Rejected",
  ADMIN_REVIEW: "Admin sign-off",
  APPROVED: "Approved",
};

/** A prospect's relationship managers on the list (29 Nov 2026): their faces, the first one's name and how many more. */
function RmCell({ people }: { people: StaffMember[] }) {
  if (people.length === 0) return <span className="text-ink-muted">Nobody yet</span>;
  return (
    <span className="flex items-center gap-2 whitespace-nowrap">
      <StaffStack people={people} desk="relationship managers" />
      <span>
        {people[0]!.fullName}
        {people.length > 1 && <span className="text-ink-muted"> +{people.length - 1}</span>}
      </span>
    </span>
  );
}
