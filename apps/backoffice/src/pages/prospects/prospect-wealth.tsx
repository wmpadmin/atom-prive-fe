import { ApiError, http } from "@atomprive/api-client";
import {
  getDownloadProspectWealthTemplateUrl,
  getDownloadProspectWealthUrl,
  getUploadProspectWealthUrl,
  getGetProspectQueryKey,
  convertProspect,
  saveWealthCurrency,
  getGetProspectDocumentsQueryKey,
  getGetProspectWealthQueryKey,
  sendProspectToCompliance,
  useGetProspectWealth,
  useListCurrencies,
  type Currency,
  type HolderWealth,
  type WealthTotals,
  type WealthView,
} from "@atomprive/api-client/backoffice";
import { Badge, Button, Dialog, Field, SelectInput, TextInput, cn, useProtectFile } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Copy, Download, Plus, Save, Send, Upload, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import { toFormErrors } from "../../lib/api-errors";
import { saveLockedFile } from "../../lib/download";
import { formatDate } from "../../lib/labels";
import { useOverrideAsk } from "../../components/override-ask";
import { useSaveOrDiscard, type LeaveAsk } from "../../components/save-or-discard";
import { WealthGrid, WealthText, type LiveTable, type SaveEntry, type SaveRegister, type TypedRow, type TypedTexts } from "./wealth-grid";
import { nameWealthTable, removeWealthTable, savedTyped, tablesOf, workOutWealth, type TypedPeriod, type WealthTable } from "./wealth-work-out-api";
import { approvedOf, decisionOf, sentAtOf, standsOf } from "./wealth-stands";
import { WealthFiles } from "./wealth-files";
export type { WealthDecision } from "./wealth-stands";

const usd = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
/** A table added on screen, before Save: no rows, so nothing in its Total yet. */
const NO_PERIODS: WealthTable["periods"] = [];
const NOTHING_YET: WealthTotals = { years: 0, earnings: 0, expenses: 0, savings: 0, equity: 0, realEstate: 0, netWorth: 0 };
const api = (url: string) => `/api${url.replace("/api", "")}`;

/**
 * The firm's Wealth Accumulation template (23 Nov 2026), a table per holder, on every prospect from the day it is
 * added: filled in bit by bit after meetings, on screen or from the Excel template uploaded. Earnings, expenses,
 * savings and net worth are worked out on the server with the corrected formulas. It goes to Compliance from here,
 * who check it as proof of the source of funds.
 */
export function ProspectWealth({ prospectId, prospectName, onLeave }: { prospectId: string; prospectName?: string; onLeave?: LeaveAsk }) {
  const wealth = useGetProspectWealth<WealthView, ApiError>(prospectId);
  const queryClient = useQueryClient();
  const view = wealth.data;
  if (wealth.isError) return <p className="text-sm text-red-700">The wealth accumulation couldn't be loaded.</p>;
  if (!view) return <p className="text-sm text-ink-muted">Loading the wealth accumulation…</p>;
  // Open from the day the prospect is added until Compliance approve it (23 Nov 2026), to a role the permission
  // matrix's Wealth accumulation sheet line gives Full access (8 Dec 2026).
  const mayChange = view.mayFill;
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
      <WealthTables prospectId={prospectId} prospectName={prospectName} view={view} editable={editable} onSaved={refresh}
        onLeave={onLeave} action={(holder) => <WealthSendButton key={holder.holderId} prospectId={prospectId} view={view} holder={holder}
          mayChange={mayChange} onSent={refresh} />} />
      <WealthStands view={view} filled={filled} />
    </div>
  );
}

/** One tab per holder (8 Dec 2026), as on Documents: name, main or joint holder, where their own table stands. */
function WealthHolderTabs({ view, chosen, onChoose, action }: {
  view: WealthView;
  chosen: WealthView["holders"][number];
  onChoose: (index: number) => void;
  /** On the right of the tabs' row, as on Documents (12 Dec 2026): Send to Compliance. */
  action?: ReactNode;
}) {
  const approved = approvedOf(view);
  return (
    <div className="-mx-5 -mt-4 mb-4 flex flex-wrap items-center gap-2 border-b border-line px-5">
      <div role="tablist" aria-label="Whose wealth table" className="flex flex-wrap">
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
      {action && <div className="ml-auto py-2">{action}</div>}
    </div>
  );
}

