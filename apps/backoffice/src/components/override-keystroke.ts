/**
 * The held keystroke of "Override what was saved?", made by hand (15 Dec 2026, the user: "Yes, fix it"). After Yes the
 * browser's own insert can refuse, just after the question has closed, and the first letter was lost: then the box's
 * text is worked out here and set.
 */

/** A box's text and caret after a keystroke: text typed or pasted over the selection, or one character deleted. */
export function afterKeystroke(value: string, start: number, end: number, inputType: string, data: string | null):
  { value: string; caret: number } | null {
  const from = Math.max(0, Math.min(start, end, value.length));
  const to = Math.max(from, Math.min(Math.max(start, end), value.length));
  if (inputType.startsWith("insert") && data) {
    return { value: value.slice(0, from) + data + value.slice(to), caret: from + data.length };
  }
  if (inputType !== "deleteContentBackward" && inputType !== "deleteContentForward") return null;
  if (from !== to) return { value: value.slice(0, from) + value.slice(to), caret: from };
  if (inputType === "deleteContentBackward") {
    return from === 0 ? null : { value: value.slice(0, from - 1) + value.slice(from), caret: from - 1 };
  }
  return from === value.length ? null : { value: value.slice(0, from) + value.slice(from + 1), caret: from };
}

/** Where the caret was when the key was pressed: the box loses it while the question is up. */
export type Caret = { start: number | null; end: number | null };

/**
 * Makes the held keystroke in the box, where the caret was. The browser's own editing first, which keeps Undo; when it
 * refuses, the text is set past React's own setter and an input event tells React, as typing would.
 */
export function putBack(box: HTMLInputElement | HTMLTextAreaElement, inputType: string, data: string | null, caret: Caret): void {
  box.focus();
  // Boxes with no caret (an email, a number) have none to put back, and take typing at the end.
  if (caret.start !== null && caret.end !== null) box.setSelectionRange(caret.start, caret.end);
  const typed = inputType.startsWith("insert") && data;
  if (typed && document.execCommand("insertText", false, data)) return;
  if (inputType === "deleteContentBackward" && document.execCommand("delete")) return;
  if (inputType === "deleteContentForward" && document.execCommand("forwardDelete")) return;
  const start = caret.start ?? box.value.length;
  const end = caret.end ?? start;
  const next = afterKeystroke(box.value, start, end, inputType, data);
  if (!next) return;
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), "value")?.set?.call(box, next.value);
  if (box.selectionStart !== null) box.setSelectionRange(next.caret, next.caret);
  box.dispatchEvent(new Event("input", { bubbles: true }));
}
