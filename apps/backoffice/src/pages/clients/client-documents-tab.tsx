import type { ApiError } from "@atomprive/api-client";
import {
  getGetClientKycFileQueryKey,
  getReadKycDocumentUrl,
  useGetClientKycFile,
  type ClientKycFile,
  type HolderPapers,
  type KycRequirement,
  type PaperLine,
} from "@atomprive/api-client/backoffice";
import { Alert, Badge, Button, cn, useProtectFile } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { CircleCheck, CircleDashed, CircleX, Clock, Download, FileText, Plus, TriangleAlert, Upload } from "lucide-react";
import { useState } from "react";
import { useStaffUser } from "../../auth/session";
import { FileViewer } from "../../components/file-viewer";
import { useBelowHeading } from "../../lib/below-heading";
import { documentsZipName, lockedPaperName, saveLockedFile, saveLockedUpload } from "../../lib/download";
import { formatDate, formatRelative } from "../../lib/labels";
import { hasAnyAuthority } from "../../lib/permissions";
import { reviewStateLabels, reviewStateTones } from "../kyc/kyc-labels";
import { AddDocumentDialog, api } from "../prospects/prospect-documents";
import { useWealthAndAgreement } from "../prospects/wealth-and-agreement";
import { WealthAndAgreementLines } from "../prospects/wealth-and-agreement-section";
import { GroupHeading } from "../prospects/prospect-papers-lines";

const STANDS: Record<KycRequirement["stands"], { label: string; tone: "info" | "warning" | "success" | "danger" | "neutral" }> = {
  NOT_SENT: { label: "Still needed", tone: "neutral" },
  AWAITING_REVIEW: { label: "With Compliance", tone: "warning" },
  RE_UPLOAD_REQUESTED: { label: "Re-upload asked for", tone: "warning" },
  REJECTED: { label: "Rejected", tone: "danger" },
  APPROVED: { label: "Approved", tone: "success" },
  EXPIRED: { label: "Expired", tone: "danger" },
};

/**
 * A client's Documents tab (24 Nov 2026): every KYC paper on their file, one line each, with the file, its expiry and
 * where it stands. When a paper runs out the relationship manager, or Operations, uploads the current copy here; it
 * goes to Compliance, who approve or reject it from the KYC review queue's All clients tab.
 */
