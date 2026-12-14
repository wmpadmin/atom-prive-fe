import { http } from "@atomprive/api-client";
import { renderAsync } from "docx-preview";
import { holderName, namedControllers, type FormApplication } from "../onboarding/application";
import { bannered, editable, filled, numbered, prepared, withoutCover, withoutEmptyPages, type AgreementValues } from "./agreement-docx";
import entityFile from "./agreement-files/Investment_Advisory_Agreement_Entity.docx?url";
import individualFile from "./agreement-files/Investment_Advisory_Agreement_Individual.docx?url";
// Word's own drawing of the Schedule 6 risk-profile matrix, an EMF in the file that no browser can show (25 Nov 2026).
import riskMatrix from "./agreement-files/risk-profile-matrix.png?url";

/**
 * What was kept in the agreement's fields (25 Nov 2026), for the Individual or the Entity agreement; a holder's own since
 * 14 Dec 2026, the main holder's when none is named.
 */
export const agreementFields = (prospectId: string, entity: boolean, holderId?: string | null) =>
  http<{ values: AgreementValues }>(`/api/backoffice/prospects/${prospectId}/agreement/fields?kind=${entity ? "ENTITY" : "INDIVIDUAL"}`
    + (holderId ? `&holder=${holderId}` : ""));

/**
 * The firm's Word agreement with what was kept in its fields (8 Dec 2026), as the Agreement tab's Download Word gives it,
 * for the agreement's row on the Documents lists.
 */
export async function filledAgreement(prospectId: string, entity: boolean, holderId?: string | null): Promise<Blob> {
  const [fields, source] = await Promise.all([
    agreementFields(prospectId, entity, holderId),
    fetch(entity ? entityFile : individualFile).then((answer) => answer.blob()),
  ]);
  return filled(source, fields.values);
}

/**
 * Draws the firm's Word agreement into `root` (25 Nov 2026), its fields showing what was kept, typed into only when
 * `mayChange`. The Agreement tab and the agreement's View on Documents (8 Dec 2026) draw it the same way. Pages break
 * only where the file itself breaks them: Word's record of where its own pages last ended is not followed, as the viewer
 * cut a clause in two there. The cover is not drawn (12 Dec 2026); the file downloaded keeps it. Returns the firm's file
 * and how many fields it has, or null once `gone` says to stop.
 */
export async function drawAgreement(root: HTMLElement, entity: boolean, kept: AgreementValues, mayChange: boolean,
  changed: (key: string, value: string | boolean) => void, gone: () => boolean): Promise<{ original: Blob; count: number } | null> {
  const file = await (await fetch(entity ? entityFile : individualFile)).blob();
  if (gone()) return null;
  const matrix = await (await fetch(riskMatrix)).blob();
  if (gone()) return null;
  const ready = await prepared(file, { "image2.emf": matrix });
  if (gone()) return null;
  root.innerHTML = "";
  // The footer's page number is not drawn: these pages are not Word's. Download Word has them as Word lays them out.
  // The header is: it is the firm's logo, at the top of every page (9 Dec 2026).
  await renderAsync(ready.file, root, undefined, {
    inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: true, renderHeaders: true, renderFooters: false,
  });
  if (gone()) return null;
  numbered(root, ready.labels);
  bannered(root);
  withoutEmptyPages(root);
  const count = editable(root, ready.start, kept, mayChange, changed);
  withoutCover(root);
  return { original: file, count };
}

/** The forms in a self-certification, one chip each: the entity and its controlling persons, or each account holder. */
export function certChips(application: FormApplication, name: string): string[] {
  if (application.clientType === "ENTITY") {
    const form = application.entity.selfCertification;
    return [`${application.entity.legalName || name} (entity)`,
      ...namedControllers(form).map((place) => `Controlling person · ${form.controllingPersons[place]!.fullName!.trim()}`)];
  }
  return application.holders.flatMap((holder, index) => (index === 0 || !holder.details.skipped ? [holderName(holder, index)] : []));
}
