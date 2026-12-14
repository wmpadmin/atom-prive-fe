/**
 * Who else was at a call (8 Dec 2026): staff picked from the firm's list, anyone else added by name under Other, for that
 * note only (9 Dec 2026). A note keeps them as one line of names, "Charlotte Webb, Mr Shah (their CA)", as it always has.
 */

/** The names on a note's line, in its order, blanks and repeats left out. */
export function namesIn(line: string | null | undefined): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const part of (line ?? "").split(",")) {
    const name = part.trim().replace(/\s+/g, " ");
    if (name && !seen.has(name.toLowerCase())) {
      seen.add(name.toLowerCase());
      names.push(name);
    }
  }
  return names;
}

/** The names as a note keeps them. */
export const lineOf = (names: string[]) => names.join(", ");
