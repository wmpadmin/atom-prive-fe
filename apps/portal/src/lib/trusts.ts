import { http, type ApiError } from "@atomprive/api-client";
import { currentSupportView } from "@atomprive/support/support-view";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/** What somebody may do on a trust: a signatory acts, a director who is none looks, a beneficiary looks by the trustee's consent. */
export type TrustMay = "ACT" | "LOOK" | "LOOK_WITH_CONSENT";

export type TrustPlace = { trustId: string; trustName: string; accountId: string; role: string; may: TrustMay };

/** Who is signed in, and what their one login opens (29 Dec 2026): the trusts they are on, and their own portal if they are a client too. */
export type MyTrusts = { name: string; ownPortal: boolean; open: string | null; trusts: TrustPlace[] };

export const MY_TRUSTS = ["my-trusts"] as const;

/** Asked once by the layout, which holds every page until it is answered; a server from before trusts has none. */
export function useMyTrusts() {
  return useQuery<MyTrusts, ApiError>({
    queryKey: MY_TRUSTS,
    queryFn: () => http<MyTrusts>("/api/portal/trusts"),
    // The firm's own view of a client is never of one of their trusts.
    enabled: currentSupportView() === null,
    staleTime: 60_000,
    retry: (times, error) => error.status !== 404 && times < 2,
  });
}

export type Viewer = {
  /** The trust open now; null on a client's own portal. */
  trust: TrustPlace | null;
  /** Who is looking, where that is not the client itself. */
  person: string | null;
  /** May answer, sign, send and ask here: a client on their own portal, or a trust's signatory. */
  acts: boolean;
  /** Sees the portfolio alone, as the trustee's consent says. */
  consentOnly: boolean;
};

export function viewerOf(mine: MyTrusts | undefined): Viewer {
  const trust = mine?.trusts.find((one) => one.trustId === mine.open) ?? null;
  return {
    trust,
    person: trust && mine ? mine.name : null,
    acts: trust === null || trust.may === "ACT",
    consentOnly: trust?.may === "LOOK_WITH_CONSENT",
  };
}

export const useViewer = () => viewerOf(useMyTrusts().data);

/** Opens another of their trusts, or with null their own portal. The layout lets go of the last one's figures as the answer lands. */
export function useOpenTrust(onOpen: () => void) {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, string | null>({
    mutationFn: async (trustId) => {
      await http<void>("/api/portal/trusts/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trustId }),
      });
      await queryClient.refetchQueries({ queryKey: MY_TRUSTS });
    },
    onSuccess: onOpen,
  });
}

export type ConsentPaper = { text: string; terms: { name: string; value: string }[]; draft: boolean };

export type TrustPerson = {
  id: string;
  name: string;
  role: string;
  /** Null for no access. */
  may: TrustMay | null;
  needsConsent: boolean;
  consent: { state: "ASKED" | "SIGNED"; signedBy: string | null; signedAt: string | null } | null;
  /** What a signatory signing now would give or take back. */
  paper: ConsentPaper | null;
};

export type TrustAccess = { trustName: string; accountId: string; signsFor: string; canSign: boolean; people: TrustPerson[] };

const TRUST_ACCESS = ["trust-access"] as const;

/** Who may open the trust, and each beneficiary's consent; its signatories and directors alone read it. */
export function useTrustAccess() {
  const { trust, consentOnly } = useViewer();
  return useQuery<TrustAccess, ApiError>({
    queryKey: TRUST_ACCESS,
    queryFn: () => http<TrustAccess>("/api/portal/trust-access"),
    enabled: trust !== null && !consentOnly,
  });
}

/** The people staff asked consent for, where whoever is looking can sign it. */
export function consentsWaiting(access: TrustAccess | undefined): TrustPerson[] {
  return access?.canSign ? access.people.filter((one) => one.consent?.state === "ASKED") : [];
}

export type Signature = { signatureKind: "TYPED" | "DRAWN"; signature: string; agreed: boolean };

/** Signs a beneficiary's consent, or its withdrawal. */
export function useSignConsent(person: TrustPerson, step: "consent" | "withdraw", onSigned: () => void) {
  const queryClient = useQueryClient();
  return useMutation<TrustAccess, ApiError, Signature>({
    mutationFn: (signature) => http<TrustAccess>(`/api/portal/trust-access/${person.id}/${step}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(signature),
    }),
    onSuccess: (access) => {
      queryClient.setQueryData(TRUST_ACCESS, access);
      onSigned();
    },
  });
}
