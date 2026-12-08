/**
 * A long checklist title cut to its main words (4 Dec 2026, the user: "make this line short"): the words before any
 * dash, bracket, colon or question mark, at most {@code most} characters. Show the full title on hover beside it.
 */
export function shortTitle(title: string, most = 42): string {
  const head = title.split(/\s+[—–-]\s+|\s*[(:?]/)[0]!.trim() || title;
  return head.length > most ? `${head.slice(0, most - 1).trimEnd()}…` : head;
}
