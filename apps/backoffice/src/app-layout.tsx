import { ApiError } from "@atomprive/api-client";
import {
  useEnterWorkspace,
  useGetClientWorkspaceCard,
  useGetRecentClientWorkspaces,
  useListClientRequests,
  useListProposalsAwaitingMyAnswer,
  useListAllocationChanges,
  useListRestores,
  type MovePlanQueue,
  type ProposalPage,
  type AllocationChangeQueue,
  type RestoreQueue,
  type RecentClient,
  type RecentClientList,
  type StaffProfile,
} from "@atomprive/api-client/backoffice";
import { cn, StaffAvatar } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import {
  SIDEBAR_DEFAULT,
  SIDEBAR_NARROWEST,
  SIDEBAR_WIDEST,
  usePreferences,
} from "./lib/preferences";
import { ThemeToggle } from "./components/theme-toggle";
import { TopSearch } from "./components/top-search";
import { NotificationBell } from "./components/notification-bell";
import { WorkspaceStrip, WorkspaceSwitch } from "./components/workspace-switch";
import { ClientCurrencySwitch, ShownCurrencyProvider } from "./components/shown-currency";
import { AssistantButton } from "./components/portfolio-assistant";
import {
  Check,
  ChevronDown,
  ChevronsUpDown,
  KeyRound,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  Fragment,
  type ReactNode,
  // Aliased: the bare name is the DOM's own KeyboardEvent, which a listener further down this file needs.
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router";
import { useSession, useStaffUser } from "./auth/session";
import { ANSWERS_MOVE_PLANS, APPROVES_PROPOSALS, hasAnyAuthority, READS_CLIENT_REQUESTS } from "./lib/permissions";
import { currentSupportView } from "@atomprive/support/support-view";
import { SupportViewBanner } from "@atomprive/support/support-view-banner";
import { rememberPage } from "./lib/last-page";
import { menuFor } from "./menu";
import { FROM_MENU, WORKSPACE_SCREENS, workspaceOf } from "./pages/client-workspace/workspace-screens";
import { arrangeMenu, type MenuEntry } from "./menu-groups";
import { createPortal } from "react-dom";
import logoLight from "./assets/brand/atom-prive-logo.png";
import logoDark from "./assets/brand/atom-prive-logo-dark.png";
import markLight from "./assets/brand/atom-prive-mark.png";
import markDark from "./assets/brand/atom-prive-mark-dark.png";
import { deskLabel, type StaffRole } from "./lib/labels";
import { ScreenGate } from "./components/screen-gate";
import { mayOpenScreen } from "./lib/screen-access";
import { BookPanelHost } from "./components/book-panel";
import { fullMoney, fullNumber } from "./lib/money";
import { useWaitingAtCompliance } from "./pages/kyc/compliance-waiting";
import { useProspectMenuMark } from "./pages/prospects/prospect-news";
import { WaitingInMenu } from "./pages/kyc/kyc-news-marks";

// Menu items appear as their screens are built; each is hidden from people the permission matrix doesn't allow (#75, #85).
// A null authority is a screen everyone signed in can reach, such as their own declarations.
//
// `notFor` keeps a screen off a role's menu even where the matrix would allow it. The Admin runs the platform
// rather than the firm's clients: they hold every permission so that nothing is ever locked away from them,
// but servicing a client is Operations', Advisory's and Compliance's work, and their menu says so.
/** Whether an entry is the one being read, which it is for its own address and whatever hangs off it. */
function isHere(item: { to: string; at?: (path: string, search: string) => boolean }, pathname: string,
  search: string) {
  return item.at ? item.at(pathname, search) : pathname === item.to || pathname.startsWith(`${item.to}/`);
}

const ENTRY_CLASS = "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors";

/**
 * Focus shown for the keyboard only, as a quiet neutral ring: a click leaves no outline, and nothing in the sidebar
 * draws the browser's own blue one.
 */
const FOCUS_CLASS = "outline-none focus-visible:ring-2 focus-visible:ring-ink-muted/40";

/** The client workspace a path is in, and which of its screens; nothing outside one. */
function workspaceIn(pathname: string) {
  const match = /^\/client-workspace\/([^/]+)(?:\/([^/]+))?/.exec(pathname);
  return match ? { id: match[1], screen: match[2] ?? "" } : null;
}

/**
 * An open client's menu, inside the main sidebar as the firm's design draws it: the client's card and the
 * workspace's screens, the analytics under their own small label. Under the Client Directory, drawn with the same rule and indent as any entry's sub-entries.
 */
function ClientMenu({ customerId, screen, rail }: { customerId: string; screen: string; rail: boolean }) {
  const card = useGetClientWorkspaceCard<RecentClient, ApiError>(customerId, { query: { staleTime: 60_000 } });
  const one = card.data;
  const worth = one ? recentWorth(one) : null;
  const name = one?.name ?? "This client";
  const groups = [...new Set(WORKSPACE_SCREENS.map((each) => each.group ?? ""))];

  if (rail) {
    return (
      <>
        <li data-client-menu="start">
          <RailTip label={worth ? `${name} · ${worth.full}` : name} show>
            <Link to={workspaceOf(customerId)} aria-label={worth ? `${name}, ${worth.full}` : name}
              className={cn("mx-auto grid size-10 place-items-center rounded-xl transition-colors", FOCUS_CLASS, IDLE_CLASS)}>
              <span className="grid size-6 place-items-center rounded-sm bg-slate-100 text-xs font-semibold text-ink" aria-hidden="true">
                {one?.initial ?? "·"}
              </span>
            </Link>
          </RailTip>
        </li>
        {WORKSPACE_SCREENS.map((each) => {
          const onIt = screen === each.path;
          return (
            <li key={each.id} data-client-menu={each === WORKSPACE_SCREENS[WORKSPACE_SCREENS.length - 1] ? "end" : undefined}>
              <RailTip label={each.label} show>
                <Link to={workspaceOf(customerId, each.path)} state={FROM_MENU} aria-label={each.label} aria-current={onIt ? "page" : undefined}
                  className={cn("mx-auto grid size-10 place-items-center rounded-xl transition-colors", FOCUS_CLASS,
                    onIt ? HERE_CLASS : IDLE_CLASS)}>
                  <each.icon className="size-4" aria-hidden="true" />
                </Link>
              </RailTip>
            </li>
          );
        })}
      </>
    );
  }

  return (
    <>
      {/* A card, not a control: who the client is and what they hold. The way back is Client Directory itself. */}
      <li className="py-1" data-client-menu="start">
        <RailTip label={worth?.full ?? ""} show={worth != null && worth.full !== worth.short}>
          <div className="flex w-full items-center gap-2.5 rounded-xl border border-line bg-white px-2.5 py-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-slate-100 text-sm font-semibold text-ink" aria-hidden="true">
              {one?.initial ?? "·"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm leading-tight font-semibold break-words">{name}</span>
              <span className="block text-2xs text-ink-muted tabular-nums">
                {one ? `${one.code} · ${worth?.short ?? "—"}` : "…"}
              </span>
            </span>
          </div>
        </RailTip>
      </li>
      {groups.map((group) => (
        <Fragment key={group || "main"}>
          {group && <li className="px-3 pt-2 pb-0.5 text-3xs font-bold tracking-wider text-ink-muted uppercase">{group}</li>}
          {WORKSPACE_SCREENS.filter((each) => (each.group ?? "") === group).map((each) => {
            const onIt = screen === each.path;
            return (
              <li key={each.id} data-client-menu={each === WORKSPACE_SCREENS[WORKSPACE_SCREENS.length - 1] ? "end" : undefined}>
                <Link to={workspaceOf(customerId, each.path)} state={FROM_MENU} aria-current={onIt ? "page" : undefined}
                  className={cn(ENTRY_CLASS, FOCUS_CLASS, onIt ? HERE_CLASS : IDLE_CLASS)}>
                  <each.icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 break-words">{each.label}</span>
                </Link>
              </li>
            );
          })}
        </Fragment>
      ))}
    </>
  );
}

/**
 * One entry in the menu, with whatever sits under it.
 *
 * <p>What an entry gathers is always shown. It was collapsible once, and the arrow that did it was the only
 * way to reach the things underneath — a menu that hides its own contents behind a control nobody thinks to
 * press is a menu with screens nobody finds. An entry that gathers nothing is a link and nothing else.
 */
/**
 * How many things are waiting on this person behind a menu entry, where the entry is a queue.
 *
 * <p>Asked here rather than passed down from the menu, because only the entry knows which queue it is and
 * only the queues have a count worth showing. Everything else answers nought and draws nothing.
 */
function useWaitingOn(to: string) {
  // The four queues are one entry now, so the figure beside it is everything waiting on this person
  // rather than one queue's share of it. A reader who sees 7 opens the screen and the tabs say where the
  // seven are; four separate numbers down the menu said the same thing and made them add it up.
  const queue = to === "/approvals";
  // Each queue only for a desk the API lets read it: one it would refuse was asked for anyway, so every page
  // filled the console with 403s for the Admin desk, which reads neither client requests nor proposals.
  const user = useStaffUser();
  const movesMoney = queue && hasAnyAuthority(user, ...ANSWERS_MOVE_PLANS);
  const readsRequests = queue && hasAnyAuthority(user, ...READS_CLIENT_REQUESTS);
  const answersProposals = queue && hasAnyAuthority(user, ...APPROVES_PROPOSALS);
  const restores = useListRestores<RestoreQueue, ApiError>({
    query: { enabled: movesMoney, refetchOnWindowFocus: true },
  });
  const figures = useListAllocationChanges<AllocationChangeQueue, ApiError>({
    query: { enabled: movesMoney, refetchOnWindowFocus: true },
  });
  // The other three queues on that screen. They were left out when the entries were merged, so the
  // number beside it counted four of seven — a reader could open it on the strength of a 2 and find a
  // third thing they had not been counted.
  const clientRequests = useListClientRequests<MovePlanQueue, ApiError>({
    query: { enabled: readsRequests, refetchOnWindowFocus: true },
  });
  const proposals = useListProposalsAwaitingMyAnswer<ProposalPage, ApiError>({ page: 0, size: 1 },
    { query: { enabled: answersProposals, refetchOnWindowFocus: true } });
  if (!queue) {
    return 0;
  }
  // A queue this reader may not open answers nothing rather than erroring, so a count that never
  // arrives simply adds nought.
  return (restores.data?.waiting ?? []).length
    + (figures.data?.waiting ?? []).length
    + (clientRequests.data?.waiting ?? []).length
    + (proposals.data?.totalItems ?? 0);
  // Model switches are no longer counted: that queue is gone for now (13 Dec 2026, the user: "remove the model change
  // request and flow for now").
}

/**
 * How many clients and prospects wait on Compliance behind a menu entry (12 Dec 2026, a red dot "While anything waits";
 * before, from 9 Dec, a count of what was new to the reader): the KYC review queue's, on the Compliance desk. Everything
 * else answers nought.
 */
function useNewOn(to: string) {
  const waiting = useWaitingAtCompliance(to === "/kyc");
  const prospects = useProspectMenuMark().count;
  if (to === "/kyc") return waiting;
  // The prospects with something waiting on the desk, for an RM, Operations or the Admin (14 Dec 2026), or something new
  // to the reader, for an RM or Operations (19 Dec 2026): as marked on their rows.
  if (to === PROSPECTS) return prospects;
  return 0;
}

const PROSPECTS = "/prospective-clients";

/** Yours rather than a desk's: owed once by the person, so only in the workspace they call home. */
const MY_DECLARATIONS = "/my-declarations";

/**
 * The selected entry: a quiet neutral fill a step stronger than hover, and stronger text. No blue and no ring,
 * which in dark mode drew a thick light-blue outline round the entry.
 */
const HERE_CLASS = "bg-slate-200/70 font-semibold text-ink";

const IDLE_CLASS = "text-ink-soft hover:bg-white";

/** The collapsed sidebar's width: an icon and its padding. */
const RAIL = 60;

/** Puts the cursor in the top bar's client search, the one search there is. */
function focusSearch() {
  const box = document.getElementById("top-search");
  if (box instanceof HTMLInputElement) {
    box.focus();
    box.select();
  }
}

/**
 * A name beside an icon, for the collapsed rail. Drawn on the page's top layer rather than inside the sidebar,
 * because the sidebar's menu scrolls and anything inside a scrolling box that reaches past its edge is cut off.
 */
function RailTip({ label, show, children }: { label: string; show: boolean; children: ReactNode }) {
  const [at, setAt] = useState<DOMRect | null>(null);
  if (!show) {
    return <>{children}</>;
  }
  const open = (event: { currentTarget: HTMLElement }) => setAt(event.currentTarget.getBoundingClientRect());
  return (
    <div onMouseEnter={open} onMouseLeave={() => setAt(null)} onFocus={open} onBlur={() => setAt(null)}>
      {children}
      {at && createPortal(
        <span
          role="tooltip"
          style={{ top: at.top + at.height / 2, left: at.right + 8 }}
          // Ink on canvas: near-black with light text in the light theme, light with dark text in the dark one —
          // both theme tokens, so it inverts with the page. (It was slate-900 and white, and the dark theme
          // redefines white as its own panel colour, which left dark text on a dark chip.) Opaque, above
          // everything, with a ring and a shadow to lift it off whatever is under it.
          className="pointer-events-none fixed z-[1000] -translate-y-1/2 rounded-md bg-ink px-2.5 py-1 text-[13px] leading-5 font-semibold whitespace-nowrap text-canvas opacity-100 shadow-lg ring-1 ring-black/20"
        >
          {label}
        </span>,
        document.body,
      )}
    </div>
  );
}

type Entry = {
  to: string;
  label: string;
  icon: LucideIcon;
  at?: (path: string, search: string) => boolean;
  below: { to: string; label: string; icon: LucideIcon; at?: (path: string, search: string) => boolean }[];
};

/**
 * Entering another of this person's workspaces, for now rather than from now on: where they open is their own
 * choice in Settings.
 */
function useEnterRole(onEntered?: () => void) {
  const queryClient = useQueryClient();
  const { applyProfile } = useSession();
  const navigate = useNavigate();
  return useEnterWorkspace<ApiError>({
    mutation: {
      onSuccess: (profile) => {
        // Three things, and leaving any one of them out leaves the screen lying. The cache belongs to the
        // role being left; the profile in hand still says the old role is the active one, so the menu would
        // redraw exactly as it was; and the screen underneath belongs to a workspace this reader has just
        // walked out of, which the API will now refuse them.
        queryClient.clear();
        applyProfile(profile);
        onEntered?.();
        navigate("/", { replace: true });
      },
    },
  });
}

/**
 * A workspace's heading. The open one sits above its screens; the others are held at the foot, and pressing one
 * enters it — the menu that comes back is that role's, because the API only ever sends the active role's
 * permissions and the browser cannot know what another role would see.
 */
function RoleHeader({ role, user, here, enter }: {
  role: StaffRole;
  user: StaffProfile;
  here: boolean;
  enter: ReturnType<typeof useEnterRole>;
}) {
  return (
    <button
      type="button"
      aria-expanded={here}
      disabled={enter.isPending}
      onClick={() => {
        if (here) return;
        enter.mutate({ data: { role, fromNowOn: false } });
      }}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-2xs font-bold tracking-wider uppercase",
        FOCUS_CLASS,
        here ? "text-ink" : "text-ink-muted hover:bg-white/60 hover:text-ink",
        enter.isPending && !here && "cursor-wait",
      )}
    >
      <ChevronDown aria-hidden="true" className={cn("size-3 shrink-0 transition-transform", here ? "" : "-rotate-90")} />
      <span className="min-w-0 flex-1 truncate">{deskLabel(role, user)}</span>
    </button>
  );
}

