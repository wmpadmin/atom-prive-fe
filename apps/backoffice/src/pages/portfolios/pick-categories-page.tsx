import type { ApiError } from "@atomprive/api-client";
import { getGetClientOwnModelQueryKey, useGetClientOwnModel, usePickHoldingCategories, type OwnModelView } from "@atomprive/api-client/backoffice";
import { Alert, Button, SelectInput } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ClientScreenHeader } from "./client-screen-header";
import { measuredName } from "./own-copy";
import { underManagementLabel } from "./portfolio-labels";
import { wholeMoney } from "./rebalance-lines";
import { HEAD_ROW, Head } from "./rebalance-parts";

/** The holdings nobody names a category for, each to be given one of the model's. */
export function PickCategoriesPage() {
  const { customerId = "" } = useParams();
  const read = useGetClientOwnModel<OwnModelView, ApiError>(customerId);
  const view = read.data;
  return (
    <div className="space-y-6">
      <ClientScreenHeader to="/bulk-rebalancing" list="Bulk rebalancing" client={view}>
        {view && `${view.clientCode} · ${measuredName(view.modelName, view.ownCopy)} · ${underManagementLabel(view.underManagement, view.currency)}`}
      </ClientScreenHeader>
      {read.isError && <Alert tone="danger">{read.error.message}</Alert>}
      {read.isPending && <p className="text-sm text-ink-muted">Loading…</p>}
      {view && (view.withoutCategory.length > 0 ? <Holdings view={view} /> : <p className="text-sm text-ink-muted">Every holding has a category.</p>)}
    </div>
  );
}

export function Holdings({ view }: { view: OwnModelView }) {
  const [picked, setPicked] = useState<Record<string, string>>({});
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const saving = usePickHoldingCategories<ApiError>({
    mutation: {
      onSuccess: (after) => {
        setPicked({});
        queryClient.setQueryData(getGetClientOwnModelQueryKey(view.customerId), after);
        void queryClient.invalidateQueries();
        if (after.withoutCategory.length === 0) void navigate(`/bulk-rebalancing/${view.customerId}`);
      },
    },
  });
  const picks = Object.entries(picked).filter(([, category]) => category !== "").map(([id, category]) => ({ id, category }));
  return (
    <form className="overflow-hidden rounded-2xl border border-line bg-white"
      onSubmit={(event) => { event.preventDefault(); saving.mutate({ customerId: view.customerId, data: { picks } }); }}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead>
            <tr className={HEAD_ROW}>
              <Head>Holding</Head>
              <Head>Asset class</Head>
              <Head right>Value</Head>
              <Head className="w-80">Category</Head>
            </tr>
          </thead>
          <tbody>
            {view.withoutCategory.map((one) => (
              <tr key={one.id} className="border-t border-line first:border-t-0">
                <th scope="row" className="px-4 py-2.5 text-left font-semibold">{one.name}</th>
                <td className="px-4 py-2.5">{one.assetClassName}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap tabular-nums">{view.currency} {wholeMoney(one.value)}</td>
                <td className="px-4 py-2.5">
                  <SelectInput aria-label={`Category for ${one.name}`} value={picked[one.id] ?? ""}
                    onChange={(event) => setPicked((was) => ({ ...was, [one.id]: event.target.value }))}>
                    <option value="">Pick a category</option>
                    {one.categories.map((category) => <option key={category} value={category}>{category}</option>)}
                  </SelectInput>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {saving.isError && <div className="px-4 pt-4"><Alert tone="danger">{saving.error.message}</Alert></div>}
      <div className="flex justify-end border-t border-line px-4 py-3">
        <Button type="submit" disabled={picks.length === 0 || saving.isPending}>{saving.isPending ? "Saving…" : "Save"}</Button>
      </div>
    </form>
  );
}
