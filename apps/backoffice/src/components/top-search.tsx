import { ApiError } from "@atomprive/api-client";
import {
  useListCustomers,
  useSearchEverything,
  type CustomerPage,
  type GlobalSearchResult,
  type HoldingHit,
  type SubAssetHit,
} from "@atomprive/api-client/backoffice";
import { Avatar } from "@atomprive/ui";
import { keepPreviousData } from "@tanstack/react-query";
import { Briefcase, ChevronDown, ChevronRight, Diamond, FileText, FolderTree, Layers, PanelsTopLeft, PieChart, UserRound, Users, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useStaffUser } from "../auth/session";
import { kindOfClient } from "../lib/client-kind";
import { fullNumber } from "../lib/money";
import { clientFileHref, clientListHref, hasAnyAuthority, READS_CLIENT_PORTFOLIOS } from "../lib/permissions";
import { Highlight, SuggestionSearch, type Suggestion } from "./suggestion-search";
import { useSuggestionsBox } from "./use-suggestions-box";

/** A screen the person's own menu can open, for the search to find by name. */
export type SearchableScreen = { to: string; label: string; icon: LucideIcon; under: string | null };

/** One security the search found, with every one of your clients holding it. */
type FoundSecurity = { key: string; name: string; identifier: string | null; ticker: string | null; bySecurity: boolean; holders: HoldingHit[] };

/** Where a holder's line sits and what it is: code, its own name where it differs, class › sub-asset, custodian, units. */
function detailOf(one: HoldingHit, securityName: string) {
  return [one.clientCode, one.name === securityName ? null : one.name,
    [one.assetClass, one.subClass, one.subSubClass].filter(Boolean).join(" › ") || null, one.custodian,
    one.units != null ? `${Number(one.units).toLocaleString("en-US")} units` : null,
    one.source === "BANK_FILE" ? "bank file" : null].filter(Boolean).join(" · ");
}

/** One sub-asset the search found in one asset class, with every one of your clients holding lines in it. */
type FoundSubAsset = { key: string; subAsset: string; assetClass: string; assetClassName: string; exact: boolean; holders: SubAssetHit[] };

/** The server's sub-asset rows, one a holder, gathered under their sub-asset in the order the server sends them. */
function bySubAsset(rows: SubAssetHit[]): FoundSubAsset[] {
  const found = new Map<string, FoundSubAsset>();
  rows.forEach((one) => {
    const key = `${one.assetClass}|${one.subAsset}`;
    const sub = found.get(key);
    if (sub) sub.holders.push(one);
    else found.set(key, { key, subAsset: one.subAsset, assetClass: one.assetClass, assetClassName: one.assetClassName, exact: one.exact, holders: [one] });
  });
  return [...found.values()];
}

/** The server's holdings, one row a holder, gathered under their security in the order the server sends them. */
function bySecurity(holdings: HoldingHit[]): FoundSecurity[] {
  const found = new Map<string, FoundSecurity>();
  holdings.forEach((one) => {
    const security = found.get(one.securityKey);
    if (security) {
      security.holders.push(one);
      security.identifier ??= one.identifier;
      security.ticker ??= one.ticker;
    } else {
      found.set(one.securityKey, { key: one.securityKey, name: one.securityName, identifier: one.identifier, ticker: one.ticker,
        bySecurity: one.matchedBySecurity, holders: [one] });
    }
  });
  return [...found.values()];
}

/**
 * The search in the top bar, across the back office for every role (25 Nov 2026): the screens on your menu, your
 * clients, the holdings in their portfolios and banks' files (an ISIN finds every one of your clients holding it),
 * prospects, model portfolios, proposals and, for the Admin, staff. Each group is only what your own screens show
 * you, and the server holds it to that: a portfolio manager finds nothing only the Admin may read.
 *
 * <p>The groups come folded (25 Nov 2026, the user's choice): each shows how many it found, and opens under itself
 * when clicked, so a short word does not fill the screen with every line it touches.
 *
 * <p>Holdings are gathered by security (3 Dec 2026, the user's "i search apple all the client should appear"): each
 * security, then every one of your clients holding it, wherever it sits in their holdings. Where the words name a
 * security (its name, ISIN or ticker) the Holdings group and that security come open by themselves; a security found
 * only by its class stays folded. A client's row opens their Consolidated Holdings with that line picked and its side
 * panel open; a line only their bank's file states is picked in Holdings by bank, with the bank line's own panel.
 *
 * <p>Sub-assets have their own group (3 Dec 2026, the user's "Yes, add it"): each sub-asset whose name matches, in its
 * asset class, then every one of your clients holding lines in it. One comes open by itself when it is the only one
 * found or its whole name was typed. A client's row opens the sub-asset on their Consolidated Holdings, with its panel.
 */
