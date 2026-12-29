/**
 * Whether a choice held an answer before the key or the mouse that changes it (29 Dec 2026, the user: "Fix Trust findings").
 * A browser ticks the choice first and tells of the click after, so by then an empty choice reads as answered, and a
 * tick just taken off as empty. Noted as the key or the button goes down, and used up by the click that follows.
 */
export function choiceBefore() {
  let noted: { key: string; held: boolean } | null = null;
  return {
    note(key: string, held: boolean) {
      noted = { key, held };
    },
    /** What was noted of this choice; undefined when nothing was, or it was another's. */
    take(key: string): boolean | undefined {
      const held = noted?.key === key ? noted.held : undefined;
      noted = null;
      return held;
    },
  };
}
