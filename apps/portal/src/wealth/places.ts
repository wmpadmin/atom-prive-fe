import type { Viewer } from "../lib/trusts";

/**
 * What a client who came in as a prospect sees until a bank account is linked (scope §11, 23 Nov 2026): their forms,
 * their KYC and documents, their settings. There is nothing for a dashboard to show before then.
 */
const FORMS_ONLY = ["/new/forms", "/new/kyc", "/new/documents", "/new/settings", "/new/security", "/new/support"];

/** A trust shares nothing with a family. */
const FAMILY = ["/new/family-wealth", "/new/family-access", "/new/access-requests"];

const TRUST_ACCESS = "/new/trust-access";

/** What the trustee's consent lets a beneficiary see, with their own settings and security. */
const CONSENTED = ["/new", "/new/portfolio", "/new/holdings", "/new/accounts", "/new/reports", "/new/settings", "/new/security"];

/** The same before a bank account is linked: Accounts says it is still to come. */
const CONSENTED_EARLY = ["/new/accounts", "/new/settings", "/new/security"];

/** Whether this page is on this person's menu; what they may read or do there is the server's to refuse. */
export function opens(path: string, viewer: Viewer, dashboardOpen: boolean): boolean {
  const at = path.replace(/\/+$/, "");
  const on = (places: string[]) => places.some((place) => at === place || (place !== "/new" && at.startsWith(`${place}/`)));
  if (viewer.consentOnly) return on(dashboardOpen ? CONSENTED : CONSENTED_EARLY);
  if (on(viewer.trust ? FAMILY : [TRUST_ACCESS])) return false;
  return dashboardOpen || on(viewer.trust ? [...FORMS_ONLY, TRUST_ACCESS] : FORMS_ONLY);
}

/** Where the portal opens for them. */
export function home(viewer: Viewer, dashboardOpen: boolean): string {
  return dashboardOpen ? "/new" : viewer.consentOnly ? "/new/accounts" : "/new/forms";
}
