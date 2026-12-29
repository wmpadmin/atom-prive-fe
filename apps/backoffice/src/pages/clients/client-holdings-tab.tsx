import type { ApiError } from "@atomprive/api-client";
import { useListClientBankHoldings, type VerifiedAccountLine, type VerifiedAccountLines } from "@atomprive/api-client/backoffice";
import { Alert } from "@atomprive/ui";
import { useMemo, useState } from "react";
import { formatDate } from "../../lib/labels";
import { asSent } from "../bank-syncs/feed-labels";
import { EmptyRow, Filters, SearchBox, Select } from "../bank-syncs/line-table-parts";

/** Every line the client's banks last sent for a verified account, as it was sent (29 Dec 2026). */
export function HoldingsPanel({ clientId }: { clientId: string }) {
  const holdings = useListClientBankHoldings<VerifiedAccountLines, ApiError>(clientId);
  if (holdings.isError) return <Alert tone="danger">{holdings.error.message}</Alert>;
  return (
    <section className="rounded-2xl border border-line bg-white">
      <h2 className="px-5 pt-4 font-semibold">Holdings</h2>
      <HoldingsTable held={holdings.data} />
    </section>
  );
}

/** @param held nothing until it has been read */
export function HoldingsTable({ held }: { held: VerifiedAccountLines | undefined }) {
  const [query, setQuery] = useState("");
  const [bank, setBank] = useState("");
  const [currency, setCurrency] = useState("");
  const lines = useMemo(() => held?.lines ?? [], [held]);
  const banks = useMemo(() => [...new Set(lines.map((one) => one.bankName))].sort(), [lines]);
  const currencies = useMemo(() => [...new Set(lines.map((one) => one.currency))].sort(), [lines]);
  const needle = query.trim().toLowerCase();
  const rows = lines.filter((one) =>
    (!bank || one.bankName === bank) && (!currency || one.currency === currency)
    && (!needle || `${one.instrument ?? ""} ${one.isin ?? ""}`.toLowerCase().includes(needle)));
  // The server's totals, one per currency; never one figure across currencies.
  const totals = held?.totals ?? [];
  return (
    <>
      <Filters>
        <SearchBox value={query} onChange={setQuery} placeholder="Search instrument or ISIN" />
        <Select label="Banks" value={bank} onChange={setBank} options={banks.map((one) => [one, one])} />
        <Select label="Currencies" value={currency} onChange={setCurrency} options={currencies.map((one) => [one, one])} />
      </Filters>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-y border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
              <th scope="col" className="py-2.5 pr-3 pl-5">Instrument</th>
              <th scope="col" className="px-3 py-2.5">Bank</th>
              <th scope="col" className="px-3 py-2.5">Account</th>
              <th scope="col" className="px-3 py-2.5 text-right">Quantity</th>
              <th scope="col" className="px-3 py-2.5 text-right">Price</th>
              <th scope="col" className="px-3 py-2.5 text-right">Value</th>
              <th scope="col" className="py-2.5 pr-5 pl-3">As of</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.length === 0 && (
              <EmptyRow span={7}>{!held ? "Loading…" : lines.length === 0 ? "No holdings yet." : "No line matches."}</EmptyRow>
            )}
            {rows.map((one) => <HoldingRow key={one.id} line={one} />)}
          </tbody>
          {totals.length > 0 && (
            <tfoot>
              <tr className="border-t border-line">
                <td colSpan={7} className="px-5 py-3 text-xs text-ink-muted">
                  <span className="font-semibold text-ink">Total per currency: </span>
                  {totals.map((one, at) => (
                    <span key={one.currency} className="whitespace-nowrap tabular-nums">
                      {at > 0 && " · "}{one.currency} {asSent(one.amount, 2)}
                    </span>
                  ))}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </>
  );
}

function HoldingRow({ line }: { line: VerifiedAccountLine }) {
  return (
    <tr>
      <td className="py-2.5 pr-3 pl-5">
        <span className="block font-medium break-words">{line.instrument ?? "Not named in the file"}</span>
        <span className="block text-xs text-ink-muted">{[line.isin, line.bankClass].filter(Boolean).join(" · ") || "No ISIN or class given"}</span>
      </td>
      <td className="px-3 py-2.5">{line.bankName}</td>
      <td className="px-3 py-2.5 font-mono text-xs whitespace-nowrap">{line.maskedAccount}</td>
      <td className="px-3 py-2.5 text-right tabular-nums">{line.quantity == null ? "—" : asSent(line.quantity)}</td>
      <td className="px-3 py-2.5 text-right tabular-nums">{line.price == null ? "—" : asSent(line.price)}</td>
      <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums">{line.currency} {asSent(line.value, 2)}</td>
      <td className="py-2.5 pr-5 pl-3 whitespace-nowrap text-ink-soft tabular-nums">{formatDate(line.asOf)}</td>
    </tr>
  );
}
