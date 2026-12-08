import { ApiError } from "@atomprive/api-client";
import {
  getDownloadProspectWealthTemplateUrl,
  getDownloadProspectWealthUrl,
  getGetProspectQueryKey,
  convertProspect,
  getGetProspectDocumentsQueryKey,
  getGetProspectWealthQueryKey,
  sendProspectToCompliance,
  uploadProspectWealth,
  useGetProspectWealth,
  type WealthView,
} from "@atomprive/api-client/backoffice";
import { Button, Dialog, cn, useProtectFile } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { FileSpreadsheet, Save, Send, Upload } from "lucide-react";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { toFormErrors } from "../../lib/api-errors";
import { saveLockedFile } from "../../lib/download";
import { formatDate } from "../../lib/labels";
import { WealthGrid, WealthText, type SaveRegister } from "./wealth-grid";
import { ReportMenu } from "../layout/report";

const usd = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const api = (url: string) => `/api${url.replace("/api", "")}`;

/**
 * The firm's Wealth Accumulation template (23 Nov 2026), a table per holder, on every prospect from the day it is
 * added: filled in bit by bit after meetings, on screen or from the Excel template uploaded. Earnings, expenses,
 * savings and net worth are worked out on the server with the corrected formulas. It goes to Compliance from here,
 * who check it as proof of the source of funds.
 */
export function ProspectWealth({ prospectId, prospectName, mayChange }: { prospectId: string; prospectName?: string; mayChange: boolean }) {
  const wealth = useGetProspectWealth<WealthView, ApiError>(prospectId);
  const queryClient = useQueryClient();
  const view = wealth.data;
  if (wealth.isError) return <p className="text-sm text-red-700">The wealth accumulation couldn't be loaded.</p>;
  if (!view) return <p className="text-sm text-ink-muted">Loading the wealth accumulation…</p>;
  // Open from the day the prospect is added until Compliance approve it (23 Nov 2026).
  const editable = mayChange && view.editable;
  const refresh = (next: WealthView) => {
    queryClient.setQueryData(getGetProspectWealthQueryKey(prospectId), next);
    void queryClient.invalidateQueries({ queryKey: getGetProspectQueryKey(prospectId) });
  };
  // Each holder's table is a document of its own (8 Dec 2026): any filled in and not with Compliance can go, and one
  // Compliance rejected goes again.
  const filled = view.holders.some((one) => one.periods.length > 0 && (!sentAtOf(one) || decisionOf(one).decision === "REJECTED"));

  return (
    <div className="space-y-4">
      <WealthTables prospectId={prospectId} prospectName={prospectName} view={view} editable={editable} onSaved={refresh} />
      <WealthSend prospectId={prospectId} view={view} filled={filled} mayChange={mayChange} onSent={refresh} />
    </div>
  );
}

/** When a holder's table last went to Compliance (8 Dec 2026). Read by shape until the API client is next generated. */
const sentAtOf = (holder: WealthView["holders"][number]) => (holder as { sentAt?: string | null }).sentAt ?? null;

/** Compliance's decision on a holder's table since it was last sent (8 Dec 2026). Read by shape, as above. */
export type WealthDecision = { decision?: "APPROVED" | "REJECTED" | null; decidedAt?: string | null; decidedBy?: string | null; reason?: string | null };
const decisionOf = (holder: WealthView["holders"][number]) => holder as WealthView["holders"][number] & WealthDecision;

/** Where one holder's table stands (8 Dec 2026), for their tab and the send. */
function standsOf(holder: WealthView["holders"][number], approved: boolean): { label: string; tone: string } {
  const decided = decisionOf(holder).decision;
  if (approved || decided === "APPROVED") return { label: "Approved", tone: "bg-emerald-50 text-emerald-700" };
  if (decided === "REJECTED") return { label: "Rejected", tone: "bg-red-50 text-red-700" };
  if (sentAtOf(holder)) return { label: "With Compliance", tone: "bg-primary-50 text-primary-700" };
  return { label: holder.periods.length > 0 ? "Not sent" : "Not filled", tone: "bg-amber-50 text-amber-800" };
}

/** Compliance have approved the tables: the agreement stages and the Admin's sign-off. */
const approvedOf = (view: WealthView) =>
  view.stage === "AGREEMENT_PENDING" || view.stage === "ONBOARDED" || (view.stage as string) === "ADMIN_REVIEW";

