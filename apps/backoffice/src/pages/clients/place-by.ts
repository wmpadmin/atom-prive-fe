/** Where the open list sits, fixed to the window. */
export type Place = { left: number; width: number; top?: number; bottom?: number; maxHeight: number };

/**
 * Under the box, or over it when the window has more room above (29 Nov 2026). Fixed to the window rather than hung
 * from the box, so the edge of the form it sits in, which scrolls inside itself, doesn't cut the list off.
 *
 * @param most how tall it may be, where there is room
 */
export function placeBy(button: HTMLElement, most = 256): Place {
  const box = button.getBoundingClientRect();
  const below = window.innerHeight - box.bottom - 12;
  const above = box.top - 12;
  if (below >= 200 || below >= above) {
    return { left: box.left, width: box.width, top: box.bottom + 4, maxHeight: Math.min(most, below) };
  }
  return { left: box.left, width: box.width, bottom: window.innerHeight - box.top + 4, maxHeight: Math.min(most, above) };
}
