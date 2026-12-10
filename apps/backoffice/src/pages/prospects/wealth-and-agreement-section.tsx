import { getDownloadProspectWealthUrl, type AgreementView, type WealthView } from "@atomprive/api-client/backoffice";
import { Badge, cn, useProtectFile } from "@atomprive/ui";
import { CircleCheck, CircleDashed, CircleX, Clock, Download, FileSpreadsheet, FileText, Signature } from "lucide-react";
import { useState } from "react";
import { saveLockedFile, saveLockedPaper } from "../../lib/download";
import { formatDate } from "../../lib/labels";
import { useLockedPaper } from "../onboarding/locked-paper";
import { OnboardingPdf } from "../onboarding/onboarding-print";
import { filledAgreement } from "./agreement-download";
import { AgreementViewer, SelfCertificationViewer } from "./agreement-viewers";
import { api } from "./prospect-documents";
import { agreementRow, useSelfCertification, wealthOf, wealthRow, type ExtraRow } from "./wealth-and-agreement";

/**
 * The files of the wealth sheet and the agreement as the Wealth and Agreement tabs save them, locked and named after the
 * prospect; the agreement and the self-certification also seen in a box (8 Dec 2026). `overlays` holds the boxes and the
 * self-certification's pages while its PDF is made.
 */
function useAgreementFiles(prospectId: string, name: string, entity: boolean) {
  const protect = useProtectFile();
  const cert = useSelfCertification(prospectId);
  const paper = useLockedPaper();
  const [viewing, setViewing] = useState<"word" | "cert" | null>(null);
  const sheetName = `Wealth accumulation - ${name}.xlsx`;
  const wordName = `Investment Advisory Agreement - ${name}.docx`;
  const certName = `Self-Certification Form - ${name}.pdf`;
  const saveWord = () => protect({ name: wordName, of: { prospectId },
    save: async () => saveLockedPaper(await filledAgreement(prospectId, entity), wordName, { prospectId }) });
  const saveCert = () => paper.print(certName, { prospectId });
  const close = () => setViewing(null);
  return {
    cert,
    sheetName,
    wordName,
    certName,
    printing: paper.pending !== null,
    saveSheet: () => protect({ name: sheetName, of: { prospectId },
      save: () => saveLockedFile(api(getDownloadProspectWealthUrl(prospectId)), sheetName) }),
    saveWord,
    saveCert,
    view: setViewing,
    overlays: (
      <>
        {viewing === "word" && (
          <AgreementViewer prospectId={prospectId} entity={entity} fileName={wordName} onDownload={saveWord} onClose={close} />
        )}
        {viewing === "cert" && cert && (
          <SelfCertificationViewer application={cert.application} name={name} fileName={certName}
            busy={paper.pending !== null} onDownload={saveCert} onClose={close} />
        )}
        {paper.pending && cert && (
          <OnboardingPdf application={cert.application} fileName={paper.pending.fileName} of={paper.pending.of}
            selfCertificationOnly onDone={paper.pending.settle} />
        )}
      </>
    ),
  };
}

/**
 * The same on the client file's Documents list (8 Dec 2026), one line each in its columns: their own wealth sheet, the
 * account's agreement and its self-certification, with where each stands; a click on the name shows the agreement or the
 * self-certification here, and the arrow downloads it.
 */
export function WealthAndAgreementLines({ prospectId, name, entity, holder, wealth, agreement }: {
  prospectId: string;
  name: string;
  entity: boolean;
  holder: { customerId: string; primary: boolean };
  wealth: WealthView | null;
  agreement: AgreementView;
}) {
  const files = useAgreementFiles(prospectId, name, entity);
  const table = wealth ? wealthOf(wealth, holder) : undefined;
  const sheet = table && wealth ? wealthRow(table, wealth) : null;
  const signed = agreementRow(agreement);
  const toneOf = (row: ExtraRow) => (row.done ? "success" : row.label === "Rejected" ? "danger"
    : row.label === "With Compliance" ? "warning" : "neutral") as "success" | "danger" | "warning" | "neutral";
  // The self-certification goes with the agreement (8 Dec 2026): since 23 Nov a client is made when the Admin signs, and
  // nobody submits the onboarding forms, so their Submit says nothing about it.
  const withAgreement: ExtraRow | null = files.cert ? {
    label: signed.done ? "With the signed agreement" : signed.label, tone: "", done: signed.done, started: signed.done,
  } : null;
  const lines = [
    ...(sheet ? [{ key: "wealth", title: "Wealth accumulation sheet", row: sheet, icon: FileSpreadsheet,
      file: sheet.filled ? files.sheetName : null, when: sheet.done && sheet.at ? `Approved ${formatDate(sheet.at)}` : "",
      save: files.saveSheet, view: undefined as (() => void) | undefined }] : []),
    { key: "agreement", title: "Investment Advisory Agreement", row: signed, icon: Signature, file: files.wordName,
      when: signed.at ? `Signed ${formatDate(signed.at)}` : "", save: files.saveWord, view: () => files.view("word") },
    ...(withAgreement ? [{ key: "self-certification", title: "Self-Certification Form", row: withAgreement, icon: FileText,
      file: files.certName, when: signed.at ? `Signed ${formatDate(signed.at)}` : "", save: files.saveCert,
      view: () => files.view("cert") }] : []),
  ];
  return (
    <>
      {lines.map((line) => {
        const StateIcon = line.row.done ? CircleCheck : line.row.label === "Rejected" ? CircleX : line.row.started ? Clock : CircleDashed;
        return (
          <li key={line.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3.5">
            <StateIcon aria-hidden="true" className={cn("size-5 shrink-0", line.row.done ? "text-emerald-600"
              : line.row.label === "Rejected" ? "text-red-600" : line.row.started ? "text-amber-600" : "text-slate-400")} />
            <span className="w-64 text-base font-semibold">{line.title}</span>
            <span className="w-60 min-w-0">
              {line.file && line.view ? (
                <button type="button" onClick={line.view}
                  className="inline-flex max-w-full items-center gap-1.5 text-sm text-primary-700 hover:underline">
                  <line.icon aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{line.file}</span>
                </button>
              ) : line.file ? (
                // The wealth workbook is only downloaded: there is nothing to view in place.
                <span className="inline-flex max-w-full items-center gap-1.5 text-sm text-ink-soft">
                  <line.icon aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{line.file}</span>
                </span>
              ) : <span className="text-sm text-ink-muted">No file</span>}
            </span>
            <span className="w-44 text-sm text-ink-muted">{line.when}</span>
            <Badge tone={toneOf(line.row)}>{line.row.label}</Badge>
            <span className="ml-auto flex items-center gap-2">
              {line.file && (
                <button type="button" aria-label={`Download ${line.file}`} title="Download" onClick={line.save}
                  disabled={line.key === "self-certification" && files.printing}
                  className="rounded p-1.5 text-ink-muted hover:bg-canvas hover:text-ink disabled:opacity-50">
                  <Download aria-hidden="true" className="size-4" />
                </button>
              )}
            </span>
          </li>
        );
      })}
      {/* The boxes sit in the list as a line with no box of its own, so the list stays a list. */}
      <li className="contents">{files.overlays}</li>
    </>
  );
}
