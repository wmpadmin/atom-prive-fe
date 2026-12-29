import type { ApiError } from "@atomprive/api-client";
import {
  getListClientBankAccountsQueryKey,
  getListClientBankCustomerNumbersQueryKey,
  getListClientBankHoldingsQueryKey,
  useAddClientBankCustomerNumber,
  useChangeClientBankCustomerNumber,
  useListClientBankCustomerNumbers,
  useListSupportedBanks,
  type BankList,
  type CustomerNumberRow,
  type CustomerNumberSaved,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog, Field, SelectInput, TextInput } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { atomAccountKey } from "../prospects/atom-account";

/**
 * The client's own numbers at their banks (EFG's CustId), each with its bank: what an uploaded file finds the client
 * by. Nothing is drawn until there is one.
 */
export function CustomerNumbers({ clientId, canManage }: { clientId: string; canManage: boolean }) {
  const numbers = useListClientBankCustomerNumbers<CustomerNumberRow[], ApiError>(clientId);
  const [changing, setChanging] = useState<CustomerNumberRow | null>(null);
  if (numbers.isError) {
    return (
      <div className="px-6 pt-4">
        <Alert tone="danger">{numbers.error.message}</Alert>
      </div>
    );
  }
  const rows = numbers.data ?? [];
  if (rows.length === 0) return null;
  return (
    <>
      <ul className="space-y-2 px-6 py-4">
        {rows.map((one) => (
          <li key={one.id} className="flex flex-wrap items-center gap-x-8 gap-y-2 rounded-xl bg-canvas px-4 py-3">
            <div>
              <p className="text-xs text-ink-muted">Bank</p>
              <p className="text-sm font-semibold">{one.bankName}</p>
            </div>
            <div>
              <p className="text-xs text-ink-muted">Customer number</p>
              <p className="font-mono text-sm font-semibold">{one.customerNumber}</p>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => setChanging(one)}
                className="ml-auto rounded text-sm font-semibold text-primary-700 hover:underline focus-visible:ring-2 focus-visible:ring-line focus-visible:outline-none"
              >
                Change<span className="sr-only"> customer number {one.customerNumber}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
      {changing && <CustomerNumberDialog clientId={clientId} held={changing} onClose={() => setChanging(null)} />}
    </>
  );
}

/** Adds one of the client's numbers at a bank, or puts right the one given. */
export function CustomerNumberDialog({ clientId, held, onClose }: {
  clientId: string;
  held?: CustomerNumberRow;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const banks = useListSupportedBanks<BankList, ApiError>({ enabled: true });
  const add = useAddClientBankCustomerNumber<ApiError>();
  const change = useChangeClientBankCustomerNumber<ApiError>();
  const [bankId, setBankId] = useState(held?.bankId ?? "");
  const [number, setNumber] = useState(held?.customerNumber ?? "");
  // Set when Save is pressed with something it needs still empty; each such box stays red until filled.
  const [tried, setTried] = useState(false);
  const [found, setFound] = useState<CustomerNumberSaved>();

  const saving = add.isPending || change.isPending;
  const failed = add.error ?? change.error;
  const refused = failed?.problem.errors ?? {};
  const bankError = tried && !bankId ? "Choose the bank." : refused.bankId;
  const numberError = tried && !number.trim() ? "Enter the customer number." : refused.customerNumber;
  const again = () => {
    add.reset();
    change.reset();
  };
  const saved = {
    onSuccess: (brought: CustomerNumberSaved) => {
      for (const queryKey of [getListClientBankCustomerNumbersQueryKey(clientId), getListClientBankAccountsQueryKey(clientId),
        getListClientBankHoldingsQueryKey(clientId), atomAccountKey(clientId)]) void queryClient.invalidateQueries({ queryKey });
      setFound(brought);
    },
  };

  function save() {
    if (!bankId || !number.trim()) {
      setTried(true);
      requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    const data = { bankId, customerNumber: number.trim() };
    if (held) change.mutate({ customerId: clientId, numberId: held.id, data }, saved);
    else add.mutate({ customerId: clientId, data }, saved);
  }

  const title = held ? "Change the customer number" : "Add a customer number";
  if (found) {
    return (
      <Dialog open title={title} onClose={onClose}>
        <NumberFound found={found} />
        <div className="mt-4 flex justify-end">
          <Button type="button" onClick={onClose}>Done</Button>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog open title={title} onClose={onClose}>
      <form
        className="space-y-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        {failed && !refused.bankId && !refused.customerNumber && <Alert tone="danger">{failed.message}</Alert>}
        {banks.isError && <Alert tone="danger">The list of banks could not be loaded: {banks.error.message}</Alert>}
        <Field id="number-bank" label="Bank" required error={bankError}>
          <SelectInput id="number-bank" aria-invalid={bankError ? true : undefined} value={bankId}
            onChange={(event) => {
              setBankId(event.target.value);
              again();
            }}>
            <option value="">Choose the bank</option>
            {/* Until the list arrives, or where the bank is switched off now, the one already saved is still named. */}
            {held && !(banks.data?.items ?? []).some((bank) => bank.id === held.bankId) && (
              <option value={held.bankId}>{held.bankName}</option>
            )}
            {(banks.data?.items ?? []).map((bank) => (
              <option key={bank.id} value={bank.id}>
                {bank.name}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field id="customer-number" label="Customer number at the bank" required error={numberError}>
          <TextInput id="customer-number" aria-invalid={numberError ? true : undefined} value={number} maxLength={40}
            autoComplete="off"
            onChange={(event) => {
              setNumber(event.target.value);
              again();
            }} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** What the bank's last file held under a number just saved. */
export function NumberFound({ found }: { found: CustomerNumberSaved }) {
  const figures = [["Customer number", found.customerNumber], ["Accounts linked", found.accountsLinked], ["Holdings", found.holdings]];
  return (
    <div className="space-y-3">
      <Alert tone="success">Found in the bank&apos;s file</Alert>
      <dl className="flex flex-wrap gap-x-8 gap-y-2 rounded-xl bg-canvas px-4 py-3">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-ink-muted">{label}</dt>
            <dd className="text-sm font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {found.notes.map((note) => <p key={note} className="text-xs text-amber-700">{note}</p>)}
      {found.problem && <Alert tone="danger">{found.problem}</Alert>}
    </div>
  );
}
