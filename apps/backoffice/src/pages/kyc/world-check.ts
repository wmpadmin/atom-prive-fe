import { http, type ApiError } from "@atomprive/api-client";
import { useQuery } from "@tanstack/react-query";

/**
 * World-Check first (10 Dec 2026, the user: "the client will come to PC then comp will do world check and then give
 * go ahead"): every prospect added waits here, oldest first, and nobody opens it until Compliance decides it with
 * Go-ahead or Stop, a remark and the World-Check report. Read with hand-written calls until the API client is next
 * generated.
 */
export type WorldCheckWaiting = {
  id: string;
  reference: string;
  fullName: string;
  clientType: "INDIVIDUAL" | "ENTITY";
  country?: string | null;
  email?: string | null;
  phone?: string | null;
  people: { fullName: string; role: string }[];
  relationshipManagers: string[];
  addedBy: string;
  addedAt: string;
  isNew: boolean;
};

export const WAITING = "/api/backoffice/kyc/world-check";

export const WORLD_CHECK_KEY = [WAITING] as const;

export function useWorldCheckWaiting(wanted: boolean) {
  return useQuery<WorldCheckWaiting[], ApiError>({
    queryKey: WORLD_CHECK_KEY,
    queryFn: () => http<WorldCheckWaiting[]>(WAITING),
    enabled: wanted,
    refetchOnWindowFocus: true,
  });
}
