import { getPriceSource, onPriceSourceChange, setPriceSource, type PriceSource } from "@atomprive/api-client";
import { cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

/** The price the client workspace is read at, kept in step with the switch. */
export function usePriceSource(): PriceSource {
  return useSyncExternalStore(onPriceSourceChange, getPriceSource);
}

const CHOICES: { id: PriceSource; label: string }[] = [
  { id: "SECURITY_MASTER", label: "Security master" },
  { id: "BANK", label: "Bank" },
];

/**
 * Two views of every client screen (2 Dec 2026, the user's "do trah ka view do ... ek toggle dedo"): at the Security
 * master's prices, which the firm values at and every screen opens on, or at each bank's own. Only the client
 * workspace follows it; the firm's AUM, drift and IPS alerts stay on the Security master's.
 */
export function PriceSourceSwitch() {
  const source = usePriceSource();
  const queryClient = useQueryClient();
  const pick = (next: PriceSource) => {
    if (next === source) return;
    setPriceSource(next);
    // Every client screen's figures read again at the price now picked; nothing from the other view stays on screen.
    void queryClient.resetQueries({ predicate: (query) => String(query.queryKey[0] ?? "").includes("/client-workspace/") });
  };
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      <p className="text-2xs text-ink-muted">
        {source === "BANK"
          ? "Each bank's own price and value. The firm's AUM, drift and IPS alerts stay on Security master prices."
          : "Bloomberg prices from the Security master. Where it has no price, the bank's price stands (marked)."}
      </p>
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-ink-muted">Prices</span>
        <div role="radiogroup" aria-label="Prices" className="flex gap-0.5 rounded-lg bg-slate-100 p-0.5">
          {CHOICES.map((one) => (
            <button key={one.id} type="button" role="radio" aria-checked={source === one.id} onClick={() => pick(one.id)}
              className={cn("rounded-md px-3 py-1 text-xs font-semibold",
                source === one.id ? "bg-white text-ink shadow-sm ring-1 ring-line" : "text-ink-muted hover:text-ink")}>
              {one.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The small mark on a figure the bank gave, where the Security master has none for it. */
export function BankPriceTag({ title = "The Security master has no price for this; the bank's own price stands" }: { title?: string }) {
  return (
    <span className="ml-1 rounded bg-amber-50 px-1 py-px text-3xs font-semibold text-amber-800 ring-1 ring-amber-200"
      title={title}>
      bank
    </span>
  );
}
