/**
 * The size a ring's total is written at: in full, and small enough to stay inside the ring (29 Dec 2026). A CSS length,
 * since the ring is as wide as its box, which narrows with the page: the box has to be a container (@container).
 *
 * @param height the chart's height in pixels; the hole is 62% of the lesser of it and the box's width
 * @param largest the size a short total is written at
 */
export function ringTextSize(text: string, height: number, largest: string) {
  return `min(${largest}, min(100cqw, ${height}px) * ${ringTextShare(text).toFixed(4)})`;
}

/** The same as a share of the ring's size: clear of the hole by a tenth, a character being about 0.57 of its size wide. */
export function ringTextShare(text: string) {
  return (0.62 * 0.9) / (text.length * 0.57);
}
