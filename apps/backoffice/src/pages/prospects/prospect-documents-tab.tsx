import { ApiError } from "@atomprive/api-client";
import {
  convertProspect,
  getGetProspectQueryKey,
  getListProspectsQueryKey,
  useGetProspectDocuments,
  useGetProspectReviewHistory,
  type DocumentsView,
  type ProspectDetail,
  type ReviewEvent,
} from "@atomprive/api-client/backoffice";
import { Alert, Button } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useStaffUser } from "../../auth/session";
import { toFormErrors } from "../../lib/api-errors";
import { hasAuthority } from "../../lib/permissions";
import { AdminSignOff, ComplianceDecision, ReopenCompliance, ReviewHistory } from "./compliance-review";
import { decisionsIn } from "./papers-decisions";
import { ProspectDocuments } from "./prospect-documents";

/**
 * The Documents tab of a prospect (23 Nov 2026): open from the day they are added. The desk uploads and sends to
 * Compliance; Compliance approve or reject each document here, then decide on the whole; the history of both is below.
 */
export function ProspectDocumentsTab({ detail, readOnly = false }: {
  detail: ProspectDetail;
  /** Read only on the Compliance desk (14 Dec 2026): they decide in the KYC review queue, not here. */
  readOnly?: boolean;
}) {
  const user = useStaffUser();
  const mayDecide = !readOnly && hasAuthority(user, "APPROVE_ONBOARDING:CHANGE");
  const row = detail.prospect;
  // Add a document pressed before the documents were set up: the box opens once they are (23 Nov 2026).
  const [startAdding, setStartAdding] = useState(false);
  if (!detail.onboardingCaseId) {
    // The document list shows straight away (24 Nov 2026), an entity's and a person's alike: no Add a document press
    // first. A person's joint holders can still be named afterwards, on the Account holders tab, and get their own list.
    if (detail.mayConvert && !readOnly) return <OpenStraightAway detail={detail} />;
    return <NotStarted detail={detail} readOnly={readOnly} onStarted={() => setStartAdding(true)} />;
  }
  return <Started prospectId={row.id} mayChange={detail.mayChange && !readOnly} mayDecide={mayDecide} startAdding={startAdding} />;
}

/** Sets an entity's documents up as soon as the tab opens, so the list of documents to upload shows at once. */
function OpenStraightAway({ detail }: { detail: ProspectDetail }) {
  const queryClient = useQueryClient();
  const asked = useRef(false);
  const [problem, setProblem] = useState<string>();
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void (async () => {
      try {
        await convertProspect(detail.prospect.id);
        await queryClient.invalidateQueries({ queryKey: getGetProspectQueryKey(detail.prospect.id) });
        void queryClient.invalidateQueries({ queryKey: getListProspectsQueryKey().slice(0, 1) });
      } catch (caught) {
        setProblem(toFormErrors(caught).form ?? "The documents couldn't be opened.");
      }
    })();
  }, [detail.prospect.id, queryClient]);
  if (problem) return <Alert tone="danger">{problem}</Alert>;
  return <p className="text-sm text-ink-muted">Loading the documents…</p>;
}

/** Nothing uploaded yet: Add a document sets the documents up for every holder named on the prospect, then opens the box. */
function NotStarted({ detail, readOnly, onStarted }: { detail: ProspectDetail; readOnly: boolean; onStarted: () => void }) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  async function start() {
    setBusy(true);
    setProblem(undefined);
    try {
      await convertProspect(detail.prospect.id);
      onStarted();
      await queryClient.invalidateQueries({ queryKey: getGetProspectQueryKey(detail.prospect.id) });
      void queryClient.invalidateQueries({ queryKey: getListProspectsQueryKey().slice(0, 1) });
    } catch (caught) {
      setProblem(toFormErrors(caught).form ?? "The documents couldn't be opened.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 rounded-2xl border border-dashed border-line bg-white px-5 py-8 text-center">
      <p className="text-sm text-ink-muted">No documents yet.</p>
      {problem && <Alert tone="danger">{problem}</Alert>}
      {detail.mayConvert && !readOnly ? (
        <Button disabled={busy} onClick={() => void start()}><Plus aria-hidden="true" />{busy ? "Opening…" : "Add a document"}</Button>
      ) : (
        <p className="text-xs text-ink-muted">The relationship manager or Operations upload them.</p>
      )}
    </section>
  );
}

function Started({ prospectId, mayChange, mayDecide, startAdding }: { prospectId: string; mayChange: boolean; mayDecide: boolean; startAdding: boolean }) {
  const documents = useGetProspectDocuments<DocumentsView, ApiError>(prospectId);
  const history = useGetProspectReviewHistory<ReviewEvent[], ApiError>(prospectId);
  const stage = documents.data?.stage;
  const holders = (documents.data?.holders ?? []).map((one) => ({ id: one.customerId, name: one.name, primary: one.primary }));
  const user = useStaffUser();
  // The holder's tab chosen above (8 Dec 2026): with several holders, the history shows that holder's lines and the
  // whole account's. Around a trust nobody's documents are open until a name is pressed (28 Dec 2026).
  const [picked, setHolderAt] = useState<number | null>(null);
  const holderAt = picked ?? (documents.data?.holders.some((one) => one.role) ? -1 : 0);
  const chosen = holders.length > 1 ? holders[Math.min(holderAt, holders.length - 1)] : undefined;
  return (
    <div className="space-y-4">
      <ProspectDocuments prospectId={prospectId} mayChange={mayChange} mayDecide={mayDecide} startAdding={startAdding}
        holderAt={holderAt} onHolder={setHolderAt} />
      {mayDecide && (stage === "WITH_COMPLIANCE" || stage === "COMPLIANCE_REVIEW") && (
        <ComplianceDecision prospectId={prospectId} holders={holders} documentsAt={documents.dataUpdatedAt} />
      )}
      {mayDecide && stage === "REJECTED" && <ReopenCompliance prospectId={prospectId} />}
      {/* The Admin's sign-off after Compliance approved (4 Dec 2026). */}
      {(stage as string) === "ADMIN_REVIEW" && user.activeRole === "ADMIN" && (
        <AdminSignOff prospectId={prospectId} events={history.data ?? []} />
      )}
      {/* Only the agreement goes to the Admin to sign since 13 Dec 2026; the 14 Dec walk found this line still
          naming each Self-Certification Form ("Yes, fix 1"). */}
      {stage === "AGREEMENT_PENDING" && (
        <p className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-800">
          Signed off by the Admin. Next: RM / Operations fill in the Investment Advisory Agreement and send it to the
          Admin to sign.
        </p>
      )}
      <ReviewHistory events={history.data ?? []} decisions={history.data && decisionsIn(documents.data)} prospectId={prospectId}
        holder={chosen && { customerId: chosen.id, name: chosen.name, primary: chosen.primary }}
        holders={holders.map((one) => ({ customerId: one.id, name: one.name, primary: one.primary }))} />
    </div>
  );
}
