import { http } from "@atomprive/api-client";
import type { HolderPapers } from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog, Field, TextArea, TextInput, cn } from "@atomprive/ui";
import { useRef, useState } from "react";
import { toFormErrors } from "../../lib/api-errors";

/**
 * Add a paper for Compliance (13 Dec 2026, the user: "give option to rm and op to add any mis doc if they want comp to
 * review"; mockup approved): the relationship manager or Operations name a paper not on this holder's list, with a note
 * for Compliance, its file and its expiry date. It is listed under Added by the desk and sent as any other paper. The
 * name and note go in the form's body, not the address.
 */
export function DeskPaperDialog({ holder, onClose, onDone }: {
  holder: HolderPapers;
  onClose: () => void;
  onDone: () => void;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [expiresOn, setExpiresOn] = useState("");
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const take = (list: FileList | null) => {
    setFile(list?.[0] ?? null);
    setErrors(({ file: _gone, ...rest }) => rest);
  };
  async function save() {
    const missing: Record<string, string> = {};
    if (!name.trim()) missing.name = "Say what the document is.";
    if (!file) missing.file = "Choose a file to upload.";
    if (!file || Object.keys(missing).length > 0) {
      setErrors(missing);
      return;
    }
    setBusy(true);
    setErrors({});
    const form = new FormData();
    form.append("file", file);
    form.append("name", name.trim());
    if (note.trim()) form.append("note", note.trim());
    if (expiresOn) form.append("expiresOn", expiresOn);
    try {
      await http(`/api/backoffice/kyc/clients/${holder.customerId}/desk-papers`, { method: "POST", body: form });
      onDone();
    } catch (caught) {
      const said = toFormErrors(caught);
      setErrors({ ...said.fields, ...(said.form ? { form: said.form } : {}) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={onClose} title="Add a document for Compliance" description={`For ${holder.name}. PDF, JPEG or PNG, up to 10 MB.`}>
      <div className="space-y-4">
        {errors.form && <Alert tone="danger">{errors.form}</Alert>}
        <Field id="desk-paper-name" label="Document name" required error={errors.name}>
          <TextInput id="desk-paper-name" value={name} maxLength={200}
            onChange={(event) => { setName(event.target.value); setErrors(({ name: _gone, ...rest }) => rest); }} />
        </Field>
        <Field id="desk-paper-note" label="Note for Compliance" error={errors.note}>
          <TextArea id="desk-paper-note" rows={2} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <div
          onDragOver={(event) => { event.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => { event.preventDefault(); setOver(false); take(event.dataTransfer.files); }}
          className={cn("rounded-xl border-2 border-dashed px-4 py-6 text-center text-sm",
            over ? "border-primary-600 bg-primary-50" : errors.file ? "border-red-300" : "border-line")}>
          <input ref={input} id="desk-paper-file" type="file" accept="application/pdf,image/jpeg,image/png"
            className="sr-only" onChange={(event) => take(event.target.files)} />
          <p className="text-ink-soft">
            Drop the file here, or{" "}
            <button type="button" className="font-semibold text-primary-700 hover:underline" onClick={() => input.current?.click()}>choose</button>
          </p>
          {file && <p className="mt-2 truncate text-xs">{file.name}</p>}
          {errors.file && <p className="mt-2 text-xs text-red-700">{errors.file}</p>}
        </div>
        <Field id="desk-paper-expiry" label="Expiry date" error={errors.expiresOn}>
          <TextInput id="desk-paper-expiry" type="date" min={today} value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={busy} onClick={() => void save()}>{busy ? "Adding…" : "Add document"}</Button>
        </div>
      </div>
    </Dialog>
  );
}