/** One tab per holder (8 Dec 2026), as on Documents: name, main or joint holder, where their own table stands. */
function WealthHolderTabs({ view, chosen, onChoose }: {
  view: WealthView;
  chosen: WealthView["holders"][number];
  onChoose: (index: number) => void;
}) {
  const approved = approvedOf(view);
  return (
    <div role="tablist" aria-label="Whose wealth table" className="-mx-5 -mt-4 mb-4 flex flex-wrap border-b border-line px-5">
      {view.holders.map((one, i) => {
        const on = one.holderId === chosen.holderId;
        const stands = standsOf(one, approved);
        return (
          <button key={one.holderId} type="button" role="tab" aria-selected={on} onClick={() => onChoose(i)}
            className={cn("-mb-px border-b-[3px] px-4 pt-3 pb-2.5 text-left",
              on ? "border-primary-600" : "border-transparent hover:border-line")}>
            <span className={cn("block text-sm font-bold", on ? "text-primary-700" : "text-ink-soft")}>{one.name}</span>
            <span className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted">
              <span>{one.primary ? "main holder" : "joint holder"} ·</span>
              <span className={cn("rounded-md px-1.5 py-px font-semibold", stands.tone)}>{stands.label}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Where the wealth table stands, and its send to Compliance (23 Nov 2026). The send to the client to sign was taken
 * off (8 Dec 2026, the user: clients don't know of the portal yet; only the Admin signs for now). With
 * several holders, where each holder's own table stands (8 Dec 2026); Send to Compliance sends every one filled in.
 */
function WealthSend({ prospectId, view, filled, mayChange, onSent }: {
  prospectId: string;
  view: WealthView;
  filled: boolean;
  mayChange: boolean;
  onSent: (next: WealthView) => void;
}) {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const approved = approvedOf(view);
  const run = async (work: () => Promise<WealthView>) => {
    setBusy(true);
    setProblem(undefined);
    try {
      onSent(await work());
    } catch (caught) {
      setProblem(toFormErrors(caught).form ?? "That couldn't be sent.");
    } finally {
      setBusy(false);
    }
  };
  const toCompliance = () => run(async () => {
    // Not set up yet: sending sets the prospect's documents and checks up first, as the first document does.
    if (!view.stage) await convertProspect(prospectId);
    const sent = await sendProspectToCompliance(prospectId, { wealth: true });
    void queryClient.invalidateQueries({ queryKey: getGetProspectDocumentsQueryKey(prospectId) });
    return sent.wealth;
  });
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white px-5 py-3 text-sm">
      <div className="space-y-0.5">
        {(approved || view.holders.length === 1) && (
          <p className="text-ink-muted">
            {approved ? "Approved by Compliance."
              : decisionOf(view.holders[0]).decision === "REJECTED" ? "Rejected by Compliance."
              : decisionOf(view.holders[0]).decision === "APPROVED" ? "Approved by Compliance."
              : view.checkedAt ? `With Compliance since ${formatDate(view.checkedAt)}.`
              : filled ? "Not sent to Compliance yet."
              : "Not filled in yet."}
          </p>
        )}
        {problem && <p className="text-red-700">{problem}</p>}
      </div>
      {mayChange && !approved && view.editable && filled && (
        <Button disabled={busy} onClick={() => void toCompliance()}><Send aria-hidden="true" />{busy ? "Sending…" : "Send to Compliance"}</Button>
      )}
    </div>
  );
}

/** The tables themselves, one holder at a time. Read-only for Compliance; editable by the desk while it is the step. */
export function WealthTables({ prospectId, prospectName, view, editable, onSaved, aside }: {
  prospectId: string;
  prospectName?: string;
  view: WealthView;
  editable: boolean;
  onSaved?: (next: WealthView) => void;
  /** Beside the heading's buttons (8 Dec 2026): Compliance's Approve and Reject, or their decision. */
  aside?: ReactNode;
}) {
  const protect = useProtectFile();
  const [holderAt, setHolderAt] = useState(0);
  // Save (23 Nov 2026): the rows, brief profile and note on screen, all at once; each still saves on leaving it too.
  const savers = useRef(new Set<() => Promise<boolean>>());
  const register = useCallback<SaveRegister>((save) => {
    savers.current.add(save);
    return () => { savers.current.delete(save); };
  }, []);
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string }>();
  const holder = view.holders[Math.min(holderAt, view.holders.length - 1)];
  if (!holder) return null;
  async function saveAll() {
    setSaving(true);
    setSaid(undefined);
    const results = await Promise.all([...savers.current].map((save) => save()));
    setSaving(false);
    setSaid(results.every(Boolean) ? { ok: true, text: "Saved." } : { ok: false, text: "Some figures couldn't be saved. See the rows marked in red." });
  }
  const saved = (next: WealthView) => onSaved?.(next);
  const t = holder.totals;
  // Locked (4 Dec 2026): the sheet with the firm password until the prospect is a client, the blank template with the firm password.
  const sheetName = `Wealth accumulation - ${prospectName ?? "prospect"}.xlsx`;
  const blankName = `Wealth accumulation template - ${prospectName ?? "prospect"}.xlsx`;
  const download = () => protect({ name: sheetName, of: { prospectId }, save: () => saveLockedFile(api(getDownloadProspectWealthUrl(prospectId)), sheetName) });
  const template = () => protect({ name: blankName, save: () => saveLockedFile(api(getDownloadProspectWealthTemplateUrl(prospectId)), blankName) });
  return (
    <section className="rounded-2xl border border-line bg-white px-5 py-4" aria-labelledby="wealth-title">
      {view.holders.length > 1 && <WealthHolderTabs view={view} chosen={holder} onChoose={setHolderAt} />}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id="wealth-title" className="text-base font-bold">Source of income and wealth accumulation · {holder.name}</h3>
          <p className="text-xs text-ink-muted">All figures in USD</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {aside}
          {editable && <Button size="sm" variant="secondary" onClick={template}><FileSpreadsheet aria-hidden="true" />Blank template</Button>}
          {editable && <UploadButton prospectId={prospectId} onSaved={saved} />}
          <ReportMenu size="sm" excelOnly busy={null} problem={null} onPick={download} />
        </div>
      </div>

      {/* Compliance's decision (8 Dec 2026): a reject's reason until the desk sends it again, an approval's remark. */}
      {decisionOf(holder).decision && (
        <div className={cn("mt-3 rounded-xl border px-4 py-2.5 text-sm", decisionOf(holder).decision === "REJECTED"
          ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800")}>
          <p><span className="font-semibold">{decisionOf(holder).decision === "REJECTED" ? "Rejected" : "Approved"} by Compliance</span>
            {decisionOf(holder).decidedAt && <> · {formatDate(decisionOf(holder).decidedAt as string)}</>}
            {decisionOf(holder).decidedBy && <> · {decisionOf(holder).decidedBy}</>}</p>
          {decisionOf(holder).reason && <p className="whitespace-pre-line">{decisionOf(holder).reason}</p>}
        </div>
      )}

      <div className="mt-4 space-y-4">
        <WealthText key={`profile-${holder.holderId}`} prospectId={prospectId} holder={holder} field="briefProfile" editable={editable} onSaved={saved} register={register} />
        <WealthGrid key={holder.holderId} prospectId={prospectId} holder={holder} editable={editable} onSaved={saved} register={register} />
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total savings" value={t.savings} />
        <Stat label="Equity / fixed income" value={t.equity} />
        <Stat label="Real estate" value={t.realEstate} />
        <Stat label="Cash and other" value={t.cashAndOther} warn={t.cashAndOther < 0} />
      </div>
      <div className="mt-3 rounded-xl bg-primary-50 px-4 py-3">
        <p className="text-sm text-primary-700">Total net worth (approx.)</p>
        <p className="text-2xl font-bold text-primary-700 tabular-nums">USD {usd.format(t.netWorth)}</p>
      </div>
      {t.cashAndOther < 0 && (
        <p className="mt-2 text-xs text-amber-800">
          Equity and real estate come to more than the savings worked out. Check the periods, or note where the rest came from.
        </p>
      )}
      <div className="mt-4">
        <WealthText key={`note-${holder.holderId}`} prospectId={prospectId} holder={holder} field="note" editable={editable} onSaved={saved} register={register} />
      </div>
      {editable && (
        <div className="mt-4 flex items-center justify-end gap-3">
          {said && <span className={cn("text-sm", said.ok ? "text-emerald-700" : "text-red-700")}>{said.text}</span>}
          <Button size="lg" disabled={saving} onClick={() => void saveAll()}><Save aria-hidden="true" />{saving ? "Saving…" : "Save"}</Button>
        </div>
      )}
    </section>
  );
}


function Stat({ label, value, strong, warn }: { label: string; value: number; strong?: boolean; warn?: boolean }) {
  return (
    <div className={cn("rounded-lg px-3 py-2", strong ? "bg-primary-50" : "bg-canvas")}>
      <p className={cn("text-xs", strong ? "text-primary-700" : "text-ink-muted")}>{label}</p>
      <p className={cn("text-lg font-bold tabular-nums", strong && "text-primary-700", warn && "text-amber-800")}>{usd.format(value)}</p>
    </div>
  );
}



/**
 * The template filled in by hand, uploaded: each holder's sheet with anything on it replaces what they had. Every
 * problem comes back naming its sheet and row, and nothing is saved until the file reads cleanly.
 */
function UploadButton({ prospectId, onSaved }: { prospectId: string; onSaved: (next: WealthView) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState(false);
  async function upload(file: File) {
    setBusy(true);
    setProblem(undefined);
    setDone(false);
    try {
      onSaved(await uploadProspectWealth(prospectId, { file }));
      setDone(true);
    } catch (caught) {
      const said = toFormErrors(caught);
      setProblem(said.form ?? (Object.values(said.fields).join(" ") || "That file couldn't be uploaded."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <>
      <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden"
        aria-label="Filled-in wealth accumulation template" onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => input.current?.click()}>
        <Upload aria-hidden="true" />{busy ? "Uploading…" : "Upload filled template"}
      </Button>
      {problem && (
        <Dialog open onClose={() => setProblem(undefined)} title="The template couldn't be read" description="Nothing was saved. Put these right and upload it again.">
          <p className="text-sm whitespace-pre-line text-red-800">{problem}</p>
          <div className="mt-4 flex justify-end"><Button onClick={() => setProblem(undefined)}>OK</Button></div>
        </Dialog>
      )}
      {done && <span role="status" className="self-center text-xs font-semibold text-emerald-700">Filled in from the template.</span>}
    </>
  );
}
