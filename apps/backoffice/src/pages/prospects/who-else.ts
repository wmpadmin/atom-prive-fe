/**
 * Who else was at a call (8 Dec 2026): staff picked from the firm's list, anyone else added by name. A note keeps them
 * as one line of names, "Charlotte Webb, Mr Shah (their CA)", as it always has.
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

/**
 * The people added by name on this client's earlier notes, not on the staff list (8 Dec 2026, the user: "if i add it
 * auto comes next time in last"): in the order they were first added, oldest first, so the newest is last. Only this
 * client's notes are read, so nobody sees names from a client that isn't theirs.
 */
export function addedBefore(notes: { attendees?: string | null; writtenAt: string }[], staffNames: string[]): string[] {
  const staff = new Set(staffNames.map((one) => one.toLowerCase()));
  const seen = new Set<string>();
  const others: string[] = [];
  for (const note of [...notes].sort((x, y) => x.writtenAt.localeCompare(y.writtenAt))) {
    for (const name of namesIn(note.attendees)) {
      const key = name.toLowerCase();
      if (!staff.has(key) && !seen.has(key)) {
        seen.add(key);
        others.push(name);
      }
    }
  }
  return others;
}
