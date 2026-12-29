import { http, type ApiError } from "@atomprive/api-client";
import { useQuery } from "@tanstack/react-query";

/**
 * A trust's Atom Account (29 Dec 2026, the firm's brief): opened as its one agreement is signed, in its trustee's name,
 * with a Sub-account for each bank account. Everything but the Customer ID is null for a client with none.
 */
export type AtomAccount = {
  customerCode: string;
  atomAccountId: string | null;
  accountName: string | null;
  /** The Sub-account ID the next bank account takes. */
  nextSubAccountId: string | null;
};

export const bankAccountsUrl = (customerId: string) => `/api/backoffice/customers/${customerId}/bank-accounts`;
export const atomAccountKey = (customerId: string) => ["atom-account", customerId] as const;

/** A client's Atom Account; not asked for while `customerId` is null. */
export function useAtomAccount(customerId: string | null) {
  return useQuery<AtomAccount, ApiError>({
    queryKey: atomAccountKey(customerId ?? ""),
    queryFn: () => http<AtomAccount>(`${bankAccountsUrl(customerId!)}/atom-account`),
    enabled: customerId !== null,
  });
}
