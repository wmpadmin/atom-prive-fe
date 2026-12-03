import { ApiError } from "@atomprive/api-client";
import {
  assignAdvisor,
  getGetCustomerQueryKey,
  getListCustomersQueryKey,
  useListCustomerAdvisors,
  type AdvisorAssignment,
  type StaffMember,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog } from "@atomprive/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { StaffTickList } from "./staff-tick-list";

/**
 * A client either assignment dialog can be handed: who they are, and who is on them already.
 *
 * <p>Both desks are named on it because both dialogs read it, and each reads only its own field. The
 * two lists are never folded into one — the API keeps relationship managers and portfolio managers apart,
 * and a name in one is not a name in the other.
 */
export interface ClientToAssign {
  id: string;
  fullName: string;
  advisors: StaffMember[];
  portfolioManagers: StaffMember[];
}

interface AssignAdvisorDialogProps {
  open: boolean;
  clients: ClientToAssign[];
  onClose: () => void;
  /** One result for each relationship manager ticked. */
  onAssigned: (results: AdvisorAssignment[]) => void;
}

/** Gives one or more clients to one or more relationship managers (ticked several at once since 1 Dec 2026). */
export function AssignAdvisorDialog({ open, clients, onClose, onAssigned }: AssignAdvisorDialogProps) {
  const title = clients.length === 1 ? `Assign relationship managers to ${clients[0]?.fullName}` : `Assign relationship managers to ${clients.length} clients`;
  return (
    <Dialog open={open} onClose={onClose} title={title} description="Tick one or more; those already on a client stay. Each one is emailed about their new clients.">
      {/* Mounted only while open, so every opening starts afresh. */}
      {open && <AssignAdvisorForm clients={clients} onCancel={onClose} onAssigned={onAssigned} />}
    </Dialog>
  );
}

function AssignAdvisorForm({ clients, onCancel, onAssigned }: { clients: ClientToAssign[]; onCancel: () => void; onAssigned: (results: AdvisorAssignment[]) => void }) {
  const queryClient = useQueryClient();
  const advisors = useListCustomerAdvisors<StaffMember[], ApiError>({ query: { staleTime: 5 * 60_000 } });
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const [tried, setTried] = useState(false);
  const ids = clients.map((client) => client.id);
  // One request for each relationship manager ticked, in the list's order: each is emailed once about their clients.
  const assign = useMutation<AdvisorAssignment[], ApiError>({
    mutationFn: async () => {
      const results: AdvisorAssignment[] = [];
      for (const advisorId of (advisors.data ?? []).map((one) => one.id).filter((id) => chosen.has(id))) {
        results.push(await assignAdvisor({ customerIds: ids, advisorId }));
      }
      return results;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: getListCustomersQueryKey() });
      ids.forEach((id) => void queryClient.invalidateQueries({ queryKey: getGetCustomerQueryKey(id) }));
    },
    onSuccess: onAssigned,
  });
  const onEvery = (staffId: string) => clients.every((client) => client.advisors.some((advisor) => advisor.id === staffId));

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
                {client.advisors.length > 0 ? `Now with ${client.advisors.map((advisor) => advisor.fullName).join(", ")}` : "No relationship manager yet"}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <StaffTickList
        legend="Relationship managers"
        people={advisors.data ?? []}
        loading={advisors.isPending}
        error={advisors.isError ? advisors.error.message : null}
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
          {assign.isPending ? "Assigning…" : chosen.size > 1 ? `Assign ${chosen.size} relationship managers` : "Assign relationship manager"}
        </Button>
      </div>
    </form>
  );
}
