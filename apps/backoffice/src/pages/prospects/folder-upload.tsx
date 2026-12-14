import { uploadKycDocument, type HolderPapers, type PaperLine, type UploadKycDocumentKind } from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog, RequiredMark, SelectInput, TextInput, cn } from "@atomprive/ui";
import { FolderUp } from "lucide-react";
import { useRef, useState } from "react";
import { useStaffUser } from "../../auth/session";
import { toFormErrors } from "../../lib/api-errors";
import { matchFolder, shortRow } from "./folder-match";

/**
 * Whether a row still takes a file: one that takes several does until a copy is approved (10 Dec 2026); one that takes
 * one, until a copy counts.
 */
function takesAFile(paper: PaperLine) {
  return paper.uploads && !paper.files.some((file) => file.reviewState === "APPROVED")
    && (paper.multipleFiles || !paper.files.some((file) => file.reviewState !== "REJECTED"));
}

/**
 * Upload folder, beside a section's name (4 Dec 2026, the user: "give option next to category name and only folders
 * should be uploaded there"). The computer's folder picker opens; each file is matched to a row of this section by its
 * name, and a check screen shows every match to change before anything is saved.
 */
export function UploadFolderButton({ holder, rows, sectionTitle, sectionTitleOf, onDone }: {
  holder: HolderPapers;
  rows: PaperLine[];
  sectionTitle: string;
  /** The name of another section, for a file that belongs there instead (4 Dec 2026). */
  sectionTitleOf: (section: string | null | undefined) => string;
  onDone: () => void;
}) {
  const user = useStaffUser();
  const input = useRef<HTMLInputElement | null>(null);
  const [picked, setPicked] = useState<{ folder: string; files: File[] } | null>(null);
  const open = rows.filter(takesAFile);
  // Not on the Admin desk (8 Dec 2026, the user: "admin should not get option to upload folder").
  if (open.length === 0 || user.activeRole === "ADMIN") return null;
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => input.current?.click()}>
        <FolderUp aria-hidden="true" />Upload folder
      </Button>
      <input
        ref={(element) => {
          input.current = element;
          // The folder picker, not the file one: only a folder can be chosen here.
          element?.setAttribute("webkitdirectory", "");
          element?.setAttribute("directory", "");
        }}
        type="file" multiple className="sr-only" tabIndex={-1} aria-hidden="true"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          const folder = files[0]?.webkitRelativePath.split("/")[0] ?? "";
          if (files.length > 0) setPicked({ folder, files });
          event.target.value = "";
        }}
      />
      {picked && (
        <FolderCheck holder={holder} rows={open} sectionTitle={sectionTitle} sectionTitleOf={sectionTitleOf}
          folder={picked.folder} files={picked.files}
          onClose={() => setPicked(null)} onDone={() => { setPicked(null); onDone(); }} />
      )}
    </>
  );
}

const LEAVE_OUT = "";


