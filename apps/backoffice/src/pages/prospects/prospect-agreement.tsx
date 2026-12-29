import { ApiError, http } from "@atomprive/api-client";
import {
  getGetProspectAgreementQueryKey,
  getGetProspectQueryKey,
  getListProspectsQueryKey,
  useGetProspect,
  type ProspectDetail,
} from "@atomprive/api-client/backoffice";
import { SignaturePad } from "@atomprive/forms/signature-pad";
import { Alert, Badge, Button, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Lock, PenLine } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { Link } from "react-router";
import type { LeaveAsk } from "../../components/save-or-discard";
import { toFormErrors } from "../../lib/api-errors";
import { formatDateTime } from "../../lib/labels";
import {
  HOLDER_STATE,
  holderAgreementKey,
  possessive,
  useHolderAgreement,
  type AgreementState,
  type HolderAgreement,
} from "./agreement-holders";
import { Rejected, RejectAgreement, SendToAdmin } from "./agreement-send";
import { AgreementWord } from "./agreement-word";
import { SignatureStep } from "./self-cert-signatures";
import { Facts, Id } from "./trust-accounts";

/**
 * A prospect's Investment Advisory Agreement tab (23 Nov 2026; the self-certification on the Forms tab). Once the Admin
 * has signed off the documents, RM/Operations fill the agreement in and send it to the Admin (11 Dec 2026), who signs it
 * for the firm, or rejects it back with a reason; the prospect becomes a client on All clients once it is signed (only the
 * agreement since 13 Dec 2026), and what was sent is then written into their onboarding forms by the server. Only the Admin
 * signs for now (8 Dec 2026, the user: clients don't know of the portal yet), so no client signature is shown.
 *
 * Each account holder has their own agreement since 14 Dec 2026 (the user: "agra 2 ah hai toh do baar dono ka apna apna
 * agrement"; mockup approved, "Yes, build it"): a button for each holder after the title, with where theirs stands; each
 * filled from their own Onboard details, sent, signed or rejected on its own; a client once every holder's is signed.
 */
