import { http, type ApiError } from "@atomprive/api-client";
import {
  getListClientBankAccountsQueryKey,
  getListClientBankCustomerNumbersQueryKey,
  getListClientBankHoldingsQueryKey,
  useListClientBankAccounts,
  useListCurrencies,
  useListSupportedBanks,
  type BankAccountRow,
  type BankList,
  type Currency,
} from "@atomprive/api-client/backoffice";
import { Alert, Badge, Button, Dialog, Field, SelectInput, TextInput, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Lock, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useStaffUser } from "../../auth/session";
import { toFormErrors } from "../../lib/api-errors";
import { hasAuthority } from "../../lib/permissions";
import { accountTypeLabels, accountTypes, bankAccountStatus } from "../clients/bank-account-labels";
import { atomAccountKey, bankAccountsUrl, useAtomAccount } from "./atom-account";

/** An ID as the screens write one. */
export function Id({ children }: { children: ReactNode }) {
  return <span className="font-mono">{children}</span>;
}

/** A row of facts, each under its name. */
export function Facts({ of }: { of: [string, ReactNode][] }) {
  return (
    <dl className="mb-5 grid gap-x-8 gap-y-3 rounded-2xl border border-line bg-white px-5 py-4 sm:grid-cols-3">
      {of.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-2xs font-bold tracking-wider text-ink-muted uppercase">{label}</dt>
          <dd className="mt-1 text-sm font-semibold break-words text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A trust's Accounts tab (29 Dec 2026, from the clickable mockup): its Customer ID, its Atom Account and its bank
 * accounts, each with its Sub-account ID. `customerId` is null until its agreement is signed.
 */
export function TrustAccounts({ customerId }: { customerId: string | null }) {
  const user = useStaffUser();
  const atom = useAtomAccount(customerId);
  const accounts = useListClientBankAccounts<BankAccountRow[], ApiError>(customerId ?? "", { query: { enabled: customerId !== null } });
  const [adding, setAdding] = useState(false);
  if (customerId === null) {
    return (
      <h3 className="flex items-center gap-2 text-base font-bold">
        <Lock aria-hidden="true" className="size-4 text-ink-muted" />Opens once the agreement is signed
      </h3>
    );
  }
  const failed = atom.error ?? accounts.error;
  if (failed) return <Alert tone="danger">{failed.message}</Alert>;
  if (!atom.data || !accounts.data) return <p className="text-sm text-ink-muted">Loading the accounts…</p>;
  const next = atom.data.nextSubAccountId;
  // In the order they were given: A001-1, A001-2.
  const rows = [...accounts.data].reverse();
  return (
    <>
      <Facts of={[["Customer ID", <Id key="id">{atom.data.customerCode}</Id>], ["Atom Account ID", <Id key="id">{atom.data.atomAccountId ?? "—"}</Id>],
        ["Account name", atom.data.accountName ?? "—"]]} />
      <section aria-label="Bank accounts" className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
          <h3 className="text-base font-bold">Bank accounts</h3>
          {next && hasAuthority(user, "MANAGE_BANK_FEEDS:CHANGE") && (
            <Button size="sm" onClick={() => setAdding(true)}><Plus aria-hidden="true" />Add bank account</Button>
          )}
        </div>
        {rows.length === 0 ? (
          <p className="border-t border-line px-5 py-8 text-center text-sm text-ink-muted">No bank account yet.</p>
        ) : (
          <div className="overflow-x-auto border-t border-line">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-2xs font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase">
                  {["Sub-account ID", "Bank", "Bank's customer number", "Account number"].map((heading) => (
                    <th key={heading} scope="col" className="px-5 py-3">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((one) => (
                  <tr key={one.id} className={cn(one.status === "DEACTIVATED" && "opacity-60")}>
                    <td className="px-5 py-3 font-semibold whitespace-nowrap"><Id>{one.subAccountId ?? "—"}</Id></td>
                    <td className="px-5 py-3">{one.bankName}</td>
                    <td className="px-5 py-3"><Id>{one.customerNumber ?? "—"}</Id></td>
                    <td className="px-5 py-3 whitespace-nowrap">
                      <Id>•••• {one.lastFour}</Id>
                      {one.status === "DEACTIVATED" && <span className="ml-2"><Badge tone="neutral">{bankAccountStatus(one.status).label}</Badge></span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {adding && next && <AddBankAccount customerId={customerId} subAccountId={next} onClose={() => setAdding(false)} />}
    </>
  );
}

const MUST = {
  bankId: "Choose the bank.",
  customerNumber: "Enter the bank's customer number.",
  accountNumber: "Enter the account number.",
  accountType: "Choose the kind of account.",
  currency: "Choose the currency.",
};
type Asked = keyof typeof MUST;

/** A bank account added under a trust's Atom Account, in the account's name: it takes the next Sub-account ID. */
export function AddBankAccount({ customerId, subAccountId, onClose }: { customerId: string; subAccountId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const banks = useListSupportedBanks<BankList, ApiError>({ enabled: true });
  const currencies = useListCurrencies<Currency[], ApiError>();
  const [given, setGiven] = useState<Record<Asked, string>>({ bankId: "", customerNumber: "", accountNumber: "", accountType: "", currency: "" });
  const [errors, setErrors] = useState<Partial<Record<Asked, string>>>({});
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  const box = (field: Asked) => ({
    id: `sub-account-${field}`, value: given[field], "aria-invalid": errors[field] ? true : undefined,
    onChange: (event: { target: { value: string } }) => {
      setGiven((now) => ({ ...now, [field]: event.target.value }));
      setErrors((now) => ({ ...now, [field]: undefined }));
    },
  } as const);

  async function save() {
    const missing = Object.fromEntries((Object.keys(MUST) as Asked[]).filter((field) => !given[field].trim()).map((field) => [field, MUST[field]]));
    setErrors(missing);
    setProblem(undefined);
    if (Object.keys(missing).length > 0) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    setBusy(true);
    try {
      await http<BankAccountRow>(`${bankAccountsUrl(customerId)}/sub-accounts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...given, customerNumber: given.customerNumber.trim(), accountNumber: given.accountNumber.trim() }),
      });
      for (const queryKey of [getListClientBankAccountsQueryKey(customerId), getListClientBankCustomerNumbersQueryKey(customerId),
        getListClientBankHoldingsQueryKey(customerId), atomAccountKey(customerId)]) void queryClient.invalidateQueries({ queryKey });
      onClose();
    } catch (caught) {
      const said = toFormErrors(caught);
      setErrors(said.fields);
      setProblem(Object.keys(said.fields).some((field) => field in MUST) ? undefined : said.form ?? "It couldn't be added. Try again.");
      setBusy(false);
    }
  }

  return (
    <Dialog open title="Add bank account" onClose={onClose}>
      <form noValidate className="space-y-4" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        {problem && <Alert tone="danger">{problem}</Alert>}
        {banks.isError && <Alert tone="danger">The list of banks could not be loaded: {banks.error.message}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="sub-account-bankId" label="Bank" required error={errors.bankId}>
            <SelectInput {...box("bankId")}>
              <option value="">Choose the bank</option>
              {(banks.data?.items ?? []).map((bank) => <option key={bank.id} value={bank.id}>{bank.name}</option>)}
            </SelectInput>
          </Field>
          <Field id="sub-account-id" label="Sub-account ID">
            <TextInput id="sub-account-id" readOnly value={subAccountId} className="bg-canvas font-mono" />
          </Field>
          <Field id="sub-account-customerNumber" label="Bank's customer number" required error={errors.customerNumber}>
            <TextInput {...box("customerNumber")} maxLength={40} autoComplete="off" />
          </Field>
          <Field id="sub-account-accountNumber" label="Account number" required error={errors.accountNumber}>
            <TextInput {...box("accountNumber")} maxLength={40} autoComplete="off" />
          </Field>
          <Field id="sub-account-accountType" label="Kind of account" required error={errors.accountType}>
            <SelectInput {...box("accountType")}>
              <option value="">Choose the kind</option>
              {accountTypes.map((type) => <option key={type} value={type}>{accountTypeLabels[type]}</option>)}
            </SelectInput>
          </Field>
          <Field id="sub-account-currency" label="Currency" required error={errors.currency}>
            <SelectInput {...box("currency")}>
              <option value="">Choose the currency</option>
              {(currencies.data ?? []).map((one) => <option key={one.code} value={one.code}>{one.code} — {one.name}</option>)}
            </SelectInput>
          </Field>
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Adding…" : "Add bank account"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
