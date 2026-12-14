import { cn } from "@atomprive/ui";
import {
  Briefcase,
  ChartColumn,
  FileText,
  Handshake,
  IdCard,
  MapPin,
  ShieldCheck,
  User,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { ProfileSection, ProfileTab } from "./client-profile-data";

/** The lines read first, in a strip above the cards (13 Dec 2026, layout C, mockup approved): the line, then its tile's name. */
const KEY_FACTS: [string, string][] = [
  ["Client code", "Client code"],
  ["Client type", "Client type"],
  ["Model", "Model"],
  ["Total net worth", "Total net worth"],
  ["Politically exposed person", "Politically exposed"],
  ["Signing authority", "Signing"],
];

const ICONS: Record<string, LucideIcon> = {
  "Client": IdCard,
  "Personal details": User,
  "Address and contact": MapPin,
  "Professional details": Briefcase,
  "Business intentions with us": Handshake,
  "Wealth and income": Wallet,
  "Experience and understanding of financial markets": ChartColumn,
  "Risk profile": ShieldCheck,
  "Self-certification": FileText,
  "Joint account": Users,
};

/**
 * The tabs, the key facts and a card for each section, two to a row (13 Dec 2026, the user: "har card ka size ek jaisa ho
 * and alignment mat khrab ho"): both cards of a row the same size, and every card's details on the same three columns.
 */
export function ProfileTabs({ tabs }: { tabs: ProfileTab[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = tabs.find((one) => one.key === picked) ?? tabs.find((one) => one.own) ?? tabs[0];
  if (!shown) return null;
  const sections = shown.sections.filter((section) => section.rows.length > 0);
  const facts = KEY_FACTS.flatMap(([line, name]) => {
    const row = sections.flatMap((section) => section.rows).find(([label]) => label === line);
    return row ? [{ name, value: row[1] }] : [];
  });
  return (
    <div>
      {tabs.length > 1 && (
        <div role="tablist" aria-label="Account holders" className="-mx-5 mb-4 flex border-b border-line px-5">
          {tabs.map((one) => (
            <button key={one.key} type="button" role="tab" aria-selected={one.key === shown.key} onClick={() => setPicked(one.key)}
              className={cn("-mb-px border-b-[3px] px-4 pt-1 pb-2 text-left", one.key === shown.key ? "border-primary-600" : "border-transparent hover:border-line")}>
              <span className={cn("block text-sm font-semibold", one.key === shown.key ? "text-primary-700" : "text-ink-soft")}>{one.name}</span>
              <span className="block text-xs text-ink-muted">Client {tabs.indexOf(one) + 1}{one.code ? ` · ${one.code}` : ""}</span>
            </button>
          ))}
        </div>
      )}
      {facts.length > 0 && (
        <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {facts.map((fact) => (
            <div key={fact.name} className="min-w-0 rounded-xl bg-primary-50 px-3.5 py-3">
              <dt className="text-xs font-semibold text-primary-700">{fact.name}</dt>
              <dd className="mt-0.5 text-base font-bold break-words text-ink">
                {isEmpty(fact.value) ? <span className="text-sm font-medium text-ink-muted/80">Not on file</span> : fact.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {sections.map((section) => <SectionCard key={section.id} section={section} />)}
      </div>
    </div>
  );
}

function SectionCard({ section }: { section: ProfileSection }) {
  const Icon = ICONS[section.title] ?? FileText;
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-white">
      {/* A heading band, as the user showed it (13 Dec 2026, "lge heading hai"). */}
      <h3 className="flex h-12 shrink-0 items-center gap-2.5 border-b border-line bg-slate-100/80 px-4 text-[0.9375rem] font-bold text-ink">
        <Icon aria-hidden="true" className="size-[1.125rem] shrink-0 text-ink" />
        {section.title}
      </h3>
      <dl className="grid flex-1 grid-cols-2 content-start gap-x-5 px-4 pt-3.5 pb-1 xl:grid-cols-3">
        {section.rows.map(([label, value]) => (
          <div key={label} className="min-h-16 min-w-0 pb-2.5">
            <dt className="text-xs leading-snug text-ink-muted">{label}</dt>
            <dd className="mt-0.5 text-[0.8125rem] leading-snug font-semibold break-words whitespace-pre-line text-ink">
              {isEmpty(value) ? <span className="font-medium text-ink-muted/80">Not on file</span> : value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function isEmpty(value: ReactNode) {
  return value === null || value === undefined || value === false || value === "";
}