function FolderCheck({ holder, rows, sectionTitle, sectionTitleOf, folder, files, onClose, onDone }: {
  holder: HolderPapers;
  rows: PaperLine[];
  sectionTitle: string;
  sectionTitleOf: (section: string | null | undefined) => string;
  folder: string;
  files: File[];
  onClose: () => void;
  onDone: () => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  // A file no row of this section fits may fit another section's (4 Dec 2026: a folder picked on the wrong section):
  // it is left out here, saying where it belongs.
  const elsewhere = new Map(matchFolder(files, holder.papers.filter((paper) => paper.uploads && !rows.includes(paper)
    && paper.section !== rows[0]?.section), () => true).filter((one) => one.row).map((one) => [one.file, one.row!]));
  const [lines, setLines] = useState(() => matchFolder(files, rows, (row) => row.multipleFiles).map((one, at) => {
    const other = one.row ? undefined : elsewhere.get(one.file);
    return {
      ...one,
      leftOut: one.leftOut ?? (other ? `Belongs to ${sectionTitleOf(other.ownSection ?? other.section)}` : null),
      at,
      to: one.row?.title ?? LEAVE_OUT,
      matched: one.row !== null,
      belongsElsewhere: Boolean(other),
      expiresOn: "",
    };
  }));
  const otherSections = [...new Set(lines.filter((one) => one.belongsElsewhere).map((one) => one.leftOut!.replace("Belongs to ", "")))];
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [failed, setFailed] = useState<Record<number, string>>({});
  const rowOf = (title: string) => rows.find((row) => row.title === title);
  const going = lines.filter((one) => one.leftOut === null && one.to !== LEAVE_OUT);
  const toPick = lines.filter((one) => one.leftOut === null && one.to === LEAVE_OUT).length;
  const leftOut = lines.filter((one) => one.leftOut !== null).length;
  // A row that takes one file is offered to one file of the folder only.
  const takenBy = (title: string, at: number) => lines.some((one) => one.at !== at && one.to === title);
  const set = (at: number, change: Partial<(typeof lines)[number]>) =>
    setLines((now) => now.map((one) => (one.at === at ? { ...one, ...change } : one)));

  async function upload() {
    const needDate = going.filter((one) => rowOf(one.to)?.expiryRequired && !one.expiresOn);
    if (needDate.length > 0) {
      setProblem(`${needDate.map((one) => one.file.name).join(", ")}: put in the expiry date.`);
      return;
    }
    setBusy(true);
    setProblem(undefined);
    const wrong: Record<number, string> = {};
    const done: number[] = [];
    // One at a time, each exactly as if it had been uploaded on its row.
    for (const one of going) {
      const paper = rowOf(one.to);
      if (!paper) continue;
      try {
        await uploadKycDocument(holder.customerId, {
          ...(paper.kind ? { kind: paper.kind as UploadKycDocumentKind } : { kind: "OTHER" as const, otherName: paper.title }),
          expiresOn: one.expiresOn || undefined,
        // Sent under its own name: a browser sends a file picked in a folder as "Folder/name.pdf" (4 Dec 2026).
        }, { file: new File([one.file], one.file.name, { type: one.file.type, lastModified: one.file.lastModified }) });
        done.push(one.at);
      } catch (caught) {
        const said = toFormErrors(caught);
        wrong[one.at] = said.form ?? Object.values(said.fields)[0] ?? "Couldn't be uploaded.";
      }
    }
    setBusy(false);
    if (Object.keys(wrong).length === 0) {
      onDone();
      return;
    }
    // What went up is off the list; what didn't stays, saying why.
    setLines((now) => now.filter((one) => !done.includes(one.at)));
    setFailed(wrong);
    setProblem(`${done.length} uploaded, ${Object.keys(wrong).length} not.`);
  }

  return (
    <Dialog open size="2xl" title={`Upload folder · ${sectionTitle}`} description={`${folder} · ${files.length} ${files.length === 1 ? "file" : "files"}`} onClose={onClose}>
      <div className="space-y-4">
        {problem && <Alert tone="danger">{problem}</Alert>}
        {otherSections.length > 0 && (
          <Alert tone="warning">
            {lines.filter((one) => one.belongsElsewhere).length} of these files belong to {otherSections.join(" and ")}. Upload them with Upload folder on that section.
          </Alert>
        )}
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full table-fixed text-sm">
            <colgroup>
              <col className="w-[30%]" />
              <col />
              <col className="w-40" />
              <col className="w-40" />
            </colgroup>
            <thead>
              <tr className="border-b border-line text-left text-2xs font-semibold tracking-wider text-ink-muted uppercase">
                <th className="px-2 py-2">File</th>
                <th className="px-2 py-2">Goes to</th>
                <th className="px-2 py-2">Expiry</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {lines.map((one) => {
                const row = rowOf(one.to);
                return (
                  <tr key={one.at} className="border-b border-line/60 align-middle">
                    <td className="truncate px-2 py-2" title={one.file.webkitRelativePath || one.file.name}>{one.file.name}</td>
                    <td className="px-2 py-2" title={row?.title}>
                      {one.leftOut ? <span className="text-ink-muted">Left out</span> : (
                        <SelectInput id={`folder-row-${one.at}`} aria-label={`Row for ${one.file.name}`} value={one.to}
                          className={cn("h-9 w-full", one.to === LEAVE_OUT && "border-amber-400 bg-amber-50")}
                          onChange={(event) => set(one.at, { to: event.target.value })}>
                          <option value={LEAVE_OUT}>{one.matched ? "Leave out" : "Pick a row"}</option>
                          {rows.map((paper) => (
                            <option key={paper.title} value={paper.title}
                              disabled={!paper.multipleFiles && takenBy(paper.title, one.at)}>
                              {shortRow(paper)}
                            </option>
                          ))}
                        </SelectInput>
                      )}
                    </td>
                    <td className="px-2 py-2">
                      {/* A date for every file going to a row, as Upload one by one asks (14 Dec 2026, the user: "when we
                          upload the folder directly why is it not asking for all?"); needed only where the row says so. */}
                      {row && one.leftOut === null && (
                        <span className="flex items-center">
                          <TextInput type="date" min={today} aria-label={`Expiry of ${one.file.name}`} className="h-9 w-full"
                            required={row.expiryRequired}
                            value={one.expiresOn} onChange={(event) => set(one.at, { expiresOn: event.target.value })} />
                          {row.expiryRequired && <RequiredMark />}
                        </span>
                      )}
                    </td>
                    <td className="truncate px-2 py-2 text-xs font-semibold" title={failed[one.at] ?? one.leftOut ?? undefined}>
                      {failed[one.at] ? <span className="text-danger">{failed[one.at]}</span>
                        : one.leftOut ? <span className="text-amber-700">{one.leftOut}</span>
                        : one.to === LEAVE_OUT ? <span className="text-amber-700">{one.matched ? "Left out" : "No match"}</span>
                        : one.matched && one.to === one.row?.title ? <span className="text-emerald-700">Matched</span>
                        : <span className="text-primary-700">Chosen</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-soft">
          <span>{going.length} to upload · {toPick} to pick · {leftOut} left out</span>
          <span className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button disabled={busy || going.length === 0} onClick={() => void upload()}>
              {busy ? "Uploading…" : `Upload ${going.length} ${going.length === 1 ? "file" : "files"}`}
            </Button>
          </span>
        </div>
      </div>
    </Dialog>
  );
}

