import { ApiError } from "@atomprive/api-client";
import {
  getGetClientIpsQueryKey,
  useGetClientPortfolio,
  useListModelChangesForClient,
  useListModelPortfolios,
  useRequestModelChange,
  useSetClientModelPortfolio,
  useWithdrawModelChange,
  type ModelChangeRow,
  type ModelsPage,
  type PortfolioStanding,
  type RiskMatch,
} from "@atomprive/api-client/backoffice";
import { Alert, Badge, Button, Dialog, Field, SelectInput, TextArea } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useStaffUser } from "../../auth/session";
import { noErrors, toFormErrors, type FormErrors } from "../../lib/api-errors";
import { formatDateTime } from "../../lib/labels";
import { isEarlierProfile, riskProfileLabel } from "../portfolios/portfolio-labels";

const TONES: Record<string, "neutral" | "success" | "danger" | "warning"> = {
  PENDING: "warning",
  APPROVED: "success",
  REJECTED: "danger",
  WITHDRAWN: "neutral",
};

/**
 * The plan this client is measured against, first on their IPS Monitoring (1 Dec 2026). It came here from the old
 * client portfolio page when that page was taken away.
 *
 * <p>The first model is picked outright: until it is there the client is measured against nothing, so there is nothing
 * to overrule. After that the picker is shut, and moving them is asked for: "Ask to change the model" goes to the
 * client's relationship manager, whose yes is the move.
 */
export function ModelCard({ customerId }: { customerId: string }) {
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
    // The bands on the rest of this tab are read from the model.
    void queryClient.invalidateQueries({ queryKey: getGetClientIpsQueryKey(customerId) });
  };
  const setModel = useSetClientModelPortfolio<ApiError>({
    mutation: { onSuccess: kept, onError: (caught: ApiError) => setErrors(toFormErrors(caught)) },
  });

  if (!standing.data) return null;
  const onModelId = standing.data.modelPortfolioId ?? null;
  const onAmodel = onModelId !== null;
  const history = asked.data ?? [];
  const open = history.find((one) => one.status === "PENDING");

  return (
    <section className="rounded-2xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Model</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            The plan this client is measured against. Every band and drift on this tab is read from it.
          </p>
        </div>
        {onAmodel && !open && (
          <Button variant="secondary" onClick={() => setAsking(true)}>Ask to change the model</Button>
        )}
      </div>

      <div className="mt-3 max-w-2xl">
        <Field id="client-model" label="Measured against" className="min-w-0" error={errors.form}>
          <SelectInput
            id="client-model"
            value={onModelId ?? ""}
            disabled={onAmodel || setModel.isPending}
            onChange={(event) => {
              // Written the moment it is picked. The box is open only while the client is on no model, where
              // picking is the whole act and there is nothing to overrule.
              setModel.mutate({ customerId, data: { modelPortfolioId: event.target.value || null } });
            }}
          >
            <option value="">No model — nothing to drift from</option>
            {(models.data?.items ?? []).map((model) => (
              <option key={model.id} value={model.id} disabled={model.status === "DRAFT"}>
                {model.name}
                {` — ${riskProfileLabel(model.riskProfile)}`}
                {model.status === "DRAFT" ? " · still a draft" : ""}
                {model.status === "RETIRED" ? " · retired" : ""}
              </option>
            ))}
          </SelectInput>
        </Field>
        {!onAmodel && (
          <p className="mt-2 text-xs text-ink-muted">
            Choosing a model saves it straight away: it is this client's first, so nobody else needs to answer.
          </p>
        )}
        {onAmodel && (
          <p className="mt-2 text-xs text-ink-muted">
            Moving them to another model is asked for: <strong className="font-semibold text-ink">Ask to change the
            model</strong> sends it to their relationship manager, who answers it in Approvals → Model switch.
          </p>
        )}
        {standing.data.customModel && (
          <p className="mt-2 text-xs text-ink-muted">
            This client is on an allocation written for them alone. It is not offered to anybody else, not rebalanced
            with the firm's plans, and nobody is told overnight when it drifts.
          </p>
        )}
        <RiskMatchNote match={standing.data.riskMatch ?? null} />
        {open && <WaitingRequest open={open} customerId={customerId} mine={open.raisedBy === user.id} onDone={kept} />}
        <AskedBefore history={history.filter((one) => one.status !== "PENDING")} />
      </div>

      <AskDialog
        customerId={customerId}
        open={asking}
        onClose={() => setAsking(false)}
        onAsked={() => { setAsking(false); kept(); }}
        onModelId={onModelId}
        onModelName={standing.data.modelName ?? "no model"}
        models={models.data}
      />
    </section>
  );
}

