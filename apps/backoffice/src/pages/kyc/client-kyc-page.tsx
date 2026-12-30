import { ApiError, http } from "@atomprive/api-client";
import {
  getGetProspectDocumentsQueryKey,
  getGetProspectWealthQueryKey,
  getReadKycDocumentUrl,
  useBackToTheList,
  useExceptOneClient,
  useGetClientKycFile,
  useGetProspectDocuments,
  useGetProspectWealth,
  type ClientKycFile,
  type ClientPaperRow,
  type DocumentsView,
  type KycDocumentRow,
  type KycRequirement,
  type WealthView,
} from "@atomprive/api-client/backoffice";
import { Alert, Avatar, Badge, Button, Dialog, Field, TextArea, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Check, ChevronLeft, ExternalLink } from "lucide-react";
import { Fragment, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { ColumnPicker } from "../../components/column-picker";
import { ViewTabs } from "../../components/view-tabs";
import { useColumnDrag } from "../../lib/column-drag";
import { useTableView } from "../../lib/table-view";
import { openApiFile } from "../../lib/download";
import { formatDate } from "../../lib/labels";
import { kycStatusLabels, kycStatusTones } from "../clients/client-labels";
import { useStaffUser } from "../../auth/session";
import { clientLine, fileMark, pageCount, reviewStateLabels, reviewStateTones } from "./kyc-labels";
import { paperLabels, paperWaitsOn } from "./kyc-labels-review";
import { DecidedBy, PutOnFileBy } from "./kyc-who";
import { UploadKycDialog } from "./upload-kyc-dialog";
import { HOW_OFTEN, useClientFreshCopies, type FreshCopy } from "./fresh-copies";
import { hasAnyAuthority, hasAuthority, UPLOADS_CLIENT_DOCUMENTS } from "../../lib/permissions";
import { shortTitle } from "../../lib/short-title";
import { WealthTables, type WealthDecision } from "../prospects/prospect-wealth";
import { ONBOARDING_STAGE_LABELS, ONBOARDING_STAGE_PILLS, type OnboardingStage } from "../prospects/prospect-labels";
import { toFormErrors } from "../../lib/api-errors";
import { DecideSeveral, TickBox } from "./decide-several";
import { useKycNews, useMarkKycOpened } from "./kyc-news";
import { NewTag } from "./kyc-news-marks";
import { HolderFormsCard } from "./holder-forms-card";
import { ReadyForDecision } from "./ready-for-decision";
import { holderWord } from "../prospects/holder-count";
import { useProspectForms } from "../prospects/prospect-forms-api";
import { formsStanding, papersStanding, placesOf, wealthStanding } from "./section-order";
import { AskPaperDialog, ProspectAskedLines } from "../prospects/paper-asks";

/** One holder of a shared account, with how their papers stand (8 Dec 2026). Read by shape until the API client is next generated. */
type KycHolder = { customerId: string; name: string; primary: boolean; approved: number; awaiting: number; role?: string | null };
type WithHolders = ClientKycFile & { holders?: KycHolder[]; prospectId?: string | null };

/**
 * A paper awaiting a decision that is Compliance's to make (10 Dec 2026): a prospect's only once the desk has sent it, so
 * Approve all never takes in a paper the server would refuse. `withCompliance` is read by shape until the API client is
 * next generated; an older server without it counts every paper awaiting review.
 */
function withCompliance(row: KycDocumentRow) {
  return row.reviewState === "AWAITING_REVIEW" && (row as KycDocumentRow & { withCompliance?: boolean }).withCompliance !== false;
}

/** Where a client's file can be opened from, so Back returns to the screen the reader actually left. */
const CAME_FROM: Record<string, { to: string; label: string }> = {
  queue: { to: "/kyc", label: "KYC review queue" },
  review: { to: "/kyc-documents", label: "KYC document review" },
  documents: { to: "/client-documents", label: "Client documents" },
  dashboard: { to: "/dashboard", label: "Dashboard" },
};

/** The longest a reason can be, as the API allows. */
/**
 * One client's KYC pack and the decision on it. A paper is judged against the rest of what they have handed
 * over, so the whole file is here; the decision applies to the one document chosen, and the reason given is
 * shown to the client when it is turned down (#83).
 */
/** One column of the pack a reader may move: its heading, and what it draws on a row. */
type Column = {
  id: string;
  label: string;
  nowrap?: boolean;
  tone?: string;
  cell: (row: KycDocumentRow) => ReactNode;
};

/**
 * The columns a reader may move and take off, in the order the firm wrote them.
 *
 * <p>The document itself is not among them: every row here is one paper of this one client's, so a row
 * that does not name the paper names nothing. The way through to reading it is, because it has a heading
 * of its own — and a reader who takes it off still opens any paper by clicking its row.
 */
const MOVABLE: Column[] = [
  {
    // What the paper IS, as against what the file is called. A client sends "scan_01.pdf" and a firm
    // needs to know it is a passport; the two were one cell, with the kind in small grey type under the
    // file name, so the thing being decided on was the thing hardest to read down the page.
    id: "kind",
    label: "What it is",
    nowrap: true,
    // Cut to its main words (4 Dec 2026), the full title on hover.
    cell: (row) => <span className="font-medium text-ink" title={row.kindTitle}>{shortTitle(row.kindTitle)}</span>,
  },
  {
    id: "uploaded",
    label: "Uploaded",
    // "25 min ago" and "by WMP Admin" each on one line (10 Dec 2026): squeezed, they broke over three.
    nowrap: true,
    tone: "text-ink-soft",
    cell: (row) => <PutOnFileBy at={row.uploadedAt} by={row.uploadedByName} />,
  },
  {
    id: "status",
    label: "Status",
    // Wide enough for "WMP Admin · 10 Dec 2026, 19:35" on one line (10 Dec 2026): at 89 px it broke over five, the
    // remark under it.
    cell: (row) => (
      <div className="min-w-44">
        <Badge tone={reviewStateTones[row.reviewState]}>{reviewStateLabels[row.reviewState]}</Badge>
        <p className="mt-1 max-w-sm text-2xs leading-relaxed text-ink-muted">
          <DecidedBy
            by={row.decidedByName}
            at={row.decidedAt}
            reason={row.decisionReason}
          >
            Nobody has decided on it yet
          </DecidedBy>
        </p>
      </div>
    ),
  },
  {
    id: "expires",
    label: "Expires",
    nowrap: true,
    tone: "text-ink-soft",
    cell: (row) => (row.expiresOn ? formatDate(row.expiresOn) : "—"),
  },
  {
    id: "action",
    label: "Action",
    cell: (row) => (
      // Served through the API so that every look is recorded against the client.
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation();
          void openApiFile(`/api${getReadKycDocumentUrl(row.id).replace("/api", "")}`, row.fileName);
        }}
        className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline"
      >
        Open in a tab
        <ExternalLink aria-hidden="true" className="size-3.5" />
      </button>
    ),
  },
];

