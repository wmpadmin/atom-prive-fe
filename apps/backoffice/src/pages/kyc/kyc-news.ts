import { ApiError, http } from "@atomprive/api-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useStaffUser } from "../../auth/session";

/**
 * What is new in the KYC review queue for the reader (9 Dec 2026, the user: "some indicator on comp kyc review queue so
 * that i know that ok something has come and i need to review"): the prospects and clients with something sent to
 * Compliance since the reader last opened their KYC page, or never opened, and still waiting. Each Compliance user
 * their own. Read with a hand-written call until the API client is next generated.
 */
export type KycNews = {
  prospects: string[];
  clients: string[];
  /** Prospects waiting for World-Check the reader has not opened yet (10 Dec 2026). */
  worldCheck?: string[];
  /**
   * The holders of a shared account with something new on their own KYC page (13 Dec 2026), by customer id: the mark
   * on their tab. Absent from a server older than that.
   */
  holders?: string[];
};

const NEWS = "/api/backoffice/kyc-news";

export const KYC_NEWS_KEY = [NEWS] as const;

/** Asked again this often as well as on focus: a client's new paper rings no bell, so nothing else would say so. */
const ASK_EVERY = 60_000;

/** The indicator is the Compliance desk's (9 Dec 2026). */
function useOnComplianceDesk() {
  return useStaffUser().activeRole === "COMPLIANCE";
}

export function useKycNews(wanted = true) {
  const compliance = useOnComplianceDesk();
  return useQuery<KycNews, ApiError>({
    queryKey: KYC_NEWS_KEY,
    queryFn: () => http<KycNews>(NEWS),
    enabled: compliance && wanted,
    refetchInterval: ASK_EVERY,
    refetchOnWindowFocus: true,
  });
}

/** The reader has opened this client's, or this prospect holder's, KYC page: nothing on it is new to them now. */
export function useMarkKycOpened(customerId: string) {
  const compliance = useOnComplianceDesk();
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!compliance || !customerId) return;
    void http(`${NEWS}/${customerId}/opened`, { method: "POST" })
      .then(() => queryClient.invalidateQueries({ queryKey: KYC_NEWS_KEY }))
      .catch(() => {
        // Only the New tag hangs on it; the page itself is unaffected.
      });
  }, [compliance, customerId, queryClient]);
}