/** The change asked for and not yet answered; whoever asked may take it back. */
function WaitingRequest({ open, mine, onDone }: { open: ModelChangeRow; customerId: string; mine: boolean; onDone: () => void }) {
  const takeBack = useWithdrawModelChange<ApiError>({ mutation: { onSuccess: onDone } });
  return (
    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            {open.fromModelName} <span aria-hidden="true" className="mx-1 text-ink-muted">→</span> {open.toModelName}
          </p>
          <p className="mt-1 max-w-prose text-sm text-ink-soft">{open.why}</p>
          <p className="mt-1 text-xs text-ink-muted">Asked by {open.raisedByName} · {formatDateTime(open.raisedAt)}</p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="warning">{open.statusLabel}</Badge>
          {mine && (
            <Button variant="secondary" size="sm" disabled={takeBack.isPending} onClick={() => takeBack.mutate({ id: open.id })}>
              {takeBack.isPending ? "Cancelling…" : "Cancel this request"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** What was asked before and how it was answered, newest first as the server lists them. */
function AskedBefore({ history }: { history: ModelChangeRow[] }) {
  if (history.length === 0) return null;
  return (
    <ul className="mt-3 space-y-2 border-t border-line pt-3">
      {history.map((one) => (
        <li key={one.id} className="flex flex-wrap items-start justify-between gap-3 text-sm">
          <span className="min-w-0">
            <span className="text-ink-muted">{one.fromModelName}</span>
            <span aria-hidden="true" className="mx-1.5 text-ink-muted">→</span>
            <span className="font-medium">{one.toModelName}</span>
            <span className="block text-xs text-ink-muted">
              Asked by {one.raisedByName}
              {one.decidedByName ? ` · ${one.statusLabel.toLowerCase()} by ${one.decidedByName}` : ""}
              {one.decisionNote ? ` — ${one.decisionNote}` : ""}
            </span>
          </span>
          <Badge tone={TONES[one.status] ?? "neutral"}>{one.statusLabel}</Badge>
        </li>
      ))}
    </ul>
  );
}

/** Asking for the client to be put on another model, or on none. Nothing moves until somebody answers it. */
function AskDialog({ customerId, open, onClose, onAsked, onModelId, onModelName, models }: {
  customerId: string;
  open: boolean;
  onClose: () => void;
  onAsked: () => void;
  onModelId: string | null;
  onModelName: string;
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
      why: model.id === onModelId ? "they are on this now" : model.status === "RETIRED" ? "retired, takes nobody new" : null,
    }));
  return (
    <Dialog open={open} title="Ask to change the model" onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-ink-muted">They are on {onModelName} now. Nothing moves until somebody answers this.</p>
        <Field id="wanted-model" label="Put them on" required
          error={errors.fields.modelPortfolioId ?? (tried && noModel ? "Choose a model." : undefined)}>
          <SelectInput id="wanted-model" value={wanted} aria-invalid={tried && noModel} onChange={(event) => setWanted(event.target.value)}>
            <option value="">Choose a model</option>
            {onModelId !== null && <option value="none">No model — nothing to drift from</option>}
            {choices.map(({ model, why: reason }) => (
              <option key={model.id} value={model.id} disabled={reason !== null}>
                {model.name}{reason === null ? "" : ` — ${reason}`}
              </option>
            ))}
          </SelectInput>
        </Field>
        <Field id="why-move" label="Why" error={errors.fields.why ?? (tried && noWhy ? "Enter a reason." : undefined)} required>
          <TextArea id="why-move" aria-invalid={tried && noWhy} rows={3} value={why}
            placeholder="They have told us they want more equity exposure." onChange={(event) => setWhy(event.target.value)} />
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

/**
 * Whether the model this client is on was written for the risk they came out as. A client nobody has profiled says
 * so rather than showing as a mismatch.
 */
function RiskMatchNote({ match }: { match: RiskMatch | null }) {
  if (!match) {
    return (
      <p className="mt-2 text-xs text-ink-muted">
        Nobody has profiled this client yet, so there is nothing to match a model against. Their Investment risk
        profile form is where that answer comes from.
      </p>
    );
  }
  const client = riskProfileLabel(match.clientProfile);
  if (isEarlierProfile(match.clientProfile)) {
    return (
      <div className="mt-2">
        <Alert tone="warning">
          This client was profiled <strong className="font-semibold">{client}</strong>. That profile no longer exists,
          so no model can match it. Redo their risk profile on the new questionnaire.
        </Alert>
      </div>
    );
  }
  if (!match.modelProfile) {
    return (
      <p className="mt-2 text-xs text-ink-muted">
        This client came out <strong className="font-semibold text-ink">{client}</strong>. Nobody has said what this
        model is written for, so it has not been matched to them — only not ruled out.
      </p>
    );
  }
  const model = riskProfileLabel(match.modelProfile);
  return (
    <div className="mt-2">
      <Alert tone={match.matches ? "success" : "warning"}>
        {match.matches
          ? `This client came out ${client}, and this model is written for ${client}.`
          : `This client came out ${client}, and this model is written for ${model}. Putting them on it means putting them on a portfolio built for a different risk.`}
        {!match.settled && " Their questionnaire is still a draft, so this may yet change."}
      </Alert>
    </div>
  );
}
