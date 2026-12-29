import type { ApiError } from "@atomprive/api-client";
import { useListProspectParties, type CustomerDetail, type PartiesView, type Role } from "@atomprive/api-client/backoffice";
import { useStaffUser } from "../../auth/session";
import { hasAnyAuthority } from "../../lib/permissions";
import { useTrustPortal, type TrustPortalPerson } from "../prospects/trust-portal";
import { FIRST_ROLES, peopleOf, roleName, rolesIn } from "../prospects/trust-roles";

/** A trust client's file: the client, and the prospect it came from. */
export type TrustFile = { clientId: string; prospectId: string | null };

/** The file as a trust's; null for any other client. By shape until the API client is next generated. */
export function trustFileOf(detail: CustomerDetail): TrustFile | null {
  if ((detail.client.clientType as string) !== "TRUST") return null;
  return { clientId: detail.client.id, prospectId: (detail as { onboardedFrom?: string | null }).onboardedFrom ?? null };
}

/**
 * Everybody around a trust client, by the fuller of two readings: its prospect's stakeholders, or, for a desk that reads
 * no prospects (the portfolio manager, IT), the names, roles and emails any desk that opens the client may read. Nothing
 * is asked for while `trust` is null.
 */
export function useTrustPeople(trust: TrustFile | null) {
  const user = useStaffUser();
  const prospectId = trust?.prospectId ?? null;
  const readsProspects = prospectId !== null && hasAnyAuthority(user, "PROSPECTIVE_CLIENTS:VIEW", "PROSPECTIVE_CLIENTS:OWN_CLIENTS");
  const parties = useListProspectParties<PartiesView, ApiError>(prospectId ?? "", { query: { enabled: readsProspects, retry: false } });
  // The client is theirs, the prospect it came from another's.
  const refused = parties.error?.status === 403 || parties.error?.status === 404;
  const listed = readsProspects && !refused;
  const around = useTrustPortal(trust !== null && !listed ? trust.clientId : null);
  return { listed, parties, around };
}

/** A role in the trust and who holds it, as the Overview's card and its report say it. */
export type RoleHeld = { role: string; names: string[] };

const DIRECTOR = "Director";

/** The roles in their own order, a company trustee's directors after the trustee; any other after them. */
function inOrder(held: { name: string; roles: string[] }[], roles: Role[]): RoleHeld[] {
  const names = new Map<string, string[]>(roles.flatMap((role): [string, string[]][] =>
    role.code === "TRUSTEE" ? [[role.name, []], [DIRECTOR, []]] : [[role.name, []]]));
  for (const one of held) for (const role of one.roles) names.set(role, [...(names.get(role) ?? []), one.name]);
  return [...names].filter(([, who]) => who.length > 0).map(([role, who]) => ({ role, names: who }));
}

export function rolesOfParties(view: PartiesView): RoleHeld[] {
  const roles = rolesIn(view.settings);
  return inOrder(peopleOf(view.parties).flatMap((one) => [
    { name: one.fullName, roles: one.roles.length > 0 ? one.roles.map((code) => roleName(code, roles)) : one.before },
    ...one.directors.filter((director) => director.fullName)
      .map((director) => ({ name: director.fullName, roles: [DIRECTOR, ...(director.signatory ? [roleName("SIGNATORY", roles)] : [])] })),
  ]), roles);
}

export function rolesAround(people: Pick<TrustPortalPerson, "name" | "role">[]): RoleHeld[] {
  return inOrder(people.map((one) => ({ name: one.name,
    roles: one.role.split(" · ").filter(Boolean).map((role) => (role.startsWith(`${DIRECTOR} of `) ? DIRECTOR : role)) })), FIRST_ROLES);
}

/** Each role and who holds it; undefined until read. */
export function useTrustRoles(trust: TrustFile | null): { roles: RoleHeld[] | undefined; failed: boolean } {
  const { listed, parties, around } = useTrustPeople(trust);
  return listed ? { roles: parties.data && rolesOfParties(parties.data), failed: parties.isError }
    : { roles: around.data && rolesAround(around.data), failed: around.isError };
}