export function ClientDocumentsTab({ clientId }: { clientId: string }) {
  const protect = useProtectFile();
  const user = useStaffUser();
  const queryClient = useQueryClient();
  const file = useGetClientKycFile<ClientKycFile, ApiError>(clientId);
  const mayUpload = hasAnyAuthority(user, "UPLOAD_CLIENT_DOCUMENTS:CHANGE", "UPLOAD_CLIENT_DOCUMENTS:OWN_CLIENTS",
    "UPLOAD_CLIENT_DOCUMENTS:ASSIGNED");
  const [uploading, setUploading] = useState<{ only?: PaperLine } | null>(null);
  const [viewing, setViewing] = useState<{ url: string; fileName: string } | null>(null);
  // The wealth sheet and the agreement with their papers (8 Dec 2026), from the prospect they came from; read by shape
  // until the API client is next generated, and left out where there is none or the reader may not open them.
  const cameFrom = (file.data as { onboardedFrom?: string | null } | undefined)?.onboardedFrom ?? null;
  const extra = useWealthAndAgreement(cameFrom);
  // The headings stay under the client's own heading and tabs as the list scrolls (11 Dec 2026, "table heading scroll na ho").
  const belowHeading = useBelowHeading();

  if (file.isError) return <Alert tone="danger">{file.error.message}</Alert>;
  if (!file.data) return <p className="text-sm text-ink-muted">Loading the documents…</p>;
  const data = file.data;
  const listed = new Set(data.checklist.map((one) => one.documentId).filter(Boolean));
  // Papers on file that are not the current copy of a checklist line: a new copy waiting on Compliance, an extra paper.
  const others = data.documents.filter((one) => !listed.has(one.id));
  const expired = data.checklist.filter((one) => one.stands === "EXPIRED");
  // The holder the account is in the name of, or one holding alone: their wealth sheet is the main holder's.
  const sharing = (data as { holders?: { customerId: string; name: string; primary: boolean }[] }).holders ?? [];
  const primaryHolder = sharing.length === 0 || sharing.some((one) => one.customerId === data.customerId && one.primary);
  // The files are the account's, named after the holder it is in the name of, as on the prospect's tabs.
  const accountName = sharing.find((one) => one.primary)?.name ?? data.clientName;

  // The upload box takes the prospect's shape of a person and their papers; a client's checklist is put in it.
  const asLine = (one: KycRequirement): PaperLine => ({
    kind: one.kind ?? null, title: one.kindTitle, required: !one.exceptional, files: [], instructions: null, dueOn: null,
    requested: false, expiryRequired: false, multipleFiles: false, paperId: one.paperId, section: null, serial: null, uploads: true,
    serialLabel: null, afterOnboarding: false, offList: false, ownSection: null, addedBy: null, remark: null,
  } as PaperLine);
  const holder: HolderPapers = {
    customerId: data.customerId, name: data.clientName, primary: true, entity: data.clientType === "ENTITY",
    papers: data.checklist.map(asLine), missing: 0, ownList: null,
  } as HolderPapers;
  const done = () => {
    setUploading(null);
    void queryClient.invalidateQueries({ queryKey: getGetClientKycFileQueryKey(clientId) });
  };
  const view = (id: string, fileName: string) => setViewing({ url: api(getReadKycDocumentUrl(id)), fileName });

  return (
    <section className="space-y-4 rounded-2xl border border-line bg-white px-6 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">KYC documents</h2>
          <p className="mt-0.5 text-sm text-ink-muted">The papers on file. A new copy goes to Compliance to approve.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Every paper on the file as one locked zip (9 Dec 2026): the latest copy of each. */}
          <Button variant="secondary" disabled={!data.documents.some((one) => one.reviewState !== "REJECTED")}
            onClick={() => {
              const name = documentsZipName(data.clientName);
              protect({ name, of: { customerId: clientId },
                save: () => saveLockedFile(`/api/backoffice/kyc/clients/${clientId}/documents/zip`, name) });
            }}>
            <Download aria-hidden="true" />Download all (.zip)
          </Button>
          {mayUpload && (
            <Button variant="secondary" onClick={() => setUploading({})}><Plus aria-hidden="true" />Add a document</Button>
          )}
        </div>
      </div>

      {expired.map((one) => (
        <p key={one.paperId} className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          <TriangleAlert aria-hidden="true" className="size-4 shrink-0" />
          {one.kindTitle} expired{one.expiresOn ? ` on ${formatDate(one.expiresOn)}` : ""}. Upload the current one.
        </p>
      ))}

      {/* Every row one line high (11 Dec 2026, the user: "sari rows ek hi width ki rkho, jisme jyada data hai usko thora kam
          dikhao"): a long paper name is cut short, the whole name shows on hover. */}
      <ul className="divide-y divide-line">
        {/* Column headings (11 Dec 2026, the user: "why there is no table heading in doc?"). */}
        {(data.checklist.length > 0 || others.length > 0) && (
          <li aria-hidden="true" style={{ top: belowHeading }}
            className="sticky z-10 flex items-center gap-x-4 bg-white pt-2 pb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
            <span className="w-5 shrink-0" />
            <span className="w-64">Document</span>
            <span className="w-60">File</span>
            <span className="w-44">Expiry</span>
            <span className="w-40">Status</span>
            <span className="flex-1">Uploaded</span>
          </li>
        )}
        {/* The papers under their own heading when the prospect's groups follow (12 Dec 2026, mockup approved). */}
        {extra && cameFrom && (data.checklist.length > 0 || others.length > 0) && <GroupHeading title="Documents" />}
        {data.checklist.map((one) => {
          const stands = STANDS[one.stands];
          const Icon = one.stands === "APPROVED" ? CircleCheck : one.stands === "NOT_SENT" ? CircleDashed
            : one.stands === "EXPIRED" || one.stands === "REJECTED" ? CircleX : Clock;
          const waiting = others.some((other) => other.kindTitle === one.kindTitle && other.reviewState === "AWAITING_REVIEW");
          const onFile = one.documentId ? data.documents.find((held) => held.id === one.documentId) : undefined;
          return (
            <li key={one.paperId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
              <Icon aria-hidden="true" className={cn("size-5 shrink-0", one.stands === "APPROVED" ? "text-emerald-600"
                : one.stands === "NOT_SENT" ? "text-slate-400" : one.stands === "EXPIRED" || one.stands === "REJECTED" ? "text-red-600" : "text-amber-600")} />
              <span className="w-64 truncate text-base font-semibold" title={one.kindTitle}>{one.kindTitle}</span>
              <span className="w-60 min-w-0">
                {one.documentId && one.fileName ? (
                  <button type="button" onClick={() => view(one.documentId as string, one.fileName as string)}
                    className="inline-flex max-w-full items-center gap-1.5 text-sm text-primary-700 hover:underline">
                    <FileText aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{one.fileName}</span>
                  </button>
                ) : <span className="text-sm text-ink-muted">No file</span>}
              </span>
              <span className={cn("w-44 text-sm", one.stands === "EXPIRED" ? "font-semibold text-red-700" : "text-ink-muted")}>
                {one.expiresOn ? `${one.stands === "EXPIRED" ? "Expired" : "Expires"} ${formatDate(one.expiresOn)}` : one.documentId ? "No expiry" : ""}
              </span>
              <span className="w-40"><Badge tone={stands.tone}>{stands.label}</Badge></span>
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <span className="text-xs text-ink-muted">{onFile ? uploadedBy(onFile) : ""}</span>
                {/* Re-upload left of the download arrow, which stays at the right edge on every row (11 Dec 2026, the
                    user: "reupload ka option ... alignment nhi beth raha"). */}
                <span className="-my-1.5 ml-auto flex shrink-0 items-center gap-2">
                  {mayUpload && !waiting && one.stands !== "AWAITING_REVIEW" && (
                    <Button size="sm" variant={one.stands === "EXPIRED" || one.stands === "REJECTED" || one.stands === "RE_UPLOAD_REQUESTED" ? "primary" : "secondary"}
                      onClick={() => setUploading({ only: asLine(one) })}>
                      <Upload aria-hidden="true" />{one.documentId ? "Re-upload" : "Upload"}
                    </Button>
                  )}
                  {one.documentId && one.fileName ? (
                    <button type="button" aria-label={`Download ${one.fileName}`} title="Download"
                      onClick={() => protect({ name: lockedPaperName(one.fileName as string), of: { customerId: clientId }, save: () => saveLockedUpload(api(getReadKycDocumentUrl(one.documentId as string)), one.fileName as string) })}
                      className="rounded p-1.5 text-ink-muted hover:bg-canvas hover:text-ink">
                      <Download aria-hidden="true" className="size-4" />
                    </button>
                  ) : <span aria-hidden="true" className="size-7" />}
                </span>
              </span>
            </li>
          );
        })}
        {others.map((one) => (
          <li key={one.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
            {one.reviewState === "APPROVED" ? <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-emerald-600" />
              : one.reviewState === "REJECTED" ? <CircleX aria-hidden="true" className="size-5 shrink-0 text-red-600" />
              : <Clock aria-hidden="true" className="size-5 shrink-0 text-amber-600" />}
            <span className="w-64 truncate text-base font-semibold" title={one.kindTitle}>{one.kindTitle}</span>
            <span className="w-60 min-w-0">
              <button type="button" onClick={() => view(one.id, one.fileName)}
                className="inline-flex max-w-full items-center gap-1.5 text-sm text-primary-700 hover:underline">
                <FileText aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{one.fileName}</span>
              </button>
            </span>
            <span className="w-44 text-sm text-ink-muted">{one.expiresOn ? `Expires ${formatDate(one.expiresOn)}` : "No expiry"}</span>
            <span className="w-40">
              <Badge tone={reviewStateTones[one.reviewState]}>
                {one.reviewState === "AWAITING_REVIEW" ? "With Compliance" : reviewStateLabels[one.reviewState]}
              </Badge>
            </span>
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <span className="text-xs text-ink-muted">{uploadedBy(one)}</span>
              {/* Every paper downloads, not only the checklist's (11 Dec 2026, "hum koi bhi doc download kr skte hai"). */}
              <button type="button" aria-label={`Download ${one.fileName}`} title="Download"
                onClick={() => protect({ name: lockedPaperName(one.fileName), of: { customerId: clientId }, save: () => saveLockedUpload(api(getReadKycDocumentUrl(one.id)), one.fileName) })}
                className="-my-1.5 ml-auto rounded p-1.5 text-ink-muted hover:bg-canvas hover:text-ink">
                <Download aria-hidden="true" className="size-4" />
              </button>
            </span>
          </li>
        ))}
        {data.checklist.length === 0 && others.length === 0 && (
          <li className="py-8 text-center text-sm text-ink-muted">No KYC paper is on this client&apos;s file yet.</li>
        )}
        {extra && cameFrom && (
          <WealthAndAgreementLines prospectId={cameFrom} name={accountName} entity={data.clientType === "ENTITY"}
            holder={{ customerId: data.customerId, primary: primaryHolder }}
            holderIndex={Math.max(0, sharing.findIndex((one) => one.customerId === data.customerId))}
            wealth={extra.wealth} agreement={extra.agreement} />
        )}
      </ul>
      <p className="text-xs text-ink-muted">Click a file name to view it here. Compliance approve or reject new copies from KYC review queue › All clients.</p>

      {uploading && (
        <AddDocumentDialog holder={holder} only={uploading.only} onClose={() => setUploading(null)} onDone={done} />
      )}
      {viewing && <FileViewer url={viewing.url} fileName={viewing.fileName} of={{ customerId: clientId }} onClose={() => setViewing(null)} />}
    </section>
  );
}

/** The Uploaded column: when, and by whom where known ("Yesterday by WMP Admin"). */
function uploadedBy(held: { uploadedAt: string; uploadedByName?: string | null }): string {
  const when = formatRelative(held.uploadedAt);
  return held.uploadedByName ? `${when} by ${held.uploadedByName}` : when;
}
