import { useEffect } from "react";
import { useAddressSuggestions } from "../../components/address-suggestions";
import { CountryField, SuggestField, type FieldFor } from "../../components/form-fields";

/** The four boxes of a FATCA/CRS address after the street, with the state the paper does not have. */
export interface TownChainValue {
  country: string;
  state: string;
  town: string;
  postalCode: string;
}

/**
 * Country, State/Province, Town/City and the postal code of a FATCA/CRS address, each offering what the one before
 * allows, as the Self-Certification form does (14 Dec 2026, point 7: "on every city the dropdown shuld depend on state
 * on very state dropdown depened on country and zip code also"; the user chose "State box on screen only" and "List
 * plus typing"). The paper has no line for the state: it is asked here only to narrow the towns and codes, never
 * insisted on, and nothing prints it. A town that isn't listed is typed.
 */
export function TownChain({ ids, labels, value, onChange, field, optional, postalOptional = true }: {
  ids: Record<keyof TownChainValue, string>;
  labels: { town: string; postalCode: string };
  value: TownChainValue;
  onChange: (patch: Partial<TownChainValue>) => void;
  field: FieldFor;
  optional?: boolean;
  /** The papers rule a postal code line but don't insist on it: not every jurisdiction issues one. */
  postalOptional?: boolean;
}) {
  const offered = useAddressSuggestions({ country: value.country, state: value.state, city: value.town });
  // A town with one postal code has it filled in; a town with several has them offered to pick from.
  useEffect(() => {
    if (offered.postalCodes.length === 1 && !value.postalCode.trim()) onChange({ postalCode: offered.postalCodes[0]!.value });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offered.postalCodesAnswer]);
  return (
    <>
      {/* Another country starts the state, town and code again; a first one keeps what was typed before it. */}
      <CountryField id={ids.country} label="Country" value={value.country} field={field} optional={optional}
        onChange={(country) => onChange(!value.country || country === value.country ? { country } : { country, state: "", town: "", postalCode: "" })} />
      <SuggestField id={ids.state} label="State/Province" value={value.state} onChange={(state) => onChange({ state })} field={field}
        offered={offered.states} placeholder={value.country ? "Choose or type the state" : "Choose the country first"} optional />
      <SuggestField id={ids.town} label={labels.town} value={value.town} onChange={(town) => onChange({ town })} field={field}
        offered={offered.cities} placeholder={value.state ? "Choose or type the town" : "Choose the state first"} optional={optional} />
      <SuggestField id={ids.postalCode} label={labels.postalCode} value={value.postalCode} onChange={(postalCode) => onChange({ postalCode })}
        field={field} offered={offered.postalCodes} optional={optional || postalOptional}
        placeholder={offered.lookingUpPostalCodes ? "Looking up postal codes…" : offered.postalCodes.length > 0 ? "Choose or type the postal code" : undefined} />
    </>
  );
}
