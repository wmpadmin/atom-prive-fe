import { getDownloadProspectWealthUrl, type AgreementView, type WealthView } from "@atomprive/api-client/backoffice";
import { useProtectFile } from "@atomprive/ui";
import { FileSpreadsheet, FileText, Signature } from "lucide-react";
import { Fragment, useState } from "react";
import { lockedPaperName, saveLockedFile, saveLockedPaper } from "../../lib/download";
import { holderName, type FormApplication } from "../onboarding/application";
import { useLockedPaper } from "../onboarding/locked-paper";
import { riskProfileGiven } from "../onboarding/risk-profiling";
import { FirmSignedProvider, OnboardingPdf } from "../onboarding/onboarding-print";
import { filledAgreement } from "./agreement-download";
import type { AgreementState } from "./agreement-holders";
import { AgreementViewer, SelfCertificationViewer } from "./agreement-viewers";
import { api } from "./prospect-documents";
import { prospectFormFileUrl, stateLabel, useProspectForms, type FormKind, type HolderForm } from "./prospect-forms-api";
import { said, useReviewLines, useWorldCheckLines, type DocLineData } from "./prospect-papers-data";
import { DocLine, GroupHeading } from "./prospect-papers-lines";
import { firmSignatures, formsByKey, useSelfCertifications } from "./self-cert-forms";
import { agreementRow, holderAgreementRow, useSelfCertification, wealthOf, wealthRow, type ExtraRow } from "./wealth-and-agreement";
import { fileStands, filesOf, wealthFileUrl } from "./wealth-files-api";
import { approvedOf } from "./wealth-stands";

/**
 * The files of the wealth sheet and the agreement as the Wealth and Agreement tabs save them, locked and named after the
 * prospect; the agreement and the self-certification also seen in a box (8 Dec 2026). `overlays` holds the boxes and the
 * self-certification's pages while its PDF is made. Each holder's self-certification is shown and saved with the Admin's
 * own signature on it for the firm (10 Dec 2026), as the Self-Certification Form tab has it. Each holder's agreement
 * its own file since 14 Dec 2026, named after them.
 */
function useAgreementFiles(prospectId: string, name: string, entity: boolean) {
  const protect = useProtectFile();
  const cert = useSelfCertification(prospectId);
  const forms = useSelfCertifications(prospectId).data?.forms ?? [];
  const firm = cert ? firmSignatures(formsByKey(cert.application, forms)) : {};
  const paper = useLockedPaper();
  const [viewing, setViewing] = useState<"cert" | { holderId: string | null; fileName: string } | null>(null);
  const sheetName = `Wealth accumulation - ${name}.xlsx`;
  const wordName = `Investment Advisory Agreement - ${name}.docx`;
  const certName = `Self-Certification Form - ${name}.pdf`;
  // A holder's agreement (14 Dec 2026); the main holder's when none is named.
  const saveWord = (holderId: string | null, fileName: string) => protect({ name: fileName, of: { prospectId },
    save: async () => saveLockedPaper(await filledAgreement(prospectId, entity, holderId), fileName, { prospectId }) });
  const saveCert = () => paper.print(certName, { prospectId });
  const close = () => setViewing(null);
  return {
    cert,
    forms,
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
      <FirmSignedProvider value={firm}>
        {viewing && viewing !== "cert" && (
          <AgreementViewer prospectId={prospectId} entity={entity} holderId={viewing.holderId} fileName={viewing.fileName}
            onDownload={() => saveWord(viewing.holderId, viewing.fileName)} onClose={close} />
        )}
        {viewing === "cert" && cert && (
          <SelfCertificationViewer application={cert.application} name={name} fileName={certName}
            busy={paper.pending !== null} onDownload={saveCert} onClose={close} />
        )}
        {paper.pending && cert && (
          <OnboardingPdf application={cert.application} fileName={paper.pending.fileName} of={paper.pending.of}
            selfCertificationOnly onDone={paper.pending.settle} />
        )}
      </FirmSignedProvider>
    ),
  };
}

