import { http, type ApiError } from "@atomprive/api-client";
import { useQuery } from "@tanstack/react-query";
import { formatDateTime } from "../../lib/labels";
import { EmptyRow } from "../bank-syncs/line-table-parts";
import { RATINGS_KEY, type GivenRating } from "./compliance-rating";
import { profileWord } from "./prospect-forms-api";

/**
 * The Rating tab, on the prospect and, once they are one, on the client's file: every rating Compliance gave, the last
 * first. Read only for everybody.
 */
export function ComplianceRatings(of: { prospectId: string; customerId?: undefined } | { customerId: string; prospectId?: undefined }) {
  const at = of.prospectId ? `/api/backoffice/prospects/${of.prospectId}/compliance/ratings`
    : `/api/backoffice/customers/${of.customerId}/compliance-ratings`;
  const given = useQuery<GivenRating[], ApiError>({ queryKey: [RATINGS_KEY, at], queryFn: () => http<GivenRating[]>(at) });
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white">
      <h2 className="px-5 py-4 text-base font-bold">Compliance rating</h2>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-y border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
              <th scope="col" className="py-2.5 pr-3 pl-5">Rating</th>
              <th scope="col" className="w-1/2 px-3 py-2.5">Reason</th>
              <th scope="col" className="px-3 py-2.5">Given by</th>
              <th scope="col" className="py-2.5 pr-5 pl-3">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {!given.data?.length && (
              <EmptyRow span={4}>{given.isError ? given.error.message : given.data ? "Not rated yet." : "Loading…"}</EmptyRow>
            )}
            {given.data?.map((one) => (
              <tr key={one.id} className="align-top">
                <td className="py-3 pr-3 pl-5 font-semibold">{profileWord[one.rating]}</td>
                <td className="px-3 py-3 break-words whitespace-pre-line">{one.reason}</td>
                <td className="px-3 py-3 whitespace-nowrap">{one.givenBy}</td>
                <td className="py-3 pr-5 pl-3 whitespace-nowrap">{formatDateTime(one.givenAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
