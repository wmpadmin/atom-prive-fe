import { Button } from "@atomprive/ui";
import { Copy } from "lucide-react";
import type { ReactNode } from "react";
import { CountryField, DateField, TextField, type FieldFor } from "../../components/form-fields";
import type { Address } from "@atomprive/api-client/backoffice";
import { addressGiven, type FormHolder, type HolderDetails } from "./application";
import { CertAddress, TaxTable } from "./entity-steps";
import { daysFromToday, Fields } from "./onboarding-steps";

// The wizard takes these steps from one object, holderCertSteps, so the file exports no component by name.
/* oxlint-disable react/only-export-components */

/**
 * The CRS / FATCA Self-Certification Form for an individual (v. Oct 2025), one for each account holder whose details
 * are taken (25 Nov 2026), after the risk questionnaires. Its own paper, in the same look as the entity's: Part 1 box by
 * box, a line the Client Details form already asked coming filled in (it is the same answer), then Part 2. Part 3,
 * the declaration, is signed on the printed form. The API checks the same lines (OnboardingReview.java).
 */

interface HolderCertProps {
  index: number;
  holder: FormHolder;
  onChange: (patch: Partial<FormHolder>) => void;
  field: FieldFor;
  /** The main holder, by name, on a joint holder's form: their addresses can be copied in one click (13 Dec 2026). */
  main?: { name: string; holder: FormHolder };
}

/** A sub-heading as the paper sets its lettered parts off, with any buttons for it at the right. */
function Sub({ children, actions }: { children: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 sm:col-span-2">
      <p className="text-xs font-semibold tracking-wider text-ink-muted uppercase">{children}</p>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Nothing written in any of an address's boxes. */
function blank(address: Address) {
  return ![address.line1, address.line2, address.city, address.state, address.postalCode, address.country].some((one) => one?.trim());
}

function CopyButton({ disabled, onClick, children }: { disabled?: boolean; onClick: () => void; children: string }) {
  return (
    <Button size="sm" variant="secondary" disabled={disabled} onClick={onClick}>
      <Copy aria-hidden="true" />{children}
    </Button>
  );
}

/** Part 1, Identification of Account Holder. */
function HolderCertIdentification({ index, holder, onChange, field, main }: HolderCertProps) {
  const at = `holders[${index}].`;
  const details = holder.details;
  const setDetails = (patch: Partial<HolderDetails>) => onChange({ details: { ...details, ...patch } });
  return (
    <Fields>
      <Sub>A) Name of the Individual Account Holder</Sub>
      {/* The paper's "Title:" is a line to write on, not a choice (29 Nov 2026). */}
      <TextField id={`${at}details.title`} label="Title" value={details.title} onChange={(title) => setDetails({ title })} field={field} />
      <TextField id={`${at}surname`} label="Surname" value={holder.surname} onChange={(surname) => onChange({ surname })} field={field} />
      <TextField id={`${at}forenames`} label="First or Given Name" value={holder.forenames} onChange={(forenames) => onChange({ forenames })} field={field} />
      <TextField id={`${at}details.middleNames`} label="Middle Name(s)" value={details.middleNames} onChange={(middleNames) => setDetails({ middleNames })} field={field} optional />
      <DateField id={`${at}dateOfBirth`} label="B) Date of Birth" value={holder.dateOfBirth} onChange={(dateOfBirth) => onChange({ dateOfBirth })} field={field} min={new Date(1900, 0, 1)} max={daysFromToday(-1)} />
      <Sub>C) Place of Birth</Sub>
      <TextField id={`${at}details.placeOfBirth`} label="Town or City of Birth" value={details.placeOfBirth} onChange={(placeOfBirth) => setDetails({ placeOfBirth })} field={field} />
      <CountryField id={`${at}countryOfBirth`} label="Country/Jurisdiction of Birth" value={holder.countryOfBirth} onChange={(countryOfBirth) => onChange({ countryOfBirth })} field={field} />
      {/* Copied in one click (13 Dec 2026, the user: "copy from perm add ya copy from mailing add aise hi joint holder me
          ho skta hai k per add and mail add kya ph ka hi likh du"): one address into the other, and a joint holder's
          both from the main holder's. What is copied can still be changed. */}
      <Sub actions={<>
        {main && (
          <CopyButton disabled={blank(main.holder.residentialAddress) && blank(main.holder.mailingAddress)}
            onClick={() => onChange({ residentialAddress: structuredClone(main.holder.residentialAddress),
              mailingAddress: structuredClone(main.holder.mailingAddress) })}>
            {`Copy ${main.name}'s addresses`}
          </CopyButton>
        )}
        <CopyButton disabled={blank(holder.mailingAddress)}
          onClick={() => onChange({ residentialAddress: structuredClone(holder.mailingAddress) })}>
          Copy from mailing address
        </CopyButton>
      </>}>D) Current Residence Address</Sub>
      <CertAddress at={`${at}residentialAddress.`} value={holder.residentialAddress} onChange={(residentialAddress) => onChange({ residentialAddress })} field={field} />
      <Sub actions={(
        <CopyButton disabled={blank(holder.residentialAddress)}
          onClick={() => onChange({ mailingAddress: structuredClone(holder.residentialAddress) })}>
          Copy from residence address
        </CopyButton>
      )}>E) Mailing Address (complete only if different from Section D)</Sub>
      {/* Once any of it is given the form asks the rest, so the boxes are starred then (13 Dec 2026, the user: "Yes, show the
          star"): City and Province/State here, Line 1, Postal Code and Country on Onboard details. */}
      <CertAddress at={`${at}mailingAddress.`} value={holder.mailingAddress} onChange={(mailingAddress) => onChange({ mailingAddress })} field={field}
        optional={!addressGiven(holder.mailingAddress)} />
    </Fields>
  );
}

/** Part 2, Tax Residence Information, and the note that Part 3 is signed on the printed form. */
function HolderCertTax({ index, holder, onChange, field }: HolderCertProps) {
  const details = holder.details;
  return (
    <div className="space-y-4">
      <TaxTable at={`holders[${index}].details.`} who="Account Holder" rows={details.taxResidences} explanation={details.noTinExplanation} field={field}
        onRows={(taxResidences) => onChange({ details: { ...details, taxResidences } })}
        onExplanation={(noTinExplanation) => onChange({ details: { ...details, noTinExplanation } })} />
      <p className="rounded-xl border border-dashed border-line px-4 py-2.5 text-xs text-ink-muted">
        Part 3 – Declaration and Signature: signed on the printed form; nothing to fill in here.
      </p>
    </div>
  );
}

export const holderCertSteps = { identification: HolderCertIdentification, tax: HolderCertTax } as const;
