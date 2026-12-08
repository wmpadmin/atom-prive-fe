import {
  getDownloadProspectWealthUrl,
  getGetProspectDocumentsQueryKey,
  getGetProspectQueryKey,
  getGetProspectWealthQueryKey,
  type AgreementView,
  type WealthView,
} from "@atomprive/api-client/backoffice";
import { useQueryClient } from "@tanstack/react-query";
import { Badge, Button, cn, useProtectFile } from "@atomprive/ui";
import { ChevronDown, CircleCheck, CircleDashed, CircleX, Clock, Download, Eye, FileSpreadsheet, FileText, Signature } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { saveLockedFile, saveLockedPaper } from "../../lib/download";
import { formatDate } from "../../lib/labels";
import { ReportMenu } from "../layout/report";
import { useLockedPaper } from "../onboarding/locked-paper";
import { OnboardingPdf } from "../onboarding/onboarding-print";
import { filledAgreement } from "./agreement-download";
import { AgreementViewer, SelfCertificationViewer } from "./agreement-viewers";
import { SectionStatus } from "./entity-checklist";
import { api } from "./prospect-documents";
import { UploadButton } from "./prospect-wealth";
import { agreementRow, extraSection, useSelfCertification, wealthOf, wealthRow, type ExtraRow } from "./wealth-and-agreement";

/**
 * The wealth accumulation sheet and the agreement as the last section of a prospect's Documents (8 Dec 2026): the chosen
 * holder's own sheet, and the one agreement of the whole account, each with where it stands, its download and its tab.
 * The agreement's row holds its two files, the agreement and the self-certification, each seen in a box or downloaded,
 * at any time (8 Dec 2026, the user: "i should be able to see and downlaod the agrement both self one and the other one").
 */
export function WealthAndAgreementSection({ prospectId, name, entity, holder, wealth, agreement, agreementTab, mayFill }: {
  prospectId: string;
  /** The prospect's name, as the Wealth and Agreement tabs name their files. */
  name: string;
  entity: boolean;
  holder: { customerId: string; name: string; primary: boolean };
  /** Null when the reader's role may not open the wealth sheet (8 Dec 2026, the permission matrix): no row for it. */
  wealth: WealthView | null;
  agreement: AgreementView;
  /** Whether the reader has the Agreement tab: Compliance do not. */
  agreementTab: boolean;
  /** Whether the reader may fill the wealth sheet in now: Upload filled template is on its row (8 Dec 2026). */
  mayFill: boolean;
}) {
  const files = useAgreementFiles(prospectId, name, entity);
  const queryClient = useQueryClient();
  const uploaded = (next: WealthView) => {
    queryClient.setQueryData(getGetProspectWealthQueryKey(prospectId), next);
    void queryClient.invalidateQueries({ queryKey: getGetProspectQueryKey(prospectId) });
    void queryClient.invalidateQueries({ queryKey: getGetProspectDocumentsQueryKey(prospectId) });
  };
  const upload = mayFill && wealth?.mayFill && wealth.editable ? <UploadButton prospectId={prospectId} onSaved={uploaded} /> : null;
  const [shown, setShown] = useState(false);
  const [openRow, setOpenRow] = useState<"wealth" | "agreement" | null>(null);
  const table = wealth ? wealthOf(wealth, holder) : undefined;
  const sheet = table && wealth ? wealthRow(table, wealth) : null;
  const signed = agreementRow(agreement);
  const rows: ExtraRow[] = sheet ? [sheet, signed] : [signed];
  const status = extraSection(rows);
  const toggle = (row: "wealth" | "agreement") => setOpenRow((was) => (was === row ? null : row));
  return (
    <section className="rounded-xl border border-line bg-white">
      <button type="button" aria-expanded={shown} aria-controls="kyc-wealth-agreement" onClick={() => setShown(!shown)}
        className="flex w-full flex-wrap items-center gap-3 rounded-xl px-4 py-3.5 text-left hover:bg-canvas">
        <FileText aria-hidden="true" className="size-5 shrink-0 text-primary-600" />
        <span className="text-base font-semibold">Wealth sheet and agreement</span>
        <span className="rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700">{rows.length} items</span>
        <span className="ml-auto flex items-center gap-3">
          <SectionStatus status={status} done={0} owed={0} />
          <ChevronDown aria-hidden="true" className={cn("size-5 shrink-0 text-ink-muted transition-transform", shown && "rotate-180")} />
        </span>
      </button>
      {shown && (
        <ul id="kyc-wealth-agreement" className="divide-y divide-line border-t border-line px-4">
          {sheet && (
            <Line index={1} title="Wealth accumulation sheet" whose={`${holder.name}'s`} row={sheet}
              opened={openRow === "wealth"} onToggle={() => toggle("wealth")}
              file={sheet.filled ? (
                <FileLine icon={FileSpreadsheet} fileName={files.sheetName} chip={{ tone: sheet.tone, label: sheet.done ? "Approved" : sheet.label }}
                  said={[sheet.at && formatDate(sheet.at), sheet.reason && `“${sheet.reason}”`].filter(Boolean).join(" · ")}
                  actions={<>{upload}<ReportMenu size="sm" excelOnly busy={null} problem={null} onPick={files.saveSheet} /></>} />
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <p className="text-sm text-ink-muted">Not filled in yet.</p>
                  {upload}
                </div>
              )}
              tab={{ to: `/prospective-clients/${prospectId}?tab=wealth`, label: "Open the Wealth tab" }} />
          )}
          <Line index={sheet ? 2 : 1} title="Investment Advisory Agreement" whose="whole account"
            row={{ ...signed, label: signed.at ? `${signed.label} · ${formatDate(signed.at)}` : signed.label }}
            opened={openRow === "agreement"} onToggle={() => toggle("agreement")}
            file={(
              <>
                <FileLine icon={Signature} fileName={files.wordName}
                  chip={{ tone: signed.tone, label: signed.done ? "Signed" : signed.label }} said={signed.by ? `Signed by ${signed.by}` : ""}
                  actions={<>
                    <Button size="sm" variant="secondary" onClick={() => files.view("word")}><Eye aria-hidden="true" />View</Button>
                    <Button size="sm" variant="secondary" onClick={files.saveWord}><Download aria-hidden="true" />Download Word</Button>
                  </>} />
                {files.cert && (
                  <FileLine icon={FileText} fileName={files.certName} said=""
                    chip={{ tone: signed.tone, label: signed.done ? "With the signed agreement" : signed.label }}
                    actions={<>
                      <Button size="sm" variant="secondary" onClick={() => files.view("cert")}><Eye aria-hidden="true" />View</Button>
                      <Button size="sm" variant="secondary" disabled={files.printing} onClick={files.saveCert}>
                        <Download aria-hidden="true" />{files.printing ? "Preparing…" : "Download PDF"}
                      </Button>
                    </>} />
                )}
              </>
            )}
            tab={agreementTab ? { to: `/prospective-clients/${prospectId}?tab=agreement`, label: "Open the Agreement tab" } : undefined} />
        </ul>
      )}
      {files.overlays}
    </section>
  );
}

