import type { Offered } from "./suggest-input";

/**
 * What a suggestion box lists for what is typed: everything when nothing is typed, otherwise only what contains it,
 * the exact name first, then names starting with it, then the rest in their own order.
 *
 * <p>14 Dec 2026 (full walk, finding 2, "Yes, fix 2"): typing a town's full name ("Pune") used to list the state's
 * first towns instead (Achalpur, Ahilyanagar…), because an exact match switched the narrowing off.
 */
export function suggestMatches(offered: Offered[], typed: string, shown: number): Offered[] {
  const wanted = typed.trim().toLowerCase();
  if (wanted === "") return offered.slice(0, shown);
  const rank = (one: Offered) => {
    const name = one.value.toLowerCase();
    if (name === wanted) return 0;
    if (name.startsWith(wanted)) return 1;
    return 2;
  };
  return offered
    .map((one, at) => ({ one, at, rank: rank(one) }))
    .filter(({ one }) => one.value.toLowerCase().includes(wanted) || one.detail?.toLowerCase().includes(wanted))
    .sort((a, b) => a.rank - b.rank || a.at - b.at)
    .slice(0, shown)
    .map(({ one }) => one);
}
