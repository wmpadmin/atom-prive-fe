type Series = { type?: string; data?: unknown; [key: string]: unknown };

const amountOf = (part: unknown) =>
  Number(typeof part === "object" && part !== null && "value" in part ? (part as { value: unknown }).value : part) || 0;

/**
 * A ring whose parts are all 0 as one plain ring (29 Dec 2026). ECharts splits such a ring into equal parts, so a
 * dashboard with no portfolios at all showed a third of them off plan.
 *
 * @param colour what the plain ring is drawn in
 */
export function plainWhenEmpty<Option extends object>(option: Option, colour: string): Option {
  const { series } = option as { series?: Series | Series[] };
  if (!series) return option;
  const drawn = (one: Series): Series =>
    one.type === "pie" && Array.isArray(one.data) && one.data.length > 0 && one.data.every((part) => amountOf(part) === 0)
      ? { ...one, data: [], showEmptyCircle: true, emptyCircleStyle: { color: colour } }
      : one;
  return { ...option, series: Array.isArray(series) ? series.map(drawn) : drawn(series) };
}
