/**
 * What a figure box accepts as it is typed: digits and at most one decimal point, with any grouping commas
 * dropped so a figure pasted from a statement still lands. Anything else never reaches the box.
 *
 * <p>A native number box is not enough on its own. It accepts "e", because that is how a number may be
 * written in scientific notation, and then reports its value as empty — so a figure somebody fumbled is
 * quietly dropped rather than questioned.
 *
 * @param typed what the box would now hold
 * @param was what it held before, which is kept when the new text is not part of a figure
 */
export function asFigure(typed: string, was: string) {
  const cleaned = typed.replace(/[,\s]/g, "");
  return /^\d*\.?\d*$/.test(cleaned) ? cleaned : was;
}

/**
 * What typed shares come to, as somebody adding them by hand would have it.
 *
 * <p>The browser keeps 47.73 and 36.66 as the nearest binary fractions, so a split that is exactly 100% can come to
 * 99.99999999999999, and a check for 100 then refuses a plan that is right. Eight decimals is far finer than any share
 * the firm types and far coarser than that error, so only a real shortfall is left.
 */
export function addUp(shares: number[]): number {
  return Number(shares.reduce((sum, share) => sum + share, 0).toFixed(8));
}
