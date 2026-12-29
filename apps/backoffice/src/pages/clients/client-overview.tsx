import { ApiError } from "@atomprive/api-client";
import {
  useGetClientAttribution,
  useGetClientKycFile,
  useGetClientOverview,
  useGetClientPortfolio,
  useListClientBankAccounts,
  useListClientChecklist,
  useRiskProfileReview,
  type RiskReview,
  type Attribution,
  type BankAccountRow,
  type ClientChecklist,
  type ClientKycFile,
  type ClientOverview,
  type CustomerDetail,
  type ExportSheet,
  type OverviewReportRequest,
  getClientOverviewReportUrl,
  type PortfolioStanding,
  type StaffMember,
} from "@atomprive/api-client/backoffice";
import { Badge, Button, SelectInput, StaffAvatar, cn, useProtectFile } from "@atomprive/ui";
import {
  BarChart3,
  CalendarDays,
  ChartLine,
  Coins,
  ExternalLink,
  Info,
  FileText,
  Landmark,
  Network,
  PencilLine,
  ShieldCheck,
  UserRound,
  UserRoundCog,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Children, isValidElement, useState, type ReactNode } from "react";
import { useStaffUser } from "../../auth/session";
import { useBookPanel } from "../../components/book-panel";
import { opens } from "../portfolios/figure-opens";
import { countryName } from "../../lib/countries";
import { ProfileTabs } from "./client-profile";
import { useProfileTabs } from "./client-profile-data";
import { formatDate } from "../../lib/labels";
import { formatMobileNumber } from "../../lib/mobile-numbers";
import { isoDay, short, signedPercent } from "../book/book-figures";
import { CategoryChart } from "../book/overview-charts";
import { column, downloadWorkbook, row, workbookName } from "../book/overview-export";
import { ReportMenu } from "../layout/report";
import { saveLockedPost } from "../../lib/download";
import {
  chooseClientDownloadPassword, clientDownloadPasswordKey, DOWNLOAD_PASSWORD_LABELS, useClientDownloadPassword,
  type DownloadPasswordKind,
} from "../../lib/download-passwords";
import { reviewStateLabels } from "../kyc/kyc-labels";
import { AssignOperationsDialog } from "./assign-operations-dialog";
import { ByDefaultTag } from "./staff-stack";
import { accountTypeLabels, bankAccountStatus } from "./bank-account-labels";
import { clientKindLabels, kycStatusLabels, kycStatusTones, oneLine } from "./client-labels";
import {
  OPERATIONS_KEY,
  operationsNotice,
  removeOperationsFromClient,
  useOperationsAssigned,
} from "./operations-assignments";
import { trustFileOf, useTrustRoles } from "./trust-people";

/** The tabs this overview links on to. */
export type OverviewLink = "family" | "advisors" | "portfolioManagers" | "banks" | "holdings" | "documents" | "activity";

const PROFILES: Record<string, string> = {
  CONSERVATIVE: "Conservative",
  BALANCED: "Balanced",
  AGGRESSIVE: "Aggressive",
  // A client profiled on the earlier questionnaire keeps the word they signed until they are profiled again.
  MODERATE: "Moderate (earlier questionnaire)",
  BALANCE: "Balance (earlier questionnaire)",
  GROWTH: "Growth (earlier questionnaire)",
};

