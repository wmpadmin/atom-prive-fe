import { http, type ApiError } from "@atomprive/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** What somebody around a trust may do on its portal: a signatory acts, a director who is none looks, a beneficiary looks by the trustee's consent. */
export type TrustMay = "ACT" | "LOOK" | "LOOK_WITH_CONSENT";

/** One person of a trust's Portal access tab (29 Dec 2026, the firm's brief). */
export type TrustPortalPerson = {
  id: string;
  name: string;
  /** "Director of Walk Trustees Ltd · Signatory" */
  role: string;
  email: string | null;
  /** Null for no access. */
  may: TrustMay | null;
  /** A beneficiary, who sees nothing until a signatory signs the trustee's consent. */
  needsConsent: boolean;
  consent: { state: "ASKED" | "SIGNED"; signedBy: string | null; signedAt: string | null } | null;
  login: { sentAt: string; linkEmailed: boolean; canSendAgain: boolean } | null;
};

const url = (customerId: string) => `/api/backoffice/customers/${customerId}/portal-access`;
export const trustPortalKey = (customerId: string) => ["trust-portal-access", customerId] as const;

/** Everybody around a trust, and what each may do on the portal; not asked for while `customerId` is null. */
export function useTrustPortal(customerId: string | null) {
  return useQuery<TrustPortalPerson[], ApiError>({
    queryKey: trustPortalKey(customerId ?? ""),
    queryFn: () => http<TrustPortalPerson[]>(url(customerId!)),
    enabled: customerId !== null,
  });
}

/** Sends somebody their login, or asks the signatories for a beneficiary's consent; the list comes back as it now stands. */
export function useTrustPortalStep(customerId: string, onDone: (person: TrustPortalPerson, step: "login" | "consent") => void) {
  const queryClient = useQueryClient();
  return useMutation<TrustPortalPerson[], ApiError, { person: TrustPortalPerson; step: "login" | "consent" }>({
    mutationFn: ({ person, step }) => http<TrustPortalPerson[]>(`${url(customerId)}/${person.id}/${step}`, { method: "POST" }),
    onSuccess: (people, { person, step }) => {
      queryClient.setQueryData(trustPortalKey(customerId), people);
      onDone(people.find((one) => one.id === person.id) ?? person, step);
    },
  });
}
