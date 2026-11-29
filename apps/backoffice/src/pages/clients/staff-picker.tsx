import { cn, StaffAvatar } from "@atomprive/ui";
import { useEffect, useRef, useState } from "react";

/** Where the open list sits, fixed to the window. */
type Place = { left: number; width: number; top?: number; bottom?: number; maxHeight: number };

/**
 * Under the box, or over it when the window has more room above (29 Nov 2026). Fixed to the window rather than hung
 * from the box, so the edge of the form it sits in, which scrolls inside itself, doesn't cut the list off.
 */
function placeBy(button: HTMLElement): Place {
  const box = button.getBoundingClientRect();
  const below = window.innerHeight - box.bottom - 12;
  const above = box.top - 12;
  if (below >= 200 || below >= above) {
    return { left: box.left, width: box.width, top: box.bottom + 4, maxHeight: Math.min(256, below) };
  }
  return { left: box.left, width: box.width, bottom: window.innerHeight - box.top + 4, maxHeight: Math.min(256, above) };
}

/** Somebody to tick, with a short line beside their name: how many they look after, say. */
export type PickablePerson = { id: string; fullName: string; photo?: string | null; note?: string };

/**
 * A box like the other choices that opens to tick one or more people (29 Nov 2026): who in Operations looks after a
 * client or prospect, or a prospect's relationship managers. The order they are ticked in is kept, so the first one
 * stays first. Somebody locked is always ticked and can't be taken off: a relationship manager on their own prospect.
 */
export function StaffPicker({ id, label, people, loading, none, value, onChange, disabled = false, locked }: {
  id: string;
  /** What the list is, for a reader who can't see it: "Operations people", "Relationship managers". */
  label: string;
  people: PickablePerson[];
  /** Said while the people are still loading; null once they are here. */
  loading: string | null;
  /** Said when there is nobody to choose. */
  none: string;
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
  /** Always ticked, named "(you)", and not to be taken off. */
  locked?: string;
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<Place | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    // The form scrolling, or the window changing size, moves the box: the list goes with it.
    const follow = () => {
      if (button.current) setPlace(placeBy(button.current));
    };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        // Escape shuts the list only: the form it sits in stays open.
        event.preventDefault();
        setOpen(false);
      } else if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const nameOf = (one: string) => {
    const name = people.find((person) => person.id === one)?.fullName;
    return name && one === locked ? `${name} (you)` : name;
  };
  const named = value.map(nameOf).filter(Boolean);
  const toggle = (staffId: string) => {
    if (staffId === locked) return;
    onChange(value.includes(staffId) ? value.filter((one) => one !== staffId) : [...value, staffId]);
  };
  // The one locked in comes first in the list, where the person reading it looks for themselves.
  const shown = locked ? [...people.filter((one) => one.id === locked), ...people.filter((one) => one.id !== locked)] : people;

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        id={id}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(event) => {
          setPlace(placeBy(event.currentTarget));
          setOpen((was) => !was);
        }}
        className={cn(
          "select-control flex h-10 w-full items-center rounded-lg border border-line bg-white px-3 pr-9 text-left text-sm text-ink",
          "focus:border-primary-600 focus:ring-2 focus:ring-primary-600/15 focus:outline-none",
          "disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-ink-muted",
        )}
      >
        <span className={cn("min-w-0 flex-1 truncate", named.length === 0 && "text-slate-400")}>
          {named.length === 0 ? "Nobody yet" : named.join(", ")}
        </span>
      </button>
      {open && !disabled && place && (
        <ul role="listbox" aria-multiselectable="true" aria-label={label} style={place}
          className="fixed z-50 min-w-64 overflow-auto rounded-lg border border-line bg-white py-1 shadow-lg">
          {loading && <li className="px-3 py-2 text-sm text-ink-muted">{loading}</li>}
          {!loading && people.length === 0 && <li className="px-3 py-2 text-sm text-ink-muted">{none}</li>}
          {shown.map((person) => {
            const on = value.includes(person.id);
            const fixed = person.id === locked;
            return (
              <li key={person.id} role="option" aria-selected={on}>
                <label className={cn(
                  "flex items-center gap-2.5 px-3 py-2 text-sm",
                  fixed ? "cursor-not-allowed text-ink-muted" : "cursor-pointer hover:bg-slate-50",
                  on && !fixed && "bg-primary-50/60",
                )}>
                  <input type="checkbox" checked={on || fixed} disabled={fixed} onChange={() => toggle(person.id)}
                    className="size-4 rounded border-line text-primary-600" />
                  <StaffAvatar name={person.fullName} photo={person.photo} className="size-6 text-3xs" />
                  <span className="min-w-0 flex-1 truncate font-medium">{fixed ? `${person.fullName} (you)` : person.fullName}</span>
                  {(fixed || person.note) && (
                    <span className="shrink-0 text-xs text-ink-muted">{fixed ? "always on yours" : person.note}</span>
                  )}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
