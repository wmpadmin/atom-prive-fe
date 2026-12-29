import { ApiError } from "@atomprive/api-client";
import {
  useLogout,
  useMe,
  useReceived,
  useRequests,
  endClientView,
  useMyForms,
  useMyKyc,
  useMyProposals,
  useMyTickets,
  usePreferences,
  useSent,
  useWealthRequests,
  type FamilyRequest,
  type ClientProposalRow,
  type Me,
  type MyKyc,
  type MyPreferences,
  type PortalFormRow,
  type RequestRow,
  type TicketRow,
  type WealthRequestRow,
} from "@atomprive/api-client/portal";
import {
  Activity,
  BarChart3,
  Bell,
  ChevronDown,
  FileSignature,
  FileText,
  Inbox,
  KeyRound,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  LineChart,
  Menu,
  Network,
  ScrollText,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation } from "react-router";
import { useSession } from "../auth/session-context";
import { AS_THE_FIRM_WRITES, displayFrom, displayKey, setDisplay } from "../lib/display";
import { initialsOf } from "../lib/money";
import { consentsWaiting, MY_TRUSTS, useMyTrusts, useTrustAccess, useViewer, viewerOf } from "../lib/trusts";
import { rememberPage } from "./last-page";
import { currentSupportView, forgetSupportView } from "@atomprive/support/support-view";
import { SupportViewBanner } from "@atomprive/support/support-view-banner";
import { home, opens } from "./places";
import { lastSeen } from "./requests-seen";
import { TrustPicker } from "./trust-picker";
import { accessWaiting, formsPlace, formsWaiting, papersWaiting, proposalsWaiting, ticketsWaiting } from "./waiting";

/**
 * The new look of the client portal, beside the classic one so the firm can put the two side by side.
 *
 * <p>Every screen of the new design is on the menu from the start, the way the firm drew it. Those not built
 * yet are greyed and cannot be pressed: the menu shows where the portal is going without leading anybody to an
 * empty page.
 */
type Place = { label: string; icon: LucideIcon; to?: string; count?: number };

const PLACES: Place[] = [
  { label: "Dashboard", icon: LayoutDashboard, to: "/new" },
  { label: "Portfolio", icon: LineChart, to: "/new/portfolio" },
  { label: "Holdings", icon: Layers, to: "/new/holdings" },
  { label: "Accounts", icon: Wallet, to: "/new/accounts" },
  { label: "Proposals", icon: Inbox, to: "/new/proposals" },
  { label: "Documents", icon: FileText, to: "/new/documents" },
  { label: "Forms & Signatures", icon: FileSignature, to: "/new/forms" },
  { label: "KYC", icon: ShieldCheck, to: "/new/kyc" },
  { label: "Family Wealth", icon: Network, to: "/new/family-wealth" },
  { label: "Family & Access", icon: Users, to: "/new/family-access" },
  { label: "Access Requests", icon: KeyRound, to: "/new/access-requests" },
  { label: "Trust access", icon: Users, to: "/new/trust-access" },
  { label: "Activity", icon: Activity, to: "/new/activity" },
  { label: "Audit Log", icon: ScrollText, to: "/new/audit-log" },
  { label: "Reports", icon: BarChart3, to: "/new/reports" },
  { label: "Settings", icon: Settings, to: "/new/settings" },
];

const HELP: Place = { label: "Help & Support", icon: LifeBuoy, to: "/new/support" };

