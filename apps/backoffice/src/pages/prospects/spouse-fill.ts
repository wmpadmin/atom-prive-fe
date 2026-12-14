import type { FormApplication, FormHolder } from "../onboarding/application";

/** A holder's own name as written, or nothing while it is not. */
function nameOf(holder: FormHolder): string | null {
  return holder.fullName?.trim() || [holder.forenames, holder.surname].filter(Boolean).join(" ").trim() || null;
}

/** Married to the one named, where their marital status and spouse name are still empty; a status chosen stays. */
function marriedTo(holder: FormHolder, name: string | null): FormHolder {
  const status = holder.details.maritalStatus ?? "MARRIED";
  const spouseName = status === "MARRIED" && !holder.details.spouseName?.trim() && name ? name : holder.details.spouseName;
  if (status === holder.details.maritalStatus && spouseName === holder.details.spouseName) return holder;
  return { ...holder, details: { ...holder.details, maritalStatus: status, spouseName } };
}

/**
 * A joint holder who is the main holder's spouse (13 Dec 2026, the user: "agar mera ah spouse hai toh apne aap
 * onbaridng details me uska name aa jaye"): each one's spouse name is the other's name, and each one is married, wherever
 * those are still empty. Nothing typed or chosen is changed. The same application back when there is nothing to fill.
 */
export function fillSpouses(application: FormApplication): FormApplication {
  if (application.clientType === "ENTITY") return application;
  const main = application.holders[0];
  const at = application.holders.findIndex((one, index) => index > 0 && one.relationshipToPrimary === "SPOUSE");
  const spouse = application.holders[at];
  if (!main || !spouse) return application;
  const filledMain = marriedTo(main, nameOf(spouse));
  const filledSpouse = marriedTo(spouse, nameOf(main));
  if (filledMain === main && filledSpouse === spouse) return application;
  return {
    ...application,
    holders: application.holders.map((one, index) => (index === 0 ? filledMain : index === at ? filledSpouse : one)),
  };
}
