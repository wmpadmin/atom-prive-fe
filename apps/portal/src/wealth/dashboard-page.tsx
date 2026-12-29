import { ApiError } from "@atomprive/api-client";
import {
  useAccounts,
  useDashboard,
  useMe,
  useMyForms,
  useMyKyc,
  useMyProposals,
  useMyTickets,
  useReceived,
  useRequests,
  useWealthRequests,
  type AccountRow,
  type ClientProposalRow,
  type FamilyRequest,
  type Happening,
  type Me,
  type MyKyc,
  type PortalDashboard,
  type PortalFormRow,
  type RequestRow,
  type TicketRow,
  type WealthRequestRow,
  type YearByCategory,
} from "@atomprive/api-client/portal";
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  ChevronRight,
  FileSignature,
  FileText,
  Inbox,
  KeyRound,
  Landmark,
  Layers,
  LifeBuoy,
  LineChart,
  Mail,
  ShieldCheck,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { when } from "../lib/dates";
import { writeDay } from "../lib/display";
import { consentsWaiting, useTrustAccess, useViewer } from "../lib/trusts";
import { Card } from "./card";
import { ReportExport, type Report } from "./report-export";
import { RestatedNote } from "./restated-note";
import { shownDashboard, type Shown } from "./shown";
import { AllocationRing, ValueChart } from "./dashboard-charts";
import { percent, whole } from "./figures";
import { accessWaiting, formsPlace, formsWaiting, papersWaiting, proposalsWaiting, ticketsWaiting } from "./waiting";

/** How a KYC status reads to the client, and the colour of the pill it sits in. */
const KYC: Record<string, { label: string; tone: string }> = {
  APPROVED: { label: "Verified", tone: "bg-access-full-soft text-access-full-ink" },
  PENDING: { label: "Under review", tone: "bg-access-view-soft text-access-view-ink" },
  NOT_SUBMITTED: { label: "Not submitted", tone: "bg-canvas text-ink-soft" },
  REJECTED: { label: "Action needed", tone: "bg-access-none-soft text-access-none-ink" },
  EXPIRED: { label: "Expired", tone: "bg-access-none-soft text-access-none-ink" },
};

/**
 * What the KYC pill says. "Under review" only while everything asked for is with the firm: with a paper still to
 * come from the client it is theirs to act on, which is what the KYC screen tells them.
 */
function kycSaid(status: string, owed: number) {
  if (status === "PENDING" && owed > 0) return KYC.REJECTED!;
  return KYC[status] ?? KYC.NOT_SUBMITTED!;
}

const KIND_ICON: Record<string, LucideIcon> = {
  documents: FileText,
  forms: FileSignature,
  communications: Mail,
  kyc: ShieldCheck,
  access: KeyRound,
  family: Users,
  portfolio: LineChart,
};

function Tile({ icon: Icon, label, className = "", children }: { icon: LucideIcon; label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`flex min-w-0 items-center gap-3 bg-white px-5 py-4 ${className}`}>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="text-xs font-medium text-ink-muted">{label}</p>
        {children}
      </div>
    </div>
  );
}

function Money({ amount, currency }: { amount: number; currency: string }) {
  return <p className="mt-0.5 truncate text-xl font-bold text-ink tabular-nums">{written(amount, currency)}</p>;
}

/** The website can be live a few minutes before the server that sends this figure; until then it is a dash, not nought. */
function written(amount: number, currency: string) {
  return Number.isFinite(amount) ? whole(amount, currency) : "—";
}

/** What they owe, written without its minus: the label says it is owed. */
function owed(dashboard: PortalDashboard) {
  return Math.abs(dashboard.liabilities);
}

function Return({ value }: { value: number | null }) {
  const tone = value === null ? "text-ink-muted" : value >= 0 ? "text-access-full-ink" : "text-access-none-ink";
  return <p className={`mt-0.5 text-xl font-bold tabular-nums ${tone}`}>{value === null ? "—" : percent(value)}</p>;
}

