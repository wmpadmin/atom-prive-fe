import { screenAddress } from "@atomprive/api-client";
import { Alert } from "@atomprive/ui";
import { Eye, Lock } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation } from "react-router";
import { useStaffUser } from "../auth/session";
import { screenLevel } from "../lib/screen-access";

/**
 * Holds the page to its screen's level: at No access it is not drawn, at View only it says so above the page. The
 * server holds the same line on every request the page sends, so this is the reader's warning rather than the lock.
 */
export function ScreenGate({ children }: { children: ReactNode }) {
  const user = useStaffUser();
  const { pathname, search } = useLocation();
  const level = screenLevel((user as { screens?: Record<string, string> }).screens, screenAddress(pathname, search));
  if (level === "NONE") {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-2xl border border-line bg-white p-8 text-center">
        <Lock aria-hidden="true" className="mx-auto size-8 text-ink-muted" />
        <h1 className="mt-3 text-lg font-bold">Your role can't open this screen</h1>
        <p className="mt-1 text-sm text-ink-muted">An Admin sets which screens each role can open, in the permission matrix.</p>
        <Link to="/" className="mt-4 inline-block text-sm font-semibold text-primary-600 hover:text-primary-700">Go to your home screen</Link>
      </div>
    );
  }
  return (
    <>
      {level === "VIEW_ONLY" && (
        <div className="mb-4">
          <Alert tone="info">
            <span className="inline-flex items-center gap-2">
              <Eye aria-hidden="true" className="size-4" />
              This screen is view only for your role. You can read everything on it, but nothing on it can be changed.
            </span>
          </Alert>
        </div>
      )}
      {children}
    </>
  );
}
