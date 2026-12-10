import { cn } from "@atomprive/ui";

/** What is new in the KYC review queue, as drawn (9 Dec 2026, style A: soft blue). The data is in kyc-news.ts. */

/** "New" beside a row's name (style A, soft blue). */
export function NewTag() {
  return (
    <span className="shrink-0 rounded-full bg-primary-100 px-2 py-px text-2xs font-bold whitespace-nowrap text-primary-700">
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

/** How many are new beside the menu item. */
export function NewInMenu({ count }: { count: number }) {
  return (
    <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-primary-100 px-1.5 text-2xs font-bold text-primary-700 tabular-nums">
      {count}
      <span className="sr-only"> new</span>
    </span>
  );
}
