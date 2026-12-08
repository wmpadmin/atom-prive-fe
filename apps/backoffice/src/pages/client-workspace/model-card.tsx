import { ApiError } from "@atomprive/api-client";
import {
  getGetClientIpsQueryKey,
  getGetClientWorkspaceQueryKey,
  useGetClientPortfolio,
  useListModelChangesForClient,
  useListModelPortfolios,
  useRequestModelChange,
  useSetClientModelPortfolio,
  useWithdrawModelChange,
  type ModelChangeRow,
  type ModelsPage,
  type PortfolioStanding,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog, Field, SelectInput, TextArea } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useStaffUser } from "../../auth/session";
import { noErrors, toFormErrors, type FormErrors } from "../../lib/api-errors";

/**
 * The client's model as a small box opposite their total net worth on the Overview (1 Dec 2026, the user: "ese card me
 * rkho opp to total net worth"), drawn like the Entity Structure's figure boxes. The first model is picked here outright;
 * after that "Ask to change the model" asks the client's relationship manager, whose yes is the move.
 */
export function ModelBox({ customerId }: { customerId: string }) {
  const user = useStaffUser();
  const queryClient = useQueryClient();
  const standing = useGetClientPortfolio<PortfolioStanding, ApiError>(customerId);
  const models = useListModelPortfolios<ModelsPage, ApiError>();
  const asked = useListModelChangesForClient<ModelChangeRow[], ApiError>(customerId);
  const [errors, setErrors] = useState<FormErrors>(noErrors);
  const [asking, setAsking] = useState(false);

  const kept = () => {
    setErrors(noErrors);
    void standing.refetch();
    void asked.refetch();
    // The workspace's figures are read against the model.
    void queryClient.invalidateQueries({ queryKey: getGetClientIpsQueryKey(customerId) });
    void queryClient.invalidateQueries({ queryKey: getGetClientWorkspaceQueryKey(customerId) });
  };
  const setModel = useSetClientModelPortfolio<ApiError>({
    mutation: { onSuccess: kept, onError: (caught: ApiError) => setErrors(toFormErrors(caught)) },
  });

  if (!standing.data) return null;
  const onModelId = standing.data.modelPortfolioId ?? null;
  const open = (asked.data ?? []).find((one) => one.status === "PENDING");

  return (
    <div className="w-full shrink-0 rounded-2xl border border-line bg-white px-4 py-3.5 sm:w-64">
      <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Model</p>
      {onModelId !== null ? (
        <>
          <p className="mt-1.5 truncate text-2xl font-bold">{standing.data.modelName}</p>
          <div className="mt-1 text-xs text-ink-muted">
            {open ? (
              <WaitingRequest open={open} mine={open.raisedBy === user.id} onDone={kept} />
            ) : (
              <button type="button" className="font-medium text-primary-700 hover:underline" onClick={() => setAsking(true)}>
                Ask to change the model
              </button>
            )}
          </div>
        </>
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
      <AskDialog
        customerId={customerId}
        open={asking}
        onClose={() => setAsking(false)}
        onAsked={() => { setAsking(false); kept(); }}
        onModelId={onModelId}
        models={models.data}
      />
    </div>
  );
}

/** The change asked for and not yet answered, in one line; whoever asked may take it back. */
function WaitingRequest({ open, mine, onDone }: { open: ModelChangeRow; mine: boolean; onDone: () => void }) {
  const takeBack = useWithdrawModelChange<ApiError>({ mutation: { onSuccess: onDone } });
  return (
    <span className="text-amber-700">
      Change to {open.toModelName} asked
      {mine && (
        <>
          {" · "}
          <button type="button" className="font-medium text-primary-700 hover:underline" disabled={takeBack.isPending}
            onClick={() => takeBack.mutate({ id: open.id })}>
            {takeBack.isPending ? "Cancelling…" : "Cancel"}
          </button>
        </>
      )}
    </span>
  );
}

/** Asking for the client to be put on another model, or on none. */
function AskDialog({ customerId, open, onClose, onAsked, onModelId, models }: {
  customerId: string;
  open: boolean;
  onClose: () => void;
  onAsked: () => void;
  onModelId: string | null;
  models: ModelsPage | undefined;
}) {
  const [wanted, setWanted] = useState("");
  const [why, setWhy] = useState("");
  const [errors, setErrors] = useState<FormErrors>(noErrors);
  const [tried, setTried] = useState(false);
  const noModel = wanted === "";
  const noWhy = why.trim() === "";
  const raise = useRequestModelChange<ApiError>({
    mutation: {
      onSuccess: () => { setWanted(""); setWhy(""); setTried(false); setErrors(noErrors); onAsked(); },
      onError: (caught: ApiError) => setErrors(toFormErrors(caught)),
    },
  });
  // Every model but the drafts: the one they are on and the retired ones are listed but cannot be picked.
  const choices = (models?.items ?? [])
    .filter((model) => model.status !== "DRAFT")
    .map((model) => ({
      model,
      why: model.id === onModelId ? "current" : model.status === "RETIRED" ? "retired" : null,
    }));
  return (
    <Dialog open={open} title="Ask to change the model" onClose={onClose}>
      <div className="space-y-4">
        <Field id="wanted-model" label="Put them on" required
          error={errors.fields.modelPortfolioId ?? (tried && noModel ? "Choose a model." : undefined)}>
          <SelectInput id="wanted-model" value={wanted} aria-invalid={tried && noModel} onChange={(event) => setWanted(event.target.value)}>
            <option value="">Choose a model</option>
            {onModelId !== null && <option value="none">No model</option>}
            {choices.map(({ model, why: reason }) => (
              <option key={model.id} value={model.id} disabled={reason !== null}>
                {model.name}{reason === null ? "" : ` · ${reason}`}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field id="why-move" label="Why" error={errors.fields.why ?? (tried && noWhy ? "Enter a reason." : undefined)} required>
          <TextArea id="why-move" aria-invalid={tried && noWhy} rows={3} value={why} onChange={(event) => setWhy(event.target.value)} />
        </Field>
        {errors.form && <Alert tone="danger">{errors.form}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            disabled={raise.isPending}
            onClick={() => {
              if (noModel || noWhy) {
                setTried(true);
                document.getElementById(noModel ? "wanted-model" : "why-move")?.focus();
                return;
              }
              raise.mutate({ data: { customerId, modelPortfolioId: wanted === "none" ? null : wanted, why: why.trim() } });
            }}
          >
            {raise.isPending ? "Asking…" : "Ask"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