function NavItem({ place, onGo }: { place: Place; onGo: () => void }) {
  const Icon = place.icon;
  if (!place.to) {
    return (
      <li>
        <span
          aria-disabled="true"
          title="Coming soon"
          className="flex cursor-default items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-ink-muted/55 select-none"
        >
          <Icon aria-hidden="true" className="size-4.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{place.label}</span>
          <span className="rounded-full bg-canvas px-1.5 py-0.5 text-3xs font-semibold tracking-wide text-ink-muted uppercase">
            Soon
          </span>
        </span>
      </li>
    );
  }
  return (
    <li>
      <NavLink
        to={place.to}
        // Only the dashboard needs an exact match; an account's own page still lights up Accounts.
        end={place.to === "/new"}
        onClick={onGo}
        className={({ isActive }) =>
          `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
            isActive ? "bg-primary-100 font-semibold text-ink" : "text-ink-soft hover:bg-white"
          }`
        }
      >
        <Icon aria-hidden="true" className="size-4.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{place.label}</span>
        {place.count ? (
          <span aria-label={`${place.count} waiting for you`} className="rounded-full bg-primary-600 px-1.5 text-3xs leading-4 font-bold text-on-accent">
            {place.count}
          </span>
        ) : null}
      </NavLink>
    </li>
  );
}

function Sidebar({ onGo, dashboardOpen }: { onGo: () => void; dashboardOpen: boolean }) {
  const viewer = useViewer();
  // Counted for whoever answers them: a trust's directors and beneficiaries who only look have nothing to do.
  const waiting = proposalsWaiting(useMyProposals<ClientProposalRow[], ApiError>({ query: { enabled: viewer.acts } }).data);
  const counts: Record<string, number> = { "/new/proposals": waiting, "/new/trust-access": consentsWaiting(useTrustAccess().data).length };
  return (
    <div className="flex h-full flex-col">
      <Link to={home(viewer, dashboardOpen)} onClick={onGo} className="flex items-center gap-2.5 px-3 pb-6">
        <span className="flex size-8 items-center justify-center rounded-lg bg-brand-900 text-sm font-bold text-on-fill">
          A
        </span>
        <span className="text-base font-bold text-brand-900">Atom Privé</span>
      </Link>
      <ul className="space-y-0.5">
        {PLACES.filter((place) => opens(place.to ?? "", viewer, dashboardOpen)).map((place) => (
          <NavItem key={place.label} place={{ ...place, count: counts[place.to ?? ""] }} onGo={onGo} />
        ))}
      </ul>
      {opens(HELP.to ?? "", viewer, dashboardOpen) && (
        <ul className="mt-auto border-t border-line pt-3">
          <NavItem place={HELP} onGo={onGo} />
        </ul>
      )}
    </div>
  );
}

/**
 * What is waiting on the client, and what has changed for them: requests to see their accounts or wealth,
 * invitations to join a family, KYC papers to send, forms to sign, consents a trust's signatory is asked for, and
 * answers to their own requests that came in since they last looked.
 */
function Waiting() {
  const access = useReceived<RequestRow[], ApiError>();
  const sent = useSent<RequestRow[], ApiError>();
  const wealth = useWealthRequests<WealthRequestRow[], ApiError>();
  const joins = useRequests<FamilyRequest[], ApiError>();
  const seen = lastSeen();
  const onAccess = accessWaiting(access.data, wealth.data);
  const answered = [...(sent.data ?? []), ...(wealth.data ?? []).filter((one) => one.mine)].filter(
    (one) => (one.status === "APPROVED" || one.status === "REJECTED") && one.decidedAt !== null && one.decidedAt > seen,
  ).length;
  const onJoins = (joins.data ?? []).length;
  const tickets = useMyTickets<TicketRow[], ApiError>();
  const onTickets = ticketsWaiting(tickets.data);
  const onProposals = proposalsWaiting(useMyProposals<ClientProposalRow[], ApiError>().data);
  const onKyc = papersWaiting(useMyKyc<MyKyc, ApiError>().data?.papers);
  const toSign = formsWaiting(useMyForms<PortalFormRow[], ApiError>().data);
  const onConsents = consentsWaiting(useTrustAccess().data).length;
  const total = onAccess + answered + onJoins + onTickets + onProposals + onKyc + toSign.length + onConsents;

  return (
    <Link
      to={onProposals > 0 ? "/new/proposals?tab=waiting" : onConsents > 0 ? "/new/trust-access" : onAccess > 0 ? "/new/access-requests?tab=incoming" : answered > 0 ? "/new/access-requests?tab=history" : onJoins > 0 ? "/requests" : onTickets > 0 ? "/new/support" : onKyc > 0 ? "/new/kyc" : toSign.length > 0 ? formsPlace(toSign) : "/new"}
      aria-label={total > 0 ? `${total} waiting on you` : "Nothing waiting on you"}
      className="relative flex size-11 items-center justify-center rounded-lg text-ink-soft hover:bg-sidebar lg:size-9"
    >
      <Bell aria-hidden="true" className="size-5" />
      {total > 0 && (
        <span className="absolute top-1 right-1 flex min-w-4 justify-center rounded-full bg-red-600 px-1 text-3xs leading-4 font-bold text-on-accent">
          {total}
        </span>
      )}
    </Link>
  );
}