/** A whole figure with the currency in front, the way the tiles across the top read: AUD 12,450,000. */
function whole(currency: string, amount: number) {
  return `${currency} ${amount.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

/** Years and months since a day: 7 years 11 months. */
function since(day: string, today: Date) {
  const start = new Date(day);
  let months = (today.getFullYear() - start.getFullYear()) * 12 + today.getMonth() - start.getMonth();
  if (today.getDate() < start.getDate()) months -= 1;
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const parts = [years > 0 && `${years} year${years === 1 ? "" : "s"}`, `${rest} month${rest === 1 ? "" : "s"}`].filter(Boolean);
  return parts.join(" ");
}

function ageOn(birth: string, today: Date) {
  const born = new Date(birth);
  let age = today.getFullYear() - born.getFullYear();
  if (today.getMonth() < born.getMonth() || (today.getMonth() === born.getMonth() && today.getDate() < born.getDate())) age -= 1;
  return age;
}

/**
 * Everything the overview reads about a client, in one place: the tab draws it and Generate report writes it down,
 * so the file says what the screen says.
 */
function useOverviewFacts(detail: CustomerDetail) {
  const { client, family, application } = detail;
  const today = new Date();
  const todayIso = isoDay(today);
  const yearStart = isoDay(new Date(today.getFullYear(), 0, 1));
  const quiet = { query: { retry: false } };

  const year = useGetClientOverview<ClientOverview, ApiError>(client.id, { from: yearStart, to: todayIso }, quiet);
  const attribution = useGetClientAttribution<Attribution, ApiError>(client.id, { from: yearStart }, quiet);
  const standing = useGetClientPortfolio<PortfolioStanding, ApiError>(client.id, quiet);
  const kyc = useGetClientKycFile<ClientKycFile, ApiError>(client.id, quiet);
  const forms = useListClientChecklist<ClientChecklist, ApiError>(client.id, quiet);
  const banks = useListClientBankAccounts<BankAccountRow[], ApiError>(client.id, quiet);
  const review = useRiskProfileReview<RiskReview, ApiError>(client.id, quiet);
  const trust = trustFileOf(detail);
  const stakeholders = useTrustRoles(trust);

  const overview = year.data;
  const ccy = overview?.currency ?? standing.data?.currency ?? "";
  const gained = attribution.data ? attribution.data.change - attribution.data.paidIn + attribution.data.takenOut : null;
  const gainedShare =
    attribution.data && gained !== null && attribution.data.opening > 0 ? (gained / attribution.data.opening) * 100 : null;
  const holder = application?.holders?.find((one) => one.fullName === client.fullName) ?? application?.holders?.[0] ?? null;
  // An entity's own line where it has one; otherwise every country on the self-certification, the holder's for a person
  // (1 Dec 2026).
  const taxResidences = application?.entity
    ? application.entity.selfCertification?.taxResidences
    : holder?.details?.taxResidences;
  const taxResidency = application?.entity?.taxResidency
    ? countryName(application.entity.taxResidency)
    : (taxResidences ?? []).flatMap((one) => (one.country ? [countryName(one.country)] : [])).join(", ") || null;
  const me = family.find((one) => one.id === client.id);
  const linked = new Set([...family.map((one) => one.id), ...client.heldWith.map((one) => one.id)]);
  linked.delete(client.id);
  // The portfolio's reading where they have one; otherwise their own profile, the one Compliance approved on the
  // prospect's Forms tab included (13 Dec 2026), so a client with no portfolio yet isn't "Not set".
  const riskProfile = standing.data?.riskMatch?.clientProfile ?? review.data?.profile ?? null;
  const documents = [
    ...(kyc.data?.documents ?? []).map((one) => ({
      id: one.id,
      name: one.kindTitle,
      category: "KYC",
      on: one.uploadedAt,
      state: reviewStateLabels[one.reviewState],
    })),
    ...(forms.data?.forms ?? []).map((one) => ({
      id: `${one.kind}-${one.title}`,
      name: one.title,
      category: "Form",
      on: one.submittedAt ?? one.requestedOn,
      state: null,
    })),
  ].sort((a, b) => (b.on ?? "").localeCompare(a.on ?? ""));
  const accounts = banks.data ?? [];
  return {
    today, year, overview, ccy, attribution, gained, gainedShare, holder, me, linked, riskProfile,
    documents, accounts, kyc, forms, banks, application, taxResidency, riskReview: review.data ?? null,
    // A trust has these around it and no family (29 Dec 2026); null for any other client.
    stakeholders: trust ? stakeholders : null,
  };
}

/**
 * Where the onboarding stands, in the words its badge uses. A client who came from a prospect is Completed (13 Dec 2026,
 * the user picked "Completed"): Compliance approved them and the Admin signed their agreement there, and the old
 * onboarding form under them is never sent, so it would read Draft for good.
 */
function onboardingWords(
  onboarding: CustomerDetail["onboarding"],
  onboardedFrom: string | null,
): { label: string; tone: "success" | "info" | "warning" | "neutral" } {
  if (onboarding === null || onboardedFrom !== null || onboarding.signOff === "APPROVED") return { label: "Completed", tone: "success" };
  if (onboarding.signOff === "AWAITING") return { label: "With Compliance", tone: "info" };
  if (onboarding.signOff === "RETURNED") return { label: "Sent back", tone: "warning" };
  return { label: onboarding.submitted ? onboarding.currentStage : "Draft", tone: "neutral" };
}

const STATUS_WORDS: Record<string, string> = { ACTIVE: "Active", DEACTIVATED: "Deactivated", ARCHIVED: "Archived" };

/** What kind of holder this client is in their family. */
function accessWords(me: CustomerDetail["family"][number] | undefined) {
  return me?.primaryHolder ? "Primary holder" : me?.accountHolder ? "Joint holder" : me ? "Family member" : "Primary holder";
}

/**
 * The client at a glance: what they are worth and how it is doing across the top, who they are and how their money
 * is spread under it, then the people, the compliance record and the family, and last what is linked, what has
 * happened and what is on file.
 */
export function ClientOverviewTab({
  detail,
  canEdit,
  onEdit,
  onOpen,
  extra,
  arranging,
  onDoneArranging,
}: {
  detail: CustomerDetail;
  canEdit: boolean;
  onEdit: () => void;
  onOpen: (tab: OverviewLink) => void;
  /** Panels the page adds under the overview's own, each a card on the same board. */
  extra: { id: string; node: ReactNode }[];
  /** Whether the cards are being moved and resized, which is started from the Edit client menu. */
  arranging: boolean;
  onDoneArranging: () => void;
}) {
  const { client, advisors, portfolioManagers, family, familyGroup, activity, onboarding } = detail;
  const facts = useOverviewFacts(detail);
  const { today, year, overview, ccy, attribution, gained, gainedShare, me, linked, riskProfile } = facts;
  const riskReview = facts.riskReview;
  const { documents, accounts, kyc, forms, banks, stakeholders } = facts;
  const panel = useBookPanel();
  const name = client.fullName;
  const shareOf = (value: number) => (overview && overview.marketValue !== 0 ? `${((value / overview.marketValue) * 100).toFixed(2)}%` : "—");
  const byClass = overview ? overview.byAssetClass : [];
  const showValue = () =>
    panel?.({
      name,
      figure: {
        label: "Total portfolio value",
        value: overview ? whole(ccy, overview.marketValue) : undefined,
        note: "Today's value of the managed portfolio, by asset class.",
        facts: attribution.data?.changeShare != null ? [{ label: "Change YTD", value: signedPercent(attribution.data.changeShare) }] : undefined,
        chart: byClass.length ? { title: "By asset class", data: { shape: "shares", items: byClass.map((one) => ({ name: one.name, value: one.value })) }, kind: "donut", format: "money", currency: ccy || undefined } : undefined,
        table: { columns: ["Asset class", "Value", "Share"], rows: byClass.map((one) => [one.name, whole(ccy, one.value), shareOf(one.value)]),
          total: overview ? ["Total", whole(ccy, overview.marketValue), "100%"] : undefined },
      },
    });
  const showReturn = () => {
    const line = overview?.performance ?? [];
    panel?.({
      name,
      figure: {
        label: "Total return (YTD)",
        value: overview?.twrYearToDate != null ? `${overview.twrYearToDate.toFixed(1)}%` : undefined,
        note: "Time-weighted return since the start of the year, read off the daily valuations.",
        chart: line.length > 1 ? { title: "Return so far this year", data: { shape: "series", categories: line.map((one) => formatDate(one.on)), series: [{ name: "TWR", values: line.map((one) => one.value) }] }, kind: "line", format: "percent" } : undefined,
        table: { columns: ["Day", "Return"], rows: line.slice(-10).reverse().map((one) => [formatDate(one.on), signedPercent(one.value)]), title: "Latest days" },
      },
    });
  };
  const showGain = () => {
    const a = attribution.data;
    panel?.({
      name,
      figure: {
        label: "Gain / loss (YTD)",
        value: gained !== null ? whole(ccy, gained) : undefined,
        note: "Attribution: the change in value, less what was paid in, plus what was taken out.",
        facts: a ? [
          { label: "Opening", value: whole(ccy, a.opening) },
          { label: "Change", value: whole(ccy, a.change) },
          { label: "Paid in", value: whole(ccy, a.paidIn) },
          { label: "Taken out", value: whole(ccy, a.takenOut) },
        ] : undefined,
        table: a ? { columns: ["Step", "Amount"], rows: [
          ["Opening", whole(ccy, a.opening)], ["Change", whole(ccy, a.change)], ["Less paid in", whole(ccy, -a.paidIn)], ["Plus taken out", whole(ccy, a.takenOut)],
        ], total: ["Gain / loss", gained !== null ? whole(ccy, gained) : null] } : undefined,
      },
    });
  };
  const showAccounts = () =>
    panel?.({
      name,
      figure: {
        label: "No. of accounts",
        value: String(client.linkedAccounts),
        note: "The bank accounts linked to this client.",
        table: { columns: ["Account", "No.", "Ccy", "Status"], rows: accounts.map((one) => [
          one.nickname ?? `${one.bankName} ${accountTypeLabels[one.accountType]}`, `•••• ${one.lastFour}`, one.currency, bankAccountStatus(one.status).label,
        ]) },
      },
    });
  const showIncome = () =>
    panel?.({ name, figure: { label: "Income (YTD)", value: "Not tracked yet", note: "Dividends, coupons and interest are not recorded yet, so income cannot be shown." } });
  const showSince = () =>
    panel?.({
      name,
      figure: {
        label: "Relationship since",
        value: formatDate(client.registeredAt),
        note: "The day the client was registered with the firm.",
        facts: [
          { label: "Joined", value: formatDate(client.registeredAt) },
          { label: "Length", value: since(client.registeredAt, today) },
          { label: "Client type", value: clientKindLabels[client.clientType] },
          { label: "Client code", value: client.code },
        ],
      },
    });
  const showSlice = (key: string, label: string, value: number) => {
    const rest = key === "OTHERS" ? [...byClass].sort((a, b) => b.value - a.value).slice(3) : [];
    panel?.({
      name,
      figure: {
        label: "Asset allocation",
        value: whole(ccy, value),
        note: `${label}: its share of today's managed portfolio.`,
        facts: [{ label: "Share", value: shareOf(value) }, { label: "Amount", value: whole(ccy, value) }],
        table: rest.length ? { columns: ["Asset class", "Value", "Share"], rows: rest.map((one) => [one.name, whole(ccy, one.value), shareOf(one.value)]) } : undefined,
      },
    });
  };

  return (
    <OverviewBoard extra={extra} arranging={arranging} onDone={onDoneArranging}>
      {/* What they are worth and how it is going, read before anything else. */}
      <Cell id="kpis">
        <div className="grid h-full grid-cols-2 content-start gap-4 overflow-y-auto md:grid-cols-3 xl:grid-cols-6">
          <Kpi
            icon={UserRound}
            label="Total portfolio value"
            onOpen={panel ? showValue : undefined}
            value={overview ? whole(ccy, overview.marketValue) : null}
            note={attribution.data?.changeShare != null ? <Change value={attribution.data.changeShare} after="YTD" /> : undefined}
          />
          <Kpi
            icon={BarChart3}
            label="Total return"
            onOpen={panel ? showReturn : undefined}
            value={overview?.twrYearToDate != null ? `${overview.twrYearToDate.toFixed(1)}%` : null}
            note={<span className="text-ink-muted">YTD</span>}
          />
          <Kpi icon={Coins} label="Income (YTD)" value={null} missing="Not tracked yet" onOpen={panel ? showIncome : undefined} />
          <Kpi
            icon={ChartLine}
            label="Gain / loss (YTD)"
            onOpen={panel ? showGain : undefined}
            value={gained !== null ? whole(ccy, gained) : null}
            note={gainedShare !== null ? <Change value={gainedShare} /> : undefined}
          />
          <Kpi icon={Landmark} label="No. of accounts" value={String(client.linkedAccounts)} onOpen={panel ? showAccounts : undefined} />
          <Kpi
            icon={CalendarDays}
            label="Relationship since"
            onOpen={panel ? showSince : undefined}
            value={formatDate(client.registeredAt)}
            note={<span className="text-ink-muted">({since(client.registeredAt, today)})</span>}
          />
        </div>
      </Cell>

      <Card
        id="profile"
        title="Client profile"
        action={
          canEdit ? (
            <IconButton label="Edit the profile" onClick={onEdit}>
              <PencilLine />
            </IconButton>
          ) : undefined
        }
      >
        <ClientProfileBody detail={detail} />
      </Card>

      <Card
        id="allocation"
        title={
          <span className="flex items-center gap-1.5">
            Asset allocation
            <span title="Today's value of each asset class in the managed portfolio" className="text-ink-muted">
              <Info aria-hidden="true" className="size-4" />
            </span>
          </span>
        }
        action={
          <IconButton label="Open the holdings" onClick={() => onOpen("holdings")}>
            <ExternalLink />
          </IconButton>
        }
      >
        {overview && overview.byAssetClass.length > 0 ? (
          <div className="@container flex flex-1 items-center">
            <div className="w-full">
              <CategoryChart
                ring={{ size: 150, centre: `${ccy} ${short(overview.marketValue)}`, amount: (value) => `${ccy} ${short(value)}` }}
                rows={overview.byAssetClass.map((one) => ({
                  key: one.key,
                  label: one.name,
                  value: one.value,
                }))}
                type="PIE"
                format={(value) => whole(ccy, value)}
                classes={[]}
                label="Asset allocation"
                onPick={panel ? (one) => showSlice(one.key, one.label, one.value) : undefined}
              />
            </div>
          </div>
        ) : (
          <Empty>{year.isPending ? "Reading the portfolio…" : "No holdings on file yet."}</Empty>
        )}
      </Card>

      <Card id="relations" title="Key relationships">
        <ul className="divide-y divide-line text-sm">
          <Relation
            icon={UserRoundCog}
            label="Relationship manager"
            people={advisors.map((one) => one.advisor)}
            onOpen={() => onOpen("advisors")}
          />
          <Relation
            icon={UserRound}
            label="Portfolio manager"
            people={portfolioManagers.map((one) => one.manager)}
            onOpen={() => onOpen("portfolioManagers")}
          />
          <OperationsRelation client={client} />
        </ul>
      </Card>

      <Card id="compliance" title="Onboarding & compliance">
        <ul className="divide-y divide-line text-sm">
          <Row icon={ShieldCheck} label="Onboarding status">
            <Badge tone={onboardingWords(onboarding, detail.onboardedFrom).tone}>{onboardingWords(onboarding, detail.onboardedFrom).label}</Badge>
          </Row>
          <Row icon={ShieldCheck} label="KYC status">
            <Badge tone={kycStatusTones[client.kycStatus]}>{kycStatusLabels[client.kycStatus]}</Badge>
          </Row>
          <Row icon={ShieldCheck} label="Risk profile">
            {riskProfile ? <Badge tone="info">{PROFILES[riskProfile] ?? riskProfile}</Badge> : <Missing>Not set</Missing>}
          </Row>
          <Row icon={CalendarDays} label="Risk profile review">
            {riskReview?.nextReviewOn ? (
              <span className={cn("font-semibold", riskReview.standing === "OVERDUE" ? "text-danger" : riskReview.standing === "DUE_SOON" && "text-amber-700")}>
                {formatDate(riskReview.nextReviewOn)}
                {riskReview.standing === "OVERDUE" ? " · overdue" : riskReview.standing === "DUE_SOON" ? " · due soon" : ""}
              </span>
            ) : (
              <Missing>Not profiled</Missing>
            )}
          </Row>
        </ul>
      </Card>

      <Card
        id="family"
        title={stakeholders ? "Stakeholders" : "Family & access"}
        action={
          <IconButton label={stakeholders ? "Open the stakeholders" : "Open the family group"} onClick={() => onOpen("family")}>
            <ExternalLink />
          </IconButton>
        }
      >
        {stakeholders ? <StakeholderRows of={stakeholders} /> : (
        <ul className="divide-y divide-line text-sm">
          <Row icon={Users} label="Family group">
            {familyGroup ? <span className="font-semibold">{familyGroup.name}</span> : <Missing>None</Missing>}
          </Row>
          <Row icon={Users} label="Family members">
            <span className="font-semibold">{familyGroup?.members ?? family.length}</span>
          </Row>
          <Row icon={UserRound} label="Access type">
            <span className="font-semibold">
              {accessWords(me)}
            </span>
          </Row>
          <Row icon={Network} label="Linked clients">
            <span className="font-semibold">{linked.size}</span>
          </Row>
        </ul>
        )}
      </Card>

      <Card id="banks" title={`Bank accounts (${accounts.length})`} action={<ViewAll onClick={() => onOpen("banks")} />}>
        {accounts.length === 0 ? (
          <Empty>{banks.isPending ? "Reading the accounts…" : "No bank account linked yet."}</Empty>
        ) : (
          <table className="w-full table-fixed text-sm">
            <colgroup>
              <col />
              <col className="w-[5.5rem]" />
              <col className="w-12" />
              <col className="w-[5.5rem]" />
            </colgroup>
            <thead>
              <tr className="border-b border-line text-left text-2xs font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase">
                <th scope="col" className="py-2 pr-2">
                  Account
                </th>
                <th scope="col" className="px-2 py-2">
                  No.
                </th>
                <th scope="col" className="px-2 py-2">
                  Ccy
                </th>
                <th scope="col" className="py-2 pl-2">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {accounts.slice(0, 4).map((one) => {
                const status = bankAccountStatus(one.status);
                return (
                  <tr key={one.id}>
                    <td className="truncate py-2.5 pr-2" title={one.bankName}>
                      {one.nickname ?? `${one.bankName} ${accountTypeLabels[one.accountType]}`}
                    </td>
                    <td className="px-2 py-2.5 whitespace-nowrap tabular-nums">•••• {one.lastFour}</td>
                    <td className="px-2 py-2.5">{one.currency}</td>
                    <td className="py-2.5 pl-2">
                      <Badge tone={status.tone}>{status.label}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card id="activity" title="Recent activity" action={<ViewAll onClick={() => onOpen("activity")} />}>
        {activity.length === 0 ? (
          <Empty>Nothing recorded yet.</Empty>
        ) : (
          <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[5px] before:w-px before:bg-line">
            {activity.slice(0, 4).map((event, index) => (
              <li key={`${event.occurredAt}-${index}`} className="relative flex gap-3 pl-6">
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 left-0 size-[11px] rounded-full border-2 border-white bg-primary-600 ring-1 ring-primary-200"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{event.description}</p>
                  {event.byWhom && <p className="truncate text-xs text-ink-muted">{event.byWhom}</p>}
                </div>
                <p className="text-xs whitespace-nowrap text-ink-muted tabular-nums">{formatDate(event.occurredAt)}</p>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card id="documents" title="Important documents" action={<ViewAll onClick={() => onOpen("documents")} />}>
        {documents.length === 0 ? (
          <Empty>{kyc.isPending || forms.isPending ? "Reading the file…" : "Nothing on file yet."}</Empty>
        ) : (
          <table className="w-full table-fixed text-sm">
            <colgroup>
              <col />
              <col className="w-14" />
              <col className="w-[6.5rem]" />
            </colgroup>
            <thead>
              <tr className="border-b border-line text-left text-2xs font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase">
                <th scope="col" className="py-2 pr-2">
                  Document
                </th>
                <th scope="col" className="px-2 py-2">
                  Type
                </th>
                <th scope="col" className="py-2 pl-2 text-right">
                  Updated
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {documents.slice(0, 4).map((one) => (
                <tr key={one.id}>
                  <td className="py-2.5 pr-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-md bg-red-50 text-red-600">
                        <FileText className="size-3.5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate">{one.name}</span>
                        {one.state && <span className="block text-xs text-ink-muted">{one.state}</span>}
                      </span>
                    </span>
                  </td>
                  <td className="px-2 py-2.5">{one.category}</td>
                  <td className="py-2.5 pl-2 text-right whitespace-nowrap tabular-nums">{one.on ? formatDate(one.on) : "Not yet"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </OverviewBoard>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  note,
  missing = "Not on file",
  onOpen,
}: {
  icon: LucideIcon;
  label: string;
  value: string | null;
  note?: ReactNode;
  missing?: string;
  /** Opens the side panel with what the figure is made of. */
  onOpen?: () => void;
}) {
  return (
    <div className={cn("flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3.5", onOpen && "cursor-pointer hover:bg-canvas")}
      {...(onOpen ? opens(onOpen) : {})}>
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-50 text-primary-700">
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-xs font-semibold text-ink-muted" title={label}>{label}</p>
        {value === null ? (
          <p className="mt-0.5 text-sm text-ink-muted/80">{missing}</p>
        ) : (
          <p className="text-base leading-snug font-bold whitespace-nowrap tabular-nums xl:text-lg 2xl:text-xl">{value}</p>
        )}
        {note && value !== null && <p className="text-xs font-semibold">{note}</p>}
      </div>
    </div>
  );
}

function Change({ value, after }: { value: number; after?: string }) {
  return (
    <span className={value < 0 ? "text-danger" : "text-emerald-700"}>
      {value < 0 ? "▼" : "▲"} {signedPercent(value).replace(/0$/, "")}
      {after ? ` ${after}` : ""}
    </span>
  );
}

/** One card on the board: a heading that is also the handle it is dragged by, and a body that scrolls if it is made small. */
function Card({ title, action, children }: { id: string; title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex h-full min-w-0 flex-col rounded-2xl border border-line bg-white px-5 py-4">
      <div className="panel-grip mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-bold">{title}</h2>
        {action}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
    </section>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-lg border border-line text-primary-700 hover:bg-primary-50 [&>svg]:size-4"
    >
      {children}
    </button>
  );
}

function ViewAll({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="text-sm font-semibold text-primary-700 hover:underline">
      View all
    </button>
  );
}

/**
 * What this client's downloaded documents open with (4 Dec 2026, the client's point: "the Ops team should be able to
 * choose the password type from a dropdown"): their date of birth or trade licence number, read from their onboarding
 * form. Operations or an Admin choose it here; everyone else reads it.
 */
function DownloadPasswordChoice({ customerId }: { customerId: string }) {
  const queryClient = useQueryClient();
  const choice = useClientDownloadPassword(customerId);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string>();
  const data = choice.data;
  if (!data) return <>{choice.isError ? "Couldn't be read" : "…"}</>;
  const onFile = data.kind === "DATE_OF_BIRTH" ? data.dateOfBirthOnFile : data.tradeLicenceOnFile;
  async function choose(kind: DownloadPasswordKind) {
    setSaving(true);
    setProblem(undefined);
    try {
      queryClient.setQueryData(clientDownloadPasswordKey(customerId), await chooseClientDownloadPassword(customerId, kind));
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "That couldn't be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      {data.mayChange ? (
        <SelectInput id="download-password" aria-label="Download password" value={data.kind} disabled={saving}
          className="h-8 w-56 max-w-full px-2.5 text-[0.8125rem]"
          onChange={(event) => void choose(event.target.value as DownloadPasswordKind)}>
          <option value="DATE_OF_BIRTH">{DOWNLOAD_PASSWORD_LABELS.DATE_OF_BIRTH}{data.dateOfBirthOnFile ? "" : " (not on file)"}</option>
          <option value="TRADE_LICENCE">{DOWNLOAD_PASSWORD_LABELS.TRADE_LICENCE}{data.tradeLicenceOnFile ? "" : " (not on file)"}</option>
        </SelectInput>
      ) : DOWNLOAD_PASSWORD_LABELS[data.kind]}
      {!onFile && <span className="mt-1 block text-xs text-amber-700">Not on file</span>}
      {problem && <span role="alert" className="mt-1 block text-xs text-danger">{problem}</span>}
    </>
  );
}

/**
 * The Client profile's body (12 Dec 2026): everything filled in while they were a prospect, a tab for each holder of a
 * joint account, with each holder's download password in the Client section of their tab.
 */
function ClientProfileBody({ detail }: { detail: CustomerDetail }) {
  const tabs = useProfileTabs(detail, (customerId) => [["Download password", <DownloadPasswordChoice key={customerId} customerId={customerId} />]]);
  return <ProfileTabs tabs={tabs} />;
}

function Row({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-3 py-1.5">
      <Icon aria-hidden="true" className="size-4 shrink-0 text-primary-700" />
      <span className="flex-1">{label}</span>
      {children}
    </li>
  );
}

/** Each role in a trust and who holds it. */
function StakeholderRows({ of: { roles, failed } }: { of: ReturnType<typeof useTrustRoles> }) {
  if (failed) return <Empty>The stakeholders couldn't be loaded.</Empty>;
  if (!roles) return <Empty>Loading the stakeholders…</Empty>;
  if (roles.length === 0) return <Empty>Opens once the agreement is signed</Empty>;
  return (
    <ul className="divide-y divide-line text-sm">
      {roles.map(({ role, names }) => (
        <Row key={role} icon={UserRound} label={role}>
          <span className="max-w-[65%] text-right font-semibold break-words">{names.join(", ")}</span>
        </Row>
      ))}
    </ul>
  );
}

function Relation({
  icon: Icon,
  label,
  people,
  onOpen,
  empty = "Nobody yet",
}: {
  icon: LucideIcon;
  label: string;
  people: StaffMember[];
  onOpen?: () => void;
  empty?: string;
}) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <Icon aria-hidden="true" className="size-4 shrink-0 text-primary-700" />
      <span className="flex-1">{label}</span>
      <span className="flex min-w-0 flex-wrap justify-end gap-x-2 gap-y-1">
        {people.length === 0 ? (
          <span className="text-ink-muted">{empty}</span>
        ) : (
          people.map((one) => (
            <span key={one.id} className="flex items-center gap-1.5 font-semibold whitespace-nowrap">
              <StaffAvatar name={one.fullName} photo={one.photo} className="size-5 text-3xs" />
              {one.fullName}
            </span>
          ))
        )}
      </span>
      {onOpen && (
        <button
          type="button"
          aria-label={`Open ${label.toLowerCase()}s`}
          onClick={onOpen}
          className="text-primary-700 hover:text-primary-800"
        >
          <ExternalLink aria-hidden="true" className="size-4" />
        </button>
      )}
    </li>
  );
}

/**
 * Who in Operations looks after the client (26 Nov 2026). The Head of Operations, or an Admin, takes a person off with
 * ✕ and adds people here too; everyone else reads it.
 */
function OperationsRelation({ client }: { client: { id: string; fullName: string } }) {
  const queryClient = useQueryClient();
  const assigned = useOperationsAssigned({ customerIds: [client.id] });
  const byDefault = assigned.data?.byDefault?.includes(client.id) ?? false;
  const people = assigned.data?.clients[client.id] ?? [];
  const mayAssign = assigned.data?.mayAssign ?? false;
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string>();
  const remove = useMutation<void, ApiError, string>({
    mutationFn: (staffId) => removeOperationsFromClient(client.id, staffId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: OPERATIONS_KEY }),
  });
  return (
    <li className="py-2.5">
      <div className="flex items-center gap-3">
        <Users aria-hidden="true" className="size-4 shrink-0 text-primary-700" />
        <span className="flex-1">Operations</span>
        <span className="flex min-w-0 flex-wrap items-center justify-end gap-x-2 gap-y-1">
          {people.length === 0 && <span className="text-ink-muted">{assigned.isPending ? "…" : "Not assigned"}</span>}
          {/* The Heads of Operations by default (11 Dec 2026): the tag alone, no names, until somebody is assigned. */}
          {byDefault && people.length > 0 && <ByDefaultTag />}
          {!byDefault && people.map((one) => (
            <span key={one.id} className="flex items-center gap-1.5 font-semibold whitespace-nowrap">
              <StaffAvatar name={one.fullName} photo={one.photo} className="size-5 text-3xs" />
              {one.fullName}
              {mayAssign && (
                <button
                  type="button"
                  aria-label={`Take ${one.fullName} off this client`}
                  title={`Take ${one.fullName} off this client`}
                  disabled={remove.isPending}
                  onClick={() => remove.mutate(one.id)}
                  className="text-ink-muted hover:text-danger"
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              )}
            </span>
          ))}
          {mayAssign && (
            <button type="button" onClick={() => setAdding(true)}
              className="text-xs font-semibold whitespace-nowrap text-primary-700 hover:underline">
              + Assign Ops
            </button>
          )}
        </span>
      </div>
      {remove.isError && <p className="mt-1 text-right text-xs text-danger">{remove.error.message}</p>}
      {notice && <p className="mt-1 text-right text-xs text-emerald-700" role="status">{notice}</p>}
      <AssignOperationsDialog
        open={adding}
        records={[{ id: client.id, fullName: client.fullName, people, byDefault }]}
        kind="client"
        onClose={() => setAdding(false)}
        onAssigned={(result) => {
          setAdding(false);
          setNotice(operationsNotice(result));
        }}
      />
    </li>
  );
}

function Missing({ children }: { children: ReactNode }) {
  return <span className="text-ink-muted">{children}</span>;
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="grid h-full min-h-24 place-items-center text-center text-sm text-ink-muted">{children}</p>;
}

/**
 * The client's overview as an Excel workbook, made and downloaded in one press: the figures across the top, who the
 * client is, how their money is spread and how it has done this year, the people and the compliance record, the
 * family, the bank accounts, what has happened and what is on file — read from what the overview itself reads.
 */
export function GenerateReport({ detail }: { detail: CustomerDetail }) {
  const facts = useOverviewFacts(detail);
  const protect = useProtectFile();
  const [busy, setBusy] = useState<"PDF" | "EXCEL" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { client, advisors, portfolioManagers, family, familyGroup, activity, onboarding } = detail;
  const { today, overview, ccy, attribution, gained, gainedShare, holder, me, linked, riskProfile, documents, accounts, taxResidency, stakeholders } = facts;
  // A trust's stakeholders in place of a family, as on the card.
  const around: [string, string | null][] | null = stakeholders && (stakeholders.roles?.length
    ? stakeholders.roles.map(({ role, names }): [string, string] => [role, names.join(", ")]) : [["Stakeholders", null]]);

  const make = async (as: "PDF" | "EXCEL") => {
    setBusy(as);
    setError(null);
    try {
      const pairs = (rows: [string, string | null | undefined][]) => ({
        columns: [column("Item"), column("Value")],
        rows: rows.map(([label, value]) => row([label, value ?? "Not on file"])),
      });
      const sheets: ExportSheet[] = [
        {
          name: "Summary",
          columns: [column("Figure"), column(ccy ? `Value (${ccy})` : "Value", "MONEY"), column("Change %", "PERCENT"), column("Note")],
          rows: [
            row(["Total portfolio value", overview?.marketValue ?? null, attribution.data?.changeShare ?? null, "Change this year"]),
            row(["Total return (TWR, YTD)", null, overview?.twrYearToDate ?? null, ""]),
            row(["Income (YTD)", null, null, "Not tracked yet"]),
            row(["Gain / loss (YTD)", gained, gainedShare, "Money paid in and taken out left out"]),
            row(["No. of accounts", null, null, String(client.linkedAccounts)]),
            row(["Relationship since", null, null, formatDate(client.registeredAt)]),
          ],
        },
        {
          name: "Client profile",
          ...pairs([
            ["Full name", client.fullName],
            ["Client code", client.code],
            ["Client type", clientKindLabels[client.clientType]],
            ["Date of birth", holder?.dateOfBirth ? formatDate(holder.dateOfBirth) : null],
            ["Nationality", holder?.nationality ? countryName(holder.nationality) : null],
            ["Tax residency", taxResidency],
            ["Email", client.email],
            ["Mobile", formatMobileNumber(client.phone)],
            ["Address", oneLine(client.address)],
          ]),
        },
        {
          name: "Asset allocation",
          columns: [column("Asset class"), column("Share %", "PERCENT"), column(`Value (${ccy})`, "MONEY")],
          rows: (overview?.byAssetClass ?? []).map((one) => row([one.name, one.share, one.value])),
        },
        {
          name: "Performance (YTD)",
          columns: [column("Date"), column("TWR %", "PERCENT")],
          rows: (overview?.performance ?? []).map((one) => row([formatDate(one.on), one.value])),
        },
        {
          name: "Key relationships",
          ...pairs([
            ["Relationship manager", advisors.map((one) => one.advisor.fullName).join(", ") || "Nobody yet"],
            ["Portfolio manager", portfolioManagers.map((one) => one.manager.fullName).join(", ") || "Nobody yet"],
            ["Operations", "Operations team"],
          ]),
        },
        {
          name: "Onboarding & compliance",
          ...pairs([
            ["Onboarding status", onboardingWords(onboarding, detail.onboardedFrom).label],
            ["KYC status", kycStatusLabels[client.kycStatus]],
            ["Risk profile", riskProfile ? (PROFILES[riskProfile] ?? riskProfile) : "Not set"],
            ["Risk profile review", facts.riskReview?.nextReviewOn ? formatDate(facts.riskReview.nextReviewOn) : "Not profiled"],
          ]),
        },
        around ? { name: "Stakeholders", ...pairs(around) } : {
          name: "Family & access",
          ...pairs([
            ["Family group", familyGroup?.name ?? "None"],
            ["Family members", String(familyGroup?.members ?? family.length)],
            ["Access type", accessWords(me)],
            ["Linked clients", String(linked.size)],
          ]),
        },
        {
          name: "Bank accounts",
          columns: [column("Account name"), column("Bank"), column("Account no."), column("Currency"), column("Status")],
          rows: accounts.map((one) => row([
            one.nickname ?? accountTypeLabels[one.accountType], one.bankName, `•••• ${one.lastFour}`, one.currency, bankAccountStatus(one.status).label,
          ])),
        },
        {
          name: "Recent activity",
          columns: [column("Date"), column("What happened"), column("By")],
          rows: activity.slice(0, 50).map((one) => row([formatDate(one.occurredAt), one.description, one.byWhom])),
        },
        {
          name: "Important documents",
          columns: [column("Document"), column("Category"), column("Last updated"), column("Status")],
          rows: documents.map((one) => row([one.name, one.category, one.on ? formatDate(one.on) : "Not yet", one.state])),
        },
      ];
      const about = [
        `${client.code} · ${clientKindLabels[client.clientType]}`,
        `Figures in ${ccy || "the client's currency"}, as on ${formatDate(isoDay(today))}`,
      ];
      if (as === "EXCEL") {
        // Locked with the client's own password (3 and 4 Dec 2026).
        const name = workbookName(client.fullName, "Overview");
        protect({ name, of: { customerId: client.id }, save: () => downloadWorkbook(client.id, name, "Overview", about, sheets) });
      } else {
        const change = (value: number | null | undefined) => (value == null || value === 0 ? null : value > 0 ? "UP" as const : "DOWN" as const);
        const signed = (value: number) => `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
        const pair = (label: string, value: string | null | undefined, tone: "PLAIN" | "GOOD" | "PENDING" | "MUTED" = "PLAIN") => ({ label, value: value ?? null, tone });
        const toneOf = (tone: string) => (tone === "success" ? "GOOD" as const : tone === "warning" || tone === "info" ? "PENDING" as const : "PLAIN" as const);
        const empty = { pairs: [], bars: [], columns: [], rows: [], alignRight: [] };
        const report: OverviewReportRequest = {
          status: STATUS_WORDS[client.status] ?? client.status,
          subtitle: [client.code, clientKindLabels[client.clientType], client.email].filter(Boolean).join(" · "),
          asOf: `As on ${formatDate(isoDay(today))} · Figures in ${ccy || "the client's currency"}`,
          figures: [
            { label: "Total portfolio value", value: overview ? whole(ccy, overview.marketValue) : null,
              note: attribution.data?.changeShare != null ? `${signed(attribution.data.changeShare)} YTD` : null, change: change(attribution.data?.changeShare) },
            { label: "Total return", value: overview?.twrYearToDate != null ? `${overview.twrYearToDate.toFixed(2)}%` : null, note: "Time-weighted, YTD", change: null },
            { label: "Income (YTD)", value: null, note: null, change: null },
            { label: "Gain / loss (YTD)", value: gained !== null ? whole(ccy, gained) : null,
              note: gainedShare !== null ? signed(gainedShare) : null, change: change(gainedShare) },
            { label: "No. of accounts", value: String(client.linkedAccounts), note: "Linked bank accounts", change: null },
            { label: "Relationship since", value: formatDate(client.registeredAt), note: since(client.registeredAt, today), change: null },
          ],
          panels: [
            { ...empty, title: "Client profile", place: "LEFT", pairs: [
              pair("Full name", client.fullName), pair("Client code", client.code), pair("Client type", clientKindLabels[client.clientType]),
              pair("Date of birth", holder?.dateOfBirth ? `${formatDate(holder.dateOfBirth)} (${ageOn(holder.dateOfBirth, today)} years)` : null),
              pair("Nationality", holder?.nationality ? countryName(holder.nationality) : null),
              pair("Tax residency", taxResidency),
              pair("Email", client.email), pair("Mobile", formatMobileNumber(client.phone)), pair("Address", oneLine(client.address)),
            ] },
            { ...empty, title: "Asset allocation", place: "MIDDLE",
              bars: (overview?.byAssetClass ?? []).map((one) => ({ label: one.name, share: one.share, amount: `${ccy} ${short(one.value)}` })) },
            { ...empty, title: "Key relationships", place: "MIDDLE", pairs: [
              pair("Relationship mgr", advisors.map((one) => one.advisor.fullName).join(", ") || "Nobody yet"),
              pair("Portfolio mgr", portfolioManagers.map((one) => one.manager.fullName).join(", ") || "Nobody yet"),
              pair("Operations", "Operations team"),
            ] },
            { ...empty, title: "Onboarding & compliance", place: "RIGHT", pairs: [
              pair("Onboarding", onboardingWords(onboarding, detail.onboardedFrom).label, toneOf(onboardingWords(onboarding, detail.onboardedFrom).tone)),
              pair("KYC", kycStatusLabels[client.kycStatus], toneOf(kycStatusTones[client.kycStatus])),
              pair("Risk profile", riskProfile ? (PROFILES[riskProfile] ?? riskProfile) : null),
              pair("Profile review", facts.riskReview?.nextReviewOn ? formatDate(facts.riskReview.nextReviewOn) : null,
                facts.riskReview?.standing === "OVERDUE" || facts.riskReview?.standing === "DUE_SOON" ? "PENDING" : "PLAIN"),
            ] },
            { ...empty, title: around ? "Stakeholders" : "Family & access", place: "RIGHT",
              pairs: around ? around.map(([role, names]) => pair(role, names)) : [
                pair("Family group", familyGroup?.name ?? "None"), pair("Members", String(familyGroup?.members ?? family.length)),
                pair("Access type", accessWords(me)), pair("Linked clients", String(linked.size)),
              ] },
            { ...empty, title: "Bank accounts", place: "BOTTOM", columns: ["Account", "No.", "Ccy", "Status"],
              rows: accounts.map((one) => [`${one.nickname ?? accountTypeLabels[one.accountType]} · ${one.bankName}`, `•••• ${one.lastFour}`, one.currency, bankAccountStatus(one.status).label]) },
            { ...empty, title: "Recent activity", place: "BOTTOM", columns: ["Date", "What happened", "By"],
              rows: activity.slice(0, 6).map((one) => [formatDate(one.occurredAt), one.description, one.byWhom ?? ""]) },
            { ...empty, title: "Important documents", place: "BOTTOM", columns: ["Document", "Type", "Updated"], alignRight: [2],
              rows: documents.slice(0, 40).map((one) => [one.name, one.category, one.on ? formatDate(one.on) : "Not yet"]) },
          ],
        };
        const day = isoDay(today);
        const name = `${client.fullName} — Overview — ${day}.pdf`.replace(/[\\/:*?"<>|]/g, " ");
        protect({ name, of: { customerId: client.id }, save: () => saveLockedPost(getClientOverviewReportUrl(client.id), report, name) });
      }
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "The report could not be made. Try again.");
    } finally {
      setBusy(null);
    }
  };
  // The same Report button and menu as every other report download (4 Dec 2026).
  return (
    <ReportMenu size="sm" busy={busy === "PDF" ? "pdf" : busy === "EXCEL" ? "excel" : null} problem={error}
      onPick={(kind) => void make(kind === "pdf" ? "PDF" : "EXCEL")} />
  );
}

/** A part of the board that is not a Card: placed and moved the same way. */
function Cell({ children }: { id: string; children: ReactNode }) {
  return <>{children}</>;
}

/**
 * The places on the overview, row by row: the reference layout, then the firm's own panels. A row is as many
 * columns wide as it has cards on this page, so a card the reader is not shown (Who can see this client, for anyone
 * who cannot change it) leaves no hole: the others share the row.
 */
const ROWS: { ids: string[]; className: string; boxed?: string }[] = [
  { ids: ["kpis"], className: "grid grid-cols-1" },
  // The Client profile across the page (12 Dec 2026): it holds everything filled in as a prospect.
  { ids: ["profile"], className: "grid grid-cols-1" },
  { ids: ["allocation", "relations", "compliance"], className: "grid grid-cols-1 gap-4" },
  { ids: ["family", "banks"], className: "grid grid-cols-1 gap-4" },
  { ids: ["activity", "documents"], className: "grid grid-cols-1 gap-4" },
  { ids: ["kyc-papers"], className: "grid grid-cols-1" },
  { ids: ["proposals"], className: "grid grid-cols-1 items-start gap-4", boxed: "h-[24rem]" },
];

/** How a row of so many cards is split: the first row on the widest screens, the rest from a laptop up. */
const SPLIT: Record<number, string> = { 1: "", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3" };
const SPLIT_WIDE: Record<number, string> = { 1: "", 2: "lg:grid-cols-2", 3: "lg:grid-cols-2 xl:grid-cols-3" };

/** Kept in this browser for this person: which card sits in which place, the same on every client. */
function whereKept(userId: string) {
  return `atomprive.client-overview.v2.${userId}`;
}

function readKept(userId: string): Record<string, string> | null {
  try {
    const raw = window.localStorage.getItem(whereKept(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
    return Object.fromEntries(Object.entries(parsed).filter((pair): pair is [string, string] => typeof pair[1] === "string"));
  } catch {
    return null;
  }
}

function keep(userId: string, placed: Record<string, string> | null) {
  try {
    if (placed) window.localStorage.setItem(whereKept(userId), JSON.stringify(placed));
    else window.localStorage.removeItem(whereKept(userId));
  } catch {
    // Nowhere to keep it: the arrangement lasts until the page is left.
  }
}

/**
 * The overview's cards in their places. Arranging lets a card be dragged onto another, and the two change places;
 * each place keeps its own size, so the page keeps its shape whatever is moved. What was made of it is kept for that
 * person and used on every client.
 */
function OverviewBoard({ children, extra, arranging, onDone }: {
  children: ReactNode;
  extra: { id: string; node: ReactNode }[];
  arranging: boolean;
  onDone: () => void;
}) {
  const user = useStaffUser();
  const [kept, setKept] = useState<Record<string, string> | null>(() => readKept(user.id));
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const pieces = new Map<string, ReactNode>([
    ...Children.toArray(children)
      .filter(isValidElement)
      .map((child): [string, ReactNode] => [(child.props as { id: string }).id, child]),
    ...extra.map((one): [string, ReactNode] => [one.id, one.node]),
  ]);
  // Each place that is on this page, and the card standing in it: the one kept there if it is still on the page and
  // not already placed, otherwise the place's own.
  const places = ROWS.flatMap((one) => one.ids).filter((id) => pieces.has(id));
  const placed: Record<string, string> = {};
  const used = new Set<string>();
  for (const place of places) {
    const wanted = kept?.[place];
    if (wanted && pieces.has(wanted) && !used.has(wanted)) {
      placed[place] = wanted;
      used.add(wanted);
    }
  }
  const left = places.filter((id) => !used.has(id));
  for (const place of places) {
    if (!placed[place]) placed[place] = left.shift() ?? place;
  }

  const swap = (from: string, to: string) => {
    const a = Object.keys(placed).find((place) => placed[place] === from);
    const b = Object.keys(placed).find((place) => placed[place] === to);
    if (!a || !b || a === b) return;
    const next = { ...placed, [a]: to, [b]: from };
    setKept(next);
    keep(user.id, next);
  };

  return (
    <div className="min-w-0 space-y-3">
      {arranging && (
        <div className="flex flex-wrap items-center justify-end gap-2 rounded-2xl border border-primary-200 bg-primary-50 px-4 py-2.5">
          <p className="mr-auto text-sm text-primary-800">
            Drag a card onto another and the two change places. It is kept for you on every client.
          </p>
          <Button variant="secondary" size="sm" disabled={!kept} onClick={() => { setKept(null); keep(user.id, null); }}>
            Reset layout
          </Button>
          <Button size="sm" onClick={onDone}>Done</Button>
        </div>
      )}
      <div className="space-y-4">
        {ROWS.map((row, at) => {
          const here = row.ids.filter((id) => pieces.has(id));
          if (here.length === 0) return null;
          const first = row.ids.includes("access");
          return (
            <div key={at} className={cn(row.className, (first ? SPLIT_WIDE : SPLIT)[here.length])}>
              {here.map((place, spot) => {
                const card = placed[place];
                return (
                  <div
                    key={place}
                    draggable={arranging}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", card);
                      setDragging(card);
                    }}
                    onDragEnd={() => { setDragging(null); setOver(null); }}
                    onDragOver={(event) => {
                      if (!arranging || !dragging) return;
                      event.preventDefault();
                      if (over !== card) setOver(card);
                    }}
                    onDragLeave={() => setOver((was) => (was === card ? null : was))}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (dragging) swap(dragging, card);
                      setDragging(null);
                      setOver(null);
                    }}
                    className={cn(
                      "min-w-0 rounded-2xl",
                      // Three on the first row sit two and one on a laptop: the odd one out takes its row.
                      first && here.length === 3 && spot === 2 && "lg:col-span-2 xl:col-span-1",
                      row.boxed,
                      arranging && "cursor-move [&_*]:cursor-move",
                      arranging && "outline-2 outline-offset-2 outline-dashed outline-primary-200",
                      dragging === card && "opacity-40",
                      over === card && dragging !== card && "outline-primary-600",
                    )}
                  >
                    {pieces.get(card)}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
