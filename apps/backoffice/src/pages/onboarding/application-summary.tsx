import type { StaffMember } from "@atomprive/api-client/backoffice";
import { Badge, Button } from "@atomprive/ui";
import { PencilLine } from "lucide-react";
import { reviewApplication, type FormApplication } from "./application";
import { RiskProfilesSummary } from "./risk-profiles-summary";
import { riskProfileGiven } from "./risk-profiling";
import { summarySections, type Row } from "./summary-sections";

interface SummaryProps {
  application: FormApplication;
  managers: StaffMember[] | undefined;
  /** When given, each section offers Edit, which opens that step. */
  onEdit?: (stepId: string) => void;
  /** A trust (27 Dec 2026): an entity in every step, and named Trust. */
  trust?: boolean;
}

/** Everything entered, section by section, as the last step of the form and for cases already submitted. */
export function ApplicationSummary({ application, managers, onEdit, trust }: SummaryProps) {
  const { steps } = reviewApplication(application, managers);
  const complete = (id: string) => steps.find((step) => step.id === id)?.complete ?? false;
  const { sections, certSections, signingSection } = summarySections(application, managers, Boolean(onEdit), trust);

  const drawSection = (section: { id: string; title: string; rows: Row[] }) => (
        <section key={section.id} className="rounded-xl border border-line">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-slate-50/60 px-4 py-2.5">
            <h3 className="text-sm font-bold">{section.title}</h3>
            <div className="flex items-center gap-2">
              {onEdit && !complete(section.id) && <Badge tone="warning">Needs details</Badge>}
              {onEdit && (
                <Button size="sm" variant="ghost" onClick={() => onEdit(section.id)}>
                  <PencilLine aria-hidden="true" />
                  Edit
                </Button>
              )}
            </div>
          </div>
          <dl className="grid gap-x-6 gap-y-3 px-4 py-4 sm:grid-cols-2 xl:grid-cols-3">
            {section.rows.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-2xs font-medium tracking-wide text-ink-muted uppercase">{label}</dt>
                <dd className={value ? "mt-0.5 text-sm font-medium break-words whitespace-pre-line" : "mt-0.5 text-sm text-ink-muted"}>{value || "—"}</dd>
              </div>
            ))}
          </dl>
        </section>
  );

  return (
    <div className="space-y-4">
      {sections.map((section) => drawSection(section))}
      {/* A case submitted before 24 Nov 2026 has none: only the form being filled in shows an empty one. */}
      {(onEdit || application.riskProfiles.some(riskProfileGiven)) && (
        <RiskProfilesSummary
          profiles={application.clientType === "ENTITY" ? application.riskProfiles.slice(0, 1).map((one) => ({ ...one, filledInFor: application.entity.legalName })) : application.riskProfiles}
          complete={(index) => steps.filter((step) => step.id.startsWith(`risk-${index}-`)).every((step) => step.complete)}
          // Edit opens the questionnaire where it still needs something, or at its start.
          onEdit={onEdit && ((index) => onEdit(steps.find((step) => step.id.startsWith(`risk-${index}-`) && !step.complete)?.id ?? `risk-${index}-knowledge`))}
        />
      )}
      {/* The self-certification after the questionnaires, as the form asks it (25 Nov 2026); a case from before has none. */}
      {(onEdit || certSections.some((section) => section.rows.some(([, value]) => value))) && certSections.map((section) => drawSection(section))}
      {signingSection && drawSection(signingSection)}
    </div>
  );
}
