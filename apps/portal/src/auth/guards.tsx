import { Navigate, useLocation, type Path } from "react-router";
import { AppLayout } from "../app-layout";
import { LoginPage } from "../pages/login-page";
import { WealthLayout } from "../wealth/wealth-layout";
import { useMyTrusts, viewerOf } from "../lib/trusts";
import { useSession } from "./session-context";

/**
 * To the sign-in page, remembering what was asked for: a proposal or a form opened from an email is what the client
 * came for, and signing in goes on to it (26 Dec 2026). Kept in the browser's history, never in the address.
 */
function ToSignIn() {
  const { signedOut } = useSession();
  const { pathname, search, hash } = useLocation();
  return <Navigate to="/login" replace state={signedOut ? null : { from: { pathname, search, hash } }} />;
}

/** Signed out, every address is the sign-in page — /login, as the back-office has it. */
export function OnlySignedIn() {
  return useSession().signedIn ? <Classic /> : <ToSignIn />;
}

/** The classic portal is a client's own: with a trust open, the new look is the only one (29 Dec 2026). */
function Classic() {
  const trusts = useMyTrusts();
  if (trusts.isLoading) return null;
  return viewerOf(trusts.data).trust ? <Navigate to="/new" replace /> : <AppLayout />;
}

/** The new look, behind the same sign-in. */
export function OnlySignedInNewLook() {
  return useSession().signedIn ? <WealthLayout /> : <ToSignIn />;
}

/**
 * And signed in, /login is not an address at all: it goes on to the page first asked for, or else opens the new look
 * (26 Dec 2026, the classic one before that).
 */
export function OnlySignedOut() {
  const { signedIn, signedOut } = useSession();
  const asked = useLocation().state as { from?: Partial<Path> } | null;
  // The session ran out in the same moment Sign out was pressed: what it remembered goes too.
  if (signedOut && asked?.from) {
    return <Navigate to="/login" replace />;
  }
  return signedIn ? <Navigate to={asked?.from ?? "/new"} replace /> : <LoginPage />;
}
