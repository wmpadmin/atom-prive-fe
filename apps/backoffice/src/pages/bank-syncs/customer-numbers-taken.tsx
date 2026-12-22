import type { CustomerNumberTaken } from "@atomprive/api-client/backoffice";
import { Badge } from "@atomprive/ui";
import { Link } from "react-router";

const count = (many: number, one: string) => `${many} ${one}${many === 1 ? "" : "s"}`;

/** Whose lines an uploaded file held, by the bank's own customer number: the client each one is, and what came in. */
export function CustomerNumbersTaken({ numbers }: { numbers: CustomerNumberTaken[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="min-w-full text-sm">
        <thead>
          <tr className="border-b border-line bg-canvas text-left text-2xs font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase">
            <th scope="col" className="px-4 py-2.5">Customer number</th>
            <th scope="col" className="px-4 py-2.5">Client</th>
            <th scope="col" className="px-4 py-2.5 text-right">Lines</th>
            <th scope="col" className="px-4 py-2.5">Result</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {numbers.map((one) => (
            <tr key={one.customerNumber}>
              <td className="px-4 py-2.5 font-mono text-xs font-semibold whitespace-nowrap">{one.customerNumber}</td>
              <td className="px-4 py-2.5">
                {one.customerId ? (
                  <Link to={`/clients/${one.customerId}?tab=banks`} className="font-semibold text-primary-700 hover:underline">
                    {one.clientName}
                    <span className="block text-xs font-normal text-ink-muted">{one.clientCode}</span>
                  </Link>
                ) : (
                  "—"
                )}
              </td>
              <td className="px-4 py-2.5 text-right tabular-nums">{one.lines}</td>
              <td className="px-4 py-2.5">
                <span className="flex flex-wrap gap-1.5">
                  {!one.customerId && one.notes.length === 0 && <Badge>No client has this number</Badge>}
                  {one.accountsLinked > 0 && (
                    <Badge tone="success">
                      {count(one.accountsLinked, "account")} linked, {one.holdings === 0 ? "no holdings" : count(one.holdings, "holding")}
                    </Badge>
                  )}
                  {one.waiting > 0 && (
                    <Badge tone="warning">{one.waiting} {one.waiting === 1 ? "waits" : "wait"} for Operations</Badge>
                  )}
                  {one.compared > 0 && <Badge>{one.compared} compared only</Badge>}
                </span>
                {one.notes.map((note) => (
                  <span key={note} className="mt-1 block text-xs text-amber-700 first:mt-0">{note}</span>
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
