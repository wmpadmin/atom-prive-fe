import { ApiError } from "@atomprive/api-client";
import {
  assignPortfolioManager,
  getGetCustomerQueryKey,
  getListCustomersQueryKey,
  useListPortfolioManagers,
  type PortfolioManagerAssignment,
  type StaffMember,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog } from "@atomprive/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import type { ClientToAssign } from "./assign-advisor-dialog";
import { StaffTickList } from "./staff-tick-list";

interface AssignPortfolioManagerDialogProps {
  open: boolean;
  clients: ClientToAssign[];
  onClose: () => void;
  /** One result for each portfolio manager ticked. */
  onAssigned: (results: PortfolioManagerAssignment[]) => void;
}

/**
 * Records one or more clients against one or more portfolio managers (ticked several at once since 1 Dec 2026). Whoever
 * manages them already stays; a manager is taken off on the client's page.
 */
export function AssignPortfolioManagerDialog({ open, clients, onClose, onAssigned }: AssignPortfolioManagerDialogProps) {
  const title = clients.length === 1
    ? `Assign portfolio managers to ${clients[0]?.fullName}`
    : `Assign portfolio managers to ${clients.length} clients`;
  return (
    <Dialog open={open} onClose={onClose} title={title} description="Tick one or more; those already on a client stay.">
      {/* Mounted only while open, so every opening starts afresh. */}
      {open && <AssignPortfolioManagerForm clients={clients} onCancel={onClose} onAssigned={onAssigned} />}
    </Dialog>
  );
}

function AssignPortfolioManagerForm({ clients, onCancel, onAssigned }: { clients: ClientToAssign[]; onCancel: () => void; onAssigned: (results: PortfolioManagerAssignment[]) => void }) {
  const queryClient = useQueryClient();
  const managers = useListPortfolioManagers<StaffMember[], ApiError>({ query: { staleTime: 5 * 60_000 } });
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const [tried, setTried] = useState(false);
  const ids = clients.map((client) => client.id);
  // One request for each portfolio manager ticked, in the list's order.
  const assign = useMutation<PortfolioManagerAssignment[], ApiError>({
    mutationFn: async () => {
      const results: PortfolioManagerAssignment[] = [];
      for (const managerId of (managers.data ?? []).map((one) => one.id).filter((id) => chosen.has(id))) {
        results.push(await assignPortfolioManager({ customerIds: ids, managerId }));
      }
      return results;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: getListCustomersQueryKey() });
      ids.forEach((id) => void queryClient.invalidateQueries({ queryKey: getGetCustomerQueryKey(id) }));
    },
    onSuccess: onAssigned,
  });
  const onEvery = (staffId: string) => clients.every((client) => client.portfolioManagers.some((manager) => manager.id === staffId));

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (chosen.size === 0) {
      setTried(true);
      return;
    }
    assign.mutate();
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-5">
      {assign.isError && <Alert tone="danger">{assign.error.message}</Alert>}

      <div className="rounded-xl border border-line">
        <p className="border-b border-line bg-slate-50/60 px-4 py-2 text-2xs font-semibold tracking-wider text-ink-muted uppercase">
          {clients.length === 1 ? "Client" : `${clients.length} clients`}
        </p>
        <ul className="max-h-48 divide-y divide-line overflow-y-auto">
          {clients.map((client) => (
            <li key={client.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
              <span className="truncate font-medium">{client.fullName}</span>
              <span className="shrink-0 text-xs text-ink-muted">
                {client.portfolioManagers.length > 0
                  ? `Now with ${client.portfolioManagers.map((manager) => manager.fullName).join(", ")}`
                  : "No portfolio manager yet"}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <StaffTickList
        legend="Portfolio managers"
        people={managers.data ?? []}
        loading={managers.isPending}
        error={managers.isError ? managers.error.message : null}
        already={onEvery}
        chosen={chosen}
        onToggle={(id, wanted) => setChosen((current) => {
          const next = new Set(current);
          if (wanted) next.add(id);
          else next.delete(id);
          return next;
        })}
        tried={tried}
      />

      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={onCancel} disabled={assign.isPending}>
          Cancel
        </Button>
        <Button type="submit" disabled={assign.isPending}>
          {assign.isPending ? "Assigning…" : chosen.size > 1 ? `Assign ${chosen.size} portfolio managers` : "Assign portfolio manager"}
        </Button>
      </div>
    </form>
  );
}
