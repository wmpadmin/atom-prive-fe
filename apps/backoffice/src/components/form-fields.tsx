import type { Address } from "@atomprive/api-client/backoffice";
import { cn, DateInput, describedBy, Field, TextArea, TextInput } from "@atomprive/ui";
import { useEffect, type ReactNode } from "react";
import { CountriesPicker, CountrySelect } from "./country-select";
import { useAddressSuggestions } from "./address-suggestions";
import { SuggestInput, type Offered } from "./suggest-input";

/** A field's message, shown once someone has been to the field, and the handler that marks the visit. */
export interface FieldState {
  error?: string;
  onBlur: () => void;
  /**
   * Shown with its answer but not typed into here, as a box the agreement fills on the Self-Certification Form (13 Dec
   * 2026): typed on the agreement only.
   */
  locked?: boolean;
}

/** Looks up a field by its path, such as "holders[0].surname", which is also its id. */
export type FieldFor = (id: string) => FieldState;

interface TextFieldProps {
  id: string;
  label: string;
  value: string | null;
  onChange: (value: string) => void;
  field: FieldFor;
  placeholder?: string;
  type?: "text" | "email";
  multiline?: boolean;
  /**
   * What the browser should take this box to be, as an HTML autofill token such as `organization-title`.
   *
   * <p>"off" is not the safe default it looks like. Chrome throws it away — too many sites used it to break
   * password managers — and then guesses the field from its name and its neighbours. A guess of "a payment
   * field" is how an Occupation box came to offer a saved credit card. A box that says plainly what it is
   * is never guessed at, so name the ones whose meaning the browser can be told.
   */
  autoComplete?: string;
  /** A field the form does not insist on, such as a postal code the jurisdiction may not issue. */
  optional?: boolean;
  /**
   * The form prints this line but the answer above it has not opened the line yet, as with a box that is only
   * written on if the question before it was answered one way. The rule is shown; it cannot be written on.
   */
  disabled?: boolean;
  /** Typed in capitals, as a passport number or PAN is (15 Dec 2026). */
  capitals?: boolean;
  className?: string;
}

export function TextField({ id, label, value, onChange, field, placeholder, type = "text", multiline, autoComplete = "off", optional, disabled: closed, capitals, className }: TextFieldProps) {
  const { error, onBlur, locked } = field(id);
  const disabled = closed || locked;
  const control = { ...describedBy(id, error), value: value ?? "", onBlur, placeholder, autoComplete, required: !optional && !disabled, disabled };
  return (
    <Field id={id} label={label} required={!optional && !disabled} error={error} className={className}>
      {multiline ? (
        <TextArea {...control} rows={2} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <TextInput {...control} type={type} capitals={capitals} onChange={(event) => onChange(event.target.value)} />
      )}
    </Field>
  );
}

interface DateFieldProps {
  id: string;
  label: string;
  value: string | null;
  onChange: (value: string) => void;
  field: FieldFor;
  min: Date;
  max: Date;
  /** A date the form does not insist on. */
  optional?: boolean;
  /** The form prints this line but the answer above it has not opened it yet. */
  disabled?: boolean;
  className?: string;
}

export function DateField({ id, label, value, onChange, field, min, max, optional, disabled: closed, className }: DateFieldProps) {
  const { error, onBlur, locked } = field(id);
  const disabled = closed || locked;
  const asked = !optional && !disabled;
  return (
    <Field id={id} label={label} required={asked} error={error} className={className}>
      <DateInput
        {...describedBy(id, error)}
        name={id}
        // The date shown is the answer held, not a copy taken when the line was first drawn: a row added or
        // taken off the table above it renumbers the rest, and each line must still show its own answer.
        value={value}
        min={min}
        max={max}
        onChange={(chosen) => {
          onChange(chosen);
          onBlur();
        }}
        required={asked}
        disabled={disabled}
      />
    </Field>
  );
}

interface CountryFieldProps {
  id: string;
  label: string;
  value: string | null;
  onChange: (code: string) => void;
  field: FieldFor;
  /** A country the form does not insist on, such as the one in an address only given if it differs. */
  optional?: boolean;
  /** The form prints this line but the answer above it has not opened it yet. */
  disabled?: boolean;
  className?: string;
}

export function CountryField({ id, label, value, onChange, field, optional, disabled, className }: CountryFieldProps) {
  const { error, onBlur, locked } = field(id);
  return (
    <Field id={id} label={label} required={!optional && !disabled && !locked} error={error} className={className}>
      <CountrySelect {...describedBy(id, error)} value={disabled ? null : value} onChange={onChange} onBlur={onBlur} disabled={disabled || locked} />
    </Field>
  );
}

interface CountriesFieldProps {
  id: string;
  label: string;
  value: string[];
  onChange: (codes: string[]) => void;
  field: FieldFor;
  /** A list the form does not insist on, as on a holder block nobody has started. */
  optional?: boolean;
  /** The form prints this line but the answer above it has not opened it yet. */
  disabled?: boolean;
  className?: string;
}

