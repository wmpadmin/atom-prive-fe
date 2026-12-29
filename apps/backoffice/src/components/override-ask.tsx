import { Button, Dialog } from "@atomprive/ui";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { choiceBefore } from "./override-choice";
import { putBack } from "./override-keystroke";

/**
 * "Override what was saved?" (14 Dec 2026, point 9 of the 13 Dec list, the user: "edit ka button hta do esa kr k jab
 * maine kuch likha hai and save krdiya fr maine kuch usko hi override krna chaha toh message aa jaye k kya tum purana msg
 * override krna chahte ho"; "Yes, krdo" to: every tab that had Edit, asked once at the first change to a saved answer,
 * No keeps it, Yes leaves the tab open until Save). The boxes stay open; the first change to a box that holds a saved
 * answer is held and asked about. Filling an empty box never asks. Yes lets the held change through and opens the whole
 * tab until the next Save or discard ({@link OverrideAsk.reset}).
 *
 * Read from the region's own controls, so every kind of box is covered the same way: a text box or a list with
 * something in it, a choice group with a choice made, a date that is set, and buttons marked `data-override` (remove a
 * row, replace the table). `data-override="off"` keeps a control out. A box typed into since the last save never asks.
 */
export type OverrideAsk = {
  /** The `ref` of the element that holds the boxes. */
  region: (node: HTMLElement | null) => (() => void) | undefined;
  /** The question, to be rendered once. */
  dialog: ReactNode;
  /** Asks, then runs `then` and opens the tab; for a move the region can't see (a saved answer clicked on a page). */
  ask: (then: () => void) => void;
  /** After a Save or a discard: saved again, so the next change to a saved answer asks again. */
  reset: () => void;
};

type Held = { control: HTMLElement; replay: () => void };

const TEXT_TYPES = new Set(["", "text", "email", "tel", "number", "search", "url", "password"]);
const MOVING_KEYS = new Set(["Tab", "Shift", "Escape", "Meta", "Control", "Alt", "CapsLock"]);

/** Who a control is across redraws: a choice group by its name, a box by its id or name. */
function keyOf(control: HTMLElement, own: WeakMap<HTMLElement, string>): string {
  if (control instanceof HTMLInputElement && (control.type === "radio" || control.type === "checkbox") && control.name) {
    return `group:${control.name}`;
  }
  if (control.id) return `id:${control.id}`;
  const name = control.getAttribute("name");
  if (name) return `name:${name}`;
  let key = own.get(control);
  if (!key) {
    key = `own:${Math.random()}`;
    own.set(control, key);
  }
  return key;
}

/** Whether the control holds an answer now (a saved one, unless it was typed into since the save). */
function holdsAnswer(control: HTMLElement, root: HTMLElement): boolean {
  const marked = control.dataset.override;
  if (marked === "off") return false;
  if (marked !== undefined) return true;
  if (control instanceof HTMLInputElement) {
    if (control.type === "radio" || control.type === "checkbox") {
      if (!control.name) return control.checked;
      return [...root.querySelectorAll<HTMLInputElement>("input")].some((one) => one.name === control.name && one.checked);
    }
    return control.value.trim() !== "";
  }
  if (control instanceof HTMLTextAreaElement) return control.value.trim() !== "";
  if (control instanceof HTMLSelectElement) return control.value !== "";
  // A date set on the date picker's button.
  return control.dataset.filled !== undefined;
}

const isChoice = (target: EventTarget | null): target is HTMLInputElement =>
  target instanceof HTMLInputElement && (target.type === "radio" || target.type === "checkbox");

/** The value behind a list's button: the app's list (SelectInput) draws a button beside a hidden select. */
function listOf(button: Element | null): HTMLSelectElement | null {
  if (!(button instanceof HTMLButtonElement)) return null;
  return button.parentElement?.querySelector<HTMLSelectElement>(":scope > select") ?? null;
}

const OPENING_KEYS = new Set(["Enter", " ", "ArrowDown", "ArrowUp"]);

/** The text box a list of suggestions belongs to. */
function boxOfList(option: Element, root: HTMLElement): HTMLElement | null {
  const list = option.closest('[role="listbox"]');
  if (!list?.id) return null;
  return root.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(list.id)}"]`);
}

