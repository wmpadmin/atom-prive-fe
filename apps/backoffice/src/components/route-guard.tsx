import { useEffect } from "react";
import { useBlocker } from "react-router";

/** A move the Save or discard question holds until it is answered (13 Dec 2026). */
export type Asking = { go: () => void; stay?: () => void; route?: boolean };

/** Another page inside the app, held while something is unsaved; only where the screen can be typed into. */
export function RouteGuard({ isDirty, onBlocked }: { isDirty: () => boolean; onBlocked: (asking: Asking) => void }) {
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    currentLocation.pathname !== nextLocation.pathname && isDirty());
  const { state } = blocker;
  const proceed = blocker.proceed;
  const reset = blocker.reset;
  useEffect(() => {
    if (state === "blocked" && proceed && reset) onBlocked({ go: proceed, stay: reset, route: true });
  }, [state, proceed, reset, onBlocked]);
  return null;
}