/** When a paper last moved: its decision, or its upload while nobody has decided on it (13 Dec 2026). */
function lastMoved(row: KycDocumentRow): number {
  return Math.max(Date.parse(row.uploadedAt), row.decidedAt ? Date.parse(row.decidedAt) : 0);
}

export function ClientKycPage() {
  const { customerId = "" } = useParams();
  const file = useGetClientKycFile<ClientKycFile, ApiError>(customerId, {
    query: { enabled: Boolean(customerId) },
  });
  // Still a prospect (10 Dec 2026): the header gives where the onboarding stands, not the KYC read off the papers, which
  // says Approved once every paper is, before Compliance's final decision and the Admin's sign-off (the user's choice).
  const prospectId = file.data?.prospectId ?? "";
  const onboarding = useGetProspectDocuments<DocumentsView, ApiError>(prospectId, { query: { enabled: Boolean(prospectId) } });
  const stage = prospectId ? (onboarding.data?.stage as OnboardingStage | undefined) : undefined;
  // Opened: nothing here is new to this Compliance reader any more (9 Dec 2026).
  useMarkKycOpened(customerId);
  // The other holders' tabs say when something came in for them since this reader last opened them (13 Dec 2026, the
  // user: "if there are more than 1 ah toh jiske doc aye yaha indcator aye").
  const newHolders = new Set(useKycNews().data?.holders ?? []);
  // Set when a decision was just recorded on a document's own screen and this page was returned to.
  const decided = (useLocation().state as { decided?: boolean } | null)?.decided === true;
  const [search] = useSearchParams();
  const from = search.get("from");
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  // Putting a paper on file is Compliance's for any client and a relationship manager's for their own.
  const mayAdd = hasAnyAuthority(useStaffUser(), ...UPLOADS_CLIENT_DOCUMENTS);
  // Departing from the firm's own checklist for one client is Compliance's, like signing the KYC off: the
  // relationship manager who puts the papers on file does not decide which of them are owed.
  const keepsTheChecklist = hasAuthority(useStaffUser(), "APPROVE_ONBOARDING:CHANGE");
  // Asking for a paper by a date (13 Dec 2026, mockup approved) is Compliance's, on their own desk, while the prospect is
  // still being onboarded: it holds nothing up, so any stage before they are a client or rejected.
  const onComplianceDesk = useStaffUser().activeRole === "COMPLIANCE";
  const [asking, setAsking] = useState(false);
  const queryClient = useQueryClient();

  // Last decided first (13 Dec 2026, the user: "yaha bhi last in first out lga do, time based", then "By last
  // decision"); a paper nobody has decided on yet goes by when it was uploaded, so a new one is on top too.
  const documents = [...(file.data?.documents ?? [])].sort((one, other) => lastMoved(other) - lastMoved(one));
  const waiting = documents.filter(withCompliance);
  // Papers ticked to decide together (9 Dec 2026), this holder's only: another holder's tab starts with none.
  const [ticked, setTicked] = useState<{ holder: string; ids: string[] }>({ holder: "", ids: [] });
  const chosen = waiting.filter((one) => ticked.holder === customerId && ticked.ids.includes(one.id));
  const tick = (ids: string[]) => setTicked({ holder: customerId, ids });
  const [together, setTogether] = useState<{ approve: boolean; papers: KycDocumentRow[] }>();
  const [decidedTogether, setDecidedTogether] = useState<{ holder: string; said: string }>();
  // Read before the pack has arrived, because how this reader has arranged it is a thing about them and
  // not about the fetch — a hook React sees on one render and not the next is a hook it cannot keep in
  // order.
  const view = useTableView("client-kyc-documents", MOVABLE.map((one) => one.id));
  const drag = useColumnDrag(view);
  const byId = new Map(MOVABLE.map((one) => [one.id, one]));
  const shownColumns = view.shown.map((id) => byId.get(id)).filter((one) => one !== undefined);
  // Read here too, for where the papers, wealth table and forms stand (13 Dec 2026); the same reads as their cards make.
  const wealthView = useGetProspectWealth<WealthView, ApiError>(prospectId, { query: { enabled: Boolean(prospectId) } });
  const formsView = useProspectForms(prospectId, Boolean(prospectId));

  if (!file.data) {
    return (
      <div className="space-y-4">
        <BackLink />
        {file.isError ? <Alert tone="danger">{file.error.message}</Alert> : <p className="text-sm text-ink-muted">Loading the client's pack…</p>}
      </div>
    );
  }

  // Everyone on a shared account (8 Dec 2026). The heading names the account by the holder it is in the name of,
  // whichever holder's file is open; the rest of the page is the open holder's own.
  const holders = (file.data as WithHolders).holders ?? [];
  const shown = holders.find((one) => one.customerId === file.data.customerId);
  const accountName = holders.find((one) => one.primary)?.name ?? file.data.clientName;
  // What waits on Compliance first, the one sent last on top; the decided below, the latest decision first; what was
  // never sent last (13 Dec 2026, the user: "agar maine doc approve krdiye to doc niche chale jaye and wealth upar aye").
  // This holder's table and forms picked as their cards pick them.
  const wealthTable = holders.length > 1
    ? wealthView.data?.holders.find((one) => (one as { customerId?: string | null }).customerId === customerId)
    : wealthView.data?.holders[0];
  // Somebody around a trust has documents only (28 Dec 2026): the forms are the trust's.
  const aroundATrust = Boolean(shown?.role) && !shown?.primary;
  const formsHolder = formsView.data?.holders.find((one) => one.customerId === customerId)
    ?? (!aroundATrust && (formsView.data?.entity || formsView.data?.holders.length === 1) ? formsView.data?.holders[0] : undefined);
  const place = placesOf({
    papers: papersStanding(documents, waiting),
    wealth: wealthStanding(wealthTable),
    forms: formsStanding((formsHolder?.forms ?? []).filter((one) => one.asked)),
  });

  return (
    <div className="space-y-6">
      {/* The back link stays with the heading while the page scrolls (13 Dec 2026, the user: "kyc review queue ya back
          wale button scroll nhi hone chahiye"): both sit in the one sticky header. */}
      <header className="space-y-6">
        <BackLink />

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-white px-6 py-5">
          <div className="flex items-center gap-3">
            <Avatar name={accountName} photo={shown?.primary === false ? undefined : file.data.clientPhoto} />
            <div>
              <h1 className="text-[1.625rem] font-bold">{accountName}</h1>
              <p className="mt-0.5 text-xs text-ink-muted">
                {shown && !shown.primary ? `${shown.name} · ${holderWord(shown)} · ` : ""}
                {clientLine(file.data)}
                {file.data.advisorName ? ` · relationship manager ${file.data.advisorName}` : ""}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {file.data.prospectId ? (
              <div className="text-right">
                <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Onboarding</p>
                {stage && (
                  <span className={cn("inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", ONBOARDING_STAGE_PILLS[stage])}>
                    {ONBOARDING_STAGE_LABELS[stage]}
                  </span>
                )}
              </div>
            ) : (
              <div className="text-right">
                <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">KYC</p>
                <Badge tone={kycStatusTones[file.data.kycStatus]}>{kycStatusLabels[file.data.kycStatus]}</Badge>
              </div>
            )}
            {keepsTheChecklist && onComplianceDesk && stage && stage !== "ONBOARDED" && stage !== "REJECTED" && (
              <Button variant="secondary" onClick={() => setAsking(true)}>
                <CalendarClock aria-hidden="true" />Ask for a document by a date
              </Button>
            )}
            {/* Reading a client's papers and adding to them are different permissions: Operations read
                every client's to service them and add to none. A button that only ever came back refused
                is worse than no button. */}
            {mayAdd && (
              // No plus before the word. "Add" already says what the button does, and the glyph beside it
              // says it a second time.
              <Button onClick={() => setAdding(true)}>Add a document</Button>
            )}
          </div>
          {/* One tab per holder of a shared account (8 Dec 2026), as on the prospect's Documents tab: each joint holder's
              KYC file is their own, opened here under the account. */}
          {holders.length > 1 && (
            <nav role="tablist" aria-label="Whose KYC" className="-mx-6 -mb-5 flex basis-full flex-wrap border-t border-line px-6">
              {holders.map((one) => {
                const on = one.customerId === file.data.customerId;
                // No "N approved" count (13 Dec 2026, the user: "23 approved wala text hta do"); waiting and nothing sent stay.
                const badge = one.awaiting > 0 ? <Badge tone="info">{one.awaiting} awaiting review</Badge>
                  : one.approved > 0 ? null : <Badge tone="warning">nothing sent</Badge>;
                return (
                  <Link key={one.customerId} role="tab" aria-selected={on} replace
                    to={{ pathname: `/kyc/${one.customerId}`, search: search.toString() ? `?${search.toString()}` : "" }}
                    className={cn("-mb-px border-b-[3px] px-4 pt-3 pb-2.5", on ? "border-primary-600" : "border-transparent hover:border-line")}>
                    <span className={cn("flex items-center gap-2 text-sm font-bold", on ? "text-primary-700" : "text-ink-soft")}>
                      {one.name}
                      {!on && newHolders.has(one.customerId) && <NewTag />}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted">
                      <span>{holderWord(one)}{badge && " ·"}</span>
                      {badge}
                    </span>
                  </Link>
                );
              })}
            </nav>
          )}
        </div>
      </header>

      <UploadKycDialog
        customerId={customerId}
        clientName={file.data.clientName}
        open={adding}
        onClose={() => setAdding(false)}
      />

      {asking && onboarding.data && (
        <AskPaperDialog holders={onboarding.data.holders}
          chosen={onboarding.data.holders.find((one) => one.customerId === customerId) ?? onboarding.data.holders[0]}
          onClose={() => setAsking(false)}
          onDone={() => {
            setAsking(false);
            void queryClient.invalidateQueries({ queryKey: getGetProspectDocumentsQueryKey(prospectId) });
          }} />
      )}

      {/* What Compliance asked for by a date with no file yet, every holder's, as on the prospect's page (13 Dec 2026). */}
      {prospectId && stage !== "ONBOARDED" && <ProspectAskedLines prospectId={prospectId} enabled mayUpload={false} />}

      {/* Returned to from a document's own screen, where the decision was recorded. What it was is on the
          document's own row below, and where the client now stands is in the badge above. */}
      {decided && (
        <Alert tone="success">
          {file.data.prospectId ? "Recorded." : <>Recorded. {file.data.clientName}'s KYC now stands at{" "}
            {kycStatusLabels[file.data.kycStatus].toLowerCase()}.</>}
        </Alert>
      )}

      {decidedTogether?.holder === customerId && <Alert tone="success">{decidedTogether.said}</Alert>}

      {together && (
        <DecideSeveral approve={together.approve} papers={together.papers}
          holderName={shown?.name ?? file.data.clientName}
          onClose={() => setTogether(undefined)}
          onDone={(count) => {
            setDecidedTogether({ holder: customerId,
              said: `${together.approve ? "Approved" : "Rejected"} ${count} paper${count === 1 ? "" : "s"}.` });
            setTogether(undefined);
            tick([]);
          }} />
      )}

      {(file.data.checklist.length > 0 || file.data.exceptions.length > 0) && (
        <Checklist
          customerId={file.data.customerId}
          clientName={file.data.clientName}
          checklist={file.data.checklist}
          exceptions={file.data.exceptions}
          keepsTheChecklist={keepsTheChecklist}
        />
      )}

      <div className="flex flex-col gap-6">
      <section className="rounded-2xl border border-line bg-white" style={{ order: place.papers }}>
        <div className="flex flex-wrap items-start justify-between gap-3 px-6 pt-5">
          <div>
            <h2 className="text-base font-bold">Documents on file</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Choose a document to decide on · {waiting.length} awaiting review
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {keepsTheChecklist && waiting.length > 0 && (
              <Button size="sm" onClick={() => setTogether({ approve: true, papers: waiting })}>
                <Check aria-hidden="true" />Approve all ({waiting.length})
              </Button>
            )}
            <ViewTabs
              views={view.views}
              current={view.current}
              edited={view.current === null ? view.arranged : view.changed}
              onPick={(name) => (name === null ? view.reset() : view.apply(name))}
              onSave={view.saveAs}
              onDelete={view.remove}
              firstLabel="Everything on file"
            />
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
        </div>
        {chosen.length > 0 && (
          <div className="mx-6 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-200 bg-primary-50 px-4 py-2 text-sm">
            <span>
              <span className="font-bold">{chosen.length} selected</span>
              {" · "}
              <button type="button" className="font-semibold text-primary-700 hover:underline" onClick={() => tick([])}>
                Clear
              </button>
            </span>
            <span className="flex gap-2">
              <Button size="sm" variant="secondary" className="text-red-700"
                onClick={() => setTogether({ approve: false, papers: chosen })}>
                Reject selected ({chosen.length})
              </Button>
              <Button size="sm" onClick={() => setTogether({ approve: true, papers: chosen })}>
                <Check aria-hidden="true" />Approve selected ({chosen.length})
              </Button>
            </span>
          </div>
        )}
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
                {keepsTheChecklist && waiting.length > 0 && (
                  <th scope="col" className="w-10 py-3 pl-6">
                    <TickBox label="Select every paper awaiting review"
                      checked={chosen.length === waiting.length}
                      partly={chosen.length > 0 && chosen.length < waiting.length}
                      onChange={(on) => tick(on ? waiting.map((one) => one.id) : [])} />
                  </th>
                )}
                <th scope="col" className={cn("py-3 pr-4", keepsTheChecklist && waiting.length > 0 ? "pl-2" : "pl-6")}>Document</th>
                {shownColumns.map((column, at) => (
                  <th
                    key={column.id}
                    scope="col"
                    {...drag.headingProps(column.id)}
                    className={cn(
                      "cursor-grab touch-none px-4 py-3 select-none",
                      column.nowrap && "whitespace-nowrap",
                      at === shownColumns.length - 1 && "pr-6",
                      drag.dragging === column.id && "cursor-grabbing opacity-40",
                      drag.over === column.id && "bg-primary-50",
                    )}
                    title={`Drag to move ${column.label}`}
                  >
                    {column.label}
                    <span className="sr-only">
                      , column {at + 1} of {shownColumns.length}. Use the Columns button to move or hide it.
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {documents.length === 0 && (
                <tr>
                  <td colSpan={shownColumns.length + 2} className="px-6 py-10 text-center text-ink-muted">
                    Nothing on file for this client yet.
                  </td>
                </tr>
              )}
              {documents.map((row) => (
                <Fragment key={row.id}>
                <tr
                  // A document is read on its own screen, where it has the room: any of them opens, decided
                  // on or not, because a decision already taken is still worth reading back.
                  onClick={() => void navigate(`/kyc/${customerId}/documents/${row.id}${from ? `?from=${from}` : ""}`)}
                  className={cn("cursor-pointer hover:bg-slate-50/60", chosen.some((one) => one.id === row.id) && "bg-primary-50/60")}
                >
                  {keepsTheChecklist && waiting.length > 0 && (
                    <td className="w-10 py-3 pl-6">
                      {withCompliance(row) && (
                        <TickBox label={`Select ${row.kindTitle}`} checked={chosen.some((one) => one.id === row.id)}
                          onChange={(on) => tick(on ? [...chosen.map((one) => one.id), row.id]
                            : chosen.filter((one) => one.id !== row.id).map((one) => one.id))} />
                      )}
                    </td>
                  )}
                  <td className={cn("py-3 pr-4", keepsTheChecklist && waiting.length > 0 ? "pl-2" : "pl-6")}>
                    <div className="flex items-center gap-3">
                      <span className="grid h-8 w-10 shrink-0 place-items-center rounded-md border border-line bg-slate-50 text-2xs font-bold text-ink-soft">
                        {fileMark(row.contentType)}
                      </span>
                      {/* Capped (10 Dec 2026): a long file name ("Check if the prospect is already a subscriber….pdf") held
                          the column at 665 px and squeezed Uploaded and Status; cut with the full name on hover. */}
                      <div className="min-w-0 max-w-64">
                        <span className="block truncate font-semibold" title={row.fileName}>{row.fileName}</span>
                        <span className="block truncate text-xs text-ink-muted">
                          {row.reference ? `${row.reference} · ` : ""}{pageCount(row.pages)}
                        </span>
                      </div>
                    </div>
                  </td>
                  {/* The cells in the order the headings are in, out of the one list that holds both. */}
                  {shownColumns.map((column, at) => (
                    <td
                      key={column.id}
                      className={cn(
                        "px-4 py-3",
                        column.nowrap && "whitespace-nowrap",
                        at === shownColumns.length - 1 && "pr-6",
                        column.tone,
                      )}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* This holder's own wealth table (8 Dec 2026), while they are onboarding. */}
      <div className="space-y-6 empty:hidden" style={{ order: place.wealth }}>
        {(file.data as WithHolders).prospectId && (
          <HolderWealth prospectId={(file.data as WithHolders).prospectId as string} customerId={file.data.customerId}
            several={holders.length > 1} accountName={accountName} />
        )}
      </div>
      {/* This holder's risk questionnaire and self-certification (11 Dec 2026), each decided on its own. */}
      <div className="space-y-6 empty:hidden" style={{ order: place.forms }}>
        {(file.data as WithHolders).prospectId && !aroundATrust && (
          <HolderFormsCard prospectId={(file.data as WithHolders).prospectId as string} customerId={file.data.customerId} />
        )}
      </div>
      </div>
      {/* Right after the last approval, the pop-up that takes Compliance to their final decision (13 Dec 2026). */}
      {prospectId && <ReadyForDecision prospectId={prospectId} cameBack={decided} />}
    </div>
  );
}

/**
 * One holder's wealth table on their KYC tab (8 Dec 2026), read only: once it has gone to Compliance; before then, only
 * that it hasn't been sent. With one holder, the prospect's only table. Compliance approve it with a remark, or reject
 * it with a reason, on its own, as they do a paper (8 Dec 2026, the user: "own Approve", "approve with remarks"; the
 * remark a must, as on a paper).
 */
function HolderWealth({ prospectId, customerId, several, accountName }: {
  prospectId: string;
  customerId: string;
  several: boolean;
  accountName: string;
}) {
  const user = useStaffUser();
  const mayDecide = hasAuthority(user, "APPROVE_ONBOARDING:CHANGE");
  const queryClient = useQueryClient();
  const wealth = useGetProspectWealth<WealthView, ApiError>(prospectId);
  const [deciding, setDeciding] = useState<"approve" | "reject">();
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const view = wealth.data;
  async function decide(holderId: string, approve: boolean) {
    setBusy(true);
    setProblem(undefined);
    try {
      await http(`/api/backoffice/prospects/${prospectId}/wealth/${holderId}/decision`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verified: approve, reason: why.trim() }),
      });
      setDeciding(undefined);
      setWhy("");
      void queryClient.invalidateQueries({ queryKey: getGetProspectWealthQueryKey(prospectId) });
      void queryClient.invalidateQueries({ queryKey: ["prospect-approval-readiness", prospectId] });
    } catch (caught) {
      const said = toFormErrors(caught);
      setProblem(said.form ?? said.fields?.reason ?? "That couldn't be saved.");
    } finally {
      setBusy(false);
    }
  }
  if (wealth.isError) return <p className="text-sm text-red-700">The wealth table couldn't be loaded.</p>;
  if (!view) return null;
  // Read by shape until the API client is next generated.
  const theirs = several
    ? view.holders.filter((one) => (one as { customerId?: string | null }).customerId === customerId)
    : view.holders;
  const table = theirs[0];
  if (!table) return null;
  // Not sent yet: the heading over its own table box, as the Forms card (12 Dec 2026, mockup approved: "Yes, build it").
  if (!(table as { sentAt?: string | null }).sentAt) {
    return (
      <section aria-labelledby={`wealth-${table.holderId}`} className="rounded-2xl border border-line bg-white px-6 py-5">
        <h2 id={`wealth-${table.holderId}`} className="text-base font-bold">
          Source of income and wealth accumulation · {table.name}
        </h2>
        <div className="mt-3 overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="bg-canvas text-left text-xs tracking-wide text-ink-muted uppercase">
              <tr>
                <th className="px-4 py-2 font-semibold">Wealth table</th>
                <th className="px-4 py-2 font-semibold">Sent</th>
                <th className="px-4 py-2 font-semibold">Remark</th>
                <th className="px-4 py-2 text-right font-semibold">Decision</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-line align-top">
                <td className="px-4 py-3 font-semibold">{table.name}&rsquo;s wealth table</td>
                <td className="px-4 py-3 text-ink-muted">Not sent</td>
                <td className="px-4 py-3 text-ink-muted">—</td>
                <td className="px-4 py-3 text-right">
                  <Badge tone="warning">{table.periods.length > 0 ? "Not sent yet" : "Not filled"}</Badge>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    );
  }
  // When and by whom, with the remark or reason, sit in the box under the heading.
  const decided = (table as typeof table & WealthDecision).decision;
  const aside = decided === "APPROVED" ? <Badge tone="success">Approved</Badge>
    : decided === "REJECTED" ? <Badge tone="danger">Rejected</Badge>
    : (
      <>
        <Badge tone="info">With Compliance</Badge>
        {mayDecide && (
          <>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setDeciding("reject")}>Reject</Button>
            <Button size="sm" disabled={busy} onClick={() => setDeciding("approve")}>
              <Check aria-hidden="true" />Approve
            </Button>
          </>
        )}
      </>
    );
  const approving = deciding === "approve";
  const close = () => { setDeciding(undefined); setWhy(""); setProblem(undefined); };
  return (
    <>
      {problem && !deciding && <Alert tone="danger">{problem}</Alert>}
      <WealthTables prospectId={prospectId} prospectName={accountName} view={{ ...view, holders: [table] }} editable={false}
        aside={aside} reviewing />
      <Dialog open={Boolean(deciding)} title={`${approving ? "Approve" : "Reject"} ${table.name}'s wealth table`}
        onClose={close}>
        <div className="space-y-3">
          {problem && <Alert tone="danger">{problem}</Alert>}
          <Field id="wealth-decision-why" label={approving ? "Remarks" : "Reason"}>
            <TextArea id="wealth-decision-why" rows={3} maxLength={1000} value={why}
              onChange={(event) => setWhy(event.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>Cancel</Button>
            <Button variant={approving ? "primary" : "danger"} disabled={busy || !why.trim()}
              onClick={() => void decide(table.holderId, approving)}>
              {approving && <Check aria-hidden="true" />}{busy ? "Saving…" : approving ? "Approve" : "Reject"}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}

/**
 * What this client's KYC waits on, and where each of it has got to.
 *
 * <p>Where their KYC stands is read off their papers rather than set by hand, so a client stays pending until
 * every paper here is on file and approved — this is the list that says why. A tick alone would not: a paper
 * nobody has sent is chased, one waiting on Compliance is read, one sent back is waited on, and one that has
 * run out is asked for again. Each says which it is, and whose move it is.
 */
function Checklist({
  customerId,
  clientName,
  checklist,
  exceptions,
  keepsTheChecklist,
}: {
  customerId: string;
  clientName: string;
  checklist: KycRequirement[];
  exceptions: ClientPaperRow[];
  keepsTheChecklist: boolean;
}) {
  const stillToCome = checklist.filter((one) => !one.settled);
  const ours = stillToCome.filter((one) => paperWaitsOn[one.stands] === "compliance");
  // How often each paper is asked and when it is next due (26 Nov 2026): a flag only, the KYC's own reading is unchanged.
  const freshCopies = useClientFreshCopies(customerId);
  const freshOf = new Map((freshCopies.data ?? []).map((one) => [one.paperId, one]));
  const overdue = (freshCopies.data ?? []).filter((one) => one.due === "OVERDUE").length;
  const dueSoon = (freshCopies.data ?? []).filter((one) => one.due === "DUE_SOON" || one.due === "AFTER_ONBOARDING").length;
  const excused = exceptions.filter((one) => !one.required);
  const reasons = new Map(exceptions.map((one) => [one.paperId, one.why]));

  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries();
  /** The paper a reason is being given for, and which way round it is being decided. */
  const [deciding, setDeciding] = useState<{ paperId: string; title: string } | null>(null);
  const lift = useBackToTheList<ApiError>({ mutation: { onSuccess: refresh } });

  return (
    <section className="rounded-2xl border border-line bg-white px-6 py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-base font-bold">What the KYC waits on</h2>
        <p className="text-sm font-semibold tabular-nums text-ink-soft">
          {checklist.length - stillToCome.length} of {checklist.length} in
        </p>
      </div>
      <p className="mt-0.5 text-xs text-ink-muted">
        {stillToCome.length === 0
          ? "Every paper on the checklist is in and approved."
          : `${stillToCome.length} still to come${ours.length > 0 ? `, ${ours.length} of them with Compliance` : ""} · the KYC reads as approved once every one of these is on file and approved`}
        {overdue + dueSoon > 0 && ` · ${[overdue ? `${overdue} fresh cop${overdue === 1 ? "y" : "ies"} overdue` : null,
          dueSoon ? `${dueSoon} due soon` : null].filter(Boolean).join(", ")}`}
      </p>
      {lift.isError && <div className="mt-3"><Alert tone="danger">{lift.error.message}</Alert></div>}
      <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {checklist.map((one) => (
          <li
            key={one.paperId}
            className={cn(
              "flex items-start gap-2.5 rounded-xl border px-3 py-2.5",
              freshOf.get(one.paperId)?.due === "OVERDUE" ? "border-red-200 bg-red-50"
                : freshOf.get(one.paperId)?.due === "DUE_SOON" ? "border-amber-200 bg-amber-50"
                : one.settled ? "border-emerald-200 bg-emerald-50" : "border-line bg-slate-50",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border",
                one.settled ? "border-emerald-600 bg-emerald-600 text-on-accent" : "border-line bg-white",
              )}
            >
              {one.settled && <Check className="size-3" strokeWidth={3} />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-ink">
                {one.kindTitle}
                {/* Asked of this client in particular, rather than of everybody of their kind. Unmarked,
                    a reader has no way to tell the firm's own checklist from a departure from it. */}
                {one.exceptional && <span className="text-2xs font-semibold text-primary-600"> · asked of them</span>}
              </span>
              <span className="block text-2xs text-ink-muted">
                {paperLabels[one.stands]}
                {/* Whose move it is, where it is anybody's. An approved paper is nobody's move. */}
                {paperWaitsOn[one.stands] === "client" && " · waiting on the client"}
                {paperWaitsOn[one.stands] === "compliance" && " · waiting on Compliance"}
              </span>
              {one.expiresOn && (
                <span className="block text-2xs text-ink-muted">
                  {one.stands === "EXPIRED" ? "Ran out " : "Runs out "}
                  {formatDate(one.expiresOn)}
                </span>
              )}
              <FreshCopyNote line={freshOf.get(one.paperId)} />
              {one.exceptional && reasons.get(one.paperId) && (
                <span className="mt-0.5 block text-2xs text-ink-soft italic">{reasons.get(one.paperId)}</span>
              )}
              {keepsTheChecklist && (
                <button
                  type="button"
                  disabled={lift.isPending}
                  onClick={() =>
                    one.exceptional
                      ? lift.mutate({ customerId, paperId: one.paperId })
                      : setDeciding({ paperId: one.paperId, title: one.kindTitle })
                  }
                  className="mt-1.5 text-2xs font-semibold text-ink-muted hover:text-primary-700 hover:underline disabled:opacity-50"
                >
                  {one.exceptional ? "Stop asking for this" : "Excuse this client"}
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>

      {excused.length > 0 && (
        <div className="mt-4 rounded-xl border border-dashed border-line px-4 py-3">
          <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">
            Excused · not waited on for this client
          </p>
          <ul className="mt-2 space-y-1.5">
            {excused.map((one) => (
              <li key={one.paperId} className="flex flex-wrap items-baseline gap-x-2 text-sm">
                <span className="font-medium text-ink-soft line-through">{one.title}</span>
                {one.why && <span className="text-xs text-ink-muted italic">{one.why}</span>}
                <span className="text-2xs text-ink-muted">
                  {one.decidedBy ? `${one.decidedBy}, ` : ""}
                  {formatDate(one.decidedAt.slice(0, 10))}
                </span>
                {keepsTheChecklist && (
                  <button
                    type="button"
                    disabled={lift.isPending}
                    onClick={() => lift.mutate({ customerId, paperId: one.paperId })}
                    className="text-2xs font-semibold text-primary-700 hover:underline disabled:opacity-50"
                  >
                    Ask for it after all
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Asking one client for a paper their kind does not owe was offered here and is not any more. What
          the firm asks of a kind of client is kept on its own screen; a second way in, on one client's
          file, is a second place the answer can come from. Excusing a client stays — that is a departure
          the file itself has to carry, and the strip above is where it is read and put back. */}

      <WhyThisClient
        deciding={deciding}
        customerId={customerId}
        clientName={clientName}
        onClose={() => setDeciding(null)}
        onSaved={() => {
          setDeciding(null);
          refresh();
        }}
      />
    </section>
  );
}

/**
 * Why this client is being treated differently from the rest of their kind.
 *
 * <p>Offered rather than demanded. It was demanded at first, on the ground that an exception nobody wrote
 * down is one nobody can answer for; a box that has to be filled to get past it is a box that gets filled
 * with a full stop, and the firm decided otherwise.
 */
/**
 * How often a paper is asked and when next (26 Nov 2026): "Once a year · next due 14 Jan 2027", or flagged in amber when
 * due within 30 days and in red once overdue, with when the RM was reminded. Nothing for a paper asked once before
 * onboarding.
 */
function FreshCopyNote({ line }: { line: FreshCopy | undefined }) {
  if (!line || line.frequency === "ONCE_BEFORE_ONBOARDING") return null;
  const reminded = line.reminded.length > 0 ? ` · RM reminded ${line.reminded.map((one) => formatDate(one)).join(", ")}` : "";
  if (line.due === "OVERDUE" || line.due === "DUE_SOON" || line.due === "AFTER_ONBOARDING") {
    return (
      <span className={cn("block text-2xs font-semibold", line.due === "OVERDUE" ? "text-red-700"
        : line.due === "AFTER_ONBOARDING" ? "text-primary-700" : "text-amber-800")}>
        {line.due === "OVERDUE" && line.dueOn ? `Overdue since ${formatDate(line.dueOn)} · fresh copy not in`
          : line.due === "AFTER_ONBOARDING" ? "Asked once after onboarding · due now"
          : line.dueOn ? `Due again ${formatDate(line.dueOn)}` : ""}
        {reminded}
      </span>
    );
  }
  return (
    <span className="block text-2xs text-ink-muted">
      {HOW_OFTEN[line.frequency]}{line.dueOn ? ` · next due ${formatDate(line.dueOn)}` : ""}
    </span>
  );
}

function WhyThisClient({
  deciding,
  customerId,
  clientName,
  onClose,
  onSaved,
}: {
  deciding: { paperId: string; title: string } | null;
  customerId: string;
  clientName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [why, setWhy] = useState("");
  const except = useExceptOneClient<ApiError>({ mutation: { onSuccess: onSaved } });

  return (
    <Dialog
      open={deciding !== null}
      title={deciding ? `Excuse ${clientName} ${deciding.title.toLowerCase()}?` : ""}
      description="Their kind of client owes this. Excusing it stops their KYC waiting on it — nobody else's changes."
      onClose={() => {
        setWhy("");
        except.reset();
        onClose();
      }}
    >
      <div className="space-y-3">
        {except.isError && <Alert tone="danger">{except.error.message}</Alert>}
        <Field
          id="exception-why"
          label="Why"
          hint="Optional. Whoever reads this file in a year will have only what is written here."
        >
          <TextArea
            id="exception-why"
            rows={3}
            maxLength={500}
            value={why}
            onChange={(event) => setWhy(event.target.value)}
            placeholder="Already held under the family trust."
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setWhy("");
              except.reset();
              onClose();
            }}
          >
            Cancel
          </Button>
          <Button
            disabled={except.isPending || !deciding}
            onClick={() => {
              if (!deciding) return;
              except.mutate({
                customerId,
                // The API's switch goes both ways — true asks a client for a paper their kind does not owe,
                // false excuses one their kind does. This screen only ever excuses: asking for an extra paper
                // was taken off it, and what a kind of client owes is kept on What KYC asks for.
                data: { paperId: deciding.paperId, required: false, why: why.trim() || null },
              });
              setWhy("");
            }}
          >
            Excuse it
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Back where they came from: Compliance from the review queue, a relationship manager from their own clients. */
function BackLink() {
  const user = useStaffUser();
  // A client's file is opened from the review queue to see why they are not ready, from the document review
  // to decide on what they sent, and from Client documents to add to their file. Each says which, so Back
  // returns there instead of to whichever one the reader's permissions happen to favour — which sent
  // anybody who came from Client documents off to a screen they had not been on.
  const { customerId = "" } = useParams();
  const [search] = useSearchParams();
  const came = CAME_FROM[search.get("from") ?? ""];
  // Nothing in the address said where this was opened from — a bookmark, or a pasted link. Back then has to
  // name a screen this reader can actually get to, which is not the same as one they may read: the document
  // review is guarded on APPROVE_ONBOARDING:CHANGE, and Operations hold that permission only as VIEW_ONLY.
  // Asking for :VIEW here sent them back to a screen that is not on their menu and that the API refuses.
  const decides = hasAuthority(user, "APPROVE_ONBOARDING:CHANGE");
  const files = hasAnyAuthority(user, ...UPLOADS_CLIENT_DOCUMENTS);
  const fallback = decides
    ? { to: "/kyc-documents", label: "KYC document review" }
    : files
      ? { to: "/client-documents", label: "Client documents" }
      : { to: `/clients/${customerId}`, label: "The client" };
  const { to, label } = came ?? fallback;
  return (
    <Link to={to} className="inline-flex items-center gap-1 text-sm font-medium text-ink-muted hover:text-primary-700">
      <ChevronLeft aria-hidden="true" className="size-4" />
      {label}
    </Link>
  );
}
