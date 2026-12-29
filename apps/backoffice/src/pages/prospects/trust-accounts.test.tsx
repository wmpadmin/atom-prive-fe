import { getListClientBankAccountsQueryKey, type BankAccountRow } from "@atomprive/api-client/backoffice";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SessionContext } from "../../auth/session";
import type { AtomAccount } from "./atom-account";
import { TrustAccounts } from "./trust-accounts";

const atom: AtomAccount = { customerCode: "C1088", atomAccountId: "A001", accountName: "XYZ Trustees Ltd, as trustee of Khan Family Trust",
  nextSubAccountId: "A001-3" };
const account = (id: string, more: Partial<BankAccountRow> = {}) => ({ id, bankId: "b", bankName: "First Bank", lastFour: "4821",
  holderName: "", accountType: "CUSTODY", currency: "USD", nickname: null, status: "PENDING", lastSyncedAt: null, deactivatedAt: null,
  canBeReactivated: false, subAccountId: id, customerNumber: "77001", ...more }) as BankAccountRow;

function shown(customerId: string | null, held: BankAccountRow[] = [], permissions = ["MANAGE_BANK_FEEDS:CHANGE"], more: Partial<AtomAccount> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  client.setQueryData(["atom-account", "c1"], { ...atom, ...more });
  client.setQueryData(getListClientBankAccountsQueryKey("c1"), held);
  const user = { id: "me", activeRole: "OPERATIONS", roles: ["OPERATIONS"], permissions };
  return renderToStaticMarkup(
    <SessionContext value={{ state: { status: "signedIn", user } } as never}>
      <QueryClientProvider client={client}><TrustAccounts customerId={customerId} /></QueryClientProvider>
    </SessionContext>,
  );
}

describe("a trust's Accounts tab (29 Dec 2026)", () => {
  it("is closed until the agreement is signed", () => {
    expect(shown(null)).toContain("Opens once the agreement is signed");
    expect(shown(null)).not.toContain("Atom Account ID");
  });

  it("shows the three IDs, the first bank account first", () => {
    const page = shown("c1", [account("A001-2"), account("A001-1", { status: "DEACTIVATED" })]);
    for (const one of ["C1088", "A001", "XYZ Trustees Ltd, as trustee of Khan Family Trust", "77001", "•••• 4821", "Taken off"]) {
      expect(page).toContain(one);
    }
    expect(page.indexOf(">A001-1<")).toBeLessThan(page.indexOf(">A001-2<"));
  });

  it("offers a bank account only to who may add one, and only under an Atom Account", () => {
    expect(shown("c1")).toContain("No bank account yet.");
    expect(shown("c1")).toContain("Add bank account");
    expect(shown("c1", [], [])).not.toContain("Add bank account");
    expect(shown("c1", [], undefined, { atomAccountId: null, nextSubAccountId: null })).not.toContain("Add bank account");
  });
});
