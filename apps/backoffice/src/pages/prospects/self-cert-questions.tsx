import type { FieldFor } from "../../components/form-fields";
import { holderName, type FormApplication, type FormEntity, type FormHolder } from "../onboarding/application";
import { annexSteps, selfCertSteps } from "../onboarding/entity-steps";
import { shownOwners } from "../onboarding/onboarding-flow";
import { holderCertSteps } from "../onboarding/self-certification-steps";
import { carry } from "./self-cert-question-list";

/** The questions of one step, drawn by the onboarding pop-up's own step components. */
export function CertQuestionBody({ application, id, change, field }: {
  /** The form as shown, the agreement's boxes filled in. */
  application: FormApplication;
  id: string;
  /** Changes the form being typed (a copy, changed in place). */
  change: (edit: (one: FormApplication) => void) => void;
  field: FieldFor;
}) {
  const changeHolder = (at: number, patch: Partial<FormHolder>) => {
    const shown = application.holders[at];
    if (!shown) return;
    change((one) => {
      one.holders[at] = carry(one.holders[at]!, shown, { ...shown, ...patch });
    });
  };
  const changeEntity = (patch: Partial<FormEntity>) => {
    const shown = application.entity;
    change((one) => {
      one.entity = carry(one.entity, shown, { ...shown, ...patch });
    });
  };

  const holderCert = /^holdercert-(\d+)-(\w+)$/.exec(id);
  if (holderCert) {
    const at = Number(holderCert[1]);
    const holder = application.holders[at];
    const Step = holderCertSteps[holderCert[2] as keyof typeof holderCertSteps];
    const first = application.holders[0];
    const main = at > 0 && first ? { name: holderName(first, 0), holder: first } : undefined;
    return holder && Step ? <Step index={at} holder={holder} onChange={(patch: Partial<FormHolder>) => changeHolder(at, patch)} field={field} main={main} /> : null;
  }
  const certifying = /^sc-(\w+)$/.exec(id)?.[1];
  if (certifying) {
    const Step = selfCertSteps[certifying as keyof typeof selfCertSteps];
    const owners = shownOwners(application, new Set()).map((at) => application.beneficialOwners[at]!);
    return Step ? <Step entity={application.entity} onChange={changeEntity} field={field} owners={owners} /> : null;
  }
  const annex = /^cp-(\d+)-(\w+)$/.exec(id);
  if (annex) {
    const Step = annexSteps[annex[2] as keyof typeof annexSteps];
    return Step ? <Step entity={application.entity} onChange={changeEntity} field={field} place={Number(annex[1])} /> : null;
  }
  return null;
}