export function ProspectAgreement({ prospectId, entity = false, holder: asked = null, onLeave }: {
  prospectId: string;
  entity?: boolean;
  /** The holder to open on (a bell notice names the one sent to the Admin); the main holder's when none. */
  holder?: string | null;
  onLeave?: LeaveAsk;
}) {
  const [picked, setPicked] = useState<string | null>(asked);
  const agreement = useHolderAgreement(prospectId, picked);
  const prospect = useGetProspect<ProspectDetail, ApiError>(prospectId);
  // What is blank on the agreement, counted as it is drawn, and a way to keep any typing still waiting before it is sent.
  const [agreementBlank, setAgreementBlank] = useState<number | null>(null);
  const flush = useRef<() => Promise<void>>(async () => {});
  const keepFlush = useCallback((run: () => Promise<void>) => {
    flush.current = run;
  }, []);
  // Download Word at the top of the right column (12 Dec 2026), given by the agreement once it is drawn.
  const [download, setDownload] = useState<(() => void) | null>(null);
  const keepDownload = useCallback((run: (() => void) | null) => setDownload(() => run), []);
  // The agreement's Save-or-discard question (13 Dec 2026): the page's tabs ask it, and so do Send and another holder.
  const leaveAsk = useRef<((go: () => void) => void) | null>(null);
  const keepAsk = useCallback<LeaveAsk>((ask) => {
    leaveAsk.current = ask;
    onLeave?.(ask);
  }, [onLeave]);
  const ask = (go: () => void) => (leaveAsk.current ? leaveAsk.current(go) : go());
  const view = agreement.data;
  if (agreement.isError) return <p className="text-sm text-red-700">The agreement couldn't be loaded.</p>;
  if (!view) return <p className="text-sm text-ink-muted">Loading the agreement…</p>;
  const client = view.stage === "ONBOARDED";
  // While the Admin's final sign-off waits, Compliance have already approved (14 Dec 2026, the user asked "where is the
  // button to send aggrement?" on Janey at Admin sign-off, then "Yes, fix it here"): the card says what it waits on.
  const signOffWaits = view.stage === "ADMIN_REVIEW";
  const waitsOn = signOffWaits ? "Signs after the Admin's final sign-off" : "Signs once Compliance approve";
  const sent = Boolean(view.sentAt);
  const holders = view.holders ?? [];
  const joint = holders.length > 1;
  const holder = holders.find((one) => one.holderId === view.holderId) ?? holders[0];
  const holderName = holder?.name ?? view.holderName ?? prospect.data?.prospect.fullName ?? "The prospect";
  const mainId = holders.find((one) => one.primary)?.holderId ?? holders[0]?.holderId ?? null;
  const signedCount = holders.filter((one) => one.state === "SIGNED").length;
  const choose = (id: string) => {
    if (id !== view.holderId) ask(() => {
      setAgreementBlank(null);
      setPicked(id);
    });
  };
  // Opens only once Compliance have approved everything (15 Dec 2026, the user: "aggrement should only open if all the
  // deatils/ flow is done everything is approved by comp"): till then, what is still with them.
  const waiting = client ? [] : (view.waitingOnCompliance ?? []);
  if (waiting.length > 0) {
    return (
      <section className="rounded-2xl border border-line bg-white px-5 py-4">
        <h3 className="flex items-center gap-2 text-base font-bold">
          <Lock aria-hidden="true" className="size-4 text-ink-muted" />Opens once Compliance have approved everything
        </h3>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-soft">
          {waiting.map((line) => <li key={line}>{line}</li>)}
        </ul>
      </section>
    );
  }
  return (
    <>
    {/* A trust's one agreement, in its trustee's name, and the account it opens (29 Dec 2026, the clickable mockup). */}
    {view.inTheNameOf && (
      <Facts of={[["Agreement in the name of", view.inTheNameOf], ["Atom Account ID", <Id key="id">{view.atomAccountId ?? "—"}</Id>],
        ["Status", view.adminSignedAt ? <Badge key="on" tone="success">Signed</Badge> : <Badge key="on" tone="warning">To sign</Badge>]]} />
    )}
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      {/* The firm's Word agreement (25 Nov 2026) in place of the typed template, a page at a time (10 Dec 2026); the open
          holder's (14 Dec 2026), drawn afresh for each. */}
      <div className="min-w-0">
        <AgreementWord key={view.holderId ?? "main"} prospectId={prospectId} entity={entity} signed={Boolean(view.adminSignedAt)}
          sent={sent && !view.adminSignedAt} holderId={view.holderId ?? null} holderIndex={Math.max(0, holder?.index ?? 0)}
          clientName={view.inTheNameOf ?? null}
          holderName={joint ? holderName : null} mainHolderId={joint && !holder?.primary ? mainId : null}
          beside={joint ? <HolderButtons holders={holders} open={view.holderId ?? null} onPick={choose} /> : null}
          onBlank={setAgreementBlank} onFlush={keepFlush} onDownload={keepDownload} onLeave={keepAsk} />
      </div>

      <aside aria-label="Signatures" className="space-y-4">
        {/* The column's whole width, in blue, named Download Agreement (12 Dec 2026, the user: "downlaod word ko puri leght do
            with blue colro", "downlaod aggrement name rkho na k word"); it still saves the Word file, the open holder's. */}
        <Button className="w-full" disabled={!download} onClick={() => download?.()}>
          <Download aria-hidden="true" className="size-4" />Download Agreement
        </Button>
        {!view.templateName && (
          <Alert tone="warning">Signing needs an agreement template in use. The Admin chooses one under Config data, Agreement templates.</Alert>
        )}
        {view.maySend ? (
          <SendToAdmin prospectId={prospectId} entity={entity} view={view} holderKey={picked} joint={joint}
            holder={{ id: view.holderId ?? null, name: holderName, index: holder?.index ?? 0 }}
            agreementBlank={agreementBlank} flush={() => flush.current()} ask={ask} />
        ) : !joint && (
          <section className="rounded-2xl border border-line bg-white px-5 py-4">
            <h3 className="text-base font-bold">Signatures</h3>
            {view.preview ? (
              <ol className="mt-3 space-y-3 text-sm">
                <SignatureStep done={signOffWaits} label="Compliance"
                  said={signOffWaits ? "Approved"
                    : "Approve every document, the wealth accumulation and the forms first. Signing opens after that."} />
                <SignatureStep done={false} label="The Admin, for the firm"
                  said={signOffWaits ? "Final sign-off first, then signs" : waitsOn} />
              </ol>
            ) : sent || client ? (
              <>
                {view.sentAt && (
                  <p className="mt-2 text-sm"><span className="font-semibold">Sent to the Admin</span>{" "}
                    <span className="text-ink-muted">{view.sentBy ?? "RM / Operations"}, {formatDateTime(view.sentAt)}</span></p>
                )}
                <ol className="mt-3 space-y-3 text-sm">
                  {/* The agreement alone (13 Dec 2026, the user: "admin will only sig agrement thats it"). */}
                  <SignatureStep done={Boolean(view.adminSignedAt)} label="Investment Advisory Agreement"
                    said={view.adminSignedAt ? `Signed by ${view.adminSignedBy ?? "the Admin"}, ${formatDateTime(view.adminSignedAt)}` : "To sign"} />
                </ol>
              </>
            ) : (
              <div className="mt-2 space-y-3 text-sm">
                <Rejected view={view} />
                <p><span className="font-semibold">Being filled</span> <span className="text-ink-muted">RM / Operations</span></p>
              </div>
            )}
          </section>
        )}
        {/* Every holder's agreement, where each stands (14 Dec 2026, the mockup's Signatures card). */}
        {joint && (
          <section className="rounded-2xl border border-line bg-white px-5 py-4">
            <h3 className="text-base font-bold">Signatures</h3>
            {!view.maySend && view.rejectedAt && <div className="mt-2"><Rejected view={view} /></div>}
            <ol className="mt-3 space-y-3 text-sm">
              {holders.map((one) => (
                <SignatureStep key={one.holderId} done={one.state === "SIGNED"} label={one.name}
                  said={view.preview ? waitsOn
                    : one.state === "SIGNED" ? `Signed by ${one.adminSignedBy ?? "the Admin"}, ${formatDateTime(one.adminSignedAt ?? "")}`
                    : one.state === "SENT" ? `With the Admin, sent ${formatDateTime(one.sentAt ?? "")}`
                    : HOLDER_STATE[one.state]} />
              ))}
            </ol>
            {!view.preview && <p className="mt-3 text-xs font-semibold text-ink-muted">{signedCount} of {holders.length} signed</p>}
          </section>
        )}
        {view.mayAdminSign && (
          <AdminSign prospectId={prospectId} holderKey={picked} holder={{ id: view.holderId ?? null, name: holderName }} joint={joint} />
        )}
        {view.mayReject && (
          <RejectAgreement prospectId={prospectId} name={prospect.data?.prospect.fullName ?? "The prospect"} holderKey={picked}
            holder={{ id: view.holderId ?? null, name: holderName }} joint={joint} />
        )}
        {client && (
          <p className="rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-800">
            {/* Only the Admin signs for now (24 Nov 2026): "both" is said only once the client has signed too. */}
            {joint ? "Every holder's agreement is signed by the Admin" : view.clientSignedAt ? "Signed by both" : "Signed by the Admin"}: they are a client now.{" "}
            <Link to="/clients" className="font-semibold underline">Open All clients</Link>
          </p>
        )}
      </aside>
    </div>
    </>
  );
}

