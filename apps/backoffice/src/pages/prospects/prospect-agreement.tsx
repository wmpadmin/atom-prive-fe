import { ApiError } from "@atomprive/api-client";
import {
  getGetOnboardingCaseQueryKey,
  getGetProspectAgreementQueryKey,
  getGetProspectQueryKey,
  getListProspectsQueryKey,
  signProspectAgreementAsAdmin,
  useGetProspectAgreement,
  type AgreementView,
} from "@atomprive/api-client/backoffice";
import { SignaturePad } from "@atomprive/forms/signature-pad";
import { Alert, Button, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Clock, PenLine } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toFormErrors } from "../../lib/api-errors";
import { formatDateTime } from "../../lib/labels";
import { copyAgreementIntoOnboarding, type CopyOutcome } from "./agreement-copy";
import { AgreementSelfCertification, AgreementWord } from "./agreement-word";

/**
 * A prospect's Agreement tab (23 Nov 2026). Once Compliance approve everything, the firm's published agreement filled in
 * with the client's details; the Admin signs here and the prospect becomes a client on All clients. The client's own
 * signature on the portal comes later.
 */
export function ProspectAgreement({ prospectId, entity = false }: { prospectId: string; entity?: boolean }) {
  const agreement = useGetProspectAgreement<AgreementView, ApiError>(prospectId);
  // What signing copied into the onboarding forms (27 Nov 2026), said once the Admin has signed.
  const [copy, setCopy] = useState<CopyOutcome | null>(null);
  const view = agreement.data;
  if (agreement.isError) return <p className="text-sm text-red-700">The agreement couldn't be loaded.</p>;
  if (!view) return <p className="text-sm text-ink-muted">Loading the agreement…</p>;
  const client = view.stage === "ONBOARDED";
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      {/* The firm's Word agreement and the self-certification (25 Nov 2026, local only) in place of the typed template. */}
      <div className="min-w-0 space-y-5">
        <AgreementWord prospectId={prospectId} entity={entity} signed={Boolean(view.adminSignedAt)} />
        <AgreementSelfCertification prospectId={prospectId} entity={entity} />
      </div>

      <aside aria-label="Signatures" className="space-y-4">
        {!view.templateName && (
          <Alert tone="warning">Signing needs an agreement template in use. The Admin chooses one under Config data, Agreement templates.</Alert>
        )}
        <section className="rounded-2xl border border-line bg-white px-5 py-4">
          <h3 className="text-base font-bold">Signatures</h3>
          <ol className="mt-3 space-y-3 text-sm">
            {view.preview && (
              <Step done={false} label="Compliance"
                said="Approve every document and the wealth accumulation first. Signing opens after that." />
            )}
            <Step done={Boolean(view.adminSignedAt)} label="The Admin, for the firm"
              said={view.adminSignedAt ? `Signed by ${view.adminSignedBy ?? "the Admin"}, ${formatDateTime(view.adminSignedAt)}`
                : view.preview ? "Signs once Compliance approve" : "Ready to sign"} />
            <Step done={Boolean(view.clientSignedAt)} label={entity ? "An authorised signatory" : "The client"}
              said={view.clientSignedAt ? `Signed on the portal, ${formatDateTime(view.clientSignedAt)}`
                // An entity's agreement is final once any one of its authorised signatories signs (23 Nov 2026).
                : entity ? "Any one of the entity's authorised signatories signs on the portal, and that is final. Comes later."
                : "Signs on the portal, which comes later. Not needed for now."} />
          </ol>
        </section>
        {view.mayAdminSign && <AdminSign prospectId={prospectId} entity={entity} onCopied={setCopy} />}
        {copy && <CopyNote outcome={copy} prospectId={prospectId} entity={entity} onCopied={setCopy} />}
        {client && (
          <p className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-800">
            {/* Only the Admin signs for now (24 Nov 2026): "both" is said only once the client has signed too. */}
            {view.clientSignedAt ? "Signed by both" : "Signed by the Admin"}: they are a client now.{" "}
            <Link to="/clients" className="font-semibold underline">Open All clients</Link>
          </p>
        )}
      </aside>
    </div>
  );
}

