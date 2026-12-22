import type { IpsAllocationRow, IpsCheck } from "@atomprive/api-client/backoffice";

/**
 * What a rule's panel says when no exception is logged against it (22 Dec 2026, finding 5 of the Portfolio Manager walk).
 * An empty log is no proof that the rule held: the app logs only the asset class bands by itself. So it says where the
 * rule stands now, and that nothing is logged.
 */
export function nothingLogged(check: Pick<IpsCheck, "bound" | "status"> | undefined): string {
  const past = check?.status === "DEVIATION" || check?.status === "WARNING";
  const now = past ? `${check?.bound === "MIN" ? "Below" : "Over"} its limit now. ` : "";
  return `${now}Nothing logged in the last 12 months.`;
}

const BAND = "Allocation band · ";
const percent = (value: number) => `${Number(value.toFixed(2))}%`;

/**
 * What the panel of a line in the log says when the rule is not among the constraint checks (22 Dec 2026). An asset
 * class's band is read in the allocation table, not there, so it used to say "no longer checked" while it was open.
 */
export function whereItStands(rule: string,
  rows: Pick<IpsAllocationRow, "name" | "assetClass" | "min" | "max" | "actual" | "status">[]): string {
  const row = rule.startsWith(BAND) ? rows.find((one) => one.assetClass && one.name === rule.slice(BAND.length)) : undefined;
  if (row?.min == null || row.max == null) return "This rule is no longer checked; its history is below.";
  if (row.status === "NOTHING_HELD") return "Nothing is held now.";
  return `${row.status === "DEVIATION" ? "Outside" : "Within"} its band now: ${percent(row.actual)} against ${percent(row.min)} – ${percent(row.max)}.`;
}
