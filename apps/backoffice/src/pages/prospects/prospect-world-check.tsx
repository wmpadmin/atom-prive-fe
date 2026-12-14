import { http } from "@atomprive/api-client";
import { Alert, Button, Field, TextArea } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, Plus, X } from "lucide-react";
import { useRef, useState } from "react";
import { toFormErrors } from "../../lib/api-errors";
import { newestFirst, threadKey, threadPath, useWorldCheckThread, type WorldCheckThread } from "./world-check-data";
import { DecisionRead, SendCard, WorldCheckCard } from "./world-check-thread";

/**
 * The prospect's World-Check tab (11 Dec 2026, mockup approved): what the desk sent and Compliance's decisions in one
 * line, the latest first (12 Dec 2026, the user: "last in first show", the same order as Compliance's World-Check page),
 * the desk's own box on top of that line, not at the side (12 Dec 2026, the user: "send to comp … LiFo … jaise baki hai
 * vaise bna do … side ki jgh"), so what they send next stands first. Stopped, it is the only tab, and the desk sends it for
 * review again ("rm/op can even share the new doc or any review again supporting doc"); cleared, the desk still sends
 * notes and files for Compliance to see, and nothing waits on them.
 */
export function ProspectWorldCheck({ prospectId, mayChange, onSentAgain }: {
  prospectId: string;
  mayChange: boolean;
  /** Sent for review again: it waits for Compliance once more, closed to everyone. */
  onSentAgain: () => void;
}) {
  const thread = useWorldCheckThread(prospectId);
  if (thread.isError) return <Alert tone="danger">{thread.error.message}</Alert>;
  if (!thread.data) return <p className="text-sm text-ink-muted">Loading…</p>;
  const { worldCheck } = thread.data;
  const stopped = worldCheck === "STOPPED";
  const writes = mayChange && (stopped || worldCheck === "CLEARED");
  const events = newestFirst(thread.data);

  return (
    <div className="space-y-6">
      {writes && <SendBox prospectId={prospectId} again={stopped} thread={thread.data} onSentAgain={onSentAgain} />}
      {events.map((event) => event.send ? (
        <SendCard key={`send-${event.send.id}`} prospectId={prospectId} one={event.send} title="Sent to Compliance"
          waitingLabel="Waiting for Compliance" />
      ) : (
        <DecisionRead key={`decision-${event.decision.earlierId ?? "now"}`} prospectId={prospectId} one={event.decision} />
      ))}
    </div>
  );
}

/** The desk's note, needed, and files, not needed: for review again after a Stop, or for Compliance to see. */
function SendBox({ prospectId, again, thread, onSentAgain }: {
  prospectId: string;
  again: boolean;
  thread: WorldCheckThread;
  onSentAgain: () => void;
}) {
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  function clear() {
    setNote("");
    setFiles([]);
    setErrors({});
  }

  async function send() {
    if (!note.trim()) {
      setErrors({ note: "Write a note." });
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append("note", note.trim());
      files.forEach((one) => form.append("files", one));
      await http(`${threadPath(prospectId)}/sends`, { method: "POST", body: form });
      clear();
      if (again) {
        // The list reads it as waiting for World-Check again.
        await queryClient.invalidateQueries({ predicate: (query) => String(query.queryKey[0]).startsWith("/api/backoffice/prospects") });
        onSentAgain();
        return;
      }
      await queryClient.invalidateQueries({ queryKey: threadKey(prospectId) });
    } catch (caught) {
      const said = toFormErrors(caught);
      setErrors({ ...said.fields, ...(said.form ? { form: said.form } : {}) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorldCheckCard title={again ? "Send for review again" : "Send to Compliance"} footer={<>
      {again && <Button variant="ghost" onClick={clear} disabled={busy}>Cancel</Button>}
      {/* A little wider (12 Dec 2026, the user: "send button thora lengthy kro"). */}
      <Button className="min-w-36" onClick={() => void send()} disabled={busy || thread.worldCheck === "PENDING"}>
        {again ? "Send for review again" : "Send"}
      </Button>
    </>}>
      <div className="space-y-5">
        {errors.form && <Alert tone="danger">{errors.form}</Alert>}
        <Field id="world-check-note" label="Note" required error={errors.note}>
          <TextArea id="world-check-note" rows={4} maxLength={2000} value={note}
            onChange={(event) => { setNote(event.target.value); setErrors(({ note: _gone, ...rest }) => rest); }} />
        </Field>
        <Field id="world-check-files" label={again ? "Supporting files" : "Files"} error={errors.files}>
          <div className="space-y-2">
            {files.map((one, at) => (
              <div key={`${one.name}-${at}`} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm">
                <FileText aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                <span className="min-w-0 flex-1 truncate" title={one.name}>{one.name}</span>
                <button type="button" aria-label={`Remove ${one.name}`} onClick={() => setFiles((was) => was.filter((_, other) => other !== at))}
                  className="rounded p-0.5 text-ink-muted hover:bg-canvas hover:text-ink">
                  <X aria-hidden="true" className="size-4" />
                </button>
              </div>
            ))}
            <div className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm">
              <Plus aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
              <span className="min-w-0 flex-1 text-ink-muted">Add files</span>
              <Button variant="ghost" size="sm" onClick={() => picker.current?.click()}>Choose files</Button>
              <input ref={picker} id="world-check-files" type="file" multiple className="sr-only"
                accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx,application/pdf,image/jpeg,image/png"
                onChange={(event) => {
                  const picked = Array.from(event.target.files ?? []);
                  setFiles((was) => [...was, ...picked]);
                  setErrors(({ files: _gone, ...rest }) => rest);
                  event.target.value = "";
                }} />
            </div>
          </div>
        </Field>
      </div>
    </WorldCheckCard>
  );
}