/** A button for each holder after the title (14 Dec 2026, as on the Forms tab), saying where their agreement stands. */
function HolderButtons({ holders, open, onPick }: { holders: HolderAgreement[]; open: string | null; onPick: (id: string) => void }) {
  return (
    <div role="tablist" aria-label="Account holders" className="flex flex-wrap gap-2">
      {holders.map((one) => {
        const chosen = one.holderId === open;
        return (
          <button key={one.holderId} type="button" role="tab" aria-selected={chosen} onClick={() => onPick(one.holderId)}
            className={cn("rounded-full border px-3.5 py-1.5 text-sm font-semibold",
              chosen ? "border-primary-600 bg-primary-600 text-white" : "border-line bg-white text-ink hover:bg-canvas")}>
            {one.name}
            <span className={cn("font-normal", chosen ? "text-white/85" : one.state === "SIGNED" ? "text-emerald-700"
              : one.state === "REJECTED" ? "text-red-700" : one.state === "SENT" ? "text-amber-700" : "text-ink-muted")}>
              {" · "}{HOLDER_STATE[one.state]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * The Admin's signature on a holder's agreement for the firm, drawn in the box. The prospect is a client once every
 * holder's is signed (14 Dec 2026), when the server writes what was sent into their onboarding forms (11 Dec 2026).
 */
function AdminSign({ prospectId, holderKey, holder, joint }: {
  prospectId: string;
  holderKey: string | null;
  holder: { id: string | null; name: string };
  joint: boolean;
}) {
  const queryClient = useQueryClient();
  const [drawn, setDrawn] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const whose = joint ? `${possessive(holder.name)} agreement` : "the agreement";
  async function sign() {
    setBusy(true);
    setProblem(undefined);
    try {
      const signed = await http<AgreementState>(`/api/backoffice/prospects/${prospectId}/agreement/admin-sign`
        + (holder.id ? `?holder=${holder.id}` : ""), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ signature: drawn }),
      });
      queryClient.setQueryData(holderAgreementKey(prospectId, holderKey), signed);
      void queryClient.invalidateQueries({ queryKey: getGetProspectAgreementQueryKey(prospectId) });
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
      <h3 className="flex items-center gap-2 text-base font-bold">
        <PenLine aria-hidden="true" className="size-4" />{joint ? `Sign ${whose} for the firm` : "Sign for the firm"}
      </h3>
      <SignaturePad onChange={setDrawn} />
      {problem && <Alert tone="danger">{problem}</Alert>}
      <Button className="w-full justify-center" disabled={busy || !drawn} onClick={() => void sign()}>
        {busy ? "Signing…" : joint ? `Sign ${whose}` : "Sign the agreement"}
      </Button>
    </section>
  );
}
