import { Button, Dialog } from "@atomprive/ui";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { RouteGuard, type Asking } from "./route-guard";

export type SaveOrDiscardOptions = {
  /** Whether the screen can be typed into at all; a read-only one never asks (and doesn't hold the router's blocker). */
  enabled?: boolean;
  /** Whether anything on screen is not saved yet, read at the moment somebody moves on. */
  isDirty: () => boolean;
  /** Saves what is on screen: false when it couldn't, and the screen stays to show why. */
  save: () => Promise<boolean>;
  /** Puts back what was last saved. */
  discard: () => void;
};

const NOTHING: SaveOrDiscardOptions = { isDirty: () => false, save: async () => true, discard: () => undefined };

/**
 * Save or discard (13 Dec 2026, the user: "Yes, krdo" to asking instead of saving on the way out; then "Wealth waits for
 * Save too", "Steps ask too", and for the Forms questionnaire "Yes, same as others"): nothing typed is saved or dropped
 * unless the reader chooses. Asked on the screen's own moves (another holder or tab, Send, Download, through `ask`) and
 * on leaving the page inside the app; the browser asks on close. Not between steps (13 Dec 2026, the user: ask only on
 * leaving the screen or switching the tab): what is typed stays as the steps change.
 */
export function useSaveOrDiscard(what: string, given: SaveOrDiscardOptions) {
  const options = useRef<SaveOrDiscardOptions>(NOTHING);
  useEffect(() => {
    options.current = given;
  });
  const [asking, setAsking] = useState<Asking | null>(null);
  const going = useRef<(() => void) | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (options.current.isDirty()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  // The move goes on once the saved or put-back figures are on screen, so whatever it checks reads those.
  useEffect(() => {
    const go = going.current;
    if (!go) return;
    going.current = null;
    window.setTimeout(go, 0);
  });

  const isDirty = useCallback(() => options.current.isDirty(), []);
  const ask = useCallback((go: () => void) => {
    if (options.current.isDirty()) setAsking({ go });
    else go();
  }, []);
  const stay = () => {
    asking?.stay?.();
    setAsking(null);
  };
  async function choose(keep: boolean) {
    if (!asking) return;
    setBusy(true);
    try {
      if (keep && !(await options.current.save())) {
        stay();
        return;
      }
      if (!keep) options.current.discard();
      if (asking.route) asking.go();
      else going.current = asking.go;
      setAsking(null);
    } finally {
      setBusy(false);
    }
  }

  const dialog: ReactNode = (
    <>
      {given.enabled !== false && <RouteGuard isDirty={isDirty} onBlocked={setAsking} />}
      <Dialog open={asking !== null} title="Save your changes?" onClose={stay}>
        <div className="space-y-4">
          <p className="text-sm text-ink-muted">{what} has changes that aren&rsquo;t saved.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" disabled={busy} onClick={stay}>Stay here</Button>
            <Button variant="secondary" disabled={busy} onClick={() => void choose(false)}>Discard changes</Button>
            {/* "Submit and next" (15 Dec 2026, the user, on every prospect tab): it saves, then goes on where the reader clicked. */}
            <Button disabled={busy} onClick={() => void choose(true)}>{busy ? "Submitting…" : "Submit and next"}</Button>
          </div>
        </div>
      </Dialog>
    </>
  );
  return { ask, dialog, isDirty };
}

/** Hands the page the tab's own question, so the page's tabs and Next ask it before they move (13 Dec 2026). */
export type LeaveAsk = (ask: ((go: () => void) => void) | null) => void;
