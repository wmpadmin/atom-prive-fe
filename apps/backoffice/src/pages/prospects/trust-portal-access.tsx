import { Alert, Badge, Button } from "@atomprive/ui";
import { Lock } from "lucide-react";
import { useState } from "react";
import { useStaffUser } from "../../auth/session";
import { formatDateTime } from "../../lib/labels";
import { hasAnyAuthority, ONBOARDS_CLIENTS_CHANGE } from "../../lib/permissions";
import { useTrustPortal, useTrustPortalStep, type TrustPortalPerson } from "./trust-portal";

const LINK = "text-sm font-semibold text-primary-700 hover:underline disabled:opacity-50";
const SMALL = "block text-xs font-normal whitespace-nowrap text-ink-muted";

/**
 * A trust's Portal access tab (29 Dec 2026, from the clickable mockup): staff send each person their own login, and ask
 * the trustee's signatories for a beneficiary's consent. `customerId` is null until its agreement is signed.
 */
export function TrustPortalAccess({ customerId }: { customerId: string | null }) {
  const people = useTrustPortal(customerId);
  if (customerId === null) {
    return (
      <h3 className="flex items-center gap-2 text-base font-bold">
        <Lock aria-hidden="true" className="size-4 text-ink-muted" />Opens once the agreement is signed
      </h3>
    );
  }
  if (people.error) return <Alert tone="danger">{people.error.message}</Alert>;
  if (!people.data) return <p className="text-sm text-ink-muted">Loading the people…</p>;
  return <People customerId={customerId} people={people.data} />;
}

function People({ customerId, people }: { customerId: string; people: TrustPortalPerson[] }) {
  const maySend = hasAnyAuthority(useStaffUser(), ...ONBOARDS_CLIENTS_CHANGE);
  const [done, setDone] = useState<string>();
  const step = useTrustPortalStep(customerId, (person, which) => setDone(which === "consent" ? "The signatories are asked on the portal"
    : person.login?.linkEmailed ? `Login link emailed to ${person.name}` : `${person.name} already has a login. This trust is on it now.`));
  const take = (person: TrustPortalPerson, which: "login" | "consent") => {
    setDone(undefined);
    step.mutate({ person, step: which });
  };
  return (
    <div className="space-y-4">
      <div role="status">{done && <Alert tone="success">{done}</Alert>}</div>
      {step.isError && <Alert tone="danger">{step.error.message}</Alert>}
      <div className="overflow-x-auto rounded-2xl border border-line bg-white">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-2xs font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase">
              {["Name", "Role", "On the portal", "Trustee's consent", "Login"].map((heading) => (
                <th key={heading} scope="col" className="px-5 py-3">{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {people.map((one) => (
              <tr key={one.id}>
                <td className="px-5 py-3 font-semibold">{one.name}{one.email && <span className={SMALL}>{one.email}</span>}</td>
                <td className="px-5 py-3">{one.role}</td>
                <td className="px-5 py-3 whitespace-nowrap">{may(one)}</td>
                <td className="px-5 py-3 whitespace-nowrap">
                  {one.consent?.state === "SIGNED" ? (
                    <span className="font-semibold">Signed by {one.consent.signedBy}<span className={SMALL}>{formatDateTime(one.consent.signedAt)}</span></span>
                  ) : one.consent ? <Badge tone="warning">Waiting for a signatory</Badge>
                    : one.needsConsent && maySend && (
                      <button type="button" className={LINK} disabled={step.isPending} onClick={() => take(one, "consent")}>Ask the trustee</button>
                    )}
                </td>
                <td className="px-5 py-3 whitespace-nowrap">
                  {one.login ? (
                    <>
                      <span className="block text-xs text-ink-muted">
                        {one.login.linkEmailed ? "Link sent" : "Added to their login"} {formatDateTime(one.login.sentAt)}
                      </span>
                      {one.login.canSendAgain && one.may && maySend && (
                        <button type="button" className={LINK} disabled={step.isPending} onClick={() => take(one, "login")}>Send again</button>
                      )}
                    </>
                  ) : one.may && maySend && (
                    <Button size="sm" variant="secondary" disabled={step.isPending} onClick={() => take(one, "login")}>
                      {step.isPending && step.variables.person.id === one.id && step.variables.step === "login" ? "Sending…" : "Send login"}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function may(one: TrustPortalPerson) {
  if (one.may === "ACT") return <Badge tone="success">Can approve and sign</Badge>;
  return one.may ? <Badge tone="info">Can look</Badge> : <Badge tone="neutral">No access</Badge>;
}
