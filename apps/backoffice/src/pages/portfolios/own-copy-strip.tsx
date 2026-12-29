import type { ApiError } from "@atomprive/api-client";
import { useGetClientOwnModel, type OwnModelView } from "@atomprive/api-client/backoffice";
import { Link } from "react-router";
import { percentText, wholeMoney } from "./rebalance-lines";
import { notInModel } from "./own-copy";

/** What the client holds that their model has no category for, over their Bulk rebalancing screen. */
export function OwnCopyStrip({ customerId }: { customerId: string }) {
  const view = useGetClientOwnModel<OwnModelView, ApiError>(customerId).data;
  if (!view) return null;
  const { newCategories: found, withoutCategory: without, currency } = view;
  const [first] = found;
  return (
    <>
      {first && (
        <Strip title={notInModel(found, view)} to={`/bulk-rebalancing/${customerId}/own-copy`}
          action={`Add to ${view.copyName === "Own copy" ? "own copy" : view.copyName}`}>
          {found.length === 1
            ? [first.assetClassName, first.holdings.join(", "), `${currency} ${wholeMoney(first.value)}`, percentText(first.inPortfolio)].join(" · ")
            : found.map((one) => one.name).join(", ")}
        </Strip>
      )}
      {without.length > 0 && (
        <Strip title={without.length === 1 ? "1 holding has no category" : `${without.length} holdings have no category`}
          to={`/bulk-rebalancing/${customerId}/categories`} action={without.length === 1 ? "Pick a category" : "Pick categories"}>
          {currency} {wholeMoney(without.reduce((sum, one) => sum + one.value, 0))}
        </Strip>
      )}
    </>
  );
}

function Strip({ title, children, to, action }: { title: string; children: React.ReactNode; to: string; action: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3.5">
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-bold">{title}</p>
        <p className="text-ink-muted">{children}</p>
      </div>
      <Link to={to} className="inline-flex h-9 items-center rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white hover:bg-primary-700">{action}</Link>
    </div>
  );
}