export function CountriesField({ id, label, value, onChange, field, optional, disabled, className }: CountriesFieldProps) {
  const { error, onBlur, locked } = field(id);
  return (
    <Field id={id} label={label} required={!optional && !disabled && !locked} error={error} className={className}>
      <CountriesPicker
        {...describedBy(id, error)}
        value={disabled ? [] : value}
        disabled={disabled || locked}
        onChange={(codes) => {
          onChange(codes);
          onBlur();
        }}
      />
    </Field>
  );
}

/** A text box that offers what is known as it is typed in, and still takes anything typed. */
export function SuggestField({ id, label, value, onChange, field, offered, placeholder, arrow, optional, disabled, className }: {
  id: string;
  label: string;
  value: string | null;
  onChange: (value: string) => void;
  field: FieldFor;
  offered: Offered[];
  placeholder?: string;
  /** Drawn with the arrow of a dropdown. */
  arrow?: boolean;
  optional?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const { error, onBlur, locked } = field(id);
  return (
    <Field id={id} label={label} required={!optional && !disabled && !locked} error={error} className={className}>
      <SuggestInput
        {...describedBy(id, error)}
        id={id}
        value={value ?? ""}
        onChange={onChange}
        onBlur={onBlur}
        offered={offered}
        placeholder={placeholder}
        arrow={arrow}
        disabled={disabled || locked}
        required={!optional && !disabled && !locked}
      />
    </Field>
  );
}

/**
 * Address line 1 and 2, country, state, city and postal code; every one is required unless the block itself is
 * optional.
 *
 * <p>The country comes first, because what is offered after it depends on it: its states, then the towns of the
 * state chosen, then — where a postal service knows them — the town's postal codes. All of them can still be
 * typed, for a town too small to be listed or a country the services do not cover.
 */
export function AddressFields({
  at,
  value,
  onChange,
  field,
  optional,
  insistOnLine2,
  insistOnState = true,
}: {
  at: string;
  value: Address;
  onChange: (address: Address) => void;
  field: FieldFor;
  /** An address the form does not insist on, such as the second mailing address it heads Optional. */
  optional?: boolean;
  /** The client documents never ask for a second address line; the onboarding application does. */
  insistOnLine2?: boolean;
  /**
   * Whether a state is asked for. The entity account opening form prints it against the entity's registered
   * address and not against a person's, and asks for neither; the onboarding application asks for both.
   */
  insistOnState?: boolean;
}) {
  const set = (patch: Partial<Address>) => onChange({ ...value, ...patch });
  const country = value.country ?? "";
  const offered = useAddressSuggestions(value);
  // A town with one postal code has it filled in; a town with several has them offered to pick from.
  useEffect(() => {
    if (offered.postalCodes.length === 1 && !value.postalCode) set({ postalCode: offered.postalCodes[0].value });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offered.postalCodesAnswer]);
  return (
    <>
      <TextField id={`${at}line1`} label="Address Line 1" value={value.line1} onChange={(line1) => set({ line1 })} field={field} optional={optional} placeholder="House or flat number and street" className="sm:col-span-2" />
      <TextField id={`${at}line2`} label="Address Line 2" value={value.line2} onChange={(line2) => set({ line2 })} field={field} optional={optional || !insistOnLine2} placeholder="Building, area or district" className="sm:col-span-2" />
      {/* A new country starts the rest again: the old state, town and code belong to the country before. */}
      <CountryField
        id={`${at}country`}
        label="Country"
        value={value.country}
        onChange={(next) => set(next === value.country ? { country: next } : { country: next, state: "", city: "", postalCode: "" })}
        field={field}
        optional={optional}
      />
      <SuggestField
        id={`${at}state`}
        label="State"
        value={value.state}
        onChange={(next) => set({ state: next })}
        field={field}
        offered={offered.states}
        placeholder={country ? "Choose or type the state" : "Choose the country first"}
        optional={optional || !insistOnState}
      />
      <SuggestField
        id={`${at}city`}
        label="City"
        value={value.city}
        onChange={(next) => set({ city: next })}
        field={field}
        offered={offered.cities}
        placeholder={value.state ? "Choose or type the city" : "Choose the state first"}
        optional={optional}
      />
      <SuggestField
        id={`${at}postalCode`}
        label="Postal Code"
        value={value.postalCode}
        onChange={(next) => set({ postalCode: next })}
        field={field}
        offered={offered.postalCodes}
        placeholder={offered.lookingUpPostalCodes ? "Looking up postal codes…" : offered.postalCodes.length > 0 ? "Choose or type the postal code" : undefined}
        optional={optional}
      />
    </>
  );
}

/** A titled group of fields within a step. */
export function FormSection({ title, description, action, children }: { title?: string; description?: string; action?: ReactNode; children: ReactNode }) {
  // A group the part is already named after says it once, at the head of the part, and not again here.
  const named = Boolean(title || description || action);
  return (
    <section className="space-y-4">
      {named && (
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            {title && <h3 className="text-sm font-bold text-ink">{title}</h3>}
            {description && <p className="mt-0.5 text-xs text-ink-muted">{description}</p>}
          </div>
          {action}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

/** Follow-up fields that only apply because of an answer above, such as the employer of a salaried client. */
export function FollowUp({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-4 rounded-xl border border-line bg-slate-50/70 p-4 sm:col-span-2", className)}>
      <p className="text-2xs font-semibold tracking-wider text-primary-600 uppercase">{title}</p>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </div>
  );
}