/** One of the two rows, as a checklist line: opened in place to show its files and the way to its tab. */
function Line({ index, title, whose, row, opened, onToggle, file, tab }: {
  index: number;
  title: string;
  whose: string;
  row: ExtraRow;
  opened: boolean;
  onToggle: () => void;
  file: ReactNode;
  tab?: { to: string; label: string };
}) {
  const StateIcon = row.done ? CircleCheck : row.started ? Clock : CircleDashed;
  return (
    <li className={cn(opened && "-mx-4 my-2 rounded-xl border border-primary-100 bg-primary-50/30 px-4")}>
      {/* Where it stands goes under the name when the line is too narrow for both. */}
      <button type="button" aria-expanded={opened} onClick={onToggle} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 py-3.5 text-left">
        <StateIcon aria-hidden="true" className={cn("size-5 shrink-0", row.done ? "text-emerald-600" : row.started ? "text-amber-600" : "text-slate-400")} />
        <span className="w-7 shrink-0 text-sm text-ink-muted tabular-nums">{index}</span>
        <span className="min-w-40 flex-1 text-base font-semibold">{title}</span>
        <span className="ml-auto flex shrink-0 items-center gap-3">
          <span className="text-sm text-ink-muted">{whose}</span>
          <span className={cn("rounded-full px-2 py-0.5 text-2xs font-semibold", row.tone)}>{row.label}</span>
          <ChevronDown aria-hidden="true" className={cn("size-5 shrink-0 text-ink-muted transition-transform", opened && "rotate-180")} />
        </span>
      </button>
      {opened && (
        <div className="space-y-2 pb-4 pl-[3.75rem]">
          {file}
          {tab && (
            <p className="text-right">
              <Link to={tab.to} className="text-sm font-semibold text-primary-700 hover:underline">{tab.label} →</Link>
            </p>
          )}
        </div>
      )}
    </li>
  );
}

/** A file of a row: its name, where it stands, when and by whom or why, and what can be done with it. */
function FileLine({ icon: Icon, fileName, chip, said, actions }: {
  icon: typeof FileText;
  fileName: string;
  chip?: { tone: string; label: string };
  said: string;
  actions: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white px-3 py-2.5 text-sm">
      {/* Not a link: View and the downloads are the buttons beside it. */}
      <span className="inline-flex min-w-0 items-center gap-1.5 text-ink-soft">
        <Icon aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{fileName}</span>
      </span>
      {chip && <span className={cn("rounded-full px-2 py-0.5 text-2xs font-semibold", chip.tone)}>{chip.label}</span>}
      {said && <span className="text-xs text-ink-muted">{said}</span>}
      <span className="ml-auto flex items-center gap-2">{actions}</span>
    </div>
  );
}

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