/**
 * The wealth table's send to Compliance (23 Nov 2026), on top of the tables since 12 Dec 2026. The send to the client to
 * sign was taken off (8 Dec 2026, the user: clients don't know of the portal yet; only the Admin signs for now). With
 * several holders it sends only the open holder's table, "Send Roger's to Compliance" as on Documents (13 Dec 2026, the
 * user: "i just clicked on send to comp on wealth sheet of roger how come guruam wealth sheet also went?"; "Yes, per
 * holder"); from 8 Dec it had sent every table filled in.
 */
function WealthSendButton({ prospectId, view, holder, mayChange, onSent }: {
  prospectId: string;
  view: WealthView;
  holder: WealthView["holders"][number];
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
    const sent = await sendProspectToCompliance(prospectId, { wealth: true, holderId: holder.holderId });
    void queryClient.invalidateQueries({ queryKey: getGetProspectDocumentsQueryKey(prospectId) });
    // The send's reply doesn't say whether the reader fills the sheet in; the table stays open to them as before
    // (12 Dec 2026: it hid Add files until the page was opened again).
    return { ...sent.wealth, mayFill: view.mayFill };
  });
  // This holder's table, filled in and not with Compliance, or rejected by them and to go again.
  const filled = holder.periods.length > 0 && (!sentAtOf(holder) || decisionOf(holder).decision === "REJECTED");
  const shown = mayChange && !approved && view.editable && filled;
  if (!shown && !problem) return null;
  const label = view.holders.length > 1 ? `Send ${holder.name}'s to Compliance` : "Send to Compliance";
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {problem && <span className="text-sm text-red-700">{problem}</span>}
      {shown && (
        <Button size="sm" disabled={busy} onClick={() => void toCompliance()}><Send aria-hidden="true" />{busy ? "Sending…" : label}</Button>
      )}
    </div>
  );
}

/** Where the wealth table stands with Compliance, under the table (23 Nov 2026): for one holder, or once approved. */
function WealthStands({ view, filled }: { view: WealthView; filled: boolean }) {
  const approved = approvedOf(view);
  if (!approved && view.holders.length !== 1) return null;
  return (
    <div className="rounded-2xl border border-line bg-white px-5 py-3 text-sm">
      <p className="text-ink-muted">
        {approved ? "Approved by Compliance."
          : decisionOf(view.holders[0]).decision === "REJECTED" ? "Rejected by Compliance."
          : decisionOf(view.holders[0]).decision === "APPROVED" ? "Approved by Compliance."
          : view.checkedAt ? `With Compliance since ${formatDate(view.checkedAt)}.`
          : filled ? "Not sent to Compliance yet."
          : "Not filled in yet."}
      </p>
    </div>
  );
}