function Step({ done, label, said }: { done: boolean; label: string; said: string }) {
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden="true" className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-full",
        done ? "bg-emerald-500 text-white" : "bg-slate-200 text-ink-muted")}>
        {done ? <Check className="size-3.5" strokeWidth={3} /> : <Clock className="size-3.5" />}
      </span>
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-ink-muted">{said}</span>
      </span>
    </li>
  );
}

/**
 * What signing copied into the onboarding forms: how many details, any the agreement holds in a way that could not be
 * read (filled in on the onboarding form instead), or why nothing was copied, with a way to try again.
 */
function CopyNote({ outcome, prospectId, entity, onCopied }: {
  outcome: CopyOutcome;
  prospectId: string;
  entity: boolean;
  onCopied: (outcome: CopyOutcome) => void;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  async function again() {
    setBusy(true);
    const next = await copyAgreementIntoOnboarding(prospectId, entity);
    if (next.kind === "copied") void queryClient.invalidateQueries({ queryKey: getGetOnboardingCaseQueryKey(next.caseId) });
    onCopied(next);
    setBusy(false);
  }
  if (outcome.kind === "copied") {
    return (
      <div className="rounded-2xl border border-line bg-white px-5 py-3 text-sm">
        <p className="font-semibold text-emerald-800">
          {outcome.copied === 0 ? "Nothing to copy: the agreement's client details were blank."
            : `${outcome.copied} ${outcome.copied === 1 ? "detail" : "details"} copied from the agreement into the onboarding forms.`}
        </p>
        <p className="mt-1 text-xs text-ink-muted">They can still be changed on the onboarding forms; the signed agreement stays as it is.</p>
        {outcome.unread.length > 0 && (
          <p className="mt-2 text-xs text-amber-800">Couldn't be read, so fill them in on the onboarding forms: {outcome.unread.join("; ")}.</p>
        )}
      </div>
    );
  }
  return (
    <Alert tone={outcome.kind === "failed" ? "danger" : "warning"}>
      {outcome.kind === "submitted" ? "The onboarding details were already submitted, so nothing was copied into them."
        : outcome.kind === "no-case" ? "There are no onboarding details to copy into yet."
        : <>The details couldn't be copied into the onboarding forms: {outcome.reason}{" "}
            <button type="button" disabled={busy} onClick={() => void again()} className="font-semibold underline">
              {busy ? "Copying…" : "Try again"}
            </button></>}
    </Alert>
  );
}

/**
 * The Admin's signature for the firm, drawn in the box; signing makes the prospect a client, and what the agreement holds
 * is then copied into the onboarding forms (27 Nov 2026).
 */
function AdminSign({ prospectId, entity, onCopied }: { prospectId: string; entity: boolean; onCopied: (outcome: CopyOutcome) => void }) {
  const queryClient = useQueryClient();
  const [drawn, setDrawn] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  async function sign() {
    setBusy(true);
    setProblem(undefined);
    try {
      const signed = await signProspectAgreementAsAdmin(prospectId, { signature: drawn });
      // Copied before the signed agreement is shown, which takes this box away.
      const copied = await copyAgreementIntoOnboarding(prospectId, entity);
      if (copied.kind === "copied") void queryClient.invalidateQueries({ queryKey: getGetOnboardingCaseQueryKey(copied.caseId) });
      onCopied(copied);
      queryClient.setQueryData(getGetProspectAgreementQueryKey(prospectId), signed);
      void queryClient.invalidateQueries({ queryKey: getGetProspectQueryKey(prospectId) });
      void queryClient.invalidateQueries({ queryKey: getListProspectsQueryKey().slice(0, 1) });
    } catch (caught) {
      const said = toFormErrors(caught);
      setProblem(said.fields.signature ?? said.form ?? "That couldn't be signed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-2xl border border-primary-200 bg-primary-50/30 px-5 py-4">
      <h3 className="flex items-center gap-2 text-base font-bold"><PenLine aria-hidden="true" className="size-4" />Sign for the firm</h3>
      <p className="text-xs text-ink-muted">
        Signing makes them a client: they move to All clients, and the client details typed into the agreement are copied
        into their onboarding forms.
      </p>
      <SignaturePad onChange={setDrawn} />
      {problem && <Alert tone="danger">{problem}</Alert>}
      <Button className="w-full justify-center" disabled={busy || !drawn} onClick={() => void sign()}>
        {busy ? "Signing…" : "Sign and make them a client"}
      </Button>
    </section>
  );
}
