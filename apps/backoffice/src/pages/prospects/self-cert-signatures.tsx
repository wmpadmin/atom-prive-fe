import { cn } from "@atomprive/ui";
import { Check, Clock } from "lucide-react";

/** A line of the Signatures panel: done (green tick) or still waiting (clock). */
export function SignatureStep({ done, label, said }: { done: boolean; label: string; said: string }) {
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden="true" className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full",
        done ? "bg-emerald-500 text-white" : "bg-slate-200 text-ink-muted")}>
        {done ? <Check className="size-3.5" strokeWidth={3} /> : <Clock className="size-3.5" />}
      </span>
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-ink-muted">{said}</span>
      </span>
    </li>
  );
}
