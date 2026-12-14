import { holderName, namedControllers, type FormApplication } from "./application";
import { SELF_CERT_TITLE } from "./print-wording";
import { ENTITY_CERT_GUIDE, INDIVIDUAL_CERT_GUIDE, type GuidePage } from "./self-certification-wording";

/** One step of a self-certification on its tab (10 Dec 2026): the part it belongs to, its own heading, whose form. */
export type CertStepInfo = { id: string; part: string; label: string; form: string | null };

/**
 * Every step of the self-certification, in the paper's own order (10 Dec 2026): each holder's form (its opening, Part 1,
 * Part 2, Part 3), or the entity's (Parts 1 to 4) and an Annex for each controlling person, then the paper's instructions
 * and definitions. Nothing of the paper is left out.
 */
export function certStepList(application: FormApplication, name: string): CertStepInfo[] {
  const steps: CertStepInfo[] = [];
  let guide: GuidePage[];
  if (application.clientType === "ENTITY") {
    const form = application.entity.selfCertification;
    const entityName = application.entity.legalName || name;
    steps.push(
      { id: "e-opening", part: entityName, label: SELF_CERT_TITLE.entity, form: "entity" },
      { id: "e-part1", part: entityName, label: "Part 1 · Identification of Account Holder", form: "entity" },
      { id: "e-part2", part: entityName, label: "Part 2 · Tax Residence Information", form: "entity" },
      { id: "e-part3", part: entityName, label: "Part 3 · Entity Classification", form: "entity" },
      { id: "e-part4", part: entityName, label: "Part 4 · Declaration and Signature", form: "entity" },
    );
    namedControllers(form).forEach((place) => {
      const part = `Controlling person · ${form.controllingPersons[place]!.fullName!.trim()}`;
      steps.push(
        { id: `c${place}-part1`, part, label: "Part 1 · Identification of Controlling Person", form: "entity" },
        { id: `c${place}-part2`, part, label: "Part 2 · Tax Residence Information", form: "entity" },
        { id: `c${place}-part3`, part, label: "Part 3 · Type of Controlling Person", form: "entity" },
        { id: `c${place}-part4`, part, label: "Part 4 · Declaration and Signature of Controlling Person", form: "entity" },
      );
    });
    guide = ENTITY_CERT_GUIDE;
  } else {
    application.holders.forEach((holder, index) => {
      if (index > 0 && holder.details.skipped) return;
      const part = holderName(holder, index);
      steps.push(
        { id: `h${index}-opening`, part, label: SELF_CERT_TITLE.individual, form: `h${index}` },
        { id: `h${index}-part1`, part, label: "Part 1 · Identification of Account Holder", form: `h${index}` },
        { id: `h${index}-part2`, part, label: "Part 2 · Tax Residence Information", form: `h${index}` },
        { id: `h${index}-part3`, part, label: "Part 3 · Declaration and Signature", form: `h${index}` },
      );
    });
    guide = INDIVIDUAL_CERT_GUIDE;
  }
  guide.forEach((page, at) => steps.push({ id: `guide-${at}`, part: "Instructions and definitions", label: page.title, form: null }));
  steps.push({ id: "definitions", part: "Instructions and definitions", label: "Definitions", form: null });
  return steps;
}
