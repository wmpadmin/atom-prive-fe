/**
 * Whether a stakeholder detail is typed in capitals: a PAN or a passport number (15 Dec 2026, the user: "passprot and
 * pan should aut convert smal to capital - wherever we are aking them to fill"). The details are named in Config data.
 */
export function inCapitals(name: string): boolean {
  return /\bpan\b|passport/i.test(name);
}