function Account({ me }: { me: Me | undefined }) {
  const { ended } = useSession();
  // On a trust it is the person who signed in that is named here, with what they are to it.
  const { trust, person } = useViewer();
  const name = person ?? me?.fullName;
  const signOut = useLogout<ApiError>({ mutation: { onSettled: () => ended() } });
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        className="flex items-center gap-3 rounded-xl py-1.5 pr-2 pl-3 hover:bg-white"
      >
        <span className="hidden text-right leading-tight sm:block">
          <span className="block text-sm font-semibold text-ink">{name ?? " "}</span>
          <span className="block text-xs text-ink-muted">{trust?.role ?? "Client"}</span>
        </span>
        {me?.photo && !trust ? (
          <img src={me.photo} alt="" className="size-10 rounded-full object-cover" />
        ) : (
          <span className="flex size-10 items-center justify-center rounded-full bg-brand-900 text-sm font-bold text-on-fill">
            {initialsOf(name ?? "")}
          </span>
        )}
        <ChevronDown aria-hidden="true" className="size-4 text-ink-muted" />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-2 w-52 rounded-xl border border-line bg-white p-1.5 shadow-lg"
        >
          <Link
            role="menuitem"
            to="/new/settings"
            className="block rounded-lg px-3 py-2 text-sm font-medium text-ink-soft hover:bg-sidebar"
          >
            {trust ? "Settings" : "My profile"}
          </Link>
          <Link
            role="menuitem"
            to="/new/security"
            className="block rounded-lg px-3 py-2 text-sm font-medium text-ink-soft hover:bg-sidebar"
          >
            Security
          </Link>
          {!trust && (
            <>
              <Link
                role="menuitem"
                to="/new/settings"
                className="block rounded-lg px-3 py-2 text-sm font-medium text-ink-soft hover:bg-sidebar"
              >
                Notification preferences
              </Link>
              <Link
                role="menuitem"
                to="/family"
                className="block rounded-lg px-3 py-2 text-sm font-medium text-ink-soft hover:bg-sidebar"
              >
                Classic portal
              </Link>
            </>
          )}
          <button
            role="menuitem"
            type="button"
            onClick={() => signOut.mutate()}
            className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-ink-soft hover:bg-sidebar"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Whose portal is open, once it is known. Another trust opened, here or by the server as access to the last one ends, is
 * another client's figures: everything read for the last one is let go before a page is drawn for the next.
 */
function useWhosePortal() {
  const queryClient = useQueryClient();
  const { accessToken } = useSession();
  const trusts = useMyTrusts();
  const open = trusts.isLoading ? undefined : (trusts.data?.open ?? null);
  const [drawnFor, setDrawnFor] = useState<string | null>();
  useEffect(() => {
    if (open === undefined || open === drawnFor) return;
    if (drawnFor !== undefined) void queryClient.resetQueries({ predicate: (one) => one.queryKey[0] !== MY_TRUSTS[0] });
    setDrawnFor(open);
  }, [open, drawnFor, queryClient]);
  // A session renewed may have been put on another trust: what it opens is asked again with it.
  const renewed = useRef(accessToken);
  useEffect(() => {
    if (renewed.current === accessToken) return;
    renewed.current = accessToken;
    void queryClient.invalidateQueries({ queryKey: MY_TRUSTS });
  }, [accessToken, queryClient]);
  return { viewer: viewerOf(trusts.data), known: open !== undefined && open === drawnFor };
}

export function WealthLayout() {
  const { viewer, known } = useWhosePortal();
  const me = useMe<Me, ApiError>();
  // How the client asked for figures and dates to be written. Set before the page under it is drawn, so the page
  // is never drawn once the firm's way and then again theirs; a failed read leaves it the firm's way rather than
  // holding every screen back.
  const preferences = usePreferences<MyPreferences, ApiError>();
  const display = preferences.data ? displayFrom(preferences.data) : AS_THE_FIRM_WRITES;
  setDisplay(display);
  // The classic portal writes things the firm's way; leaving for it puts that back.
  useEffect(() => () => setDisplay(AS_THE_FIRM_WRITES), []);
  const [menuOpen, setMenuOpen] = useState(false);
  const where = useLocation();

  // A new page closes the menu on a phone, whichever way the page was reached.
  const [shownFor, setShownFor] = useState(where.pathname);
  if (shownFor !== where.pathname) {
    setShownFor(where.pathname);
    setMenuOpen(false);
  }

  // Every page opens at its top. The menu is always at hand now that the top bar stays put, so a page opened from
  // part-way down the last one would otherwise open part-way down too. A tab or a filter leaves the scroll alone.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
  }, [where.pathname]);

  // Where the client was before Help & Support, so a ticket can say which page the problem was on.
  useEffect(() => {
    if (!where.pathname.startsWith("/new/support")) {
      rememberPage(window.location.href);
    }
  }, [where]);

  // Closed until a bank account is linked, for a client who came in as a prospect; open for everyone else.
  const dashboardOpen = me.data?.dashboardOpen !== false;
  const view = currentSupportView();
  if (known && !opens(where.pathname, viewer, dashboardOpen)) {
    return <Navigate to={home(viewer, dashboardOpen)} replace />;
  }
  const endView = () => {
    void endClientView()
      .catch(() => undefined)
      .finally(() => {
        forgetSupportView();
        window.close();
        window.location.replace("/login");
      });
  };

  return (
    <>
    {view && <SupportViewBanner view={view} onEnd={endView} />}
    <div className="flex min-h-screen bg-canvas text-ink">
      <nav
        aria-label="Portal"
        className="sticky top-0 hidden h-screen w-64 shrink-0 overflow-y-auto border-r border-line bg-sidebar px-4 py-6 lg:block print:hidden"
      >
        {known && <Sidebar onGo={() => undefined} dashboardOpen={dashboardOpen} />}
      </nav>

      {menuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-brand-950/40"
            onClick={() => setMenuOpen(false)}
          />
          <nav aria-label="Portal" className="relative h-full w-64 overflow-y-auto bg-sidebar px-4 py-6">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMenuOpen(false)}
              className="absolute top-4 right-3 rounded-lg p-1.5 text-ink-muted hover:bg-sidebar"
            >
              <X aria-hidden="true" className="size-4" />
            </button>
            {known && <Sidebar onGo={() => setMenuOpen(false)} dashboardOpen={dashboardOpen} />}
          </nav>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* The bar stays at the top while the page scrolls under it, and so does each page's heading (index.css). In a
            support view the red banner holds the top instead. */}
        <header className={`flex h-20 shrink-0 items-center gap-3 px-4 sm:px-8 print:hidden ${view ? "" : "sticky top-0 z-[35] bg-canvas"}`}>
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMenuOpen(true)}
            className="flex size-11 items-center justify-center rounded-lg text-ink-soft hover:bg-sidebar lg:hidden"
          >
            <Menu aria-hidden="true" className="size-5" />
          </button>
          {known && <TrustPicker />}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {known && viewer.acts && <Waiting />}
            <Account me={me.data} />
          </div>
        </header>
        <main key={displayKey(display)} className={`flex-1 px-4 pb-10 sm:px-8 ${view ? "" : "holds-heading"}`}>
          {preferences.isPending || !known ? <div className="h-64 animate-pulse rounded-2xl bg-white/60" /> : <Outlet />}
        </main>
      </div>
    </div>
    </>
  );
}
