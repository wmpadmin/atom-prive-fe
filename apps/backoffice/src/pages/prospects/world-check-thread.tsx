import { Badge, Button, Field, TextInput, cn, useProtectFile } from "@atomprive/ui";
import { Download, ExternalLink, Eye, FileText, Link2, Plus, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { FileViewer } from "../../components/file-viewer";
import { lockedPaperName, saveLockedUpload } from "../../lib/download";
import { formatDateTime } from "../../lib/labels";
import {
  sendStates, threadPath, type LinkDraft, type WorldCheckAttachment, type WorldCheckPastDecision, type WorldCheckSent,
} from "./world-check-data";

const ROLES: Record<string, string> = { ADVISOR: "RM", OPERATIONS: "Operations", ADMIN: "Admin", COMPLIANCE: "Compliance" };

/** One card of the World-Check tab and page; each as tall as its own content (12 Dec 2026, no longer stretched to match). */
export function WorldCheckCard({ title, aside, children, footer }: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
      <div className="flex min-h-15 items-center justify-between gap-3 border-b border-line px-6 py-3">
        <h2 className="text-base font-bold">{title}</h2>
        {aside}
      </div>
      <div className="flex flex-1 flex-col px-6 py-5">{children}</div>
      {footer && <footer className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</footer>}
    </section>
  );
}

const reportPath = (prospectId: string, one: WorldCheckPastDecision) => one.earlierId
  ? `${threadPath(prospectId)}/earlier/${one.earlierId}/report`
  : `${threadPath(prospectId)}/report`;

/** Approved or Rejected, on every screen (11 Dec 2026, the user renamed Go-ahead and Stop on Compliance's). */
export function DecisionBadge({ decision }: { decision: WorldCheckPastDecision["decision"] }) {
  return decision === "GO_AHEAD" ? <Badge tone="success">Approved</Badge> : <Badge tone="danger">Rejected</Badge>;
}

function Row({ label, narrow, children }: { label: string; narrow: boolean; children: ReactNode }) {
  return (
    <div className={cn("grid py-3 first:pt-0 last:pb-0", narrow ? "grid-cols-[6.5rem_1fr] gap-3" : "grid-cols-[9rem_1fr] gap-4")}>
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words text-ink">{children}</dd>
    </div>
  );
}

/**
 * Rows of a card read as a table, a line between each (11 Dec 2026, the user: the card "looks very odd"); `narrow` for a
 * card in a side column (12 Dec 2026).
 */
export function DetailRows({ rows, narrow = false }: { rows: [string, ReactNode][]; narrow?: boolean }) {
  return (
    <dl className="divide-y divide-line text-sm">
      {rows.map(([label, value]) => <Row key={label} label={label} narrow={narrow}>{value}</Row>)}
    </dl>
  );
}

