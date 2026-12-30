import type { Role } from "@atomprive/api-client/backoffice";
import { cn } from "@atomprive/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { placeBy, type Place } from "../clients/place-by";
import { ROLE_NOTE, roleName, roleOff, type TrustPerson, type TrustRole } from "./trust-roles";

/**
 * A box that opens a list under or over it: where the list sits as the window or the box moves, and shut by Escape or a
 * click anywhere else.
 */
export function useDropDown(most?: number) {
  const [place, setPlace] = useState<Place | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const open = place !== null;
  const setOpen = useCallback((next: boolean) => setPlace(next && button.current ? placeBy(button.current, most) : null), [most]);
  useEffect(() => {
    if (!open) return;
    const follow = () => setOpen(true);
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        // Escape shuts the list only: the box it sits in stays open.
        event.preventDefault();
        setOpen(false);
      } else if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open, setOpen]);
  return { box, button, place, open, setOpen };
}

/** The Role in trust dropdown: a box that opens to tick one or more, as the relationship managers' does. */
export function RolePicker({ id, label, one, roles, invalid, onChange }: {
  id: string;
  /** Whose roles they are, for a reader who can't see it, where no label stands over the box. */
  label?: string;
  one: TrustPerson;
  /** Those to choose from: a retired one only for somebody who already has it. */
  roles: Role[];
  invalid: boolean;
  onChange: (roles: TrustRole[]) => void;
}) {
  const { box, button, place, open, setOpen } = useDropDown();
  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" id={id} aria-label={label} aria-haspopup="listbox" aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cn("select-control flex h-10 w-full items-center rounded-lg border bg-white px-3 pr-9 text-left text-sm text-ink",
          "focus:border-primary-600 focus:ring-2 focus:ring-primary-600/15 focus:outline-none", invalid ? "border-red-500" : "border-line")}>
        <span className={cn("min-w-0 flex-1 truncate", one.roles.length === 0 && "text-slate-400")}>
          {one.roles.map((code) => roleName(code, roles)).join(", ") || "Choose one or more"}
        </span>
      </button>
      {place && (
        <ul role="listbox" aria-multiselectable="true" aria-label="Role in trust" style={place}
          className="fixed z-50 overflow-auto rounded-lg border border-line bg-white py-1 shadow-lg">
          {roles.map((role) => {
            const on = one.roles.includes(role.code);
            const off = roleOff(role.code, one);
            return (
              <li key={role.code} role="option" aria-selected={on}>
                <label className={cn("flex items-center gap-2.5 px-3 py-2 text-sm font-medium",
                  off ? "cursor-not-allowed text-ink-muted opacity-60" : "cursor-pointer hover:bg-slate-50", on && "bg-primary-50/60")}>
                  <input type="checkbox" checked={on} disabled={off} className="size-4 rounded border-line text-primary-600"
                    onChange={() => onChange(roles.map((other) => other.code).filter((code) => (code === role.code ? !on : one.roles.includes(code))))} />
                  {role.name}
                  {ROLE_NOTE[role.code] && <span className="text-xs font-normal text-ink-muted">{ROLE_NOTE[role.code]}</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