export function useOverrideAsk(what: string, { enabled }: { enabled: boolean }): OverrideAsk {
  const on = useRef(enabled);
  useEffect(() => {
    on.current = enabled;
  }, [enabled]);
  // Yes given since the last save.
  const open = useRef(false);
  // Boxes changed since the last save: theirs is no longer the saved answer.
  const touched = useRef(new Set<string>());
  const own = useRef(new WeakMap<HTMLElement, string>());
  const [held, setHeld] = useState<Held | null>(null);
  const [asked, setAsked] = useState<(() => void) | null>(null);

  const guarding = () => on.current && !open.current;

  const region = useCallback((root: HTMLElement | null) => {
    if (!root) return undefined;
    // What a choice held before the key or the mouse that ticks it (29 Dec 2026).
    const before = choiceBefore();
    const asks = (answer: HTMLElement | null, held = answer !== null && holdsAnswer(answer, root)): boolean =>
      answer !== null && held && guarding() && !touched.current.has(keyOf(answer, own.current));
    const noteChoice = (target: EventTarget | null) => {
      if (isChoice(target)) before.note(keyOf(target, own.current), holdsAnswer(target, root));
    };
    // The move is held; `control` takes the focus back on No, `replay` makes the move on Yes.
    const hold = (event: Event, control: HTMLElement, replay: () => void) => {
      event.preventDefault();
      event.stopPropagation();
      setHeld({ control, replay });
    };
    const note = (event: Event) => {
      const control = event.target;
      if (control instanceof HTMLElement && control.dataset.override === undefined) touched.current.add(keyOf(control, own.current));
    };

    // Typing, pasting, cutting or deleting in a box with a saved answer.
    const beforeInput = (event: Event) => {
      const box = event.target;
      if (!(box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement)) return;
      if (box instanceof HTMLInputElement && !TEXT_TYPES.has(box.type)) return;
      if (!asks(box)) return;
      const { inputType, data } = event as InputEvent;
      // The held keystroke goes in once Yes is given, where it was typed, so nothing has to be typed twice.
      const caret = { start: box.selectionStart, end: box.selectionEnd };
      hold(event, box, () => putBack(box, inputType, data, caret));
    };
    // A click on a list, a choice, a date, or a marked button.
    const click = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const marked = target.closest<HTMLElement>("[data-override]");
      let control: HTMLElement | null = marked && root.contains(marked) ? marked : null;
      const button = control ? null : target.closest("button");
      const list = listOf(button);
      if (button && list) {
        if (asks(list) && !button.disabled) hold(event, button, () => button.click());
        return;
      }
      if (!control) {
        const label = target.closest("label");
        const input = target.closest("input") ?? label?.control ?? null;
        if (input instanceof HTMLInputElement && (input.type === "radio" || input.type === "checkbox")) control = input;
        else control = target.closest<HTMLElement>("button[data-filled]");
      }
      if (!control || control.matches(":disabled")) return;
      // The browser has ticked a choice clicked itself, and one chosen by a key, before this is told.
      const held = isChoice(target) ? before.take(keyOf(target, own.current)) : undefined;
      if (!asks(control, control === target ? held : undefined)) {
        // A date or a choice picked where there was none is a change of its own: later changes there don't ask.
        if (control.dataset.override === undefined) touched.current.add(keyOf(control, own.current));
        return;
      }
      const chosen = control;
      hold(event, chosen, () => chosen.click());
    };
    // A list opened with the mouse, or a suggestion picked into a box with a saved answer.
    const mouseDown = (event: MouseEvent) => {
      noteChoice(event.target);
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const list = target.closest("select");
      if (list && asks(list)) {
        hold(event, list, () => {
          list.focus();
          try {
            list.showPicker();
          } catch {
            // Opened by the reader instead.
          }
        });
        return;
      }
      const option = target.closest('[role="option"]');
      const box = option ? boxOfList(option, root) : null;
      if (box && asks(box)) hold(event, box, () => box.focus());
    };
    // Keys that change a list, a choice group or a suggestion box without typing into it.
    const keyDown = (event: KeyboardEvent) => {
      const control = event.target;
      if (MOVING_KEYS.has(event.key) || event.metaKey || event.ctrlKey) return;
      noteChoice(control);
      const list = listOf(control instanceof Element ? control : null);
      if (list && control instanceof HTMLButtonElement) {
        if (OPENING_KEYS.has(event.key) && asks(list)) hold(event, control, () => control.click());
      } else if (control instanceof HTMLSelectElement && asks(control)) {
        hold(event, control, () => control.focus());
      } else if (control instanceof HTMLInputElement && control.type === "radio" && event.key.startsWith("Arrow") && asks(control)) {
        hold(event, control, () => control.focus());
      } else if (control instanceof HTMLInputElement && control.getAttribute("role") === "combobox" && event.key === "Enter"
        && control.getAttribute("aria-activedescendant") && asks(control)) {
        hold(event, control, () => control.focus());
      }
    };

    root.addEventListener("beforeinput", beforeInput, true);
    root.addEventListener("click", click, true);
    root.addEventListener("mousedown", mouseDown, true);
    root.addEventListener("keydown", keyDown, true);
    root.addEventListener("input", note, true);
    root.addEventListener("change", note, true);
    return () => {
      root.removeEventListener("beforeinput", beforeInput, true);
      root.removeEventListener("click", click, true);
      root.removeEventListener("mousedown", mouseDown, true);
      root.removeEventListener("keydown", keyDown, true);
      root.removeEventListener("input", note, true);
      root.removeEventListener("change", note, true);
    };
  }, []);

  const ask = useCallback((then: () => void) => {
    if (!on.current || open.current) then();
    else setAsked(() => then);
  }, []);
  const reset = useCallback(() => {
    open.current = false;
    touched.current = new Set();
  }, []);

  const no = () => {
    const back = held?.control;
    setHeld(null);
    setAsked(null);
    if (back) window.setTimeout(() => back.isConnected && back.focus(), 0);
  };
  const yes = () => {
    open.current = true;
    const go = held?.replay ?? asked;
    setHeld(null);
    setAsked(null);
    // Once the question has closed: until then the rest of the page can't take focus or a click.
    if (go) window.setTimeout(go, 0);
  };

  const dialog: ReactNode = (
    <Dialog open={held !== null || asked !== null} title="Override what was saved?" description={what} onClose={no}>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={no}>No</Button>
        <Button onClick={yes}>Yes, override</Button>
      </div>
    </Dialog>
  );
  return { region, dialog, ask, reset };
}
