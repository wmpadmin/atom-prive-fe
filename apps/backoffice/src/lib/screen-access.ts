import { screenAddress } from "@atomprive/api-client";

/**
 * The level the person's role has for the screen at an address, as the permission matrix's Screens tab sets it: the
 * screen whose address is the longest start of it. Null where no screen claims the address.
 */
export function screenLevel(screens: Record<string, string> | undefined, path: string): string | null {
  if (!screens) return null;
  let best: string | null = null;
  for (const start of Object.keys(screens)) {
    if ((path === start || path.startsWith(`${start}/`)) && (best == null || start.length > best.length)) best = start;
  }
  return best == null ? null : (screens[best] ?? null);
}

/**
 * Whether this person's role may open the screen at this address (1 Dec 2026): what the screen gate refuses, asked
 * before a menu entry or a link to it is drawn, so neither leads to "can't open".
 */
export function mayOpenScreen(user: unknown, path: string): boolean {
  const [pathname, search = ""] = path.split("?");
  return screenLevel((user as { screens?: Record<string, string> }).screens, screenAddress(pathname ?? "", search)) !== "NONE";
}
