import type { NewCategory, OwnModelClass, OwnModelView, SaveOwnModel } from "@atomprive/api-client/backoffice";

/** What is typed into the boxes of a client's own copy, by class and by sub-asset. */
export type Draft = Record<string, string>;

export const classKey = (one: OwnModelClass) => one.assetClass;
export const lineKey = (one: OwnModelClass, line: string) => `${one.assetClass}/${line}`;

/** Their shares as they are today. A category just found starts empty, so it is given one. */
export function draftOf(view: OwnModelView): Draft {
  const draft: Draft = {};
  for (const one of view.classes) {
    draft[classKey(one)] = String(one.share);
    for (const line of one.lines) draft[lineKey(one, line.name)] = line.share === null ? "" : String(line.share);
  }
  return draft;
}

/** A share as typed, or null where it is not one: 0 to 100, two decimals at most. */
export function shareOf(typed: string): number | null {
  const share = /^\d{1,3}(\.\d{0,2})?$/.test(typed.trim()) ? Number(typed) : NaN;
  return share <= 100 ? share : null;
}

const added = (typed: string[]) => typed.reduce((sum, one) => sum + Math.round((shareOf(one) ?? 0) * 100), 0) / 100;

export const classesTotal = (view: OwnModelView, draft: Draft) => added(view.classes.map((one) => draft[classKey(one)] ?? ""));
export const linesTotal = (one: OwnModelClass, draft: Draft) => added(one.lines.map((line) => draft[lineKey(one, line.name)] ?? ""));

/** Every box filled, the classes at 100%, and the sub-assets of each class at 100% of it. */
export function complete(view: OwnModelView, draft: Draft): boolean {
  return Object.values(draft).every((one) => shareOf(one) !== null) && classesTotal(view, draft) === 100
    && view.classes.every((one) => one.lines.length === 0 || linesTotal(one, draft) === 100);
}

export const toSave = (view: OwnModelView, draft: Draft): SaveOwnModel => ({
  classes: view.classes.map((one) => ({
    assetClass: one.assetClass,
    share: shareOf(draft[classKey(one)] ?? "") ?? 0,
    lines: one.lines.map((line) => ({ name: line.name, share: shareOf(draft[lineKey(one, line.name)] ?? "") ?? 0 })),
  })),
});

/** "Moderate" as the firm has it, or this client's own copy of it. */
export const measuredName = (modelName: string, ownCopy: boolean) => ownCopy ? `${modelName}, own copy` : modelName;

export const notInModel = (found: NewCategory[], view: OwnModelView) =>
  `${found.length === 1 ? `${found[0]!.name} is` : `${found.length} categories are`} not in ${view.ownCopy ? view.copyName : view.modelName}`;
