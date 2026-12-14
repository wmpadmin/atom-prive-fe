import { useCallback, useState } from "react";

/**
 * How wide a reader has made one column of a table, kept in this browser beside the table's arrangement (13 Dec 2026,
 * the user: "us col extendable kr sku"). Nothing kept is the column's own width, as the table lays it out.
 */
export function useColumnWidth(table: string, column: string) {
  // Under the arrangements' own prefix, so forgetting every table arrangement forgets this too.
  const where = `atomprive.table-view.widths.${table}.${column}`;
  const [width, setWidth] = useState<number | undefined>(() => {
    const kept = Number(window.localStorage.getItem(where));
    return Number.isFinite(kept) && kept > 0 ? kept : undefined;
  });
  const settle = useCallback((to: number | undefined) => {
    setWidth(to);
    if (to === undefined) window.localStorage.removeItem(where);
    else window.localStorage.setItem(where, String(Math.round(to)));
  }, [where]);
  return { width, drag: setWidth, settle };
}
