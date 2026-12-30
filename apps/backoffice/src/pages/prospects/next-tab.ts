/**
 * The prospect tabs Next walks through, in order (11 Dec 2026, the user: "on each tab there should be button on bottom to
 * go to next tab; if I am on details and click on next as a rm I should go and fill the client onboard details"; order
 * "Details first" chosen from the mockup). World-Check, Call notes and Rating stay as tabs but are not steps, so
 * Next passes over them. An entity has Stakeholders where an individual has Account holders. A trust's ends on Accounts,
 * then Portal access (29 Dec 2026).
 */
export const STEP_TABS: readonly string[] = [
  "details", "onboard-details", "holders", "people", "documents", "wealth", "pricing", "forms", "agreement", "accounts",
  "portal-access",
];

/** The next step among the tabs this desk sees, to the right of the open one; none on the last. */
export function nextStepTab<T extends { id: string }>(tabs: readonly T[], current: string): T | undefined {
  const at = tabs.findIndex((one) => one.id === current);
  return tabs.slice(at + 1).find((one) => STEP_TABS.includes(one.id));
}

/**
 * The step before, among the tabs this desk sees, to the left of the open one; none on the first (12 Dec 2026, the user:
 * "add back button also").
 */
export function previousStepTab<T extends { id: string }>(tabs: readonly T[], current: string): T | undefined {
  const at = tabs.findIndex((one) => one.id === current);
  return tabs.slice(0, Math.max(0, at)).reverse().find((one) => STEP_TABS.includes(one.id));
}
