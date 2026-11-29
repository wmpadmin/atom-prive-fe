/**
 * Each desk's own list before Go ahead on deactivating a client (29 Nov 2026). Read by cast until the API client is
 * next generated.
 */

/** One line a desk ticks, with what the system sees about it where it can. */
export type DeskCheck = { key: string; says: string; seen: string | null; open: boolean };

/** A desk's list on a clearance row or a My clearances row; empty for a desk that ticks the one general line. */
export function checksOf(row: object): DeskCheck[] {
  return (row as { checks?: DeskCheck[] }).checks ?? [];
}

/** The lines a Go ahead rested on, as they read when ticked; empty for anything else. */
export function tickedOf(row: object): string[] {
  return (row as { ticked?: string[] }).ticked ?? [];
}

/** What a Go ahead is refused with on the screen while lines are unticked, as the server says it. */
export const UNTICKED = "Tick every line on your list to go ahead, or say Still pending with what is open.";