/**
 * The top of the sidebar: the platform's mark and name, and the button that folds the sidebar to a rail. On the
 * rail, where the workspace headings have no room, the mark opens the list of this person's workspaces instead.
 */
function WorkspaceHeader({ user, rail, onFold }: { user: StaffProfile; rail: boolean; onFold: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const enter = useEnterRole(() => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !box.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const role = user.activeRole ? deskLabel(user.activeRole, user) : "";
  const fold = (
    <button
      type="button"
      onClick={onFold}
      aria-pressed={rail}
      aria-label={rail ? "Expand the menu" : "Collapse the menu"}
      title={rail ? "Expand the menu" : "Collapse the menu"}
      className="grid size-8 shrink-0 place-items-center rounded-lg border border-line text-ink-muted hover:bg-white hover:text-ink
        focus-visible:ring-2 focus-visible:ring-line focus-visible:outline-none"
    >
      {rail ? <PanelLeftOpen className="size-4" aria-hidden="true" /> : <PanelLeftClose className="size-4" aria-hidden="true" />}
    </button>
  );
  const markClass = "grid size-8 shrink-0 place-items-center rounded-lg";
  // The firm's mark alone, for the rail: the light one on the light theme, the one redrawn in light ink on the dark.
  const mark = (
    <>
      <img src={markLight} alt="Atom Privé" className="size-[24px] [:root[data-theme=dark]_&]:hidden" />
      <img src={markDark} alt="Atom Privé" className="hidden size-[24px] [:root[data-theme=dark]_&]:block" />
    </>
  );

  if (!rail) {
    return (
      <div className="flex items-center gap-2.5">
        {/* The client's own logo; its black lettering is redrawn in the light ink for the dark theme. */}
        <div className="min-w-0 flex-1">
          <img src={logoLight} alt="Atom Privé" className="h-[24px] w-auto max-w-full object-contain object-left [:root[data-theme=dark]_&]:hidden" />
          <img src={logoDark} alt="Atom Privé" className="hidden h-[24px] w-auto max-w-full object-contain object-left [:root[data-theme=dark]_&]:block" />
        </div>
        {fold}
      </div>
    );
  }
  // Somebody holding one role has nothing to switch to, so on the rail their mark is a name and not a control.
  const switches = user.roles.length > 1;
  return (
    <div ref={box} className="relative flex flex-col items-center gap-2">
      <RailTip label={switches ? `${role} · switch workspace` : `Atom Privé · ${role}`} show={!open}>
        {switches ? (
          <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`${role}, switch workspace`}
            onClick={() => setOpen((current) => !current)} className={cn(markClass, FOCUS_CLASS, "hover:opacity-90")}>
            {mark}
          </button>
        ) : (
          <span className={markClass}>{mark}</span>
        )}
      </RailTip>
      {fold}
      {open && (
        <div role="menu" aria-label="Workspaces"
          className="absolute top-0 left-full z-30 ml-3 w-56 rounded-xl border border-line bg-white p-1.5 shadow-lg">
          {user.roles.map((one) => {
            const here = one === user.activeRole;
            return (
              <button
                key={one}
                type="button"
                role="menuitemradio"
                aria-checked={here}
                disabled={enter.isPending}
                onClick={() => {
                  if (here) {
                    setOpen(false);
                    return;
                  }
                  enter.mutate({ data: { role: one as StaffRole, fromNowOn: false } });
                }}
                className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm",
                  here ? HERE_CLASS : "text-ink-soft hover:bg-slate-50", enter.isPending && !here && "cursor-wait")}
              >
                <span className="min-w-0 flex-1 truncate">{deskLabel(one as StaffRole, user)}</span>
                {here && <Check className="size-4 shrink-0" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * The menu as one list, nested entries indented under the entry they belong to. Whatever {@code extra} holds is
 * drawn under the entry it names, folding with it — the portfolio desk's recent clients, under Book Overview.
 */
function MenuList({ items, rail, pathname, search, extras, open }: {
  items: MenuEntry[];
  rail: boolean;
  pathname: string;
  search: string;
  /** What is drawn under an entry beyond its own screens, by the entry it sits under. */
  extras: Record<string, ReactNode>;
  /** The entry an open client workspace sits under, which is held open and does not light up itself. */
  open?: string;
}) {
  return (
    <ul className="space-y-0.5">
      {items.map((item) => (
        <NavEntry key={item.to} item={item} pathname={pathname} search={search} rail={rail}
          extra={extras[item.to]} holdOpen={open === item.to} />
      ))}
    </ul>
  );
}

/** What a recent client holds, as the Client Directory reads it: in their own currency, or as their bank's file states it. */
function recentWorth(one: RecentClient) {
  const money = (amount: number, currency: string) => {
    try {
      return fullMoney(amount, currency);
    } catch {
      return `${currency} ${fullNumber(amount)}`;
    }
  };
  if (one.bankFile) {
    // Never added across currencies: the first the file states, and how many more there are.
    // Never added across currencies: one currency is shown as it is, several are counted here and listed in full on hover.
    if (one.fileHoldings.length === 0) return { short: "not in bank file", full: "not in bank file" };
    const full = one.fileHoldings.map((held) => money(held.amount, held.currency)).join(" · ");
    return { short: one.fileHoldings.length === 1 ? full : `${one.fileHoldings.length} currencies`, full };
  }
  if (one.aum == null || !one.currency) return { short: "—", full: "No value yet" };
  const worth = money(one.aum, one.currency);
  return { short: worth, full: worth };
}

/**
 * The last client workspaces this portfolio manager opened, latest first, under their menu. The only heading in the
 * sidebar; drawn only once there is something in it.
 */
function RecentClientsList({ clients, rail, pathname }: { clients: RecentClient[]; rail: boolean; pathname: string }) {
  const rows = clients.map((one) => {
    // The workspace being read is already lit in the menu above (Client Directory), so here it is only named
    // in stronger text rather than filled a second time.
    const here = pathname === `/client-workspace/${one.id}` || pathname.startsWith(`/client-workspace/${one.id}/`);
    const look = here ? "font-semibold text-ink hover:bg-white" : IDLE_CLASS;
    const worth = recentWorth(one);
    return (
      <li key={one.id}>
        {rail ? (
          <RailTip label={`${one.name} · ${worth.full}`} show>
            <Link to={`/client-workspace/${one.id}`} aria-label={`${one.name}, ${worth.full}`} aria-current={here ? "true" : undefined}
              className={cn("mx-auto grid size-10 place-items-center rounded-xl transition-colors", FOCUS_CLASS, look)}>
              <span className="grid size-6 shrink-0 place-items-center rounded-sm bg-slate-100 text-xs font-semibold text-ink" aria-hidden="true">
                {one.initial}
              </span>
            </Link>
          </RailTip>
        ) : (
          // As an entry under a section, exactly as Client Management's are drawn, the initial in the icon's place.
          <RailTip label={`${one.name} · ${worth.full}`} show>
          <Link to={`/client-workspace/${one.id}`} aria-current={here ? "true" : undefined} aria-label={`${one.name}, ${worth.full}`}
            className={cn(ENTRY_CLASS, FOCUS_CLASS, look)}>
            <span className="grid size-4 shrink-0 place-items-center rounded-xs bg-slate-100 text-3xs font-semibold text-ink" aria-hidden="true">
              {one.initial}
            </span>
            {/* The worth is on hover rather than beside the name: at the sub-entry's indent there is not room for both,
                and the name was cut to three letters to make it. */}
            <span className="min-w-0 flex-1 truncate">{one.name}</span>
          </Link>
          </RailTip>
        )}
      </li>
    );
  });
  if (rail) {
    return (
      <li className="my-1 border-y border-line py-1.5">
        <ul aria-label="Recent clients" className="space-y-0.5">{rows}</ul>
      </li>
    );
  }
  // Book Overview's own entries, drawn in its list under it with the same rule as Client Management's.
  return <>{rows}</>;
}

/**
 * One entry in the menu, with whatever sits under it.
 *
 * <p>As before the redesign: an entry with screens under it has a chevron, and pressing it opens its own screen and
 * opens or closes what is under it. Open unless the reader has closed it, and kept as they left it; closed over the
 * screen being read, the entry itself lights up instead, so they still see where they are. {@code extra} is more
 * under it that is not a screen of the menu — Book Overview's recent clients — and folds with it.
 */
function NavEntry({
  item,
  pathname,
  search,
  rail,
  extra,
  holdOpen,
}: {
  item: Entry;
  pathname: string;
  search: string;
  rail: boolean;
  extra?: ReactNode;
  /**
   * Held open, with the open client's menu under it: it may not be closed over the workspace being read, and
   * that menu's own entry lights up rather than this one.
   */
  holdOpen?: boolean;
}) {
  const Icon = item.icon;
  const { preferences, change } = usePreferences();
  // On the rail everything is an icon of its own, so nothing is closed there.
  const closes = !rail && (item.below.length > 0 || extra != null);
  const closed = closes && !holdOpen && preferences.closedSections.includes(item.to);
  const toggle = () =>
    change("closedSections", closed
      ? preferences.closedSections.filter((one) => one !== item.to)
      : [...preferences.closedSections, item.to]);
  const here = !holdOpen && (isHere(item, pathname, search)
    || (closed && item.below.some((under) => isHere(under, pathname, search))));
  const waiting = useWaitingOn(item.to);
  const fresh = useNewOn(item.to);
  // Prospective Clients sits under Client Management: its dot is drawn on its own line, and on the heading while the
  // section is folded, so it is not hidden with it (14 Dec 2026).
  const { count: prospectNews, tone: prospectTone } = useProspectMenuMark();
  const freshUnder = (to: string) => (to === PROSPECTS ? prospectNews : 0);
  const freshBelow = item.below.reduce((sum, under) => sum + freshUnder(under.to), 0);

  if (rail) {
    return (
      <>
        <li>
          <RailTip label={fresh > 0 ? `${item.label} · ${fresh} waiting` : waiting > 0 ? `${item.label} · ${waiting}` : item.label} show>
            <Link
              to={item.to}
              aria-label={item.label}
              aria-current={here ? "page" : undefined}
              className={cn("relative mx-auto grid size-10 place-items-center rounded-xl transition-colors", FOCUS_CLASS,
                here ? HERE_CLASS : IDLE_CLASS)}
            >
              <Icon className="size-4.5" aria-hidden="true" />
              {(waiting > 0 || fresh > 0) && (
                <span className={cn("absolute top-1.5 right-1.5 size-2 rounded-full", fresh === 0 ? "bg-primary-600"
                  : item.to === PROSPECTS && prospectTone === "green" ? "bg-green-600" : "bg-red-600")}
                  aria-hidden="true" />
              )}
            </Link>
          </RailTip>
        </li>
        {item.below.map((under) => {
          const UnderIcon = under.icon;
          const onIt = isHere(under, pathname, search);
          return (
            <li key={under.to}>
              <RailTip label={under.label} show>
                <Link
                  to={under.to}
                  aria-label={under.label}
                  aria-current={onIt ? "page" : undefined}
                  className={cn("relative mx-auto grid size-10 place-items-center rounded-xl transition-colors", FOCUS_CLASS,
                    onIt ? HERE_CLASS : IDLE_CLASS)}
                >
                  <UnderIcon className="size-4" aria-hidden="true" />
                  {freshUnder(under.to) > 0 && (
                    <span className={cn("absolute top-1.5 right-1.5 size-2 rounded-full", prospectTone === "green" ? "bg-green-600" : "bg-red-600")}
                      aria-hidden="true" />
                  )}
                </Link>
              </RailTip>
            </li>
          );
        })}
        {extra}
      </>
    );
  }

  return (
    <li>
      {/* A plain link, not a NavLink: NavLink decides "active" from the path by itself and overrides the
          aria-current given to it, so it lit one entry and told a screen reader a different one — a
          client's file read as the KYC queue because /kyc is the start of /kyc/{id}. These entries work
          out where they are themselves, and both the highlight and what is announced follow that. */}
      <Link
        to={item.to}
        // A section's heading opens and closes it as well as opening its own screen.
        onClick={closes && !holdOpen ? toggle : undefined}
        aria-expanded={closes ? !closed : undefined}
        aria-current={here ? "page" : undefined}
        className={cn(ENTRY_CLASS, FOCUS_CLASS, here ? HERE_CLASS : IDLE_CLASS)}
      >
        <Icon className="size-4.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">{item.label}</span>
        {/* How many are waiting, where the entry is a queue. A queue reached by remembering to look at it
            is a queue people stop looking at; the number is what makes somebody open it on the day there
            is something in it, and its absence is what lets them leave it alone on the days there is not. */}
        {waiting > 0 && <span className="shrink-0 text-xs font-semibold text-ink-muted tabular-nums">{waiting}</span>}
        {/* A red dot while anything in the KYC review queue waits on Compliance (12 Dec 2026), or a prospect has
            something new (14 Dec 2026); on a folded section's heading for what is under it. */}
        {fresh > 0 && (
          <WaitingInMenu count={fresh} word={item.to === PROSPECTS ? "new" : "waiting"} tone={item.to === PROSPECTS ? prospectTone : "red"} />
        )}
        {fresh === 0 && closed && freshBelow > 0 && <WaitingInMenu count={freshBelow} word="new" tone={prospectTone} />}
        {/* The arrow says whether the section is open; the entry itself opens and closes it. */}
        {closes && (
          <ChevronDown
            className={cn("size-4 shrink-0 text-ink-muted transition-transform", !closed && "rotate-180")}
            aria-hidden="true"
          />
        )}
      </Link>
      {closes && !closed && (
        <ul className="mt-0.5 ml-5 space-y-0.5 border-l border-line pl-3">
          {item.below.map((under) => {
            const UnderIcon = under.icon;
            const onIt = isHere(under, pathname, search);
            return (
              <li key={under.to}>
                <Link
                  to={under.to}
                  aria-current={onIt ? "page" : undefined}
                  className={cn(ENTRY_CLASS, FOCUS_CLASS, onIt ? HERE_CLASS : IDLE_CLASS)}
                >
                  <UnderIcon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 flex-1">{under.label}</span>
                  {freshUnder(under.to) > 0 && <WaitingInMenu count={freshUnder(under.to)} word="new" tone={prospectTone} />}
                </Link>
              </li>
            );
          })}
          {extra}
        </ul>
      )}
    </li>
  );
}

/**
 * The edge of the sidebar, which is also the handle for how wide it is.
 *
 * <p>The menu's longest labels — Post onboarding notice, KYC document review — wrapped onto two lines at
 * the width the sidebar has always been, and a reader on a wide screen had no way to give them the room
 * that was sitting unused beside them. A width is a reading preference, like density or the date format,
 * so it is kept with those rather than guessed at per screen.
 *
 * <p>Dragging is not the only way in. A handle reachable only by pointer is a setting somebody on a
 * keyboard does not have, so the arrow keys move it a step at a time and Home returns it to where it
 * started — which also gives a reader who has dragged it somewhere unusable a way back.
 */
function SidebarEdge({
  width,
  onDrag,
  onNudge,
  onSettled,
}: {
  width: number;
  onDrag: (to: number) => void;
  /** A step from wherever it is now, which is not the same as a step from where it was last drawn. */
  onNudge: (by: number) => void;
  onSettled: (to: number) => void;
}) {
  const dragging = useRef(false);
  // The width as the release handler will find it. Kept in a ref because that handler is bound once, and
  // bound to the width it was created with it would write down the width the drag started from.
  const latest = useRef(width);
  useEffect(() => {
    latest.current = width;
  }, [width]);

  useEffect(() => {
    const moved = (event: PointerEvent) => {
      if (!dragging.current) {
        return;
      }
      // The sidebar's left edge is the window's, so the pointer's own x is the width being asked for.
      event.preventDefault();
      onDrag(event.clientX);
    };
    const released = () => {
      if (!dragging.current) {
        return;
      }
      dragging.current = false;
      // Written down once, on release. Writing on every pointer move would put a hundred values through
      // storage to keep the last one.
      onSettled(latest.current);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };
    window.addEventListener("pointermove", moved);
    window.addEventListener("pointerup", released);
    window.addEventListener("pointercancel", released);
    return () => {
      window.removeEventListener("pointermove", moved);
      window.removeEventListener("pointerup", released);
      window.removeEventListener("pointercancel", released);
    };
  }, [onDrag, onSettled]);

  const byKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Home") {
      event.preventDefault();
      onDrag(SIDEBAR_DEFAULT);
      onSettled(SIDEBAR_DEFAULT);
      return;
    }
    const step = event.shiftKey ? 48 : 16;
    const by = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
    if (by === 0) {
      return;
    }
    event.preventDefault();
    // Asked for as a step rather than as a width. Worked out here from the width this render was drawn
    // with, a key held down would move it once and then stop: every repeat before the next paint reads
    // the same starting figure and asks for the same destination.
    onNudge(by);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="How wide the menu is"
      aria-valuenow={width}
      aria-valuemin={SIDEBAR_NARROWEST}
      aria-valuemax={SIDEBAR_WIDEST}
      tabIndex={0}
      onKeyDown={byKey}
      onDoubleClick={() => {
        onDrag(SIDEBAR_DEFAULT);
        onSettled(SIDEBAR_DEFAULT);
      }}
      onPointerDown={(event) => {
        event.preventDefault();
        dragging.current = true;
        // Held on the body rather than the handle: the pointer leaves the handle the moment it moves,
        // and a cursor that changes back mid-drag reads as the drag having stopped.
        document.body.style.setProperty("cursor", "col-resize");
        document.body.style.setProperty("user-select", "none");
      }}
      className="absolute top-0 -right-1 z-10 h-full w-2 cursor-col-resize
        before:absolute before:inset-y-0 before:left-1/2 before:w-px before:-translate-x-1/2
        before:bg-transparent hover:before:bg-line focus-visible:before:bg-line
        focus-visible:outline-none"
    />
  );
}

/** One place the sidebar search can open: a screen on the menu, or one of the open client's screens. */
type Found = { to: string; label: string; icon: LucideIcon; under: string | null };

/** Everything on this person's menu, nested entries and the open client's screens included, in the menu's order. */
function searchable(entries: Entry[], client: { id: string } | null): Found[] {
  const out: Found[] = [];
  for (const entry of entries) {
    out.push({ to: entry.to, label: entry.label, icon: entry.icon, under: null });
    for (const under of entry.below) out.push({ to: under.to, label: under.label, icon: under.icon, under: entry.label });
  }
  if (client) {
    for (const each of WORKSPACE_SCREENS) {
      out.push({ to: workspaceOf(client.id, each.path), label: each.label, icon: each.icon, under: "This client" });
    }
  }
  return out;
}

/** Each word typed found somewhere in the name, or in the entry it sits under: "kyc q" finds the KYC queue. */
function matches(one: Found, query: string) {
  const text = `${one.label} ${one.under ?? ""}`.toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}

/**
 * The sidebar's own search: finds a screen on this person's menu by its name. It looks only at the menu — the top
 * bar's search, behind ⌘K, finds clients.
 */
function SidebarSearch({ query, onQuery, inputRef }: {
  query: string;
  onQuery: (query: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
}) {
  return (
    <div className="relative mt-4 shrink-0">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
      <input ref={inputRef} id="sidebar-search" type="search" value={query} onChange={(event) => onQuery(event.target.value)}
        placeholder="Search menu" aria-label="Search the menu" autoComplete="off"
        onKeyDown={(event) => {
          if (event.key === "Escape") onQuery("");
        }}
        className="h-9 w-full rounded-lg border border-line bg-white pr-8 pl-8 text-sm text-ink placeholder:text-ink-muted focus:border-primary-500 focus:ring-2 focus:ring-primary-500/20 focus:outline-none [&::-webkit-search-cancel-button]:hidden" />
      {query && (
        <button type="button" aria-label="Clear the search" onClick={() => { onQuery(""); inputRef.current?.focus(); }}
          className="absolute top-1/2 right-1.5 grid size-6 -translate-y-1/2 place-items-center rounded-md text-ink-muted hover:bg-slate-100 hover:text-ink">
          <X className="size-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** What the sidebar search found, in place of the menu while something is typed. */
function SearchResults({ found, pathname, search, onOpen }: {
  found: Found[];
  pathname: string;
  search: string;
  onOpen: () => void;
}) {
  if (found.length === 0) return <p className="px-3 py-6 text-center text-sm text-ink-muted">No screen on your menu is called that.</p>;
  return (
    <ul className="space-y-0.5">
      {found.map((one) => {
        const here = isHere(one, pathname, search);
        return (
          <li key={`${one.under ?? ""}${one.to}`}>
            <Link to={one.to} onClick={onOpen} aria-current={here ? "page" : undefined}
              className={cn("flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm transition-colors", FOCUS_CLASS,
                here ? HERE_CLASS : IDLE_CLASS)}>
              <one.icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{one.label}</span>
                {one.under && <span className="block truncate text-2xs text-ink-muted">{one.under}</span>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function AppLayout() {
  const user = useStaffUser();
  const { pathname, search } = useLocation();
  const { signOut } = useSession();
  const items = menuFor(user);
  // Where somebody was before Report an issue, so a ticket can say which page the problem was on.
  useEffect(() => {
    if (!pathname.startsWith("/my-tickets") && !pathname.startsWith("/support")) {
      rememberPage(window.location.href);
    }
  }, [pathname, search]);
  const { preferences, change } = usePreferences();
  // Live while a drag is in flight; what is on file otherwise. Reading straight from preferences would
  // mean a storage write per pointer move, and holding only local state would forget it on the next screen.
  const [dragged, setDragged] = useState<number | null>(null);
  const width = dragged ?? preferences.sidebarWidth;
  /** The width as it is this instant, which between a key repeat and a paint is not the drawn one. */
  const liveWidth = useRef(width);
  useEffect(() => {
    liveWidth.current = width;
  }, [width]);
  // Stored under its old name, which meant put away; folded to the rail is what it means now.
  const rail = preferences.sidebarAway;

  const held = useCallback(
    (to: number) => Math.min(Math.max(Math.round(to), SIDEBAR_NARROWEST), SIDEBAR_WIDEST),
    [],
  );
  const onDrag = useCallback((to: number) => setDragged(held(to)), [held]);
  /**
   * A step from where it is, taken from the live value rather than the drawn one.
   *
   * <p>Settled on the same press. A key repeat is a run of presses, not a drag with an end to it, so
   * there is no release to write it down on.
   */
  const onNudge = useCallback(
    (by: number) => {
      // Stepped off the ref rather than off state, and the ref is moved on in the same breath: a key
      // repeat fires again before React has painted, and a step worked out from the drawn width would
      // ask for the same destination every time.
      const next = held(liveWidth.current + by);
      liveWidth.current = next;
      setDragged(next);
      change("sidebarWidth", next);
    },
    [change, held],
  );
  const onSettled = useCallback(
    (to: number) => {
      change("sidebarWidth", held(to));
      setDragged(null);
    },
    [change, held],
  );

  // ⌘K on a Mac, Ctrl+K elsewhere: the top bar's client search, from wherever somebody is.
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        focusSearch();
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);

  const navRef = useRef<HTMLElement>(null);
  const [menuQuery, setMenuQuery] = useState("");
  const menuSearch = useRef<HTMLInputElement>(null);
  // A sidebar link that was pressed keeps focus after the screen changes, and a press made by key leaves its ring
  // on the entry that is now selected. Selected is the fill alone, so the focus is let go once the screen has moved.
  useEffect(() => {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.closest("aside") && focused.matches("a")) focused.blur();
  }, [pathname]);

  /**
   * The workspace this person calls home — the Admin's choice, or their own from Settings. Their declarations
   * are shown there and nowhere else: they are owed once by the person, not once by each desk they sit at.
   */
  const home = user.opensIn ?? (user.roles.length === 1 ? user.roles[0] : null);
  const shown = items.filter((item) => item.to !== MY_DECLARATIONS || user.roles.length < 2 || user.activeRole === home);
  const { list, footer } = arrangeMenu(shown, user.activeRole as StaffRole | null);
  // Workspace headings where there is more than one workspace and room to name them.
  const sections = !rail && user.roles.length > 1 && user.activeRole !== null;
  // The portfolio desk's recent clients, under Book Overview; nobody else's sidebar asks for them.
  const manager = user.activeRole === "PORTFOLIO_MANAGER";
  const recent = useGetRecentClientWorkspaces<RecentClientList, ApiError>({ query: { enabled: manager, staleTime: 30_000 } });
  const recentClients = manager ? recent.data?.clients ?? [] : [];
  // An open client workspace, whose menu sits under the Client Directory, which owns workspace screens. None for a role
  // that may not open the workspace (the Admin, since 1 Dec 2026): its menu would list screens that each say "can't open".
  const workspace = mayOpenScreen(user, pathname) ? workspaceIn(pathname) : null;
  const clientHome = list.some((item) => item.to === "/client-directory") ? "/client-directory" : null;
  const enter = useEnterRole();
  // Opening a client brings its whole menu — the card down to the last analytics screen — into the sidebar's view,
  // rather than leaving the lower half of it under the fold where it read as missing.
  const openClient = workspace?.id;
  useEffect(() => {
    if (!openClient) return;
    // Once at the next paint, and again a moment later: right after entering a workspace the menu around it is
    // still settling, and a reveal measured too early lands short.
    const frame = requestAnimationFrame(() => revealClientMenu(navRef.current));
    const later = window.setTimeout(() => revealClientMenu(navRef.current), 400);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(later);
    };
  }, [openClient]);

  // Every screen opens at its top. The page scrolls as a whole, so moving to another screen kept the scroll of the one
  // left and the new screen opened part-way down (25 Nov 2026). A change of search alone — a queue or a filter picked
  // on the same screen — leaves the scroll where it is.
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0 });
  }, [pathname]);

  const view = currentSupportView();
  const found = useMemo(() => {
    const query = menuQuery.trim();
    if (!query) return [];
    const all = searchable([...list, ...footer], workspace ? { id: workspace.id } : null);
    return all.filter((one) => matches(one, query));
  }, [menuQuery, list, footer, workspace]);
  const searching = !rail && menuQuery.trim() !== "";

  return (
    // Each client's chosen currency, for the picker in the top bar and the screens under it (25 Nov 2026).
    <ShownCurrencyProvider>
    {view && <SupportViewBanner view={view} onEnd={() => void signOut()} />}
    <div className="flex min-h-screen bg-canvas font-sans text-ink">
      {/* Folded to a rail of icons rather than put away, so every screen is still one press from anywhere. The
          width it had is kept, so unfolding it brings it back as the reader left it. */}
      <aside
        style={{ width: rail ? RAIL : width }}
        // Held to the window: sticky at the top and exactly the window's height, so however long the page
        // runs the sidebar runs beside it. (It was also marked relative, which overrode sticky, so on a long
        // page it scrolled away and its background ended a window's height down.) Sticky is already a
        // containing block for the resize handle.
        className={cn("sticky top-0 flex h-screen shrink-0 flex-col self-start border-r border-line bg-sidebar py-4",
          rail ? "px-2" : "px-3")}
      >
        {!rail && <SidebarEdge width={width} onDrag={onDrag} onNudge={onNudge} onSettled={onSettled} />}
        <WorkspaceHeader user={user} rail={rail} onFold={() => change("sidebarAway", !rail)} />
        {/* The open workspace's heading is held above its screens and the others at the foot, so however long a
            desk's list runs, both the desk you are at and the way to every other one stay on screen. Only the
            screens between them scroll. Somebody holding one role has no headings at all, and on the rail the
            mark opens the workspaces instead. */}
        {rail ? (
          // On the rail, the search opens the sidebar and puts the cursor in it.
          <RailTip label="Search menu" show>
            <button type="button" aria-label="Search the menu"
              onClick={() => {
                change("sidebarAway", false);
                requestAnimationFrame(() => menuSearch.current?.focus());
              }}
              className={cn("mx-auto mt-4 grid size-10 shrink-0 place-items-center rounded-xl transition-colors", FOCUS_CLASS, IDLE_CLASS)}>
              <Search className="size-4.5" aria-hidden="true" />
            </button>
          </RailTip>
        ) : <SidebarSearch query={menuQuery} onQuery={setMenuQuery} inputRef={menuSearch} />}
        {sections && !searching && <div className="mt-4 shrink-0"><RoleHeader role={user.activeRole as StaffRole} user={user} here enter={enter} /></div>}
        <nav aria-label="Back-office" ref={navRef}
          // The only part of the sidebar that scrolls: the headings and footer around it are pinned, and on a short
          // window it gives way down to about 96px rather than push them out of view.
          className={cn("min-h-24 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain",
            sections && !searching ? "mt-1 ml-[1.0625rem] border-l border-line pl-2" : "mt-4")}>
          {searching ? <SearchResults found={found} pathname={pathname} search={search} onOpen={() => setMenuQuery("")} /> : <>
          {/* The portfolio desk's recent clients sit right under Book Overview, so all four are in view without
              scrolling. */}
          <MenuList items={list} rail={rail} pathname={pathname} search={search} open={workspace && clientHome ? clientHome : undefined}
            extras={{
              ...(recentClients.length > 0
                ? { "/book-overview": <RecentClientsList clients={recentClients} rail={rail} pathname={pathname} /> } : {}),
              ...(workspace && clientHome
                ? { [clientHome]: <ClientMenu key={workspace.id} customerId={workspace.id} screen={workspace.screen} rail={rail} /> } : {}),
            }} />
          {/* A desk without the Client Directory that opens a workspace by a link still gets its menu, after its own. */}
          {workspace && !clientHome && (
            <ul className={cn("mt-3 space-y-0.5", !rail && "ml-5 border-l border-line pl-3")}>
              <ClientMenu key={workspace.id} customerId={workspace.id} screen={workspace.screen} rail={rail} />
            </ul>
          )}
          </>}
        </nav>
        {sections && (
          // Pinned with the footer: every other workspace's heading is always in full view, and never scrolls.
          <div className="mt-2 min-w-0 shrink-0 border-t border-line/50 pt-1.5">
            {user.roles.filter((role) => role !== user.activeRole).map((role) => (
              <RoleHeader key={role} role={role as StaffRole} user={user} here={false} enter={enter} />
            ))}
          </div>
        )}
        <div className="mt-3 min-w-0 shrink-0 space-y-0.5 border-t border-line pt-3">
          <ul className="space-y-0.5">
            {footer.map((item) => (
              <NavEntry key={item.to} item={item} pathname={pathname} search={search} rail={rail} />
            ))}
          </ul>
          <AccountMenu rail={rail} />
        </div>
      </aside>

      {/* Clipped across, never scrolled: anything in a screen wider than the window must scroll inside its own card.
          Left to overflow, it widened the whole document, and a sideways scroll of the page slid the sidebar half
          out of view — role headings read "DMIN" and the footer was cut off. */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        {/* Held at the top of the window while the screen scrolls under it (25 Nov 2026): the desk, the workspace,
            the currency, search and the icons stay in reach. Anything else that sticks to the window sits below its
            5rem; a side panel or a full-screen dialog still opens over it. */}
        <header className="sticky top-0 z-30 flex h-20 items-center justify-between gap-4 bg-canvas px-8">
          <div className="flex min-w-0 items-center gap-4">
            <p className="min-w-0 truncate text-2xl font-bold">{user.activeRole ? deskLabel(user.activeRole, user) : ""}</p>
            <WorkspaceSwitch />
            {/* Only on a client's portfolio screens, for that client: the currency his converted figures are in. */}
            <ClientCurrencySwitch />
          </div>
          <div className="flex min-w-0 items-center gap-3">
            <TopSearch screens={searchable([...list, ...footer], workspace ? { id: workspace.id } : null)} />
            <div className="flex items-center gap-1">
              <AssistantButton />
              <ThemeToggle />
              <NotificationBell />
            </div>
          </div>
        </header>
        <WorkspaceStrip />
        <main className="flex-1 px-8 pb-10">
          <ScreenGate>
            <BookPanelHost>
              <Outlet />
            </BookPanelHost>
          </ScreenGate>
        </main>
      </div>
    </div>
    </ShownCurrencyProvider>
  );
}

/**
 * Scrolls the sidebar's menu so the open client's menu is in view: all of it where it fits, else from its card down.
 * Only the menu itself scrolls — never the page.
 */
function revealClientMenu(nav: HTMLElement | null) {
  const start = nav?.querySelector<HTMLElement>("[data-client-menu=start]");
  const end = nav?.querySelectorAll<HTMLElement>("[data-client-menu=end]");
  const last = end?.[end.length - 1];
  if (!nav || !start || !last) return;
  const box = nav.getBoundingClientRect();
  const top = start.getBoundingClientRect().top - box.top + nav.scrollTop;
  const bottom = last.getBoundingClientRect().bottom - box.top + nav.scrollTop;
  const room = nav.clientHeight;
  if (bottom - top + 8 > room) nav.scrollTop = Math.max(0, top - 4);
  else if (bottom + 4 > nav.scrollTop + room) nav.scrollTop = bottom + 4 - room;
  else if (top < nav.scrollTop) nav.scrollTop = Math.max(0, top - 4);
}

/** The person at the foot of the sidebar: who they are, and their own account's two actions. */
function AccountMenu({ rail }: { rail: boolean }) {
  const user = useStaffUser();
  const { signOut } = useSession();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !menuRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  return (
    <div ref={menuRef} className="relative pt-2">
      <RailTip label={user.fullName} show={rail && !open}>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={rail ? `${user.fullName}, account` : undefined}
          onClick={() => setOpen((current) => !current)}
          className={cn("flex w-full items-center gap-2.5 rounded-xl text-left hover:bg-white", FOCUS_CLASS,
            rail ? "justify-center p-1" : "px-2 py-1.5")}
        >
          <StaffAvatar name={user.fullName} photo={user.photo} className="size-8 shrink-0" />
          {!rail && (
            <>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block truncate text-sm font-semibold">{user.fullName}</span>
                <span className="block truncate text-xs text-ink-muted">{user.email}</span>
              </span>
              <ChevronsUpDown className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
            </>
          )}
        </button>
      </RailTip>
      {open && (
        <div role="menu"
          className={cn("absolute bottom-full z-30 mb-2 w-52 rounded-xl border border-line bg-white p-1.5 shadow-lg", rail ? "left-0" : "left-0 right-0 w-auto")}>
          <Link
            role="menuitem"
            to="/change-password"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink-soft hover:bg-slate-50"
          >
            <KeyRound className="size-4" aria-hidden="true" />
            Change password
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={() => void signOut()}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink-soft hover:bg-slate-50"
          >
            <LogOut className="size-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
