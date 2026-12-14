import { Pencil } from "lucide-react";
import type { FormApplication } from "../onboarding/application";
import { summarySections } from "../onboarding/summary-sections";
import { partKey } from "./onboard-complete";

/**
 * Saved onboarding details read as the form (13 Dec 2026, the user: "once i submit the onb detail it should show me onb
 * details in form format until unless i click and override them"; mockup "One page like the form" approved): one part,
 * a holder, the company or the signing, its sections one under another, each answer under its label in the form's words.
 */
export function OnboardDetailsSheet({ application, parts, title, onPick }: {
  application: FormApplication;
  /** The part shown, by {@link partKey}. */
  parts: ReadonlySet<string>;
  title: string;
  /**
   * A click on an answer (14 Dec 2026, point 9, the user picked "Click the answer"): its section, and whether it holds
   * one. Left out where nothing can be changed.
   */
  onPick?: (sectionId: string, filled: boolean) => void;
}) {
  const { sections, signingSection } = summarySections(application, undefined, true);
  const shown = [...sections, ...(signingSection ? [signingSection] : [])].filter((section) => {
    const key = partKey(section.id);
    return key !== null && parts.has(key);
  });
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white" aria-label={title}>
      <h3 className="border-b border-line bg-primary-50/60 px-5 py-3 text-sm font-bold text-primary-700">{title}</h3>
      {shown.map((section) => (
        <div key={section.id} className="overflow-hidden border-b border-line last:border-b-0">
          <h4 className="border-b border-line bg-slate-50/70 px-5 py-2 text-2xs font-bold tracking-wider text-ink-soft uppercase">
            {section.title.replace(/^[^·]*·\s*/, "")}
          </h4>
          <dl className="-mr-px -mb-px grid sm:grid-cols-2 xl:grid-cols-4">
            {section.rows.map(([label, value]) => (
              <div key={label} className="group relative min-w-0 border-r border-b border-line px-5 py-2.5">
                <dt className="text-xs text-ink-muted">{label}</dt>
                <dd className={value ? "mt-0.5 text-sm font-semibold break-words whitespace-pre-line" : "mt-0.5 text-sm text-ink-muted"}>
                  {value || "—"}
                </dd>
                {onPick && (
                  <button type="button" aria-label={`Change ${label}`} onClick={() => onPick(section.id, Boolean(value))}
                    className="absolute inset-0 flex cursor-pointer items-start justify-end p-2 hover:bg-primary-50/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-600">
                    <Pencil aria-hidden="true" className="size-3.5 text-primary-600 opacity-0 group-hover:opacity-100" />
                  </button>
                )}
              </div>
            ))}
          </dl>
        </div>
      ))}
    </section>
  );
}
