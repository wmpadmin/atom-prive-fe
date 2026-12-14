import type { OnboardingApplication } from "@atomprive/api-client/backoffice";
import { reviewApplication, toForm } from "../onboarding/application";
import { buildFlow } from "../onboarding/onboarding-flow";

/**
 * The steps the Onboard details tab asks: each holder's, the company's and each beneficial owner's, and a joint account's
 * signing authority. Not the risk questionnaires or the self-certification (the user, 11 Dec 2026: "except risk and self
 * form"), nor the client type and relationship manager, which come from the prospect.
 */
export const ASKED = /^(holder-\d+-|owner-\d+-|entity-)|^signing$/;

/** Whose a step or a section is: a holder's (holder-0), a beneficial owner's (owner-1), the company's or the signing. */
export function partKey(id: string): string | null {
  const person = /^(holder-\d+|owner-\d+)-/.exec(id)?.[1];
  if (person) return person;
  if (id.startsWith("entity-")) return "entity";
  return id === "signing" ? "signing" : null;
}

/**
 * Every required box on the Onboard details tab filled in (12 Dec 2026), read the way the tab's own Next reads it: the
 * next-step pop-up and the steps bar move past Onboard details only then.
 */
export function onboardComplete(saved: OnboardingApplication): boolean {
  const application = toForm(saved);
  const everyone = (count: number) => new Set(Array.from({ length: count }, (_, index) => index));
  return buildFlow(application, reviewApplication(application, undefined).steps, {
    askClientType: false,
    added: everyone(application.holders.length),
    addedOwners: everyone(application.beneficialOwners.length),
    finish: [],
  }).filter((step) => !step.question && ASKED.test(step.id)).every((step) => step.complete);
}
