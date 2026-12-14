import { ApiError } from "@atomprive/api-client";
import { Alert, Badge, Button, Dialog, TextArea, useProtectFile } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Check, FileText, Paperclip, X } from "lucide-react";
import { useRef, useState } from "react";
import { useStaffUser } from "../../auth/session";
import { lockedPaperName, saveLockedFile } from "../../lib/download";
import { formatDateTime } from "../../lib/labels";
import { hasAuthority } from "../../lib/permissions";
import { ProspectSelfCertification } from "../prospects/agreement-word";
import {
  attachProspectFormFile,
  decideProspectForm,
  prospectFormFileUrl,
  prospectFormsKey,
  profileWord,
  removeProspectFormFile,
  stateLabel,
  useProspectForms,
  type FormKind,
  type HolderForm,
} from "../prospects/prospect-forms-api";
import { RiskForm } from "../prospects/prospect-forms-tab";

/** One height for the remark box and the Attach files, Reject and Approve buttons (13 Dec 2026, the user's screenshot). */
const ROW_HEIGHT = "h-[2.75rem]";

/**
 * Compliance's Forms card on the prospect's KYC page (11 Dec 2026, the user's approved mockup): this holder's risk
 * questionnaire and self-certification, each read in full, with a remark, Compliance's own files, and Approve or Reject
 * on its own. A reject needs the remark; it goes back to RM/Operations.
 */