/** The tables themselves, one holder at a time. Read-only for Compliance; editable by the desk while it is the step. */
export function WealthTables({ prospectId, prospectName, view, editable, onSaved, aside, action, reviewing, onLeave }: {
  prospectId: string;
  prospectName?: string;
  view: WealthView;
  editable: boolean;
  onSaved?: (next: WealthView) => void;
  /** Beside the heading's buttons (8 Dec 2026): Compliance's Approve and Reject, or their decision. */
  aside?: ReactNode;
  /**
   * Send to Compliance, on top as on Documents (12 Dec 2026, the user: "send to comp button jo wealth me vo upar le jao
   * jaise doc ka hai"): on the right of the holder tabs, or last of the heading's buttons for one holder. Given the open
   * holder, since 13 Dec 2026 each holder's table is sent on its own.
   */
  action?: ReactNode | ((holder: WealthView["holders"][number]) => ReactNode);
  /**
   * Compliance's reading (12 Dec 2026): supporting documents added after the table was sent marked New. Latest first
   * there (13 Dec 2026, the user: "yaha bhi last in first out lga do, time based", "doc and wealth me"; on the
   * Compliance screen only, the desk's own tab keeps the oldest years first): the rows by their years, the files by
   * when they were added.
   */
  reviewing?: boolean;
  /** The tables' Save or discard question, for the page's tabs and Next (13 Dec 2026). */
  onLeave?: LeaveAsk;
}) {
  const protect = useProtectFile();
  const [holderAt, setHolderAt] = useState(0);
  // Save (23 Nov 2026): the rows, brief profile and note on screen, all at once; since 13 Dec 2026 only then (the user:
  // "Wealth waits for Save too"), and another holder, tab or page asks Save or discard first.
  const savers = useRef(new Set<SaveEntry>());
  const register = useCallback<SaveRegister>((entry) => {
    savers.current.add(entry);
    return () => { savers.current.delete(entry); };
  }, []);
  const [saving, setSaving] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string }>();
  // Copy from (12 Dec 2026, mockup approved: "Yes, build it"): another holder's table put in this one's place, kept by
  // Save and dropped by Undo. Open to type into from the start (14 Dec 2026, the user: "WHERE IS THE option to add table
  // and row here?", then "Yes, editable copy"): their rows, tables and their names, brief profile and note come in as
  // unsaved changes, to be changed, added to and saved like any other.
  const [copy, setCopy] = useState<{ to: string; from: HolderWealth }>();
  // The brief profile and note as typed, so saving one sends the other as typed too (both go in one request).
  const typedTexts = useRef<Partial<Record<"briefProfile" | "note", string>>>({});
  const texts = useMemo<TypedTexts>(() => ({
    get: (field) => typedTexts.current[field],
    set: (field, value) => { typedTexts.current[field] = value; },
  }), []);
  const holder = view.holders[Math.min(holderAt, view.holders.length - 1)];
  // A holder's table Compliance approved is locked for good (10 Dec 2026, the user: "once something is approved … i
  // should not be able to change"); another holder's stays open until theirs is.
  const mayOpen = holder !== undefined && editable && decisionOf(holder).decision !== "APPROVED";
  const started = holder !== undefined
    && (holder.periods.length > 0 || Boolean(holder.briefProfile?.trim()) || Boolean(holder.note?.trim()));
  // Open to type into, with no Edit (14 Dec 2026, point 9): a change to a saved figure asks "Override what was saved?"
  // first, once until Save; a blank table never asks.
  const open = mayOpen;
  const override = useOverrideAsk(view.holders.length > 1 && holder ? `${holder.name}'s wealth table` : "The wealth table",
    { enabled: mayOpen && started });
  const { region: overrideRegion, dialog: overrideDialog } = override;
  // Save is grey while nothing is unsaved: drawn again after each change, once the table has taken it.
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  // A holder's tables (14 Dec 2026, the user: "Second table, same person", mockup approved): one added, renamed or
  // removed is kept on screen until Save, like a row.
  const [added, setAdded] = useState<number[]>([]);
  const [removed, setRemoved] = useState<number[]>([]);
  const [names, setNames] = useState<Record<number, string>>({});
  // Each table's rows as typed while they differ from what is saved; all the holder's tables are worked out together
  // on the server (14 Dec 2026), so the cards and net worth fill in as they are typed.
  const [typed, setTyped] = useState<Record<number, TypedRow[] | null>>({});
  const [worked, setWorked] = useState<{ tables: Map<number, LiveTable>; totals: WealthTotals } | null>(null);
  const typedIn = useCallback((table: number, rows: TypedRow[] | null) =>
    setTyped((was) => ((was[table] ?? null) === rows ? was : { ...was, [table]: rows })), []);
  const forgetTables = () => {
    setAdded([]);
    setRemoved([]);
    setNames({});
  };
  const savedTables = holder ? tablesOf(holder) : [];
  // On screen: the saved tables not taken off, then the ones added, by number.
  const tablesNow: WealthTable[] = [
    ...savedTables.filter((one) => !removed.includes(one.number)),
    ...added.filter((n) => !savedTables.some((one) => one.number === n))
      .map((n) => ({ number: n, name: null, periods: NO_PERIODS, totals: NOTHING_YET })),
  ];
  const nextTable = Math.max(0, ...savedTables.map((one) => one.number), ...added, ...removed) + 1;
  // A name counts only for a table on screen; one added and taken off again before Save leaves nothing to save.
  const tablesChanged = () => tablesNow.some((one) => !savedTables.some((was) => was.number === one.number))
    || removed.some((n) => savedTables.some((was) => was.number === n))
    || tablesNow.some((one) => one.number in names && names[one.number].trim() !== (savedTables.find((was) => was.number === one.number)?.name ?? ""));
  const changing = Object.values(typed).some(Boolean)
    || removed.some((n) => (savedTables.find((one) => one.number === n)?.periods.length ?? 0) > 0);
  const asked = useRef(0);
  useEffect(() => {
    const ask = ++asked.current;
    if (!changing || !holder) return;
    const sent: { table: number; key: string; typed: TypedPeriod }[] = [];
    for (const one of tablesNow) {
      const rows = typed[one.number] ?? one.periods.map((period) => ({ key: period.id, typed: savedTyped(period) }));
      for (const row of rows) sent.push({ table: one.number, key: row.key, typed: row.typed });
    }
    const timer = window.setTimeout(() => {
      workOutWealth(prospectId, sent.map((row) => ({ ...row.typed, tableNo: row.table }))).then((result) => {
        if (ask !== asked.current) return;
        const tables = new Map<number, LiveTable>();
        for (const one of tablesNow) {
          const byKey = new Map(sent.flatMap((row, at) => (row.table === one.number ? [[row.key, result.periods[at]] as const] : [])));
          tables.set(one.number, { byKey, totals: result.tables.find((each) => each.number === one.number)?.totals ?? NOTHING_YET });
        }
        setWorked({ tables, totals: result.totals });
      }).catch(() => undefined);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [typed, removed, added, holder, changing]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = () => window.setTimeout(redraw, 0);
  const copying = open && holder && copy?.to === holder.holderId ? copy.from : undefined;
  const saved = (next: WealthView) => onSaved?.(next);
  async function saveAll(): Promise<boolean> {
    if (!holder) return true;
    setSaving(true);
    setSaid(undefined);
    // A copy brings the currency its figures were typed in (12 Dec 2026); then new and renamed tables, so their rows go
    // into them; tables taken off last, with their rows.
    try {
      if (copying && copying.currency !== holder.currency) {
        saved(await saveWealthCurrency(prospectId, holder.holderId, { currency: copying.currency }));
      }
      for (const one of tablesNow) {
        const savedName = savedTables.find((was) => was.number === one.number)?.name ?? null;
        const isNew = !savedTables.some((was) => was.number === one.number);
        const name = (names[one.number] ?? savedName ?? "").trim() || null;
        if (isNew || name !== savedName) saved(await nameWealthTable(prospectId, holder.holderId, one.number, name));
      }
    } catch (caught) {
      const problem = toFormErrors(caught);
      setSaving(false);
      setSaid({ ok: false, text: problem.form ?? (Object.values(problem.fields).join(" ") || "The table couldn't be saved.") });
      return false;
    }
    const results = await Promise.all([...savers.current].map((entry) => entry.save()));
    if (results.every(Boolean)) {
      try {
        for (const number of removed) {
          if (savedTables.some((was) => was.number === number)) saved(await removeWealthTable(prospectId, holder.holderId, number));
        }
      } catch (caught) {
        setSaving(false);
        setSaid({ ok: false, text: toFormErrors(caught).form ?? "The table couldn't be removed." });
        return false;
      }
      forgetTables();
      setCopy(undefined);
    }
    setSaving(false);
    setSaid(results.every(Boolean) ? { ok: true, text: "Saved." } : { ok: false, text: "Some figures couldn't be saved. See the rows marked in red." });
    if (results.every(Boolean)) override.reset();
    return results.every(Boolean);
  }
  const leaving = useSaveOrDiscard(view.holders.length > 1 && holder ? `${holder.name}'s wealth table` : "The wealth table", {
    enabled: mayOpen,
    isDirty: () => Boolean(copying) || tablesChanged() || [...savers.current].some((entry) => entry.dirty()),
    save: saveAll,
    discard: () => {
      setCopy(undefined);
      setSaid(undefined);
      forgetTables();
      for (const entry of savers.current) entry.discard();
      override.reset();
      changed();
    },
  });
  useEffect(() => {
    onLeave?.(leaving.ask);
    return () => onLeave?.(null);
  }, [onLeave, leaving.ask]);
  if (!holder) return null;
  const given = typeof action === "function" ? action(holder) : action;
  // Send to Compliance sends what is saved, so unsaved figures are asked about first (13 Dec 2026); the click goes on
  // once they are saved or put back.
  const shownAction = given && (
    <span className="contents" onClickCapture={(event) => {
      const button = (event.target as HTMLElement).closest("button");
      if (!button || !leaving.isDirty()) return;
      event.preventDefault();
      event.stopPropagation();
      leaving.ask(() => button.click());
    }}>{given}</span>
  );
  // The currency goes with the copied figures (12 Dec 2026): they were typed in it.
  const currency = copying?.currency ?? holder.currency;
  const copiedTables = copying ? tablesOf(copying) : undefined;
  // Copy from: their tables in this holder's place, by number, with their names; this holder's other tables taken off.
  const pick = (from: HolderWealth) => {
    const theirs = tablesOf(from);
    const mine = tablesOf(holder);
    setSaid(undefined);
    setTyped({});
    setAdded(theirs.map((one) => one.number).filter((n) => !mine.some((was) => was.number === n)));
    setRemoved(mine.map((one) => one.number).filter((n) => n !== 1 && !theirs.some((one) => one.number === n)));
    setNames(Object.fromEntries(theirs.map((one) => [one.number, one.name ?? ""])));
    setCopy({ to: holder.holderId, from });
  };
  const copyKey = copying ? `-from-${copying.holderId}` : "";
  const choose = (at: number) => leaving.ask(() => {
    setCopy(undefined);
    setSaid(undefined);
    forgetTables();
    override.reset();
    setHolderAt(at);
  });
  const liveNow = open && changing ? worked : null;
  const t = liveNow?.totals ?? (copying ?? holder).totals;
  // The currency the table is typed in, chosen per holder (12 Dec 2026, the user: "give option to change currency also
  // here"; "Figures typed in it", "Each holder's table"); nothing is converted. Just before Send to Compliance (same
  // day: "currency picker ko next to send comp rkh do age rkhna"); read only, the heading's line says it instead.
  const picker = open && !copying ? (
    <CurrencyPicker prospectId={prospectId} holder={holder} currency={currency} onSaved={saved}
      onFailed={(text) => setSaid({ ok: false, text })} />
  ) : undefined;
  // Locked (4 Dec 2026): the sheet with the firm password until the prospect is a client, the blank template with the firm password.
  const sheetName = `Wealth accumulation - ${prospectName ?? "prospect"}.xlsx`;
  const blankName = `Wealth accumulation template - ${prospectName ?? "prospect"}.xlsx`;
  const download = () => protect({ name: sheetName, of: { prospectId }, save: () => saveLockedFile(api(getDownloadProspectWealthUrl(prospectId)), sheetName) });
  // The blank template too, as the prospect's other files (12 Dec 2026): their date of birth, else a random password.
  const template = () => protect({ name: blankName, of: { prospectId },
    save: () => saveLockedFile(api(getDownloadProspectWealthTemplateUrl(prospectId)), blankName) });
  return (
    <section ref={overrideRegion} className="rounded-2xl border border-line bg-white px-5 py-4" aria-labelledby="wealth-title"
      onInput={changed} onClick={changed}>
      {leaving.dialog}
      {overrideDialog}
      {view.holders.length > 1 && <WealthHolderTabs view={view} chosen={holder} onChoose={choose}
        action={(picker || shownAction) && <div className="flex flex-wrap items-center gap-3">{picker}{shownAction}</div>} />}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="wealth-title" className="text-base font-bold">Source of income and wealth accumulation · {holder.name}</h3>
            {copying && <Badge tone="info">Copied from {copying.name} · not saved</Badge>}
          </div>
          {!picker && <p className="text-xs text-ink-muted">All figures in {currency}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {aside}
          {open && view.holders.length > 1 && (
            <CopyFrom view={view} holder={holder} onPick={pick} />
          )}
          {/* Download icon (12 Dec 2026, the user: "put download icon here"). */}
          {mayOpen && <Button size="sm" variant="secondary" onClick={template}><Download aria-hidden="true" />Blank template</Button>}
          {open && <UploadButton prospectId={prospectId} onSaved={saved} />}
          {/* Download, not a Report menu with one choice (12 Dec 2026, the user: "yaha report ki jagah download rkho"). */}
          <Button size="sm" variant="secondary" onClick={download}><Download aria-hidden="true" />Download</Button>
          {view.holders.length <= 1 && picker}
          {view.holders.length <= 1 && shownAction}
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
        {/* Copied figures are read only until Save: a cell saves itself when it is left. */}
        <WealthText key={`profile-${holder.holderId}${copyKey}`} prospectId={prospectId} holder={holder} field="briefProfile"
          editable={open} onSaved={saved} register={register} texts={texts} seed={copying ? copying.briefProfile ?? "" : undefined} />
        {/* The holder's tables one below another (14 Dec 2026), each with its number, name, rows and Total. */}
        {tablesNow.map((one) => {
          const savedName = savedTables.find((was) => was.number === one.number)?.name ?? "";
          const onServer = savedTables.some((was) => was.number === one.number);
          const titled = open ? true : tablesNow.length > 1 || Boolean(one.name);
          return (
            <div key={`${holder.holderId}${copyKey}-t${one.number}`} className="space-y-2">
              {titled && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {open ? (
                    <label className="flex items-center gap-2">
                      <span className="text-sm font-bold text-ink">Table {one.number}</span>
                      <input aria-label={`Table ${one.number} name`} maxLength={80} value={names[one.number] ?? savedName}
                        placeholder="Name"
                        onChange={(event) => { const value = event.target.value; setNames((was) => ({ ...was, [one.number]: value })); }}
                        className="h-8 w-56 rounded-lg border border-line bg-white px-2.5 text-sm text-ink outline-none placeholder:text-slate-400 focus:border-primary-600 focus:ring-2 focus:ring-primary-600/15" />
                    </label>
                  ) : (
                    <p className="text-sm font-bold text-ink">Table {one.number}{one.name ? ` · ${one.name}` : ""}</p>
                  )}
                  {open && one.number !== 1 && (
                    <button type="button" data-override={onServer ? "" : "off"}
                      onClick={() => {
                        setSaid(undefined);
                        if (onServer) setRemoved((was) => [...was, one.number]);
                        else setAdded((was) => was.filter((n) => n !== one.number));
                        setTyped((was) => ({ ...was, [one.number]: null }));
                        setNames(({ [one.number]: _gone, ...rest }) => rest);
                      }}
                      className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-semibold text-red-700 hover:bg-red-50">
                      <X aria-hidden="true" className="size-4" />Remove table
                    </button>
                  )}
                </div>
              )}
              <WealthGrid prospectId={prospectId} holder={holder} table={one} editable={open}
                onSaved={saved} register={register} latestFirst={reviewing}
                seed={copiedTables ? copiedTables.find((each) => each.number === one.number)?.periods ?? NO_PERIODS : undefined}
                copiedFrom={copying ? { holderId: copying.holderId, name: copying.name } : undefined}
                onTyped={(rows) => typedIn(one.number, rows)} live={liveNow?.tables.get(one.number) ?? null} />
            </div>
          );
        })}
        {open && nextTable <= 20 && (
          <button type="button" onClick={() => { setSaid(undefined); setAdded((was) => [...was, nextTable]); }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-primary-300 px-3 py-2.5 text-sm font-semibold text-primary-700 hover:bg-primary-50">
            <Plus aria-hidden="true" className="size-4" />Add a table
          </button>
        )}
      </div>

      {/* Net worth = savings + equity + real estate (10 Dec 2026), worked out on the server. */}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Total savings" value={t.savings} />
        <Stat label="Equity / fixed income" value={t.equity} />
        <Stat label="Real estate" value={t.realEstate} />
      </div>
      <div className="mt-3 rounded-xl bg-primary-50 px-4 py-3">
        <p className="text-sm text-primary-700">Total net worth (approx.)</p>
        <p className="text-2xl font-bold text-primary-700 tabular-nums">{currency} {usd.format(t.netWorth)}</p>
      </div>
      <div className="mt-4">
        <WealthText key={`note-${holder.holderId}${copyKey}`} prospectId={prospectId} holder={holder} field="note"
          editable={open} onSaved={saved} register={register} texts={texts} seed={copying ? copying.note ?? "" : undefined} />
      </div>
      <WealthFiles key={`files-${holder.holderId}`} prospectId={prospectId} holder={holder} approved={approvedOf(view)} open={open}
        reviewing={reviewing} onSaved={saved} />
      {mayOpen && (
        <div className="mt-4 flex items-center justify-end gap-3">
          {said && <span className={cn("text-sm", said.ok ? "text-emerald-700" : "text-red-700")}>{said.text}</span>}
          {copying && <Button variant="secondary" disabled={saving}
            onClick={() => { setSaid(undefined); setCopy(undefined); forgetTables(); override.reset(); }}>Undo</Button>}
          {/* Normal height, a little wider than normal (12 Dec 2026, the user: "save button ki width thori kam kro", then
              "length thori badi krdo"). Grey while nothing is unsaved; no Edit since 14 Dec 2026 (point 9). */}
          <Button className="px-6" disabled={saving || !open || !leaving.isDirty()} onClick={() => void saveAll()}><Save aria-hidden="true" />{saving ? "Saving…" : "Save"}</Button>
        </div>
      )}
    </section>
  );
}


function Stat({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={cn("rounded-lg px-3 py-2", strong ? "bg-primary-50" : "bg-canvas")}>
      <p className={cn("text-xs", strong ? "text-primary-700" : "text-ink-muted")}>{label}</p>
      <p className={cn("text-lg font-bold tabular-nums", strong && "text-primary-700")}>{usd.format(value)}</p>
    </div>
  );
}

/** The currency a holder's table is typed in, from the firm's list; saved as soon as it is picked (12 Dec 2026). */
function CurrencyPicker({ prospectId, holder, currency, onSaved, onFailed }: {
  prospectId: string;
  holder: HolderWealth;
  currency: string;
  onSaved: (next: WealthView) => void;
  onFailed: (text: string) => void;
}) {
  const currencies = useListCurrencies<Currency[], ApiError>();
  const [busy, setBusy] = useState(false);
  const codes = currencies.data ?? [];
  const listed = codes.some((one) => one.code === currency) ? codes : [{ code: currency, name: currency } as Currency, ...codes];
  async function pick(code: string) {
    if (code === currency) return;
    setBusy(true);
    try {
      onSaved(await saveWealthCurrency(prospectId, holder.holderId, { currency: code }));
    } catch (caught) {
      const problem = toFormErrors(caught);
      onFailed(problem.fields.currency ?? problem.form ?? "The currency couldn't be changed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <label className="flex items-center gap-2 text-xs text-ink-muted">
      Currency
      <SelectInput id={`wealth-currency-${holder.holderId}`} value={currency} disabled={busy} className="h-8 w-52 text-xs"
        onChange={(event) => void pick(event.target.value)}>
        {listed.map((one) => <option key={one.code} value={one.code}>{one.code} · {one.name}</option>)}
      </SelectInput>
    </label>
  );
}

/**
 * Copy from (8 Dec 2026, the client): another holder's periods, brief profile and note, in place of this holder's.
 * 12 Dec 2026, the user ("copy from button bhut odd lg raha hai … dropdown me sab k name ho … select kru toh data aa
 * jaye, save kru fr save ho jaye"): one button opening the other holders' names; a pick only shows their table here.
 */
function CopyFrom({ view, holder, onPick }: {
  view: WealthView;
  holder: HolderWealth;
  onPick: (from: HolderWealth) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const sources = view.holders.filter((one) => one.holderId !== holder.holderId);
  if (sources.length === 0) return null;
  return (
    <div ref={box} className="relative">
      {/* Replaces the table, so a saved one asks first (14 Dec 2026, point 9). */}
      <Button size="sm" variant="secondary" onClick={() => setOpen((now) => !now)} aria-haspopup="menu" aria-expanded={open}
        data-override={open ? "off" : ""}>
        <Copy aria-hidden="true" />Copy from
        <ChevronDown aria-hidden="true" className={cn("transition", open && "rotate-180")} />
      </Button>
      {open && (
        <div role="menu" aria-label={`Copy ${holder.name}'s table from`}
          className="absolute top-full right-0 z-30 mt-1.5 w-64 rounded-xl border border-line bg-white p-1.5 shadow-xl">
          {sources.map((one) => (
            <button key={one.holderId} type="button" role="menuitem" onClick={() => { setOpen(false); onPick(one); }}
              className="flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-primary-50 hover:text-primary-700">
              <span className="truncate text-sm font-semibold">{one.name}</span>
              <span className="shrink-0 text-xs text-ink-muted">{one.primary ? "main holder" : "joint holder"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * The template filled in by hand, uploaded: each holder's sheet with anything on it replaces what they had. Every
 * problem comes back naming its sheet and row, and nothing is saved until the file reads cleanly.
 */
/** Upload filled template: every holder's sheet in the file fills that holder's table. Also on Documents (8 Dec 2026). */
export function UploadButton({ prospectId, onSaved }: { prospectId: string; onSaved: (next: WealthView) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState(false);
  // A file locked with a password the server can't open, a random one (12 Dec 2026, the user: "Upload asks the
  // password"): asked for, and the file sent again with it.
  const [locked, setLocked] = useState<{ file: File; password: string; error?: string }>();
  async function upload(file: File, password?: string) {
    setBusy(true);
    setProblem(undefined);
    setDone(false);
    try {
      const form = new FormData();
      form.append("file", file);
      if (password) form.append("password", password);
      onSaved(await http<WealthView>(getUploadProspectWealthUrl(prospectId), { method: "POST", body: form }));
      setLocked(undefined);
      setDone(true);
    } catch (caught) {
      const said = toFormErrors(caught);
      if (said.fields.password) {
        setLocked({ file, password: password ?? "", error: password ? said.fields.password : undefined });
      } else {
        setLocked(undefined);
        setProblem(said.form ?? (Object.values(said.fields).join(" ") || "That file couldn't be uploaded."));
      }
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return (
    <>
      <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden"
        aria-label="Filled-in wealth accumulation template" onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); }} />
      <Button size="sm" variant="secondary" disabled={busy} onClick={() => input.current?.click()} data-override="">
        <Upload aria-hidden="true" />{busy ? "Uploading…" : "Upload filled template"}
      </Button>
      {problem && (
        <Dialog open onClose={() => setProblem(undefined)} title="The template couldn't be read" description="Nothing was saved. Put these right and upload it again.">
          <p className="text-sm whitespace-pre-line text-red-800">{problem}</p>
          <div className="mt-4 flex justify-end"><Button onClick={() => setProblem(undefined)}>OK</Button></div>
        </Dialog>
      )}
      {locked && (
        <Dialog open onClose={() => setLocked(undefined)} title="Password" description={locked.file.name}>
          <form onSubmit={(event) => { event.preventDefault(); if (locked.password.trim()) void upload(locked.file, locked.password.trim()); }}>
            <Field id="wealth-upload-password" label="Password" required error={locked.error}>
              <TextInput id="wealth-upload-password" autoComplete="off" autoFocus value={locked.password}
                onChange={(event) => setLocked({ ...locked, password: event.target.value, error: undefined })} />
            </Field>
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setLocked(undefined)}>Cancel</Button>
              <Button type="submit" disabled={busy || !locked.password.trim()}><Upload aria-hidden="true" />{busy ? "Uploading…" : "Upload"}</Button>
            </div>
          </form>
        </Dialog>
      )}
      {done && <span role="status" className="self-center text-xs font-semibold text-emerald-700">Filled in from the template.</span>}
    </>
  );
}