export function TopSearch({ screens }: { screens: SearchableScreen[] }) {
  const navigate = useNavigate();
  const user = useStaffUser();
  const [typedValue, setTypedValue] = useState("");
  const box = useSuggestionsBox(typedValue);
  const { typed } = box;
  const searching = box.showing && typed.trim().length >= 2;

  const customers = useListCustomers<CustomerPage, ApiError>(
    { query: typed, page: 0, size: 6 },
    { query: { enabled: box.showing, placeholderData: keepPreviousData } },
  );
  const everything = useSearchEverything<GlobalSearchResult, ApiError>(
    { q: typed },
    { query: { enabled: searching, placeholderData: keepPreviousData } },
  );
  const found = searching ? everything.data : undefined;
  // Which groups and securities were opened or shut by a click, for the words they were clicked on: new words start
  // every one as it comes again (folded, or open where the words name a security).
  const [opened, setOpened] = useState<{ words: string; groups: ReadonlySet<string> }>({ words: "", groups: new Set() });
  const flipped: ReadonlySet<string> = opened.words === typed ? opened.groups : new Set();
  const isOpen = (key: string, byDefault: boolean) => flipped.has(key) !== byDefault;
  const toggle = (group: string) => setOpened((was) => {
    const next = new Set(was.words === typed ? was.groups : []);
    if (next.has(group)) next.delete(group);
    else next.add(group);
    return { words: typed, groups: next };
  });

  function go(to: string) {
    setTypedValue("");
    void navigate(to);
  }
  // A holding opens the client's Consolidated Holdings for whoever reads portfolios, with that line picked and its side
  // panel open; for anyone else, the client's own file.
  const readsPortfolios = hasAnyAuthority(user, ...READS_CLIENT_PORTFOLIOS);
  const holdingsOf = (customerId: string, ask: Record<string, string | null>) => {
    if (!readsPortfolios) return clientFileHref(user, customerId);
    const query = new URLSearchParams(Object.entries(ask).filter((one): one is [string, string] => !!one[1])).toString();
    return `/client-workspace/${customerId}/holdings${query ? `?${query}` : ""}`;
  };

  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const screenHits = typed.trim().length < 2 ? [] : screens
    .filter((one) => words.every((word) => `${one.label} ${one.under ?? ""}`.toLowerCase().includes(word)))
    .slice(0, 5);

  const line = (key: string, group: string, Icon: LucideIcon, title: string, detail: string | null, tag: string | null, to: string): Suggestion => ({
    key,
    group,
    onChoose: () => go(to),
    content: (
      <>
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-canvas text-ink-soft"><Icon aria-hidden="true" className="size-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-ink"><Highlight text={title} query={typed} /></span>
          {detail && <span className="block truncate text-xs text-ink-muted"><Highlight text={detail} query={typed} /></span>}
        </span>
        {tag && <span className="font-mono text-xs whitespace-nowrap text-ink-muted">{tag}</span>}
      </>
    ),
  });

  // Each security found, then each client of yours holding it: their line's place in their holdings and its value.
  const securities = bySecurity(found?.holdings ?? []);
  const holdingItems = securities.flatMap((security): Suggestion[] => {
    const open = isOpen(`security:${security.key}`, security.bySecurity);
    const Chevron = open ? ChevronDown : ChevronRight;
    const clients = new Set(security.holders.map((one) => one.customerId)).size;
    const head: Suggestion = {
      key: `security:${security.key}`,
      group: "",
      keepOpen: true,
      onChoose: () => toggle(`security:${security.key}`),
      content: (
        <>
          <Chevron aria-hidden="true" className="size-3.5 shrink-0 text-ink-muted" />
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-canvas text-ink-soft"><Diamond aria-hidden="true" className="size-4" /></span>
          <span className="min-w-0 flex-1" aria-expanded={open}>
            <span className="block truncate font-semibold text-ink"><Highlight text={security.name} query={typed} /></span>
            {(security.identifier || security.ticker) && (
              <span className="block truncate text-xs text-ink-muted">
                <Highlight text={[security.identifier, security.ticker].filter(Boolean).join(" · ")} query={typed} />
              </span>
            )}
          </span>
          <span className="font-mono text-xs whitespace-nowrap text-ink-muted">{clients} client{clients === 1 ? "" : "s"}</span>
        </>
      ),
    };
    if (!open) return [head];
    return [head, ...security.holders.map((one, at): Suggestion => ({
      key: `holding:${security.key}:${one.customerId}:${one.positionId ?? at}`,
      group: "",
      // A bank file's line also names itself, for a client whose positions do not hold it (found in Holdings by bank).
      onChoose: () => go(holdingsOf(one.customerId, { position: one.positionId,
        ...(one.source === "BANK_FILE" ? { isin: one.identifier, line: one.name } : {}) })),
      content: (
        <span className="flex min-w-0 flex-1 items-center gap-3 pl-6">
          <Avatar name={one.clientName} className="size-8 text-2xs" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-ink"><Highlight text={one.clientName} query={typed} /></span>
            <span className="block truncate text-xs text-ink-muted" title={detailOf(one, security.name)}>{detailOf(one, security.name)}</span>
          </span>
          <span className="font-mono text-xs whitespace-nowrap text-ink-muted">{one.currency} {fullNumber(one.value)}</span>
        </span>
      ),
    }))];
  });

  // Each sub-asset found, in its class, then each client of yours holding lines in it: how many and what they are worth.
  const subAssets = bySubAsset(found?.subAssets ?? []);
  const subAssetItems = subAssets.flatMap((sub): Suggestion[] => {
    const open = isOpen(`sub:${sub.key}`, subAssets.length === 1 || sub.exact);
    const Chevron = open ? ChevronDown : ChevronRight;
    const clients = new Set(sub.holders.map((one) => one.customerId)).size;
    const head: Suggestion = {
      key: `sub:${sub.key}`,
      group: "",
      keepOpen: true,
      onChoose: () => toggle(`sub:${sub.key}`),
      content: (
        <>
          <Chevron aria-hidden="true" className="size-3.5 shrink-0 text-ink-muted" />
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-canvas text-ink-soft"><FolderTree aria-hidden="true" className="size-4" /></span>
          <span className="min-w-0 flex-1" aria-expanded={open}>
            <span className="block truncate font-semibold text-ink"><Highlight text={sub.subAsset} query={typed} /></span>
            <span className="block truncate text-xs text-ink-muted">Sub-asset · <Highlight text={sub.assetClassName} query={typed} /></span>
          </span>
          <span className="font-mono text-xs whitespace-nowrap text-ink-muted">{clients} client{clients === 1 ? "" : "s"}</span>
        </>
      ),
    };
    if (!open) return [head];
    return [head, ...sub.holders.map((one): Suggestion => ({
      key: `sub:${sub.key}:${one.customerId}`,
      group: "",
      onChoose: () => go(holdingsOf(one.customerId, { subAsset: one.subAsset, assetClass: one.assetClass })),
      content: (
        <span className="flex min-w-0 flex-1 items-center gap-3 pl-6">
          <Avatar name={one.clientName} className="size-8 text-2xs" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-ink"><Highlight text={one.clientName} query={typed} /></span>
            <span className="block truncate text-xs text-ink-muted">
              {[one.clientCode, `${one.lines} line${one.lines === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
            </span>
          </span>
          <span className="font-mono text-xs whitespace-nowrap text-ink-muted">{one.currency} {fullNumber(one.value)}</span>
        </span>
      ),
    }))];
  });

  const groups: { id: string; label: string; Icon: LucideIcon; items: Suggestion[]; count?: number; openByDefault?: boolean }[] = [
    { id: "screens", label: "Screens", Icon: PanelsTopLeft,
      items: screenHits.map((one) => line(`screen:${one.to}`, "Screens", one.icon, one.label, one.under, null, one.to)) },
    { id: "clients", label: "Clients", Icon: Users, items: (customers.data?.items ?? []).map((customer): Suggestion => ({
      key: `client:${customer.id}`,
      group: "",
      onChoose: () => go(clientFileHref(user, customer.id)),
      content: (
        <>
          <Avatar name={customer.fullName} photo={customer.photo} className="size-8 text-2xs" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-ink">
              <Highlight text={customer.fullName} query={typed} />
            </span>
            <span className="block truncate text-xs text-ink-muted">
              {customer.email ? <Highlight text={customer.email} query={typed} /> : "Entity, no email"}
            </span>
          </span>
          <span className="font-mono text-xs text-ink-muted">{customer.code}</span>
        </>
      ),
    })) },
    { id: "subAssets", label: "Sub-assets", Icon: FolderTree, items: subAssetItems, count: subAssets.length, openByDefault: true },
    { id: "holdings", label: "Holdings", Icon: Layers, items: holdingItems, count: securities.length,
      openByDefault: securities.some((one) => one.bySecurity) },
    { id: "prospects", label: "Prospects", Icon: UserRound, items: (found?.prospects ?? []).map((one) => line(`prospect:${one.id}`, "Prospects", UserRound, one.name,
      [one.email, kindOfClient(one)].filter(Boolean).join(" · "), one.reference, `/prospective-clients/${one.id}`)) },
    { id: "models", label: "Model portfolios", Icon: PieChart, items: (found?.models ?? []).map((one) => line(`model:${one.id}`, "Model portfolios", PieChart, one.name,
      one.riskProfile || null, null, `/model-portfolios/${one.id}`)) },
    { id: "proposals", label: "Proposals", Icon: FileText, items: (found?.proposals ?? []).map((one) => line(`proposal:${one.id}`, "Proposals", FileText, one.title,
      `${one.clientName} · ${one.status.toLowerCase().replaceAll("_", " ")}`, one.reference, `/proposals/${one.id}`)) },
    { id: "staff", label: "Staff", Icon: Briefcase, items: (found?.staff ?? []).map((one) => line(`staff:${one.id}`, "Staff", Briefcase, one.name, one.email, null, `/users/${one.id}`)) },
  ];

  // One row a group, with how many it found; its items under it once it is opened.
  const suggestions: Suggestion[] = groups.filter((one) => one.items.length > 0).flatMap((one) => {
    const open = isOpen(one.id, one.openByDefault ?? false);
    const Chevron = open ? ChevronDown : ChevronRight;
    const head: Suggestion = {
      key: `group:${one.id}`,
      group: "",
      keepOpen: true,
      onChoose: () => toggle(one.id),
      content: (
        <>
          <Chevron aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-50 text-primary-700"><one.Icon aria-hidden="true" className="size-4" /></span>
          <span className="flex-1 font-semibold text-ink" aria-expanded={open}>{one.label}</span>
          <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-semibold text-ink-soft">{one.count ?? one.items.length}</span>
        </>
      ),
    };
    return open ? [head, ...one.items.map((item) => ({ ...item, group: "", content: <span className="flex min-w-0 flex-1 items-center gap-3 pl-7">{item.content}</span> }))] : [head];
  });

  return (
    <SuggestionSearch
      box={box}
      id="top-search"
      label="Search screens, clients, holdings, ISINs, prospects, models and proposals"
      placeholder="Search everything"
      value={typedValue}
      onChange={setTypedValue}
      // Enter with nothing picked goes to the client list, carrying what was typed, rather than guessing.
      onSearch={(value) => {
        setTypedValue("");
        // Through the shared helper, because only the advisor was special-cased here: a portfolio
        // manager was sent to /clients, which is closed to them, and the guard bounced them home with
        // what they had just typed thrown away. The search looked as though it had simply done nothing.
        void navigate(clientListHref(user, value));
      }}
      suggestions={suggestions}
      loading={customers.isFetching || everything.isFetching}
      showAllLabel={
        (customers.data?.totalItems ?? 0) === 0
          ? undefined
          : `Show all ${customers.data?.totalItems} clients in the client list`
      }
      noMatches={`Nothing matches “${typed}”.`}
      className="w-96 max-w-full"
      // Wide enough for a holder's whole line (3 Dec 2026), opening leftwards from the box's right edge.
      listClassName="right-0 left-auto w-[38rem]"
    />
  );
}
