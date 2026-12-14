import type { Address } from "@atomprive/api-client/backoffice";
import type { FormApplication, FormHolder } from "../onboarding/application";

/** The address with the country, where it has none yet. */
function withCountry(address: Address, country: string): Address {
  return address.country?.trim() ? address : { ...address, country };
}

function mainHolderWith(holder: FormHolder, country: string): FormHolder {
  const countryOfBirth = holder.countryOfBirth?.trim() ? holder.countryOfBirth : country;
  const residentialAddress = withCountry(holder.residentialAddress, country);
  if (countryOfBirth === holder.countryOfBirth && residentialAddress === holder.residentialAddress) return holder;
  return { ...holder, countryOfBirth, residentialAddress };
}

/**
 * The prospect's Country in the onboard details' empty boxes, as the server fills saved details
 * ({@code ProspectCarryOver}): the main holder's country of birth and permanent address country, or an entity's
 * registered address country. 14 Dec 2026, the user on a form not saved yet: "maine country select ki but yeh ayi kyu
 * nhi auto?". Joint holders take nothing; nothing chosen is changed. The same application back when there is nothing to
 * fill.
 */
export function fillProspectCountry(application: FormApplication, country: string | null | undefined): FormApplication {
  const given = country?.trim();
  if (!given) return application;
  if (application.clientType === "ENTITY") {
    const registeredAddress = withCountry(application.entity.registeredAddress, given);
    return registeredAddress === application.entity.registeredAddress
      ? application
      : { ...application, entity: { ...application.entity, registeredAddress } };
  }
  const main = application.holders[0];
  if (!main) return application;
  const filled = mainHolderWith(main, given);
  return filled === main ? application : { ...application, holders: [filled, ...application.holders.slice(1)] };
}
