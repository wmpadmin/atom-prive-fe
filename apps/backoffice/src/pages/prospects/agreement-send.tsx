import { ApiError, http } from "@atomprive/api-client";
import {
  getGetProspectAgreementQueryKey,
  getGetProspectQueryKey,
  getListProspectsQueryKey,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog, Field, TextArea, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { useState } from "react";
import { toFormErrors } from "../../lib/api-errors";
import { formatDateTime } from "../../lib/labels";
import { filledForSending } from "./agreement-copy";
import { agreementUrl, holderAgreementKey, possessive, type AgreementState } from "./agreement-holders";
import { selfCertKey } from "./self-cert-forms";

export type { AgreementState, HolderAgreement } from "./agreement-holders";

const LONGEST_REASON = 1000;

/** Everything a send or a rejection changes on the page. */
function useAfter(prospectId: string, holderKey: string | null) {
  const queryClient = useQueryClient();
  return (view: AgreementState) => {
    queryClient.setQueryData(holderAgreementKey(prospectId, holderKey), view);
    // Every holder's view and the prospect's own say where each holder's agreement stands.
    void queryClient.invalidateQueries({ queryKey: getGetProspectAgreementQueryKey(prospectId) });
    // The agreement's fields lock or open again, and the forms show what was sent, or the onboarding details again.
    void queryClient.invalidateQueries({ queryKey: ["prospect-agreement-fields", prospectId] });
    void queryClient.invalidateQueries({ queryKey: selfCertKey(prospectId) });
    void queryClient.invalidateQueries({ queryKey: getGetProspectQueryKey(prospectId) });
    void queryClient.invalidateQueries({ queryKey: getListProspectsQueryKey().slice(0, 1) });
  };
}

/** A line of the send panel: a form and what is still blank on it. */
function FormRow({ label, blank }: { label: string; blank: number | null }) {
  return (
    <li className="flex items-start justify-between gap-3 border-t border-line py-2 first:border-t-0">
      <span className="min-w-0">{label}</span>
      <span className={cn("shrink-0 font-semibold whitespace-nowrap",
        blank === null ? "text-ink-muted" : blank > 0 ? "text-amber-700" : "text-emerald-700")}>
        {blank === null ? "…" : blank > 0 ? `${blank} blank` : "Filled"}
      </span>
    </li>
  );
}

/**
 * RM/Operations send the agreement to the Admin (11 Dec 2026; the Self-Certification Forms no longer, 13 Dec 2026), with
 * what is still blank on it; blank fields may be sent (the user: "Yes, blanks allowed"). What is sent is the onboarding
 * details with the agreement's over them, which the server writes into the onboarding forms once the Admin signs. Each
 * holder's on its own in a joint account (14 Dec 2026, mockup: "Send Priya's to Admin").
 */
export function SendToAdmin({ prospectId, entity, view, holderKey, holder, joint, agreementBlank, flush, ask }: {
  prospectId: string;
  entity: boolean;
  view: AgreementState;
  /** The holder the tab asked for (null: the main holder's), whose view this is. */
  holderKey: string | null;
  /** The holder whose agreement it is, with their place on the onboarding details. */
  holder: { id: string | null; name: string; index: number };
  /** A joint account: each holder's button and row name them. */
  joint: boolean;
  /** What is blank on the agreement, counted as it is drawn; null until then. */
  agreementBlank: number | null;
  /** Waits for whatever is being saved, before it is sent. */
  flush: () => Promise<void>;
  /** Asks Save or discard when the agreement has unsaved changes (13 Dec 2026), then sends. */
  ask?: (go: () => void) => void;
}) {
  const after = useAfter(prospectId, holderKey);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const whose = joint ? `${possessive(holder.name)} ` : "";

  async function send() {
    setBusy(true);
    setProblem(undefined);
    try {
      await flush();
      const fill = await filledForSending(prospectId, entity, holder.id, Math.max(0, holder.index));
      after(await http<AgreementState>(agreementUrl(prospectId, holder.id, "/send"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ application: fill.application }),
      }));
    } catch (caught) {
      setProblem(caught instanceof ApiError ? toFormErrors(caught).form ?? caught.message
        : caught instanceof Error ? caught.message : "That couldn't be sent.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-line bg-white px-5 py-4">
      <h3 className="text-base font-bold">Send to the Admin</h3>
      {view.rejectedAt && <Rejected view={view} />}
      {!view.rejectedAt && (
        <p className="text-sm"><span className="font-semibold">Being filled</span>{" "}
          <span className="text-ink-muted">RM / Operations</span></p>
      )}
      <ul className="text-sm">
        <FormRow label={joint ? holder.name : "Investment Advisory Agreement"} blank={agreementBlank} />
      </ul>
      {problem && <Alert tone="danger">{problem}</Alert>}
      <Button className="w-full justify-center" disabled={busy || !view.maySend} onClick={() => (ask ? ask(() => void send()) : void send())}>
        <Send aria-hidden="true" className="size-4" />
        {busy ? "Sending…" : view.rejectedAt ? `Send ${whose}to Admin again` : `Send ${whose}to Admin`}
      </Button>
    </section>
  );
}

/** The Admin's last rejection and its reason, until it is sent again. */
export function Rejected({ view }: { view: AgreementState }) {
  if (!view.rejectedAt) return null;
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
      <p className="font-semibold">Rejected by {view.rejectedBy ?? "the Admin"} · {formatDateTime(view.rejectedAt)}</p>
      {view.rejectReason && <p className="mt-1 whitespace-pre-line">{view.rejectReason}</p>}
    </div>
  );
}

/** The Admin sends the agreement back to RM/Operations with a reason (11 Dec 2026); a holder's on its own (14 Dec 2026). */
export function RejectAgreement({ prospectId, name, holderKey, holder, joint }: {
  prospectId: string;
  name: string;
  holderKey: string | null;
  holder: { id: string | null; name: string };
  joint: boolean;
}) {
  const after = useAfter(prospectId, holderKey);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function reject() {
    setBusy(true);
    setProblem(undefined);
    try {
      after(await http<AgreementState>(agreementUrl(prospectId, holder.id, "/reject"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      }));
      setOpen(false);
      setReason("");
    } catch (caught) {
      const said = toFormErrors(caught);
      setProblem(said.fields.reason ?? said.form ?? "That couldn't be sent back.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="danger-soft" className="w-full justify-center" onClick={() => setOpen(true)}>
        {joint ? `Reject ${possessive(holder.name)}` : "Reject"}
      </Button>
      <Dialog open={open} title="Reject the agreement" onClose={() => setOpen(false)}
        description={`${joint ? holder.name : name} · Investment Advisory Agreement`}>
        <div className="space-y-4">
          <Field id="agreement-reject-reason" label="Reason" required error={problem}>
            <TextArea id="agreement-reject-reason" rows={4} maxLength={LONGEST_REASON} value={reason}
              onChange={(event) => setReason(event.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button variant="danger" disabled={busy || reason.trim() === ""} onClick={() => void reject()}>
              {busy ? "Sending back…" : "Reject and send back"}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  );
}