/**
 * The same on the client file's Documents list (8 Dec 2026), one line each in its columns: their own wealth sheet, the
 * account's agreement and its self-certification, with where each stands; a click on the name shows the agreement or the
 * self-certification here, and the arrow downloads it. Since 12 Dec 2026 (the user: "doc should get all doc and forms and
 * aggre also", mockup approved) in groups under headings, with the World-Check's files and links, their Risk Profiling
 * Questionnaire, Compliance's files on their forms and on the review, as the prospect had them.
 */
export function WealthAndAgreementLines({ prospectId, name, entity, holder, holderIndex, wealth, agreement }: {
  prospectId: string;
  name: string;
  entity: boolean;
  holder: { customerId: string; primary: boolean };
  /** Where they stand among the account's holders, for their own questionnaire; the forms' own count wins. */
  holderIndex: number;
  wealth: WealthView | null;
  agreement: AgreementView;
}) {
  const files = useAgreementFiles(prospectId, name, entity);
  const protect = useProtectFile();
  const worldCheck = useWorldCheckLines(prospectId);
  const review = useReviewLines(prospectId, holder.customerId);
  const formsView = useProspectForms(prospectId).data;
  const riskPaper = useLockedPaper();
  const table = wealth ? wealthOf(wealth, holder) : undefined;
  const sheet = table && wealth ? wealthRow(table, wealth) : null;
  const signed = agreementRow(agreement);
  // The self-certification goes with the agreement (8 Dec 2026): since 23 Nov a client is made when the Admin signs, and
  // nobody submits the onboarding forms, so their Submit says nothing about it. Since 10 Dec 2026 the Admin signs each
  // holder's form on its own, so this holder's line says when theirs was signed; a client made before then keeps the
  // agreement's line, their forms never having been signed apart.
  const mine = files.forms.find((form) => form.customerId === holder.customerId);
  const before = !mine?.signedAt && agreement.stage === "ONBOARDED";
  const withAgreement: ExtraRow | null = !files.cert ? null
    : mine?.signedAt ? { label: "Signed by the Admin", tone: "", done: true, started: true }
    : before ? { label: "With the signed agreement", tone: "", done: true, started: true }
    : { label: "Not signed yet", tone: "", done: false, started: false };
  // The supporting documents on their wealth table (12 Dec 2026), under the sheet, with who added each.
  const supporting: DocLineData[] = table && wealth ? filesOf(table).map((one) => {
    const stands = fileStands(table, one, approvedOf(wealth));
    return { key: `wealth-file-${one.id}`, title: one.description ? `Supporting · ${one.description}` : "Supporting document",
      row: { label: stands.label, tone: stands.tone, done: stands.label === "Approved", started: true },
      icon: FileText, file: one.fileName, when: said(one.uploadedAt, one.uploadedBy),
      save: () => protect({ name: lockedPaperName(one.fileName), of: { prospectId },
        save: () => saveLockedFile(wealthFileUrl(prospectId, one.id), lockedPaperName(one.fileName)) }) };
  }) : [];
  // Their forms as Compliance decided them on the prospect's Forms tab (11 Dec 2026); a client made before that tab has
  // none sent, and their questionnaire went with the signed agreement, as their self-certification did.
  const theirForms = formsView?.holders.find((one) => one.customerId === holder.customerId);
  const formOf = (kind: FormKind) => theirForms?.forms.find((one) => one.form === kind);
  const formRow = (form: HolderForm | undefined): ExtraRow & { when: string } => {
    if (form && form.state !== "NOT_SENT") {
      const label = stateLabel(form);
      return { label, tone: "", done: form.state === "APPROVED", started: true,
        when: form.decidedAt ? said(form.decidedAt, form.decidedBy) : said(form.sentAt, form.sentBy) };
    }
    return before ? { label: "With the signed agreement", tone: "", done: true, started: true, when: said(signed.at, signed.by) }
      : { label: "Not sent", tone: "", done: false, started: false, when: "" };
  };
  const index = theirForms?.index ?? holderIndex;
  const questionnaire = files.cert?.application.riskProfiles[entity ? 0 : index];
  const riskName = `Risk Profiling Questionnaire - ${entity ? name : holderTitle(files.cert?.application, index) ?? name}.pdf`;
  const risk = formRow(formOf("RISK_PROFILE"));
  const formFiles: DocLineData[] = (["RISK_PROFILE", "SELF_CERT"] as const).flatMap((kind) => {
    const form = formOf(kind);
    const row = formRow(form);
    return (form?.files ?? []).map((one): DocLineData => ({
      key: `form-file-${one.id}`, title: `${kind === "RISK_PROFILE" ? "Risk Profiling Questionnaire" : "Self-Certification Form"} · Compliance's file`,
      row, icon: FileText, file: one.fileName, when: said(one.uploadedAt, one.uploadedBy),
      save: () => protect({ name: lockedPaperName(one.fileName), of: { prospectId },
        save: () => saveLockedFile(prospectFormFileUrl(prospectId, one.id), lockedPaperName(one.fileName)) }),
    }));
  });
  // One line for each holder's agreement (14 Dec 2026, each account holder their own); an account of one keeps one line.
  const agreements = (agreement as AgreementState).holders ?? [];
  const agreementLines: DocLineData[] = agreements.length > 1 ? agreements.map((one) => {
    const row = holderAgreementRow(one);
    const file = `Investment Advisory Agreement - ${one.name}.docx`;
    return { key: `agreement-${one.holderId}`, title: `Investment Advisory Agreement · ${one.name}`, row, icon: Signature,
      file, when: said(row.at, row.by), save: () => files.saveWord(one.holderId, file),
      view: () => files.view({ holderId: one.holderId, fileName: file }) };
  }) : [{ key: "agreement", title: "Investment Advisory Agreement", row: signed, icon: Signature, file: files.wordName,
    when: said(signed.at, signed.by), save: () => files.saveWord(null, files.wordName),
    view: () => files.view({ holderId: null, fileName: files.wordName }) }];
  const groups: { title: string; lines: DocLineData[] }[] = [
    { title: "World-Check", lines: worldCheck },
    { title: "Wealth", lines: [
      ...(sheet ? [{ key: "wealth", title: "Wealth accumulation sheet", row: sheet, icon: FileSpreadsheet,
        file: sheet.filled ? files.sheetName : null, when: sheet.done ? said(sheet.at, sheet.by) : "", save: files.saveSheet }] : []),
      ...supporting,
    ] },
    { title: "Forms", lines: [
      ...(questionnaire && riskProfileGiven(questionnaire) ? [{ key: "risk-profile", title: "Risk Profiling Questionnaire", row: risk,
        icon: FileText, file: riskName, when: risk.when, busy: riskPaper.pending !== null,
        save: () => riskPaper.print(riskName, { prospectId }) }] : []),
      ...(withAgreement ? [{ key: "self-certification", title: "Self-Certification Form", row: withAgreement, icon: FileText,
        file: files.certName, when: mine?.signedAt ? said(mine.signedAt, mine.signedBy) : before ? said(signed.at, signed.by) : "",
        save: files.saveCert, busy: files.printing, view: () => files.view("cert") }] : []),
      ...formFiles,
    ] },
    { title: "Compliance review", lines: review },
    { title: "Agreement", lines: agreementLines },
  ];
  return (
    <>
      {groups.filter((group) => group.lines.length > 0).map((group) => (
        <Fragment key={group.title}>
          <GroupHeading title={group.title} />
          {group.lines.map((line) => <DocLine key={line.key} line={line} />)}
        </Fragment>
      ))}
      {/* The boxes sit in the list as a line with no box of its own, so the list stays a list. */}
      <li className="contents">
        {files.overlays}
        {riskPaper.pending && files.cert && (
          <OnboardingPdf application={files.cert.application} fileName={riskPaper.pending.fileName} of={riskPaper.pending.of}
            riskProfileOnly={entity ? 0 : index} onDone={riskPaper.pending.settle} />
        )}
      </li>
    </>
  );
}

/** The holder's name as their onboarding details give it, for their questionnaire's file name. */
function holderTitle(application: FormApplication | undefined, index: number) {
  const holder = application?.holders[index];
  return holder ? holderName(holder, index) : null;
}
