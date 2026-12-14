import { ApiError } from "@atomprive/api-client";
import {
  getGetClientIpsQueryKey,
  getGetClientWorkspaceQueryKey,
  useGetClientPortfolio,
  useListModelPortfolios,
  useSetClientModelPortfolio,
  type ModelsPage,
  type PortfolioStanding,
} from "@atomprive/api-client/backoffice";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { noErrors, toFormErrors, type FormErrors } from "../../lib/api-errors";

/**
 * The client's model as a small box opposite their total net worth on the Overview (1 Dec 2026, the user: "ese card me
 * rkho opp to total net worth"), drawn like the Entity Structure's figure boxes. The first model is picked here outright.
 * Changing it afterwards is gone for now (13 Dec 2026, the user: "remove the model change request and flow for now and
 * also hide the button of model change also"): no "Ask to change the model", no waiting request line. The server's
 * model change requests are kept; the screens were in git before this date.
 */
export function ModelBox({ customerId }: { customerId: string }) {
  const queryClient = useQueryClient();
  const standing = useGetClientPortfolio<PortfolioStanding, ApiError>(customerId);
  const models = useListModelPortfolios<ModelsPage, ApiError>();
  const [errors, setErrors] = useState<FormErrors>(noErrors);

  const kept = () => {
    setErrors(noErrors);
    void standing.refetch();
    // The workspace's figures are read against the model.
    void queryClient.invalidateQueries({ queryKey: getGetClientIpsQueryKey(customerId) });
    void queryClient.invalidateQueries({ queryKey: getGetClientWorkspaceQueryKey(customerId) });
  };
  const setModel = useSetClientModelPortfolio<ApiError>({
    mutation: { onSuccess: kept, onError: (caught: ApiError) => setErrors(toFormErrors(caught)) },
  });

  if (!standing.data) return null;
  const onModelId = standing.data.modelPortfolioId ?? null;

  return (
    <div className="w-full shrink-0 rounded-2xl border border-line bg-white px-4 py-3.5 sm:w-64">
      <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Model</p>
      {onModelId !== null ? (
        <p className="mt-1.5 truncate text-2xl font-bold">{standing.data.modelName}</p>
      ) : (
        <>
          <p className="mt-1.5 truncate text-2xl font-bold text-ink-muted">No model</p>
          <select
            aria-label="Choose a model"
            className="mt-1.5 w-full rounded-lg border border-line bg-white px-2 py-1 text-xs"
            value=""
            disabled={setModel.isPending}
            onChange={(event) => { if (event.target.value) setModel.mutate({ customerId, data: { modelPortfolioId: event.target.value } }); }}
          >
            <option value="">Choose a model</option>
            {(models.data?.items ?? []).filter((model) => model.status === "LIVE").map((model) => (
              <option key={model.id} value={model.id}>{model.name}</option>
            ))}
          </select>
        </>
      )}
      {errors.form && <p className="mt-1 text-xs text-red-700">{errors.form}</p>}
    </div>
  );
}
