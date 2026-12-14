/**
 * Whether the "Ready for your decision" pop-up opens on this reading (13 Dec 2026): only when everything has just become
 * approved, read as not so before and so now on the same page, or, on the first reading, when the reader has just come
 * back from deciding a paper on its own screen. A page that was ready when opened stays quiet.
 *
 * @param was the last reading for this prospect on this page; undefined before the first
 * @param now this reading: nothing left to approve
 * @param cameBack the page was returned to from a paper's own screen after a decision
 */
export function readyMoment(was: boolean | undefined, now: boolean, cameBack: boolean): boolean {
  if (!now) return false;
  return was === false || (was === undefined && cameBack);
}