export function HolderFormsCard({ prospectId, customerId }: { prospectId: string; customerId: string }) {
  const user = useStaffUser();
  const mayDecide = hasAuthority(user, "APPROVE_ONBOARDING:CHANGE");
  const queryClient = useQueryClient();
  const forms = useProspectForms(prospectId);
  const protect = useProtectFile();
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string>();
  const [viewing, setViewing] = useState<FormKind | null>(null);
  const pickers = useRef<Record<string, HTMLInputElement | null>>({});
  const view = forms.data;
  const holder = view?.holders.find((one) => one.customerId === customerId)
    ?? (view?.entity || view?.holders.length === 1 ? view?.holders[0] : undefined);
  if (forms.isError) return <Alert tone="danger">The forms couldn't be loaded.</Alert>;
  if (!view || !holder) return null;
  const asked = holder.forms.filter((form) => form.asked);
  const waiting = asked.filter((form) => form.state === "WAITING").length;

  async function run(key: string, work: () => Promise<unknown>) {
    setBusy(key);
    setProblem(undefined);
    try {
      queryClient.setQueryData(prospectFormsKey(prospectId), await work());
      void queryClient.invalidateQueries({ queryKey: ["prospect-approval-readiness", prospectId] });
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "That couldn't be saved.");
    } finally {
      setBusy(null);
    }
  }

  const decide = (form: HolderForm, approve: boolean) =>
    run(form.form, async () => {
      const done = await decideProspectForm(prospectId, holder.customerId, form.form, approve, (remarks[form.form] ?? "").trim());
      setRemarks((was) => ({ ...was, [form.form]: "" }));
      return done;
    });

  return (
    <section aria-labelledby="holder-forms" className="rounded-2xl border border-line bg-white px-6 py-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="holder-forms" className="text-base font-bold">Forms · {holder.name}</h2>
        {waiting > 0 && <Badge tone="warning">{waiting} waiting</Badge>}
      </div>
      {problem && <div className="mt-3"><Alert tone="danger">{problem}</Alert></div>}
      <div className="mt-3 overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[80rem] table-fixed text-sm">
          <thead className="bg-canvas text-left text-xs tracking-wide text-ink-muted uppercase">
            <tr>
              <th className="w-[15.5rem] px-4 py-2 font-semibold">Form</th>
              <th className="w-56 px-4 py-2 font-semibold">Result</th>
              <th className="w-56 px-4 py-2 font-semibold">Sent</th>
              <th className="px-4 py-2 font-semibold">Remark</th>
              <th className="w-56 px-4 py-2 font-semibold">Compliance's files</th>
              <th className="w-56 px-4 py-2 text-right font-semibold">Decision</th>
            </tr>
          </thead>
          <tbody>
            {asked.map((form) => {
              const open = form.state === "WAITING" && mayDecide;
              const remark = remarks[form.form] ?? "";
              return (
                <tr key={form.form} className="border-t border-line align-top">
                  <td className="px-4 py-3">
                    <p className="truncate font-semibold" title={form.title}>{form.title}</p>
                    <button type="button" className="text-xs font-semibold text-primary-700 hover:underline"
                      onClick={() => setViewing(form.form)}>View form</button>
                  </td>
                  <td className="px-4 py-3">{form.form === "RISK_PROFILE" && form.profile ? profileWord[form.profile] : <span className="text-ink-muted">—</span>}</td>
                  <td className="px-4 py-3 text-xs text-ink-muted">
                    {form.sentAt ? <>{formatDateTime(form.sentAt)}{form.sentBy ? <><br />by {form.sentBy}</> : null}</> : "Not sent"}
                  </td>
                  <td className="px-4 py-3">
                    {open ? (
                      <TextArea aria-label={`Remark on the ${form.title}`} rows={2} maxLength={1000} value={remark} className={`${ROW_HEIGHT} py-1.5`}
                        placeholder="Remark (needed to reject)" onChange={(event) => setRemarks((was) => ({ ...was, [form.form]: event.target.value }))} />
                    ) : form.reason ? <p className={form.state === "REJECTED" ? "break-words text-red-700" : "break-words"}>"{form.reason}"</p>
                      : <span className="text-ink-muted">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    {form.files.length === 0 && !open && <span className="text-ink-muted">—</span>}
                    <ul className="flex flex-col gap-1">
                      {form.files.map((file) => (
                        <li key={file.id} className="flex min-w-0 items-center gap-1 text-xs">
                          <button type="button" title={file.fileName}
                            className="inline-flex min-w-0 items-center gap-1 text-primary-700 hover:underline"
                            onClick={() => protect({ name: lockedPaperName(file.fileName), of: { prospectId },
                              save: () => saveLockedFile(prospectFormFileUrl(prospectId, file.id), lockedPaperName(file.fileName)) })}>
                            <FileText aria-hidden="true" className="size-3.5 shrink-0" /><span className="truncate">{file.fileName}</span>
                          </button>
                          {open && (
                            <button type="button" aria-label={`Take ${file.fileName} off`} className="shrink-0 rounded p-0.5 text-ink-muted hover:text-red-700"
                              onClick={() => void run(file.id, () => removeProspectFormFile(prospectId, file.id))}>
                              <X aria-hidden="true" className="size-3.5" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                    {open && (
                      <>
                        <input ref={(input) => { pickers.current[form.form] = input; }} type="file" className="hidden"
                          accept=".pdf,.jpg,.jpeg,.png,.xlsx,.docx" aria-label={`Attach a file to the ${form.title}`}
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.target.value = "";
                            if (file) void run(`attach-${form.form}`, () => attachProspectFormFile(prospectId, holder.customerId, form.form, file));
                          }} />
                        <Button size="sm" variant="secondary" disabled={busy !== null}
                          className={`${ROW_HEIGHT} w-full text-sm ${form.files.length > 0 ? "mt-1.5" : ""}`}
                          onClick={() => pickers.current[form.form]?.click()}>
                          <Paperclip aria-hidden="true" />{busy === `attach-${form.form}` ? "Attaching…" : "Attach files"}
                        </Button>
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {open ? (
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button size="sm" variant="secondary" className={ROW_HEIGHT} disabled={busy !== null || !remark.trim()}
                          onClick={() => void decide(form, false)}>Reject</Button>
                        <Button size="sm" className={ROW_HEIGHT} disabled={busy !== null} onClick={() => void decide(form, true)}>
                          <Check aria-hidden="true" />{busy === form.form ? "Saving…" : "Approve"}
                        </Button>
                      </div>
                    ) : (
                      <div>
                        <Badge tone={form.state === "APPROVED" ? "success" : form.state === "REJECTED" ? "danger" : form.state === "WAITING" ? "info" : "neutral"}>
                          {stateLabel(form)}
                        </Badge>
                        {form.decidedAt && (
                          <p className="mt-1 text-xs text-ink-muted">{formatDateTime(form.decidedAt)}{form.decidedBy ? ` by ${form.decidedBy}` : ""}</p>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Dialog open={viewing !== null} size="2xl" tall title={viewing === "SELF_CERT" ? `Self-Certification Form · ${holder.name}`
        : `Risk Profiling Questionnaire · ${holder.name}`} onClose={() => setViewing(null)}>
        {viewing === "RISK_PROFILE" && (
          <RiskForm prospectId={prospectId} entity={view.entity} index={view.entity ? 0 : holder.index} name={holder.name}
            readOnly onSaved={() => {}} />
        )}
        {viewing === "SELF_CERT" && <ProspectSelfCertification prospectId={prospectId} entity={view.entity}
          holderKey={view.entity ? "entity" : `h${holder.index}`} />}
      </Dialog>
    </section>
  );
}