/** The figures at the top. The line between two tiles is the grid's own colour, seen through the gap. */
function Figures({ dashboard, accounts, kyc }: { dashboard: PortalDashboard; accounts: number | undefined; kyc?: { label: string; tone: string } | null }) {
  const { currency } = dashboard;
  return (
    <div className="grid gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
      <Tile icon={Landmark} label="Net worth">
        <Money amount={dashboard.netWorth} currency={currency} />
      </Tile>
      <Tile icon={Layers} label="Total assets">
        <Money amount={dashboard.assets} currency={currency} />
      </Tile>
      <Tile icon={Banknote} label="Total liabilities">
        <Money amount={owed(dashboard)} currency={currency} />
      </Tile>
      <Tile icon={(dashboard.returnYearToDate ?? 0) >= 0 ? ArrowUpRight : ArrowDownRight} label="Total return (YTD)">
        <Return value={dashboard.returnYearToDate} />
      </Tile>
      {/* With no KYC beside it, it fills the row. */}
      <Tile icon={Wallet} label="Active accounts" className={kyc === undefined ? "sm:col-span-2" : undefined}>
        <p className="mt-0.5 text-xl font-bold text-ink tabular-nums">{accounts ?? "—"}</p>
      </Tile>
      {kyc !== undefined && (
        <Tile icon={ShieldCheck} label="KYC status">
          {kyc ? (
            <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${kyc.tone}`}>{kyc.label}</span>
          ) : (
            <span className="mt-1 block h-5 w-20 animate-pulse rounded-full bg-canvas" />
          )}
        </Tile>
      )}
    </div>
  );
}

/** How each category has done this year, best first; each bar is drawn against the largest move, up or down. */
function ByCategory({ year }: { year: YearByCategory | undefined }) {
  const lines = year?.lines ?? [];
  const most = Math.max(...lines.map((one) => Math.abs(one.percent)));
  const span = year?.to && `YTD to ${writeDay(year.to)}`;
  return (
    <Card title="Performance by category" action={span && <span className="text-xs font-medium text-ink-muted max-sm:hidden">{span}</span>}>
      {/* On a phone there is no room for it beside the title. */}
      {span && <p className="-mt-3 mb-4 text-xs font-medium text-ink-muted sm:hidden">{span}</p>}
      {lines.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-muted">Not on file yet.</p>
      ) : (
        <ul className="space-y-3">
          {lines.map((one) => (
            <li key={one.key} className="grid grid-cols-[7rem_1fr_3.75rem] items-center gap-3 text-xs sm:grid-cols-[11rem_1fr_4rem]">
              <span className="text-ink-soft">{one.name}</span>
              <span aria-hidden="true" className="h-3 overflow-hidden rounded-sm bg-primary-50">
                <span
                  className={`block h-full min-w-1 rounded-sm ${one.percent < 0 ? "bg-access-none-ink" : "bg-brand-900"}`}
                  style={{ width: `${most > 0 ? (Math.abs(one.percent) / most) * 100 : 0}%` }}
                />
              </span>
              <span className={`text-right font-bold tabular-nums ${one.percent < 0 ? "text-access-none-ink" : "text-ink"}`}>{percent(one.percent)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** What is waiting on the client. Each item goes to the screen that answers it. */
function Pending() {
  const access = useReceived<RequestRow[], ApiError>();
  const wealth = useWealthRequests<WealthRequestRow[], ApiError>();
  const joins = useRequests<FamilyRequest[], ApiError>();
  const proposals = useMyProposals<ClientProposalRow[], ApiError>();
  const kyc = useMyKyc<MyKyc, ApiError>();
  const forms = useMyForms<PortalFormRow[], ApiError>();
  const tickets = useMyTickets<TicketRow[], ApiError>();
  const read = [access, wealth, joins, proposals, kyc, forms, tickets];
  const onProposals = proposalsWaiting(proposals.data);
  const onKyc = papersWaiting(kyc.data?.papers);
  const toSign = formsWaiting(forms.data);
  const onForms = toSign.length;
  const onAccess = accessWaiting(access.data, wealth.data);
  const onJoins = (joins.data ?? []).length;
  const onTickets = ticketsWaiting(tickets.data);
  const onConsents = consentsWaiting(useTrustAccess().data).length;

  const items = [
    { count: onProposals, label: onProposals === 1 ? "Proposal" : "Proposals", hint: "to answer", icon: Inbox, to: "/new/proposals?tab=waiting" },
    { count: onKyc, label: onKyc === 1 ? "KYC document" : "KYC documents", hint: "to send", icon: ShieldCheck, to: "/new/kyc" },
    { count: onForms, label: onForms === 1 ? "Form" : "Forms", hint: "to sign", icon: FileSignature, to: formsPlace(toSign) },
    { count: onConsents, label: onConsents === 1 ? "Trust consent" : "Trust consents", hint: "to sign", icon: Users, to: "/new/trust-access" },
    { count: onAccess, label: onAccess === 1 ? "Access request" : "Access requests", hint: "to answer", icon: KeyRound, to: "/new/access-requests?tab=incoming" },
    { count: onJoins, label: onJoins === 1 ? "Family invitation" : "Family invitations", hint: "to answer", icon: UserPlus, to: "/requests" },
    { count: onTickets, label: onTickets === 1 ? "Support ticket" : "Support tickets", hint: "to answer", icon: LifeBuoy, to: "/new/support" },
  ].filter((one) => one.count > 0);

  return (
    <Card title="Pending for you">
      {items.length === 0 && read.some((one) => one.isPending) ? (
        <div className="h-16 animate-pulse rounded-xl bg-canvas" />
      ) : items.length === 0 && read.some((one) => one.isError) ? (
        <p className="py-6 text-center text-sm text-access-none-ink">This could not be loaded. Refresh the page to try again.</p>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-muted">Nothing is waiting on you.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {items.map((one) => (
            <li key={one.label}>
              <Link to={one.to} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:bg-sidebar">
                <span className="flex size-10 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                  <one.icon aria-hidden="true" className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg leading-tight font-bold text-ink tabular-nums">{one.count}</span>
                  <span className="block truncate text-xs text-ink-muted">
                    {one.label} {one.hint}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-4 text-ink-muted" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Recent({ activity }: { activity: Happening[] }) {
  return (
    <Card title="Recent activity" action={<Link to="/new/activity" className="text-xs font-semibold text-primary-700 hover:underline">View all</Link>}>
      {activity.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-muted">Nothing has happened on your account yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {activity.map((one, index) => {
            const Icon = KIND_ICON[one.kind] ?? ShieldCheck;
            return (
              <li key={`${one.at}-${index}`} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-ink">{one.title}</p>
                  <p className="text-xs text-ink-muted">{one.detail}</p>
                </div>
                <span className="shrink-0 text-xs whitespace-nowrap text-ink-muted">{when(one.day ?? one.at)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/** The day the figures are from: the last one the portfolio was valued on. */
function lastValued(dashboard: PortalDashboard) {
  return dashboard.valueThisYear.at(-1)?.on;
}

/** The dashboard as its report: its figures, the allocation, each category's year, the value by day and what has happened. */
function dashboardReport(dashboard: PortalDashboard, accounts: number | undefined, kyc: { label: string } | null | undefined): Report {
  const money = (value: number) => written(value, dashboard.currency);
  const year = dashboard.byCategory;
  return {
    screen: "Dashboard",
    subtitle: `Your wealth overview, in ${dashboard.currency}.`,
    asOf: lastValued(dashboard),
    figures: [
      { label: "Net worth", value: money(dashboard.netWorth) },
      { label: "Total assets", value: money(dashboard.assets) },
      { label: "Total liabilities", value: money(owed(dashboard)) },
      { label: "Total return (YTD)", value: dashboard.returnYearToDate === null ? "-" : percent(dashboard.returnYearToDate) },
      { label: "Active accounts", value: accounts === undefined ? "-" : String(accounts) },
      ...(kyc === undefined ? [] : [{ label: "KYC status", value: kyc?.label ?? "-" }]),
    ],
    sections: [
      { title: "Asset allocation", parts: dashboard.allocation.map((one) => ({ label: one.name, value: one.value })), format: money },
      ...(year?.to ? [{ title: "Performance by category", head: ["Category", `YTD to ${writeDay(year.to)}`], rows: year.lines.map((one) => [one.name, percent(one.percent)]) }] : []),
      { title: "Portfolio performance", head: ["Date", `Value (${dashboard.currency})`], rows: dashboard.valueThisYear.map((one) => [writeDay(one.on), one.value]), format: money },
      ...(kyc === undefined ? [] : [{ title: "Recent activity", wide: true, head: ["When", "What", "Detail"], rows: dashboard.activity.map((one) => [when(one.day ?? one.at), one.title, one.detail]) }]),
    ],
  };
}

export function DashboardPage() {
  const me = useMe<Me, ApiError>();
  const dashboard = useDashboard<Shown<PortalDashboard>, ApiError>({ query: { select: shownDashboard } });
  const accounts = useAccounts<AccountRow[], ApiError>();
  // A trust's beneficiary sees the portfolio alone, and what is pending is for whoever answers it.
  const { person, acts, consentOnly } = useViewer();
  const papers = useMyKyc<MyKyc, ApiError>({ query: { enabled: !consentOnly } });
  const firstName = (person ?? me.data?.fullName)?.split(/\s+/)[0] ?? "";
  const mine = accounts.data?.filter((one) => one.mine).length;
  const asOf = dashboard.data && lastValued(dashboard.data);
  const kyc = consentOnly ? undefined : !dashboard.data || papers.isPending ? null : kycSaid(dashboard.data.kycStatus, papersWaiting(papers.data?.papers));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[1.625rem] font-bold text-balance text-ink">Welcome{firstName ? `, ${firstName}` : ""}</h1>
          {asOf && <p className="mt-1 text-sm text-ink-muted">As of {writeDay(asOf)}</p>}
          <RestatedNote heldIn={dashboard.data?.heldIn} shownIn={dashboard.data?.currency} />
        </div>
        {dashboard.data && <ReportExport build={() => dashboardReport(dashboard.data!, mine, kyc)} />}
      </header>

      {dashboard.isError ? (
        <p className="rounded-2xl border border-line bg-white p-6 text-sm text-access-none-ink">
          Your dashboard could not be loaded. Refresh the page to try again.
        </p>
      ) : !dashboard.data ? (
        <div className="h-96 animate-pulse rounded-2xl bg-white/60" />
      ) : (
        <>
          <Figures dashboard={dashboard.data} accounts={mine} kyc={kyc} />
          <div className="grid gap-5 lg:grid-cols-3">
            <Card title="Portfolio performance" className="lg:col-span-2" action={<span className="text-xs font-medium text-ink-muted">This year · {dashboard.data.currency}</span>}>
              <ValueChart points={dashboard.data.valueThisYear} currency={dashboard.data.currency} />
            </Card>
            <Card title="Asset allocation">
              <AllocationRing slices={dashboard.data.allocation} currency={dashboard.data.currency} />
            </Card>
          </div>
          <div className={consentOnly ? undefined : "grid gap-5 lg:grid-cols-2"}>
            <div className="space-y-5">
              <ByCategory year={dashboard.data.byCategory} />
              {acts && <Pending />}
            </div>
            {!consentOnly && <Recent activity={dashboard.data.activity} />}
          </div>
        </>
      )}
    </div>
  );
}
