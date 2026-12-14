import type { CSSProperties } from "react";

/**
 * The least width of a queue table's column (12 Dec 2026, the user: "yeh sab ek sath kyu hai yeh col hai" → "Wider
 * gaps, from the left"): about 170 px (14rem), or an equal share of the card when that many would not fit (less 3rem
 * for the last, empty column's padding), so the gaps never make the table scroll sideways. `count` is the columns with
 * a heading; the table's wrapper is an `@container`.
 */
export const spreadOver = (count: number): CSSProperties =>
  ({ minWidth: `min(14rem, calc((100cqw - 3rem) / ${Math.max(count, 1)}))` });
