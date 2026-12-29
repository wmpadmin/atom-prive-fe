import { ChartLine, ChartNoAxesCombined, FileText, ListFilter, Star, Gauge, Gem, Landmark, Layers, LayoutDashboard, List, Network, ShieldCheck, TrendingUp, type LucideIcon } from "lucide-react";

/**
 * The screens of a client's workspace, in the order its side menu lists them.
 *
 * <p>Only the screens that are built. Each screen joins this list, and the router, the day it is built: a menu entry that leads
 * nowhere is worse than none.
 *
 * @property path under /client-workspace/:customerId; empty for the screen the workspace opens on
 * @property group the heading it sits under in the side menu, where it has one
 */
export type WorkspaceScreen = { id: string; label: string; path: string; icon: LucideIcon; group?: string };

export const WORKSPACE_SCREENS: WorkspaceScreen[] = [
  { id: "overview", label: "Overview", path: "", icon: LayoutDashboard },
  { id: "review", label: "Portfolio Review", path: "review", icon: FileText },
  { id: "structure", label: "Entity Structure", path: "structure", icon: Network },
  { id: "ips", label: "IPS Monitoring", path: "ips", icon: ShieldCheck },
  { id: "holdings", label: "Consolidated Holdings", path: "holdings", icon: List },
  { id: "performance", label: "Performance & Attribution", path: "performance", icon: ChartNoAxesCombined },
  { id: "risk", label: "Risk & Exposure", path: "risk", icon: Gauge },
  { id: "equity", label: "Equity Analytics", path: "equity", icon: TrendingUp, group: "Asset class analytics" },
  { id: "fixed-income", label: "Fixed Income Analytics", path: "fixed-income", icon: Landmark, group: "Asset class analytics" },
  { id: "private-markets", label: "Private Markets", path: "private-markets", icon: Layers, group: "Asset class analytics" },
  { id: "collectibles", label: "Collectibles & Real Assets", path: "collectibles", icon: Gem, group: "Asset class analytics" },
  { id: "structured-equity", label: "Equity Structured", path: "structured-equity", icon: ChartLine, group: "Structured products" },
  { id: "structured-fixed-income", label: "Fixed Income Structured", path: "structured-fixed-income", icon: ListFilter, group: "Structured products" },
  { id: "structured-alternative", label: "Alternative Structured", path: "structured-alternative", icon: Star, group: "Structured products" },
];

/** Where one client's workspace opens. */
export function workspaceOf(customerId: string, screen = "") {
  return `/client-workspace/${customerId}${screen ? `/${screen}` : ""}`;
}

/** Goes with every click on the client's menu, for a screen that greets whoever opens it from there. */
export const FROM_MENU = { fromMenu: true };
