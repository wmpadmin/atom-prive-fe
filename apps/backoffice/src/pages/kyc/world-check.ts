import { http, type ApiError } from "@atomprive/api-client";
import { useQuery } from "@tanstack/react-query";
import type { WorldCheckAttachment } from "../prospects/world-check-data";

/**
 * World-Check first (10 Dec 2026, the user: "the client will come to PC then comp will do world check and then give
 * go ahead"): every prospect added waits here, oldest first, and nobody opens it until Compliance decides it with
 * Approve or Reject (Go-ahead and Stop until 11 Dec 2026), a remark and the World-Check report. Read with hand-written calls until the API client is next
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
  /** An individual's, what World-Check is run against (11 Dec 2026). */
  dateOfBirth?: string | null;
  passportNumber?: string | null;
};

export const WAITING = "/api/backoffice/kyc/world-check";

export const WORLD_CHECK_KEY = [WAITING] as const;

/** @param every asked again this often too (the menu's red dot, 12 Dec 2026); only on focus when not given */
export function useWorldCheckWaiting(wanted: boolean, every?: number) {
  return useQuery<WorldCheckWaiting[], ApiError>({
    queryKey: WORLD_CHECK_KEY,
    queryFn: () => http<WorldCheckWaiting[]>(WAITING),
    enabled: wanted,
    refetchInterval: every,
    refetchOnWindowFocus: true,
  });
}

/** Compliance's decision as kept (10 Dec 2026). */
export type WorldCheckDecided = {
  decision: "GO_AHEAD" | "STOP";
  remark: string;
  fileName: string;
  sizeBytes: number;
  decidedBy: string;
  decidedAt: string;
  /** Further files and web links Compliance attached (11 Dec 2026). */
  attachments?: WorldCheckAttachment[];
};

/**
 * A prospect Compliance has already decided (11 Dec 2026, the user: the World-Check tab laid out like the prospects in
 * review), the latest decision first: the tab's Approved and Rejected rows.
 */
export type WorldCheckDecidedRow = WorldCheckWaiting & {
  decided: WorldCheckDecided;
  /** Files the desk sent once cleared, still waiting for Compliance's approve or reject (11 Dec 2026). */
  filesWaiting: number;
};

/** One prospect on the World-Check tab and page: waiting, or with Compliance's decision once taken. */
export type WorldCheckLine = { row: WorldCheckWaiting; decided?: WorldCheckDecided; filesWaiting?: number };

/**
 * Those waiting first, the one waiting longest first; then those decided, those with files from the desk waiting first
 * and then the latest decision first. A decided one is new while files the reader hasn't seen wait (11 Dec 2026).
 */
export function linesOf(waiting: WorldCheckWaiting[], decided: WorldCheckDecidedRow[]): WorldCheckLine[] {
  return [
    ...waiting.map((row) => ({ row })),
    ...decided.map(({ decided: decision, filesWaiting, ...row }) => ({ row, decided: decision, filesWaiting })),
  ];
}

/** The World-Check tab of the KYC review queue, which a prospect's World-Check page goes back to. */
export const WORLD_CHECK_TAB = "/kyc?tab=world-check";

/** Under the waiting list's key, so whatever refreshes that list refreshes this one too. */
export const WORLD_CHECK_DECIDED_KEY = [WAITING, "decided"] as const;

export function useWorldCheckDecided(wanted: boolean, every?: number) {
  return useQuery<WorldCheckDecidedRow[], ApiError>({
    queryKey: WORLD_CHECK_DECIDED_KEY,
    queryFn: () => http<WorldCheckDecidedRow[]>(`${WAITING}/decided`),
    enabled: wanted,
    refetchInterval: every,
    refetchOnWindowFocus: true,
  });
}

/** How long the one waiting longest has waited, in whole days. */
export function waitedFor(addedAt: string): string {
  const days = Math.max(0, Math.floor((Date.now() - Date.parse(addedAt)) / 86_400_000));
  return days === 0 ? "Today" : days === 1 ? "1 day" : `${days} days`;
}
