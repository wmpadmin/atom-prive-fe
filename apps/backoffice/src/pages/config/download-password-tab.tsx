import { ApiError } from "@atomprive/api-client";
import { Alert, Badge, Button, FILE_PASSWORD_SHORTEST, PasswordInput } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Eye } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { formatDate } from "../../lib/labels";
import {
  firmDownloadPasswordKey,
  setFirmDownloadPassword,
  showFirmDownloadPassword,
  useFirmDownloadPassword,
} from "../../lib/download-passwords";

/**
 * The firm password (4 Dec 2026): every download that belongs to no single client opens with it — the lists, the book,
 * a report covering several clients, a prospect's papers before they are a client. A client's own documents open with
 * their date of birth or trade licence number instead, chosen on their profile. Only the Admin sets or sees it.
 */
export function DownloadPasswordTab() {
  const id = useId();
  const queryClient = useQueryClient();
  const firm = useFirmDownloadPassword();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [shown, setShown] = useState<string>();

  const long = [...password].length >= FILE_PASSWORD_SHORTEST;
  const same = again === password;
  const ready = long && same && !busy;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setProblem(undefined);
    setSaved(false);
    try {
      queryClient.setQueryData(firmDownloadPasswordKey, await setFirmDownloadPassword(password));
      setPassword("");
      setAgain("");
      setShown(undefined);
      setSaved(true);
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "The password couldn't be saved. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function show() {
    setProblem(undefined);
    try {
      setShown((await showFirmDownloadPassword()).password);
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "The password couldn't be shown.");
    }
  }

  const status = firm.data;
  return (
    <section className="max-w-2xl rounded-2xl border border-line bg-white px-6 py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold">Firm password</h2>
        {status && (status.set
          ? <Badge tone="success">Set{status.setBy ? ` · ${status.setBy}` : ""}{status.setAt ? `, ${formatDate(status.setAt)}` : ""}</Badge>
          : <Badge tone="warning">Not set</Badge>)}
      </div>

      {status?.set && status.mayChange && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-canvas px-4 py-3 text-sm">
          {shown ? <span className="font-mono text-ink">{shown}</span> : <span className="text-ink-muted">••••••••</span>}
          {!shown && (
            <Button variant="secondary" size="sm" onClick={() => void show()}>
              <Eye aria-hidden="true" />
              Show
            </Button>
          )}
        </div>
      )}

      {status?.mayChange ? (
        <form onSubmit={(event) => void save(event)} noValidate className="mt-5">
          <label htmlFor={`${id}-password`} className="mb-1.5 block text-sm font-semibold text-ink">
            {status.set ? "New password" : "Password"}
          </label>
          <PasswordInput id={`${id}-password`} value={password} maxLength={64} autoComplete="new-password"
            onChange={(event) => { setPassword(event.target.value); setSaved(false); }} />
          <p className="mt-1.5 mb-4 text-xs text-ink-muted">At least {FILE_PASSWORD_SHORTEST} characters.</p>
          <label htmlFor={`${id}-again`} className="mb-1.5 block text-sm font-semibold text-ink">Type it again</label>
          <PasswordInput id={`${id}-again`} value={again} maxLength={64} autoComplete="new-password"
            onChange={(event) => setAgain(event.target.value)} />
          {again !== "" && !same && again.length >= password.length && (
            <p className="mt-1.5 text-xs text-red-600">The two passwords don't match.</p>
          )}
          {problem && <div className="mt-4"><Alert tone="danger">{problem}</Alert></div>}
          {saved && <p role="status" className="mt-4 text-sm text-emerald-700">Saved.</p>}
          <div className="mt-5 flex justify-end">
            <Button type="submit" disabled={!ready}>{busy ? "Saving…" : "Save"}</Button>
          </div>
        </form>
      ) : firm.isError ? (
        <div className="mt-4"><Alert tone="danger">The firm password&apos;s status couldn&apos;t be read.</Alert></div>
      ) : null}
    </section>
  );
}
