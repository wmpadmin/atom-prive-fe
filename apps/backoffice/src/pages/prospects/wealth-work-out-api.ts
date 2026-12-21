import { http } from "@atomprive/api-client";
import type { HolderWealth, WealthPeriod, WealthTotals, WealthView } from "@atomprive/api-client/backoffice";

/**
 * One of a holder's tables (14 Dec 2026, the user chose "Second table, same person"): its number, which stays when
 * another is removed, its name if given, its rows and their totals. Read by hand until the API client is next generated.
 */
export interface WealthTable {
  number: number;
  name: string | null;
  periods: WealthPeriod[];
  totals: WealthTotals;
}

/** A holder's tables, Table 1 first; a view from before tables were kept has its rows as Table 1. */
export function tablesOf(holder: HolderWealth): WealthTable[] {
  const tables = (holder as HolderWealth & { tables?: WealthTable[] }).tables;
  return tables && tables.length > 0 ? tables : [{ number: 1, name: null, periods: holder.periods, totals: holder.totals }];
}

/** Names a holder's table, or keeps a new one that has no rows yet; a blank name takes it off. */
export const nameWealthTable = (prospectId: string, holderId: string, table: number, name: string | null) =>
  http<WealthView>(`/api/backoffice/prospects/${prospectId}/wealth/holders/${holderId}/tables/${table}`, {
    method: "PUT",
    body: JSON.stringify({ name }),
    headers: { "Content-Type": "application/json" },
  });

/** Takes a holder's table away with its rows; Table 1 stays. */
export const removeWealthTable = (prospectId: string, holderId: string, table: number) =>
  http<WealthView>(`/api/backoffice/prospects/${prospectId}/wealth/holders/${holderId}/tables/${table}`, {
    method: "DELETE",
  });

/** A typed row as the server works it out: empty until it has a From and a To that isn't before it. */
export interface WorkedOutPeriod {
  years: number | null;
  earnings: number | null;
  expenses: number | null;
  savings: number | null;
}

export interface WealthWorkedOut {
  periods: WorkedOutPeriod[];
  /** Each table's totals from its rows sent (14 Dec 2026). */
  tables: { number: number; totals: WealthTotals }[];
  totals: WealthTotals;
}

export interface TypedPeriod {
  fromYear: number | null;
  toYear: number | null;
  /** Business turnover / salary a year, one figure (19 Dec 2026). */
  turnover: number | null;
  expensePercent: number | null;
  equity: number | null;
  realEstate: number | null;
  /** The holder's table the row is in; the first when not said. */
  tableNo?: number;
}

/**
 * A holder's rows worked out on the server as they are typed, nothing saved (14 Dec 2026, the user: "the formulas should
 * come auto even if i dont click n save"), so the screen never adds the figures up itself. Called by hand until the API
 * client is next generated.
 */
export const workOutWealth = (prospectId: string, periods: TypedPeriod[]) =>
  http<WealthWorkedOut>(`/api/backoffice/prospects/${prospectId}/wealth/work-out`, {
    method: "POST",
    body: JSON.stringify({ periods }),
    headers: { "Content-Type": "application/json" },
  });

/**
 * A saved row's business turnover / salary a year, one figure since 19 Dec 2026. A server from before then sends the
 * salary apart: added in, so the row reads the same and nothing is lost when it is saved.
 */
export function incomeOf(period: WealthPeriod): number {
  return period.turnover + ((period as WealthPeriod & { salary?: number }).salary ?? 0);
}

/** A saved row's figures, for working it out with the rows typed in another table (14 Dec 2026). */
export function savedTyped(period: WealthPeriod): TypedPeriod {
  return { fromYear: period.fromYear, toYear: period.toYear, turnover: incomeOf(period),
    expensePercent: period.expensePercent, equity: period.equity, realEstate: period.realEstate };
}
