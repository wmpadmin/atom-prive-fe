import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";
import { cn } from "./cn";

/** Shared look of every text box, select and the date picker's button. */
export const controlClasses =
  "block h-10 w-full rounded-lg border border-line bg-white px-3 text-sm text-ink " +
  "placeholder:text-slate-400 focus:border-primary-600 focus:ring-2 focus:ring-primary-600/15 focus:outline-none " +
  "disabled:bg-slate-50 disabled:text-ink-muted aria-invalid:border-red-500";

interface FieldProps {
  id: string;
  label: string;
  /** Shows a * after the label; also set `required` on the control itself. */
  required?: boolean;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  className?: string;
}

/** Label, control, hint and error message, wired together for screen readers. */
export function Field({ id, label, required, hint, error, children, className }: FieldProps) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-2xs font-semibold tracking-wider text-ink-muted uppercase">
        {label}
        {required && <RequiredMark />}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-red-600">
          {error}
        </p>
      ) : hint ? (
        // A note under a box is there to be read before the box is filled in, not after it is got wrong —
        // so it is quiet. Red is what the error above it uses, and a hint wearing the same colour tells
        // somebody they have made a mistake before they have typed anything.
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** The * after a label for something that must be filled in. Screen readers hear "required" from the control instead. */
export function RequiredMark() {
  return (
    <span aria-hidden="true" className="ml-0.5 text-red-600">
      *
    </span>
  );
}

/**
 * A box that types in capitals, such as a passport number or PAN (15 Dec 2026, the user: "passprot and pan should aut
 * convert smal to capital - wherever we are aking them to fill"): small letters become capitals as they are typed or
 * pasted, and the cursor stays where it was.
 */
function toCapitals(box: HTMLInputElement) {
  const upper = box.value.toUpperCase();
  if (upper === box.value) return;
  const { selectionStart, selectionEnd } = box;
  box.value = upper;
  box.setSelectionRange(selectionStart, selectionEnd);
}

export function TextInput({ className, capitals, onChange, ...props }: InputHTMLAttributes<HTMLInputElement> & {
  /** Small letters become capitals as they are typed. */
  capitals?: boolean;
}) {
  return (
    <input className={cn(controlClasses, className)}
      onChange={capitals ? (event) => {
        toCapitals(event.currentTarget);
        onChange?.(event);
      } : onChange}
      {...props} />
  );
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(controlClasses, "h-auto py-2.5", className)} {...props} />;
}