/** Compliance's files, each downloading locked, and their web links, each opening in a new tab. */
export function AttachedList({ prospectId, first, attachments, compact = false }: {
  prospectId: string;
  first?: { fileName: string; path: string } | null;
  attachments: WorldCheckAttachment[];
  compact?: boolean;
}) {
  const files = [
    ...(first ? [first] : []),
    ...attachments.flatMap((one) => one.fileName
      ? [{ fileName: one.fileName, path: `${threadPath(prospectId)}/attachments/${one.id}` }] : []),
  ];
  const links = attachments.filter((one) => one.url);
  return (
    <>
      {files.length > 0 && (
        <div className={compact ? "mt-3" : "mt-5"}>
          {!compact && <p className="mb-2 text-2xs font-semibold tracking-wider text-ink-muted uppercase">Files</p>}
          <ul className="space-y-2">
            {files.map((one) => (
              <li key={one.path} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm">
                <FileText aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                <span className="min-w-0 flex-1 truncate text-ink" title={one.fileName}>{one.fileName}</span>
                <FileButtons prospectId={prospectId} fileName={one.fileName} path={one.path} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {links.length > 0 && (
        <div className={compact ? "mt-2" : "mt-5"}>
          {!compact && <p className="mb-2 text-2xs font-semibold tracking-wider text-ink-muted uppercase">Links</p>}
          <ul className="space-y-2">
            {links.map((one) => (
              <li key={one.id}>
                <a href={one.url ?? undefined} target="_blank" rel="noopener noreferrer nofollow"
                  className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm hover:bg-canvas">
                  <Link2 aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-primary-700" title={one.url ?? undefined}>{one.url}</span>
                    {one.label && <span className="block truncate text-xs text-ink-muted">{one.label}</span>}
                  </span>
                  <ExternalLink aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/**
 * One of Compliance's World-Check decisions as a card of its own, among the desk's sends, the latest first (12 Dec 2026):
 * who and when, the remark, then every file and link, the report first.
 */
export function DecisionRead({ prospectId, one }: { prospectId: string; one: WorldCheckPastDecision }) {
  return (
    <WorldCheckCard title="World-Check decision" aside={<DecisionBadge decision={one.decision} />}>
      <p className="text-xs text-ink-muted">{formatDateTime(one.decidedAt)} by {one.decidedBy}</p>
      <p className="mt-1.5 text-sm break-words whitespace-pre-line text-ink-soft">{one.remark}</p>
      <AttachedList prospectId={prospectId} first={{ fileName: one.fileName, path: reportPath(prospectId, one) }}
        attachments={one.attachments ?? []} compact />
    </WorldCheckCard>
  );
}

/**
 * Compliance's files and web links (11 Dec 2026, the user: "comp should be able to attach multiple file any url any
 * description"): files added several at a time, each removable; links one per row with a description of their own.
 */
export function AttachInputs({ id, files, onFiles, links, onLinks, filesRequired = false, errors, onFilled }: {
  id: string;
  files: File[];
  onFiles: (files: File[]) => void;
  links: LinkDraft[];
  onLinks: (links: LinkDraft[]) => void;
  filesRequired?: boolean;
  errors: Record<string, string>;
  onFilled: (field: string) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const setLink = (at: number, change: Partial<LinkDraft>) => {
    onLinks(links.map((one, other) => (other === at ? { ...one, ...change } : one)));
    onFilled("links");
  };
  return (
    <>
      <Field id={`${id}-files`} label="Files" required={filesRequired} error={errors.files}>
        <div className="space-y-2">
          {files.map((one, at) => (
            <div key={`${one.name}-${at}`} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm">
              <FileText aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
              <span className="min-w-0 flex-1 truncate" title={one.name}>{one.name}</span>
              <button type="button" aria-label={`Remove ${one.name}`} onClick={() => onFiles(files.filter((_, other) => other !== at))}
                className="rounded p-0.5 text-ink-muted hover:bg-canvas hover:text-ink">
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => picker.current?.click()}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline">
            <Plus aria-hidden="true" className="size-4" />
            Add files
          </button>
          <input ref={picker} id={`${id}-files`} type="file" multiple className="sr-only"
            accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx,application/pdf,image/jpeg,image/png"
            onChange={(event) => {
              const picked = Array.from(event.target.files ?? []);
              onFiles([...files, ...picked]);
              onFilled("files");
              event.target.value = "";
            }} />
        </div>
      </Field>

      <Field id={`${id}-link-0`} label="Links" error={errors.links}>
        <div className="space-y-2">
          {links.map((one, at) => (
            <div key={at} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] items-center gap-2">
              <TextInput id={`${id}-link-${at}`} type="url" inputMode="url" placeholder="https://…" maxLength={2000}
                aria-label={`Link ${at + 1}`} value={one.url} onChange={(event) => setLink(at, { url: event.target.value })} />
              <TextInput id={`${id}-link-label-${at}`} placeholder="Description" maxLength={200}
                aria-label={`Link ${at + 1} description`} value={one.label}
                onChange={(event) => setLink(at, { label: event.target.value })} />
              <button type="button" aria-label={`Remove link ${at + 1}`}
                onClick={() => { onLinks(links.filter((_, other) => other !== at)); onFilled("links"); }}
                className="rounded p-0.5 text-ink-muted hover:bg-canvas hover:text-ink">
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
          ))}
          <button type="button" onClick={() => onLinks([...links, { url: "", label: "" }])}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary-700 hover:underline">
            <Plus aria-hidden="true" className="size-4" />
            Add link
          </button>
        </div>
      </Field>
    </>
  );
}

/**
 * One send from the desk as a card of its own (12 Dec 2026, newest first): who and when, the note, then each file with
 * Compliance's answer. The file being answered on Compliance's page carries the answer box right under it, inside this
 * card (the user approved the mockup: no card beside it).
 *
 * Its state stands on the card's top, as on a decision card (12 Dec 2026, the user: "approve rejected sab ka upar rkho
 * jaise approve ka hai", the desk's tab too): one word when every file stands the same; counts ("1 Approved · 1
 * Rejected") when they differ, and only then each file keeps its own word, so it shows which is which.
 */
export function SendCard({ prospectId, one, title, waitingLabel, picked, onPick, answerBox }: {
  prospectId: string;
  one: WorldCheckSent;
  title: string;
  waitingLabel: string;
  picked?: string | null;
  onPick?: (fileId: string) => void;
  answerBox?: ReactNode;
}) {
  const { states, mixed } = sendStates(one.files);
  const aside = states.length === 0 ? undefined : mixed ? (
    <div className="flex flex-wrap justify-end gap-1.5">
      {states.map((state) => <Badge key={state.status} tone={state.tone}>{state.count} {state.word}</Badge>)}
    </div>
  ) : <Badge tone={states[0].tone}>{states[0].status === "WAITING" ? waitingLabel : states[0].word}</Badge>;
  return (
    <WorldCheckCard title={title} aside={aside}>
      <p className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        {formatDateTime(one.sentAt)} by {one.sentBy}{one.sentByRole && ROLES[one.sentByRole] ? ` (${ROLES[one.sentByRole]})` : ""}
        {one.kind === "REVIEW_AGAIN" && <Badge tone="neutral">Sent for review again</Badge>}
      </p>
      <p className="mt-1.5 text-sm break-words whitespace-pre-line text-ink-soft">{one.note}</p>
      {one.files.map((file) => (
        <div key={file.id}>
          <div className="mt-3 space-y-2">
            {/* In a box of its own, as a decision card's file is (12 Dec 2026, the user). */}
            <div className={cn("flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2 text-sm",
              picked === file.id ? "border-primary-300 bg-primary-50/60" : "border-line")}>
              <FileText aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
              <span className="min-w-0 flex-1 truncate text-ink" title={file.fileName}>{file.fileName}</span>
              <FileButtons prospectId={prospectId} fileName={file.fileName} path={`${threadPath(prospectId)}/files/${file.id}`} />
              {file.status === "WAITING" && onPick && picked !== file.id && (
                <Button variant="secondary" size="sm" onClick={() => onPick(file.id)}>Answer</Button>
              )}
              {mixed && file.status === "WAITING" && <Badge tone="warning">Waiting</Badge>}
              {mixed && file.status === "APPROVED" && <Badge tone="success">Approved</Badge>}
              {mixed && file.status === "REJECTED" && <Badge tone="danger">Rejected</Badge>}
            </div>
            {file.answer && (file.answer.remark || file.answer.fileName || (file.answer.attachments ?? []).length > 0) && (
              <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-ink-soft">
                <p className="break-words whitespace-pre-line">
                  {file.answer.by}, {formatDateTime(file.answer.at)}{file.answer.remark ? `: ${file.answer.remark}` : ""}
                </p>
                <AttachedList prospectId={prospectId} compact attachments={file.answer.attachments ?? []}
                  first={file.answer.fileName
                    ? { fileName: file.answer.fileName, path: `${threadPath(prospectId)}/files/${file.id}/answer` } : null} />
              </div>
            )}
          </div>
          {picked === file.id && answerBox}
        </div>
      ))}
    </WorldCheckCard>
  );
}

/**
 * View and Download for one file (12 Dec 2026, the user: "idher view doc ki bhi option do"): View shows it on the same
 * screen as it is, in the box the prospect's other papers open in; Download saves it locked with the prospect's password,
 * as every other paper is.
 */
function FileButtons({ prospectId, fileName, path }: { prospectId: string; fileName: string; path: string }) {
  const protect = useProtectFile();
  const [viewing, setViewing] = useState(false);
  const name = lockedPaperName(fileName);
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setViewing(true)}>
        <Eye aria-hidden="true" />
        View
      </Button>
      <Button variant="secondary" size="sm" onClick={() => protect({ name, of: { prospectId }, save: () => saveLockedUpload(path, fileName) })}>
        <Download aria-hidden="true" />
        Download
      </Button>
      {viewing && <FileViewer url={path} fileName={fileName} of={{ prospectId }} onClose={() => setViewing(false)} />}
    </>
  );
}
