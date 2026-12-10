import { http } from "@atomprive/api-client";
import { Alert, Button, Field, TextArea, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toFormErrors } from "../../lib/api-errors";
import { countryName } from "../../lib/countries";
import { formatDate, formatDateTime } from "../../lib/labels";
import { KYC_NEWS_KEY } from "./kyc-news";
import { NewTag } from "./kyc-news-marks";
import { WAITING, WORLD_CHECK_KEY, type WorldCheckWaiting } from "./world-check";

/** @param onUsed told when a row is opened, so the queue keeps this tab after the last one is decided */
export function WorldCheckTab({ rows, failed, onUsed }: {
  rows: WorldCheckWaiting[] | undefined;
  failed?: string;
  onUsed?: () => void;
}) {
  const [opened, setOpened] = useState<WorldCheckWaiting | null>(null);
  const [notice, setNotice] = useState<string>();
  const queryClient = useQueryClient();

  const open = (row: WorldCheckWaiting) => {
    onUsed?.();
    setNotice(undefined);
    setOpened(row);
    if (row.isNew) {
      void http(`${WAITING}/${row.id}/opened`, { method: "POST" })
        .then(() => Promise.all([
          queryClient.invalidateQueries({ queryKey: WORLD_CHECK_KEY }),
          queryClient.invalidateQueries({ queryKey: KYC_NEWS_KEY }),
        ]))
        .catch(() => {
          // Only the New tag hangs on it.
        });
    }
  };

  return (
    <div className="space-y-4">
      {failed && <Alert tone="danger">{failed}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      <div className="overflow-hidden rounded-2xl border border-line bg-white">
        <table className="w-full text-sm">
          <caption className="sr-only">Prospects waiting for World-Check, oldest first</caption>
          <thead className="bg-canvas text-xs text-ink-muted">
            <tr>
              <th scope="col" className="px-5 py-3 text-left font-semibold">P-Number</th>
              <th scope="col" className="px-4 py-3 text-left font-semibold">Name</th>
              <th scope="col" className="px-4 py-3 text-left font-semibold">Type</th>
              <th scope="col" className="px-4 py-3 text-left font-semibold">Country</th>
              <th scope="col" className="px-4 py-3 text-left font-semibold">Added by</th>
              <th scope="col" className="px-4 py-3 text-left font-semibold">Added on</th>
            </tr>
          </thead>
          <tbody>
            {rows === undefined ? (
              <tr><td colSpan={6} className="px-5 py-6 text-ink-muted">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-6 text-ink-muted">No prospect is waiting for World-Check.</td></tr>
            ) : rows.map((row) => (
              <tr key={row.id} onClick={() => open(row)}
                className={cn("cursor-pointer border-t border-line hover:bg-slate-50/60", opened?.id === row.id && "bg-primary-50/60")}>
                <td className="px-5 py-3 font-mono text-xs whitespace-nowrap text-ink-soft">{row.reference}</td>
                <td className="px-4 py-3 font-semibold text-ink">
                  <span className="inline-flex items-center gap-2">
                    <button type="button" className="text-left hover:underline" onClick={(event) => { event.stopPropagation(); open(row); }}>
                      {row.fullName}
                    </button>
                    {row.isNew && <NewTag />}
                  </span>
                </td>
                <td className="px-4 py-3">{row.clientType === "ENTITY" ? "Entity" : "Individual"}</td>
                <td className="px-4 py-3">{row.country ? countryName(row.country) : <span className="text-ink-muted">—</span>}</td>
                <td className="px-4 py-3 whitespace-nowrap">{row.addedBy}</td>
                <td className="px-4 py-3 whitespace-nowrap">{formatDate(row.addedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {opened && (
        <WorldCheckPanel
          row={opened}
          onClose={() => setOpened(null)}
          onDecided={(said) => {
            setOpened(null);
            setNotice(said);
          }}
        />
      )}
    </div>
  );
}

function WorldCheckPanel({ row, onClose, onDecided }: {
  row: WorldCheckWaiting;
  onClose: () => void;
  onDecided: (notice: string) => void;
}) {
  const [decision, setDecision] = useState<"GO_AHEAD" | "STOP" | null>(null);
  const [remark, setRemark] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // A message goes once its box is filled in.
  const filled = (field: string) => setErrors(({ [field]: _gone, ...rest }) => rest);
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function save() {
    const missing: Record<string, string> = {};
    if (!decision) missing.decision = "Choose Go-ahead or Stop.";
    if (!remark.trim()) missing.remark = "Write a remark.";
    if (!file) missing.file = "Attach the World-Check report.";
    setErrors(missing);
    if (Object.keys(missing).length > 0 || !decision || !file) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("decision", decision);
      form.append("remark", remark.trim());
      form.append("file", file);
      await http(`${WAITING}/${row.id}`, { method: "POST", body: form });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: WORLD_CHECK_KEY }),
        queryClient.invalidateQueries({ queryKey: KYC_NEWS_KEY }),
      ]);
      onDecided(decision === "GO_AHEAD"
        ? `World-Check go-ahead given for ${row.fullName}.`
        : `${row.fullName} stopped at World-Check and moved to Inactive.`);
    } catch (caught) {
      const said = toFormErrors(caught);
      setErrors({ ...said.fields, ...(said.form ? { form: said.form } : {}) });
    } finally {
      setBusy(false);
    }
  }

  const people = row.people.length > 0 ? row.people.map((one) => `${one.fullName} (${one.role})`).join(", ") : "None";
  const details: [string, string][] = [
    ["Client type", row.clientType === "ENTITY" ? "Entity" : "Individual"],
    ["Country", row.country ? countryName(row.country) : "—"],
    ["Email", row.email ?? "—"],
    ["Phone", row.phone ?? "—"],
    [row.clientType === "ENTITY" ? "People" : "Other holders", people],
    ["Relationship managers", row.relationshipManagers.length > 0 ? row.relationshipManagers.join(", ") : "—"],
    ["Added", `${formatDateTime(row.addedAt)} by ${row.addedBy}`],
  ];

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden="true" />
      <section role="dialog" aria-modal="true" aria-label={`${row.fullName} World-Check`}
        className="absolute inset-y-0 right-0 flex w-[30rem] max-w-full flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-line px-6 pt-5 pb-4">
          <div className="min-w-0">
            <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">World-Check · {row.reference}</p>
            <h2 className="mt-1 truncate text-xl font-bold">{row.fullName}</h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-ink-muted hover:bg-canvas hover:text-ink" aria-label="Close">
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <dl className="grid grid-cols-[10rem_1fr] gap-x-4 gap-y-2 text-sm">
            {details.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-ink-muted">{label}</dt>
                <dd className="break-words text-ink">{value}</dd>
              </div>
            ))}
          </dl>

          {errors.form && <Alert tone="danger">{errors.form}</Alert>}

          <Field id="world-check-decision" label="Decision" required error={errors.decision}>
            <div id="world-check-decision" role="radiogroup" aria-label="Decision"
              className="grid grid-cols-2 overflow-hidden rounded-lg border border-line text-sm font-semibold">
              {([["GO_AHEAD", "Go-ahead"], ["STOP", "Stop"]] as const).map(([id, label]) => (
                <button key={id} type="button" role="radio" aria-checked={decision === id} onClick={() => { setDecision(id); filled("decision"); }}
                  className={cn("px-4 py-2", decision === id
                    ? (id === "GO_AHEAD" ? "bg-emerald-600 text-white" : "bg-red-600 text-white")
                    : "text-ink-soft hover:bg-canvas")}>
                  {label}
                </button>
              ))}
            </div>
          </Field>

          <Field id="world-check-remark" label="Remark" required error={errors.remark}>
            <TextArea id="world-check-remark" rows={4} maxLength={1000} value={remark} onChange={(event) => { setRemark(event.target.value); filled("remark"); }} />
          </Field>

          <Field id="world-check-file" label="World-Check report" required error={errors.file}>
            <div className="flex items-center gap-3 rounded-lg border border-line px-3 py-2 text-sm">
              <FileText aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
              <span className={cn("min-w-0 flex-1 truncate", !file && "text-ink-muted")}>{file ? file.name : "No file chosen"}</span>
              <Button variant="ghost" size="sm" onClick={() => picker.current?.click()}>{file ? "Change" : "Choose file"}</Button>
              <input ref={picker} id="world-check-file" type="file" className="sr-only"
                accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx,application/pdf,image/jpeg,image/png"
                onChange={(event) => { setFile(event.target.files?.[0] ?? null); filled("file"); }} />
            </div>
          </Field>
        </div>
        <footer className="flex justify-end gap-2 border-t border-line px-6 py-4">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant={decision === "STOP" ? "danger" : "primary"} onClick={() => void save()} disabled={busy}>
            {decision === "STOP" ? "Stop" : "Give go-ahead"}
          </Button>
        </footer>
      </section>
    </div>
  );
}
