import { SelectInput, TextInput } from "@atomprive/ui";
import { Search } from "lucide-react";
import type { ReactNode } from "react";

/** The app's filter bar: search first at a set width, then each filter sized to its words; wraps when narrow. */
export function Filters({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 px-5 py-3">{children}</div>;
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <label className="relative w-[360px] max-w-full">
      <span className="sr-only">{placeholder}</span>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <TextInput type="search" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder}
        className="w-full pl-9" />
    </label>
  );
}

export function Select({ label, value, onChange, options }: {
  label: string; value: string; onChange: (value: string) => void; options: (readonly [string, string])[];
}) {
  return (
    <label className="max-w-full">
      <span className="sr-only">{label}</span>
      <SelectInput value={value} onChange={(event) => onChange(event.target.value)} title={label}
        className="w-auto max-w-[220px] sm:min-w-[140px]">
        <option value="">{`All ${label.toLowerCase()}`}</option>
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </SelectInput>
    </label>
  );
}

export function EmptyRow({ span, children }: { span: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={span} className="px-5 py-10 text-center text-sm text-ink-muted">{children}</td>
    </tr>
  );
}
