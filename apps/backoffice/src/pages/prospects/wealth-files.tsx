import type { WealthView } from "@atomprive/api-client/backoffice";
import { Badge, Button, Dialog, IconButton, TextInput, cn, useProtectFile } from "@atomprive/ui";
import { Download, FileText, Plus, Upload, X } from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { toFormErrors } from "../../lib/api-errors";
import { lockedPaperName, saveLockedFile } from "../../lib/download";
import { formatDate } from "../../lib/labels";
import {
  ACCEPTED,
  LONGEST_DESCRIPTION,
  MOST_FILES,
  addWealthFile,
  addedAfterSending,
  fileStands,
  filesOf,
  refusal,
  removeWealthFile,
  sizeOf,
  wealthFileUrl,
  wentWithTable,
  type WealthFile,
} from "./wealth-files-api";

type Holder = WealthView["holders"][number];

/**
 * A holder's supporting documents (12 Dec 2026), under the note on their wealth table: added and taken off by the desk
 * while the table may change, read by Compliance with the table, a document added after the table was sent marked New
 * for them.
 */
export function WealthFiles({ prospectId, holder, approved, open, reviewing, onSaved }: {
  prospectId: string;
  holder: Holder;
  /** The tables are approved for good (the agreement stages). */
  approved: boolean;
  /** The desk may add and take off documents. */
  open: boolean;
  /** Compliance's reading, with New on what came after the table was sent. */
  reviewing?: boolean;
  onSaved: (next: WealthView) => void;
}) {
  const protect = useProtectFile();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string>();
  // Compliance read the newest first (13 Dec 2026); the server gives them oldest first.
  const files = reviewing ? [...filesOf(holder)].reverse() : filesOf(holder);
  const fresh = files.filter((file) => addedAfterSending(holder, file)).length;

  async function remove(file: WealthFile) {
    setBusy(file.id);
    setProblem(undefined);
    try {
      onSaved(await removeWealthFile(prospectId, file.id));
    } catch (caught) {
      setProblem(toFormErrors(caught).form ?? `${file.fileName} couldn't be taken off.`);
    } finally {
      setBusy(null);
    }
  }
  const download = (file: WealthFile) => protect({
    name: lockedPaperName(file.fileName),
    of: { prospectId },
    save: () => saveLockedFile(wealthFileUrl(prospectId, file.id), lockedPaperName(file.fileName)),
  });

  return (
    <div className="mt-4" aria-labelledby={`wealth-files-${holder.holderId}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h4 id={`wealth-files-${holder.holderId}`} className="text-sm font-semibold text-ink-soft">Supporting documents</h4>
          {reviewing && fresh > 0 && <Badge tone="info">{fresh} new</Badge>}
        </div>
        {/* The usual button size (12 Dec 2026, the user: "add files ka button thoda bda kro"). */}
        {open && files.length < MOST_FILES && (
          <Button variant="secondary" onClick={() => setAdding(true)}><Plus aria-hidden="true" />Add files</Button>
        )}
      </div>
      {problem && <p role="alert" className="mb-2 text-sm text-red-700">{problem}</p>}
      {files.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-4 py-3 text-sm text-ink-muted">No supporting documents.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold tracking-wide text-ink-muted uppercase">
              <tr>
                <th className="px-4 py-2">Document</th>
                <th className="px-4 py-2">Description</th>
                <th className="px-4 py-2">Added</th>
                {!reviewing && <th className="px-4 py-2">Status</th>}
                <th className="px-4 py-2"><span className="sr-only">Download or take off</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {files.map((file) => {
                const stands = fileStands(holder, file, approved);
                const later = addedAfterSending(holder, file);
                return (
                  <tr key={file.id}>
                    <td className="max-w-72 px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <button type="button" title={file.fileName} onClick={() => download(file)}
                          className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-primary-700 hover:underline">
                          <FileText aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{file.fileName}</span>
                        </button>
                        {reviewing && later && <Badge tone="info">New</Badge>}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">{file.description ?? <span className="text-ink-muted">—</span>}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap text-ink-muted">
                      {formatDate(file.uploadedAt)}{file.uploadedBy ? ` · ${file.uploadedBy}` : ""}
                    </td>
                    {!reviewing && (
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", stands.tone)}>{stands.label}</span>
                        {later && <span className="ml-2 text-xs text-ink-muted">added after sending</span>}
                      </td>
                    )}
                    <td className="px-4 py-2.5">
                      <div className="flex justify-end gap-1.5">
                        <IconButton label={`Download ${file.fileName}`} onClick={() => download(file)}><Download aria-hidden="true" /></IconButton>
                        {open && !wentWithTable(holder, file) && (
                          <IconButton label={`Take ${file.fileName} off`} tone="danger" disabled={busy !== null}
                            onClick={() => void remove(file)}><X aria-hidden="true" /></IconButton>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {adding && (
        <AddWealthFiles prospectId={prospectId} holder={holder} room={MOST_FILES - files.length}
          onSaved={onSaved} onClose={() => setAdding(false)} />
      )}
    </div>
  );
}

type Chosen = { key: string; file: File; description: string; problem: string | null };

/** Add files (12 Dec 2026): several at once, dropped or chosen, a description beside each if wanted. */
function AddWealthFiles({ prospectId, holder, room, onSaved, onClose }: {
  prospectId: string;
  holder: Holder;
  room: number;
  onSaved: (next: WealthView) => void;
  onClose: () => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const counter = useRef(0);
  const [chosen, setChosen] = useState<Chosen[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);

  function take(list: FileList | null | undefined) {
    if (!list) return;
    const more = [...list].map((file) => ({ key: `f${counter.current++}`, file, description: "", problem: refusal(file) }));
    setChosen((was) => [...was, ...more]);
  }
  const tooMany = chosen.length > room;
  const blocked = chosen.length === 0 || tooMany || chosen.some((one) => one.problem);

  async function add() {
    setBusy(true);
    // One at a time, so no request runs past the upload limit; each one added comes off the list.
    for (const one of chosen) {
      try {
        onSaved(await addWealthFile(prospectId, holder.holderId, one.file, one.description));
        setChosen((was) => was.filter((left) => left.key !== one.key));
      } catch (caught) {
        const said = toFormErrors(caught);
        setChosen((was) => was.map((left) => left.key === one.key
          ? { ...left, problem: said.form ?? (Object.values(said.fields).join(" ") || "It couldn't be added.") } : left));
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    onClose();
  }

  return (
    <Dialog open size="lg" onClose={() => { if (!busy) onClose(); }} title={`Add supporting documents · ${holder.name}`}>
      <input ref={picker} type="file" multiple accept={ACCEPTED} className="hidden" aria-label="Choose files"
        onChange={(event) => { take(event.target.files); event.target.value = ""; }} />
      <div
        onDragOver={(event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(event: DragEvent<HTMLDivElement>) => {
          // Without this the browser leaves the page and opens the file on its own.
          event.preventDefault();
          setOver(false);
          take(event.dataTransfer.files);
        }}
        className={cn("rounded-xl border-2 border-dashed px-4 py-6 text-center", over ? "border-primary-500 bg-primary-50" : "border-line")}>
        <Upload aria-hidden="true" className="mx-auto size-6 text-ink-muted" />
        <p className="mt-2 text-sm text-ink-soft">
          Drop files here or{" "}
          <button type="button" className="font-semibold text-primary-700 hover:underline" onClick={() => picker.current?.click()}>choose files</button>
        </p>
        <p className="mt-1 text-xs text-ink-muted">PDF, JPG, PNG, Excel, Word · up to 10 MB each</p>
      </div>

      {chosen.length > 0 && (
        <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
          {chosen.map((one) => (
            <li key={one.key} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <FileText aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                  <span className="truncate" title={one.file.name}>{one.file.name}</span>
                  <span className="shrink-0 text-xs font-normal text-ink-muted">{sizeOf(one.file.size)}</span>
                </p>
                {one.problem && <p className="text-xs text-red-700">{one.problem}</p>}
              </div>
              <TextInput aria-label={`Description of ${one.file.name}`} placeholder="Description" maxLength={LONGEST_DESCRIPTION}
                className="w-64" value={one.description} disabled={busy}
                onChange={(event) => setChosen((was) => was.map((left) => left.key === one.key ? { ...left, description: event.target.value } : left))} />
              <IconButton label={`Take ${one.file.name} off the list`} disabled={busy}
                onClick={() => setChosen((was) => was.filter((left) => left.key !== one.key))}><X aria-hidden="true" /></IconButton>
            </li>
          ))}
        </ul>
      )}
      {tooMany && <p className="mt-2 text-sm text-red-700">{room} more can be added to {holder.name}'s table.</p>}

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button disabled={busy || blocked} onClick={() => void add()}>
          <Plus aria-hidden="true" />{busy ? "Adding…" : chosen.length === 1 ? "Add 1 file" : `Add ${chosen.length} files`}
        </Button>
      </div>
    </Dialog>
  );
}
