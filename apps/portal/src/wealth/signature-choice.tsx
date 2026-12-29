import { SignaturePad } from "@atomprive/forms/signature-pad";
import type { Dispatch, SetStateAction } from "react";

/** A signature being made: a name typed or a mark drawn. */
export type Made = { how: "TYPED" | "DRAWN"; typed: string; drawn: string | null };

export const NOT_SIGNED: Made = { how: "TYPED", typed: "", drawn: null };

/** What is sent to the server; empty until something is typed or drawn. */
export function signatureOf(made: Made) {
  return made.how === "TYPED" ? made.typed.trim() : (made.drawn ?? "");
}

/** Type a name or draw it: the one way anything is signed on the portal. */
export function SignatureChoice({ made, onChange, disabled, error }: {
  made: Made;
  onChange: Dispatch<SetStateAction<Made>>;
  disabled: boolean;
  error?: string;
}) {
  return (
    <>
      <div role="radiogroup" aria-label="How to sign" className="inline-flex rounded-lg bg-canvas p-0.5">
        {(
          [
            ["TYPED", "Type my name"],
            ["DRAWN", "Draw my signature"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={made.how === value}
            onClick={() => onChange((was) => ({ ...was, how: value }))}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold ${made.how === value ? "bg-white text-ink shadow-xs" : "text-ink-muted hover:text-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-4 max-w-xl">
        {made.how === "TYPED" ? (
          <>
            <label htmlFor="typed-signature" className="mb-1.5 block text-2xs font-semibold tracking-wider text-ink-muted uppercase">
              Your full name
              <span aria-hidden="true" className="ml-0.5 text-red-600">*</span>
            </label>
            <input
              id="typed-signature"
              value={made.typed}
              maxLength={200}
              disabled={disabled}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "signature-error" : undefined}
              onChange={(event) => onChange((was) => ({ ...was, typed: event.target.value }))}
              className="h-12 w-full rounded-xl border border-line bg-white px-4 font-serif text-xl italic focus-visible:border-primary-600 focus-visible:outline-2 focus-visible:outline-primary-600 aria-invalid:border-red-500"
            />
          </>
        ) : (
          <SignaturePad onChange={(drawn) => onChange((was) => ({ ...was, drawn }))} disabled={disabled} />
        )}
        {error && <p id="signature-error" className="mt-1 text-xs text-red-600">{error}</p>}
      </div>
    </>
  );
}
