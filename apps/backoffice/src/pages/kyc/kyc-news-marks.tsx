import { cn } from "@atomprive/ui";

/**
 * What is new in the KYC review queue, as drawn (9 Dec 2026, style A: soft blue), and the menu's red dot for what waits
 * (12 Dec 2026). The data is in kyc-news.ts and compliance-waiting.ts.
 */

/**
 * "New" beside a row's name (style A, soft blue). Red on Prospective Clients (14 Dec 2026, the user's "Yes, build it" to
 * the red-dot mockup), where the menu's dot and the "New for you" box are red too.
 */
export function NewTag({ tone = "blue" }: { tone?: "blue" | "red" }) {
  return (
    <span className={cn("shrink-0 rounded-full px-2 py-px text-2xs font-bold whitespace-nowrap",
      tone === "red" ? "bg-red-100 text-red-700" : "bg-primary-100 text-primary-700")}>
      New
    </span>
  );
}

/** "N new" on a queue tab; light on the selected tab's blue. */
export function NewOnTab({ count, on }: { count: number; on: boolean }) {
  return (
    <span className={cn("rounded-full px-2 py-px text-2xs font-bold whitespace-nowrap",
      on ? "bg-white/25 text-white" : "bg-primary-100 text-primary-700")}>
      {count} new
    </span>
  );
}

/**
 * A red dot beside the menu item while anything waits on Compliance's decision (12 Dec 2026, the user: "jab bhi koi new
 * appr aye red indicator dot jaisa dedo ke need action", chose a dot with no number, the red of Needs action, shown
 * "While anything waits", opened or not; the queue's own marks stay pale blue). How many is said to a screen reader.
 * Green on Prospective Clients while all that is new is go-aheads from Compliance (19 Dec 2026, mockup approved).
 */
export function WaitingInMenu({ count, word = "waiting", tone = "red" }: { count: number; word?: string; tone?: "red" | "green" }) {
  return (
    <span className={cn("size-2.5 shrink-0 rounded-full", tone === "green" ? "bg-green-600" : "bg-red-600")}>
      <span className="sr-only">{count} {word}</span>
    </span>
  );
}

/**
 * The yellow warning sign at the top right of the KYC review queue while a final decision waits on Compliance (14 Dec
 * 2026, the user's warning-sign picture, "this triangle should come here"; chosen "Move it: page only", "Sign with a
 * short line"; it was beside the menu entry before). Pointing at it names whose; clicking opens Prospective clients,
 * where Review and decide is.
 */
export function DecisionsPending({ names, onOpen }: { names: string[]; onOpen: () => void }) {
  if (names.length === 0) return null;
  return (
    <button type="button" onClick={onOpen} title={`Ready for your final decision: ${names.join(", ")}`}
      className="inline-flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-semibold text-ink hover:bg-white focus-visible:outline-2 focus-visible:outline-primary-500">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 shrink-0">
        <path d="M12 2.6 22.4 20.6H1.6Z" fill="#fcd34d" stroke="#1f2937" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M12 9v5.2" stroke="#1f2937" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="12" cy="17.3" r="1.25" fill="#1f2937" />
      </svg>
      {names.length} ready for your final decision
    </button>
  );
}
