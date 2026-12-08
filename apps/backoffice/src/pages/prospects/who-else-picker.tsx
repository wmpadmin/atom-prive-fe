import { Button, cn } from "@atomprive/ui";
import { ChevronDown, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/**
 * Who else was at a call, as a dropdown (8 Dec 2026, mockup approved): every active member of staff A to Z, then the
 * names added on this client's earlier notes, newest last, then a box to add anyone else by name. Several can be
 * ticked; each shows as a chip in the box, taken off with its ×.
 */
export function WhoElsePicker({ id, staff, loading, added, value, onChange, invalid }: {
  id: string;
  /** Staff names, A to Z, the writer left out. */
  staff: string[];
  loading: boolean;
  /** Names added on this client's earlier notes, oldest first. */
  added: string[];
  value: string[];
  onChange: (value: string[]) => void;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [other, setOther] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        event.preventDefault();
        setOpen(false);
      } else if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const key = (name: string) => name.toLowerCase();
  const chosen = new Set(value.map(key));
  const toggle = (name: string) =>
    onChange(chosen.has(key(name)) ? value.filter((one) => key(one) !== key(name)) : [...value, name]);
  // A name added in this form shows with the earlier ones, at the end, so it can be taken off here too.
  const staffKeys = new Set(staff.map(key));
  const others = [...added];
  for (const one of value) {
    if (!staffKeys.has(key(one)) && !others.some((was) => key(was) === key(one))) others.push(one);
  }
  const matches = (name: string) => name.toLowerCase().includes(query.trim().toLowerCase());
  const add = () => {
    const name = other.trim().replace(/\s+/g, " ").replace(/,/g, "");
    if (!name) return;
    // A name already listed is ticked rather than added twice.
    const listed = [...staff, ...others].find((one) => key(one) === key(name));
    if (!chosen.has(key(listed ?? name))) onChange([...value, listed ?? name]);
    setOther("");
  };

  return (
    <div ref={box} className="relative">
      <div id={id} role="button" tabIndex={0} aria-haspopup="listbox" aria-expanded={open} aria-invalid={invalid || undefined}
        onClick={(event) => { if (!(event.target as HTMLElement).closest("[data-chip]")) setOpen((was) => !was); }}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setOpen((was) => !was); } }}
        className={cn(
          "flex min-h-10 w-full cursor-pointer flex-wrap items-center gap-1.5 rounded-lg border border-line bg-white py-1.5 pr-8 pl-2 text-sm",
          "focus:border-primary-600 focus:ring-2 focus:ring-primary-600/15 focus:outline-none",
          open && "border-primary-600 ring-2 ring-primary-600/15", invalid && "border-red-500",
        )}>
        {value.length === 0 && <span className="px-1 text-slate-400">Nobody else</span>}
        {value.map((name) => (
          <span key={name} data-chip className={cn("inline-flex max-w-full items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold",
            staffKeys.has(key(name)) ? "bg-primary-50 text-primary-700" : "bg-slate-100 text-ink-soft")}>
            <span className="truncate">{name}</span>
            <button type="button" aria-label={`Take ${name} off`} onClick={() => toggle(name)}
              className="rounded-full text-ink-muted hover:text-ink">
              <X aria-hidden="true" className="size-3" />
            </button>
          </span>
        ))}
        <ChevronDown aria-hidden="true" className={cn("absolute top-3 right-2.5 size-4 text-ink-muted transition-transform", open && "rotate-180")} />
      </div>
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-72 overflow-hidden rounded-lg border border-line bg-white shadow-lg">
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search names"
            aria-label="Search names" autoFocus
            className="block w-full border-b border-line px-3 py-2 text-sm outline-none" />
          <ul role="listbox" aria-multiselectable="true" aria-label="Who else was there" className="max-h-64 overflow-auto py-1">
            <Group title="Staff" />
            {loading && <li className="px-3 py-2 text-sm text-ink-muted">Loading the staff…</li>}
            {staff.filter(matches).map((name) => <Option key={name} name={name} on={chosen.has(key(name))} onToggle={toggle} />)}
            {others.some(matches) && <Group title="Added before" />}
            {others.filter(matches).map((name) => <Option key={name} name={name} on={chosen.has(key(name))} onToggle={toggle} />)}
          </ul>
          <div className="flex items-center gap-2 border-t border-line bg-slate-50 p-2">
            <input value={other} maxLength={200} onChange={(event) => setOther(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }}
              placeholder="Add other: a name not in the list" aria-label="Add other"
              className="min-w-0 flex-1 rounded-md border border-line bg-white px-2.5 py-1.5 text-sm outline-none focus:border-primary-600" />
            <Button size="sm" onClick={add} disabled={!other.trim()}>Add</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Group({ title }: { title: string }) {
  return <li role="presentation" className="px-3 pt-2 pb-1 text-2xs font-semibold tracking-wider text-ink-muted uppercase">{title}</li>;
}

function Option({ name, on, onToggle }: { name: string; on: boolean; onToggle: (name: string) => void }) {
  return (
    <li role="option" aria-selected={on}>
      <label className={cn("flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-sm hover:bg-slate-50", on && "bg-primary-50/60")}>
        <input type="checkbox" checked={on} onChange={() => onToggle(name)} className="size-4 rounded border-line text-primary-600" />
        <span className="min-w-0 flex-1 truncate">{name}</span>
      </label>
    </li>
  );
}
