import { ApiError, http } from "@atomprive/api-client";
import {
  getGetOnboardingCaseQueryKey,
  saveOnboardingDraft,
  useGetOnboardingCase,
  useGetProspect,
  useGetProspectAgreement,
  type CaseDetail,
  type OnboardingApplication,
  type ProspectDetail,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, cn, useProtectFile } from "@atomprive/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Download, FileText, Maximize2, Minimize2, PenLine, Save } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useStaffUser } from "../../auth/session";
import { useOverrideAsk } from "../../components/override-ask";
import { useSaveOrDiscard, type LeaveAsk } from "../../components/save-or-discard";
import { saveLockedPaper } from "../../lib/download";
import { formatDateTime } from "../../lib/labels";
import { hasAnyAuthority } from "../../lib/permissions";
import { reviewApplication, toForm, type FormApplication } from "../onboarding/application";
import { SENTENCE_LABELS } from "../onboarding/onboarding-wizard";
import { useLockedPaper } from "../onboarding/locked-paper";
import {
  CertAgreedProvider,
  CertEditProvider,
  CertStepProvider,
  FirmSignedProvider,
  OnboardingPdf,
  SelfCertificationPages,
} from "../onboarding/onboarding-print";
import { agreementFieldsUrl, fillFromAgreements, useAllAgreementValues } from "./agreement-copy";
import { filled, type AgreementValues } from "./agreement-docx";
import type { AgreementState } from "./agreement-send";
import { certQuestions, fillFromOnboardDetails } from "./self-cert-question-list";
import { CertQuestionBody } from "./self-cert-questions";
import { StepButtons, StepParts } from "./form-steps";
import { firmSignatures, formsByKey, useSelfCertifications } from "./self-cert-forms";
import { prospectFormsKey } from "./prospect-forms-api";
import { drawAgreement } from "./agreement-download";
import { AgreementForm } from "./agreement-form";
import { closedOn, emptyKeys, formOf, mustBlankKeys, valuesOf, type FormItem, type Opened } from "./agreement-form-read";
import { fillFromOnboarding, fromForms, mustBoxes } from "./agreement-fill";
import "./agreement-word.css";

/**
 * The firm's Word agreement on a prospect's Investment Advisory Agreement tab (25 Nov 2026): the Individual agreement for
 * an individual or joint prospect, the Entity one for an entity, drawn from the Word file itself. Every field in it is
 * typed in or ticked in place by the RM, Operations or the Admin, each change kept as it is made, until the Admin signs;
 * Download Word gives the firm's file with what was typed written into its own fields. Since 10 Dec 2026 it is taken a
 * page at a time, as the onboarding pop-up asks (the user: "next next kr k"), each page exactly as the file has it, every
 * word kept. View the agreement (every page at once) was taken off, and Download Word put at the top of the tab's right
 * column, on 12 Dec 2026 at the user's word. Each account holder's own since 14 Dec 2026: filled from their own Onboard
 * details, and a joint holder's boxes not about the person (the date, Schedule 4's Investment Advisor email, Schedules 5
 * and 8) start from the main holder's while empty (the user: "Yes, build it").
 */
type AgreementFieldsView = {
  kind: "INDIVIDUAL" | "ENTITY";
  values: AgreementValues;
  editable: boolean;
  changedAt: string | null;
  changedBy: string | null;
};

const fieldsKey = (prospectId: string, kind: string, holderId: string | null) =>
  ["prospect-agreement-fields", prospectId, kind, holderId] as const;

/** The parts of the agreement that are the account's, not one holder's (14 Dec 2026): fees, and the platform. */
const SHARED_PARTS: ReadonlySet<string> = new Set(["Schedule 5", "Schedule 8"]);

/**
 * The boxes a joint holder's agreement takes from the main holder's while they are empty (14 Dec 2026, the user: "Yes,
 * build it" on "boxes not about the person start from the main holder's"): the date ("Dated this ① Day of ②"), Schedule
 * 4's Investment Advisor email (its Client and their email are the holder's own), and every box of Schedules 5 and 8.
 */
function sharedKeys(pages: AgreementPage[], forms: FormItem[][]): Set<string> {
  const keys = new Set(["t0", "t1"]);
  pages.forEach((page, drawn) => {
    for (const item of forms[drawn] ?? []) {
      if (SHARED_PARTS.has(page.part)) keysOf(item).forEach((key) => keys.add(key));
      else if (page.part === "Schedule 4" && item.kind === "text" && /^Investment Advisor/i.test(item.label)) keys.add(item.key);
    }
  });
  return keys;
}

/** Every box of one of a page's form items. */
function keysOf(item: FormItem): string[] {
  switch (item.kind) {
    case "heading": return [];
    case "text": return [item.key];
    case "sentence": return item.keys;
    case "ticks": return item.boxes.map((box) => box.key);
    case "grid": return item.rows.flatMap((row) => row.cells.flatMap((cell) => ("key" in cell ? [cell.key] : [])));
  }
}


const NONE: ReadonlySet<string> = new Set();

/** A box's value as compared for unsaved changes: nothing, an empty box and an unticked box are all the same. */
const held = (value: string | boolean | undefined | null) => (value === undefined || value === null || value === false ? "" : value);

export function AgreementWord({ prospectId, entity, signed, sent = false, holderId = null, holderIndex = 0, holderName = null,
  clientName = null, mainHolderId = null, beside, onBlank, onFlush, onDownload, onLeave }: {
  prospectId: string;
  entity: boolean;
  signed: boolean;
  /** Whose agreement it is (14 Dec 2026, one per account holder); null for the main holder's, as the server reads it. */
  holderId?: string | null;
  /** Their place on the onboarding details, which fills their empty boxes. */
  holderIndex?: number;
  /** A joint holder's name, which names their downloaded file; null names it after the prospect. */
  holderName?: string | null;
  /** A trust's: whose name its agreement is in, its trustee's (29 Dec 2026). */
  clientName?: string | null;
  /** The main holder's agreement, for a joint holder's boxes not about the person; null for the main holder's own. */
  mainHolderId?: string | null;
  /** Shown after the title: the holders' buttons in a joint account. */
  beside?: ReactNode;
  /** With the Admin (11 Dec 2026): locked until signed or sent back. */
  sent?: boolean;
  /** What is blank on the whole agreement, told as it is drawn and as it is typed into. */
  onBlank?: (blank: number) => void;
  /** Given a way to wait until whatever is being saved is kept: run before it is sent to the Admin. */
  onFlush?: (flush: () => Promise<void>) => void;
  /** Given the agreement's Save-or-discard question (13 Dec 2026), asked before the page's tabs, Send or Download move on. */
  onLeave?: LeaveAsk;
  /** Given Download Word once the file is drawn (12 Dec 2026): the tab shows it at the top of its right column. */
  onDownload?: (download: (() => void) | null) => void;
}) {
  const kind = entity ? "ENTITY" : "INDIVIDUAL";
  const queryClient = useQueryClient();
  const prospect = useGetProspect<ProspectDetail, ApiError>(prospectId);
  const name = holderName ?? prospect.data?.prospect.fullName ?? "client";
  const fields = useQuery<AgreementFieldsView, ApiError>({
    queryKey: fieldsKey(prospectId, kind, holderId),
    queryFn: () => http<AgreementFieldsView>(agreementFieldsUrl(prospectId, entity, holderId)),
    // Drawn once from what was kept; typing then keeps its own copy, so a refetch never redraws the file under it.
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });
  const loaded = fields.data !== undefined;
  const mayChange = fields.data?.editable ?? false;
  // The onboarding details, read on every desk: they fill the empty boxes and say which boxes must be filled.
  const caseId = prospect.data?.onboardingCaseId ?? null;
  const onboardingCase = useGetOnboardingCase<CaseDetail, ApiError>(caseId ?? "", { query: { enabled: Boolean(caseId) } });
  // The risk profile as the Forms tab holds it, which Compliance approved (15 Dec 2026, the user: "riskabilit should come
  // from forms only as it is approved by comp and also not allowed to change"): those boxes are filled from it and read
  // only, the picked ones in blue ("All choices, picked in blue").
  const formsValues = useMemo(() => (onboardingCase.data ? fromForms(toForm(onboardingCase.data.application), entity, holderIndex) : null),
    [onboardingCase.data, entity, holderIndex]);
  const fixed = useMemo<ReadonlySet<string>>(() => new Set(Object.keys(formsValues ?? {})), [formsValues]);
  // The boxes that must be filled (13 Dec 2026): as Onboard details insists. Marked * for whoever fills it in; not those
  // the Forms tab fills, which nobody types in here.
  const must = useMemo(() => {
    if (!onboardingCase.data) return NONE;
    const all = mustBoxes(toForm(onboardingCase.data.application), entity, holderIndex);
    return new Set([...all].filter((key) => !fixed.has(key)));
  }, [onboardingCase.data, entity, holderIndex, fixed]);
  const mustKnown = onboardingCase.data !== undefined;
  const paper = useRef<HTMLDivElement>(null);
  const original = useRef<Blob | null>(null);
  // What is on screen, and what the server holds: the two differ by what is typed and not saved yet.
  const values = useRef<AgreementValues>({});
  const savedValues = useRef<AgreementValues>({});
  const inFlight = useRef(new Set<Promise<unknown>>());
  const [drawing, setDrawing] = useState<"loading" | "ready" | "failed">("loading");
  const [saving, setSaving] = useState(0);
  const [saved, setSaved] = useState<{ at: string | null; by: string | null } | null>(null);
  const [problem, setProblem] = useState<string>();
  const protect = useProtectFile();
  // The file's own pages, each with the part of the agreement it belongs to (10 Dec 2026), and which one is shown.
  const [drawnPages, setPages] = useState<AgreementPage[]>([]);
  const [at, setAt] = useState(0);
  // Each page's blanks as a form (12 Dec 2026, mockup approved: "Yes, build it"): typed into here, written into the
  // page too; the page itself shown read only on "See this page", or when it has nothing to fill in.
  const [forms, setForms] = useState<FormItem[][]>([]);
  const [typed, setTyped] = useState<AgreementValues>({});
  // How far Add row and Add name have opened each list (13 Dec 2026); a row opened and left empty closes next time.
  const [opened, setOpened] = useState<Opened>({});
  // The pages taken step by step, each with its place among the drawn ones (`drawn`) and what is blank on it: only the
  // boxes that must be filled and are empty (13 Dec 2026, the user: "haan sirf must wale count kro"), a question without
  // a tick once. Until the onboarding details are read (or where they can't be), every empty box, less a list's rows not
  // opened ("Don't count them"). Schedule 2(A), the company's sheet, is left out for an individual (13 Dec 2026, the
  // user: "then dont show that tab for him"): not shown, not stepped through, not counted; the download still has the
  // whole file.
  const pages = useMemo(() => drawnPages.flatMap((page, drawn) => {
    if (!entity && page.part === "Schedule 2(A)") return [];
    const items = forms[drawn] ?? [];
    const closed = mustKnown ? [] : closedOn(items, typed, opened);
    // The blanks themselves too, in the page's order, for "Go to first blank" (14 Dec 2026).
    const blankKeys = mustKnown ? mustBlankKeys(items, typed, must) : emptyKeys(items, typed, closed);
    const blank = mustKnown ? blankKeys.length : Math.max(0, page.blank - closed.length);
    return [{ ...page, drawn, blank, blankKeys }];
  }), [drawnPages, forms, typed, opened, entity, must, mustKnown]);
  const shownSection = pages[at]?.drawn ?? -1;
  const [seePage, setSeePage] = useState(false);
  // "Go to first blank" (14 Dec 2026, the user: "when i click on incomplete it should take me to the field that is
  // incomplete"): the blank last gone to, after which "Next blank" goes on, and the box to put the cursor in once its
  // page is drawn (`n` so the same box can be gone to again).
  const [lastBlank, setLastBlank] = useState<{ page: number; key: string | null } | null>(null);
  const [jump, setJump] = useState<{ key: string | null; n: number } | null>(null);
  const [lastKey, setLastKey] = useState<string | null>(null);
  // Full screen (12 Dec 2026, the user: "let them do full s reen for aggremet to see them properly"; the whole screen,
  // browser bars too): the agreement alone, its steps, typing and saving as on the tab. Esc brings it back.
  const sheet = useRef<HTMLElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const node = sheet.current;
    const follow = () => setFull(node !== null && document.fullscreenElement === node);
    document.addEventListener("fullscreenchange", follow);
    return () => {
      document.removeEventListener("fullscreenchange", follow);
      // Left full screen when the tab is left.
      if (node && document.fullscreenElement === node) void document.exitFullscreen().catch(() => undefined);
    };
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void sheet.current?.requestFullscreen().catch(() => undefined);
  };

  // Save (13 Dec 2026, the user: "Yes, add them", as on Onboard details and Wealth): typing stays on screen until Save. A
  // page move, the page's tabs, Download and Send to the Admin ask Save or discard first ("Ask Save or discard"). What is
  // filled from Onboard details is still kept at once: nobody typed it. No Edit since 14 Dec 2026 (point 9): open to type
  // into, and changing a saved box asks "Override what was saved?" first, once until Save.
  const writing = mayChange;
  const override = useOverrideAsk("The agreement", { enabled: mayChange });
  const { region: overrideRegion, dialog: overrideDialog } = override;
  // One box kept on the server; false when it couldn't be, and the reason is shown.
  const put = (key: string, value: string | boolean): Promise<boolean> => {
    setSaving((now) => now + 1);
    const saving: Promise<boolean> = http<AgreementFieldsView>(`/api/backoffice/prospects/${prospectId}/agreement/fields`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      // The holder is named only when known, so the main holder's agreement is saved as before.
      body: JSON.stringify(holderId ? { kind, key, value, holderId } : { kind, key, value }),
    })
      .then((view) => {
        savedValues.current = { ...view.values, [key]: value };
        setSaved({ at: view.changedAt, by: view.changedBy });
        setProblem(undefined);
        // Kept for the next time the tab is opened, which draws from it.
        queryClient.setQueryData<AgreementFieldsView>(fieldsKey(prospectId, kind, holderId), { ...view, values: { ...savedValues.current } });
        // The Self-Certification Form and the send panel read what the agreement holds (11 Dec 2026).
        void queryClient.invalidateQueries({ queryKey: ["agreement-values", prospectId] });
        return true;
      })
      .catch((caught: unknown) => {
        setProblem(caught instanceof ApiError ? caught.message : "That couldn't be saved.");
        return false;
      })
      .finally(() => {
        setSaving((now) => now - 1);
        inFlight.current.delete(saving);
      });
    inFlight.current.add(saving);
    return saving;
  };
  // Every box typed into and not saved yet; once kept, a change to a saved box asks again.
  const saveAll = async () => {
    const kept = await saveKeys(unsaved());
    if (kept) override.reset();
    return kept;
  };
  // The boxes typed into and not saved yet.
  const unsaved = () => Object.keys(values.current).filter((key) => held(values.current[key]) !== held(savedValues.current[key]));
  // Saves the given boxes one by one, stopping at the first that couldn't be.
  const saveKeys = async (keys: string[]) => {
    for (const key of keys) {
      if (!(await put(key, values.current[key] ?? ""))) return false;
    }
    return true;
  };
  const record = useRef((key: string, value: string | boolean) => {
    values.current[key] = value;
  });
  useEffect(() => {
    onFlush?.(async () => {
      await Promise.all([...inFlight.current]);
    });
  }, [onFlush]);

  useEffect(() => {
    if (!loaded) return;
    const root = paper.current;
    if (!root) return;
    let cancelled = false;
    const kept = queryClient.getQueryData<AgreementFieldsView>(fieldsKey(prospectId, kind, holderId));
    values.current = { ...(kept?.values ?? {}) };
    savedValues.current = { ...(kept?.values ?? {}) };
    setSaved(kept?.changedAt ? { at: kept.changedAt, by: kept.changedBy } : null);
    setDrawing("loading");
    void (async () => {
      try {
        const drawn = await drawAgreement(root, kind === "ENTITY", values.current, mayChange,
          (key, value) => record.current(key, value), () => cancelled);
        if (!drawn) return;
        original.current = drawn.original;
        setPages(pagesOf(root));
        setForms([...root.querySelectorAll<HTMLElement>("section.docx")].map(formOf));
        setTyped(valuesOf(root));
        // Typed into on the form only: the page shows what was typed.
        root.querySelectorAll<HTMLElement>(".agreement-field").forEach((field) => { field.contentEditable = "false"; });
        root.querySelectorAll<HTMLInputElement>(".agreement-box").forEach((box) => { box.disabled = true; });
        setDrawing("ready");
      } catch {
        if (!cancelled) setDrawing("failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loaded, kind, mayChange, prospectId, queryClient, holderId]);

  // One page shown at a time.
  useEffect(() => {
    const root = paper.current;
    if (!root || drawing !== "ready") return;
    root.querySelectorAll<HTMLElement>("section.docx").forEach((section, index) => {
      section.style.display = index === shownSection ? "" : "none";
    });
    root.parentElement?.scrollTo({ top: 0 });
  }, [shownSection, drawing]);
  // The page shown on request marks the box last typed in, in sight.
  useEffect(() => {
    const root = paper.current;
    if (!root || drawing !== "ready") return;
    root.querySelectorAll(".agreement-hit").forEach((one) => one.classList.remove("agreement-hit"));
    if (!seePage || !lastKey) return;
    const hit = root.querySelector<HTMLElement>(`[data-key="${lastKey}"]`);
    if (hit && hit.closest("section.docx") === root.querySelectorAll("section.docx")[shownSection]) {
      hit.classList.add("agreement-hit");
      hit.scrollIntoView({ block: "center" });
    }
  }, [seePage, lastKey, shownSection, drawing]);
  // A change on the form: on screen, and written into the page, which counts what is blank and is what Download fills;
  // kept on the server by Save.
  const changeAll = (changes: AgreementValues) => {
    setTyped((now) => ({ ...now, ...changes }));
    const root = paper.current;
    for (const [key, value] of Object.entries(changes)) {
      const field = root?.querySelector<HTMLElement>(`[data-key="${key}"]`);
      if (field instanceof HTMLInputElement) field.checked = value === true;
      else if (field) field.textContent = String(value);
      record.current(key, value);
    }
    if (root) setPages(pagesOf(root));
  };
  const leaving = useSaveOrDiscard("The agreement", {
    enabled: mayChange,
    isDirty: () => mayChange && unsaved().length > 0,
    save: () => saveAll(),
    // What was last saved, back on screen.
    discard: () => {
      const back: AgreementValues = {};
      for (const key of unsaved()) back[key] = savedValues.current[key] ?? (typeof values.current[key] === "boolean" ? false : "");
      changeAll(back);
      setProblem(undefined);
      override.reset();
    },
  });
  useEffect(() => {
    onLeave?.(leaving.ask);
    return () => onLeave?.(null);
  }, [onLeave, leaving.ask]);
  const change = (key: string, value: string | boolean) => changeAll({ [key]: value });
  // Empty boxes filled from Onboard details (13 Dec 2026, "Yes, fill empty ones"), once the file is drawn, for whoever
  // may type in it: shown at once and kept as typing is. A box holding anything is left as it is. A joint holder's from
  // their own details, and their boxes not about the person from the main holder's agreement first (14 Dec 2026).
  const filledOnce = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (filledOnce.current || drawing !== "ready" || !onboardingCase.data || !formsValues) return;
    // Sent or signed, it stays as it went (11 Dec 2026).
    if (!mayChange && (sent || signed)) return;
    filledOnce.current = true;
    const application = toForm(onboardingCase.data.application);
    // The Forms tab's answers in place of whatever the boxes held (15 Dec 2026): kept for whoever fills it in, shown to
    // whoever reads it.
    const answered: AgreementValues = {};
    for (const [key, value] of Object.entries(formsValues)) {
      if (held(values.current[key]) !== held(value)) answered[key] = value;
    }
    if (!mayChange) {
      if (Object.keys(answered).length > 0) changeAll(answered);
      return;
    }
    void (async () => {
      const shared: AgreementValues = {};
      if (mainHolderId) {
        const blank = (value: unknown) => value === undefined || value === null || value === false
          || (typeof value === "string" && value.trim() === "");
        const main = await http<AgreementFieldsView>(agreementFieldsUrl(prospectId, entity, mainHolderId)).catch(() => null);
        if (!alive.current) return;
        for (const key of sharedKeys(drawnPages, forms)) {
          const theirs = main?.values[key];
          if (!blank(theirs) && blank(values.current[key])) shared[key] = theirs as string | boolean;
        }
      }
      const fill = { ...shared, ...fillFromOnboarding(application, { ...values.current, ...shared }, entity, new Date(), holderIndex, clientName), ...answered };
      if (Object.keys(fill).length > 0) {
        changeAll(fill);
        void saveKeys(Object.keys(fill));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawing, mayChange, onboardingCase.data, entity, formsValues]);
  // What is still blank on each page, counted again as it is typed into.
  useEffect(() => {
    const root = paper.current;
    if (!root || drawing !== "ready") return;
    const recount = () => setPages(pagesOf(root));
    root.addEventListener("input", recount);
    return () => root.removeEventListener("input", recount);
  }, [drawing]);
  const blank = drawing === "ready" ? pages.reduce((sum, one) => sum + one.blank, 0) : null;
  useEffect(() => {
    if (blank !== null) onBlank?.(blank);
  }, [blank, onBlank]);
  const review = at === pages.length && pages.length > 0;
  const go = (step: number) => {
    const to = Math.max(0, Math.min(step, pages.length));
    if (to === at) return;
    // Moving between steps doesn't ask (13 Dec 2026, the user): what is typed stays and is asked about on leaving the tab or page.
    setSeePage(false);
    setAt(to);
  };
  // Every blank in the agreement's order: the box, or the page alone where its boxes can't be told.
  const blanks = pages.flatMap((one, page): { page: number; key: string | null }[] => (one.blankKeys.length > 0
    ? one.blankKeys.map((key) => ({ page, key })) : one.blank > 0 ? [{ page, key: null }] : []));
  if (blank === 0 && lastBlank) setLastBlank(null);
  // The first blank, then the one after the blank last gone to; from the page shown when another page was opened since.
  const nextBlank = () => {
    if (!lastBlank) return blanks[0];
    if (lastBlank.page !== at) return blanks.find((one) => one.page >= at) ?? blanks[0];
    const order = (forms[pages[at]?.drawn ?? -1] ?? []).flatMap(keysOf);
    const place = (key: string | null) => (key === null ? -1 : order.indexOf(key));
    return blanks.find((one) => one.page > at || (one.page === at && place(one.key) > place(lastBlank.key))) ?? blanks[0];
  };
  const goBlank = () => {
    const to = nextBlank();
    if (!to) return;
    setSeePage(false);
    setAt(to.page);
    setLastBlank(to);
    setJump((now) => ({ key: to.key, n: (now?.n ?? 0) + 1 }));
  };
  // The blank gone to: in sight, the cursor in it, marked for a moment.
  useEffect(() => {
    if (!jump) return;
    const form = sheet.current?.querySelector<HTMLElement>(".agreement-form");
    if (!form) return;
    const box = jump.key === null ? null : form.querySelector<HTMLElement>(`[data-form-key="${CSS.escape(jump.key)}"]`);
    (box ?? form).scrollIntoView({ block: "center" });
    [...(box?.querySelectorAll<HTMLElement>("input:not([type=hidden]), button, textarea") ?? [])]
      .find((one) => one.getClientRects().length > 0)?.focus({ preventScroll: true });
    if (!box) return;
    box.classList.add("agreement-jump");
    const done = window.setTimeout(() => box.classList.remove("agreement-jump"), 2500);
    return () => {
      window.clearTimeout(done);
      box.classList.remove("agreement-jump");
    };
  }, [jump]);
  const dirty = mayChange && unsaved().length > 0;

  // The Word file as filled in, saved locked (3 Dec 2026): the firm password until they are a client, then theirs (4 Dec 2026).
  function download() {
    const source = original.current;
    if (!source) return;
    const file = `Investment Advisory Agreement - ${name}.docx`;
    // Saved or put back first, so the file holds what is kept.
    leaving.ask(() => {
      // The password box opens over the page, so full screen is left first or it would open out of sight.
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
      protect({ name: file, of: { prospectId }, save: async () => saveLockedPaper(await filled(source, values.current), file, { prospectId }) });
    });
  }
  // Handed to the tab once the file is drawn, always running the latest download.
  const downloadRun = useRef(download);
  useEffect(() => {
    downloadRun.current = download;
  });
  useEffect(() => {
    onDownload?.(drawing === "ready" ? () => downloadRun.current() : null);
  }, [drawing, onDownload]);

  const page = pages[at];
  const form = forms[shownSection] ?? [];
  // The page itself while it is drawn, on request, or when it has nothing to fill in.
  const showPage = drawing !== "ready" || (!review && (seePage || form.length === 0));
  return (
    <section ref={sheet} aria-labelledby="agreement-word" className="agreement-word rounded-2xl border border-line bg-white px-6 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {/* The holders' buttons right after the title (14 Dec 2026, as on the Forms tab). */}
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="agreement-word" className="flex items-center gap-2 text-lg font-bold">
              <FileText aria-hidden="true" className="size-5 shrink-0 text-primary-600" />
              Investment Advisory Agreement – {entity ? "Entity" : "Individual"}
            </h2>
            {beside}
          </div>
          {signed && <p className="mt-0.5 text-xs text-ink-muted">Signed by the Admin: the fields are locked as they were signed.</p>}
          {sent && <p className="mt-0.5 text-xs text-ink-muted">Sent to the Admin: the fields are locked.</p>}
          <p className="mt-1 text-xs font-semibold" aria-live="polite">
            {problem ? <span className="text-red-700">{problem}</span>
              : saving > 0 ? <span className="text-ink-muted">Saving…</span>
              : dirty ? <span className="text-amber-700">Unsaved changes</span>
              : saved?.at ? <span className="text-emerald-700">✓ Saved · {formatDateTime(saved.at)}{saved.by ? ` by ${saved.by}` : ""}</span>
              : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" disabled={drawing !== "ready"} onClick={toggleFull}>
            {full ? <><Minimize2 aria-hidden="true" className="size-4" />Exit full screen</>
              : <><Maximize2 aria-hidden="true" className="size-4" />Full screen</>}
          </Button>
        </div>
      </div>
      {fields.isError && <Alert tone="danger">The agreement's fields couldn't be loaded: {fields.error.message}</Alert>}
      {drawing === "ready" && (
        <div className="mt-4">
          <StepParts steps={pages.map((one) => ({ part: one.part, complete: one.blank === 0 }))} at={at} onGo={go} review noun="pages"
            after={blank !== null && blank > 0 ? (
              <>
                <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs text-amber-800">{blank} blank</span>
                <Button variant="secondary" size="sm" onClick={goBlank}>
                  {lastBlank ? "Next blank" : "Go to first blank"}<ArrowRight aria-hidden="true" className="size-4" />
                </Button>
              </>
            ) : null}
            note={(part) => {
              const blank = pages.filter((one) => one.part === part).reduce((sum, one) => sum + one.blank, 0);
              return blank > 0 ? `${blank} blank` : null;
            }} />
          {page && (
            <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-wider text-primary-700 uppercase">
                  {page.part}{page.of > 1 ? ` · page ${page.number} of ${page.of}` : ""}
                </p>
                {page.title && <h3 className="mt-0.5 text-base font-bold">{page.title}</h3>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {form.length > 0 && (
                  <Button variant="secondary" size="sm" onClick={() => setSeePage((now) => !now)}>
                    {seePage ? <><PenLine aria-hidden="true" className="size-4" />Back to the form</>
                      : <><FileText aria-hidden="true" className="size-4" />See this page</>}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      {drawing === "ready" && !review && !showPage && (
        <div ref={overrideRegion} className="agreement-form mt-4">
          <AgreementForm items={form} values={typed} editable={writing} must={mayChange ? must : NONE} fixed={fixed}
            opened={opened} onOpen={(id, count) => setOpened((now) => ({ ...now, [id]: count }))} onChange={change} onFocus={setLastKey} />
        </div>
      )}
      <div className={cn("agreement-paper agreement-read mt-3", (review || !showPage) && "hidden")}>
        {drawing !== "ready" && (
          <p className="p-10 text-center text-sm text-ink-muted">
            {drawing === "failed" ? "The Word file couldn't be opened." : "Opening the Word file…"}
          </p>
        )}
        {/* Laid out while it is drawn, out of sight, so the clause numbers can be measured. */}
        <div ref={paper} className={cn(drawing !== "ready" && "invisible h-0 overflow-hidden")} />
      </div>
      {review && <AgreementReview pages={pages} onGo={go} />}
      {drawing === "ready" && (
        <div className="mt-4">
          <StepButtons at={at} last={pages.length} onGo={go}>
            {page && page.blank > 0 && (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                {page.blank} blank on this page
              </span>
            )}
            {/* Back · Save · Next; Save grey while nothing is unsaved, no Edit (14 Dec 2026, point 9). */}
            {mayChange && (
              <Button variant="secondary" disabled={!dirty || saving > 0} onClick={() => void saveAll()}>
                <Save aria-hidden="true" className="size-4" />Save
              </Button>
            )}
          </StepButtons>
        </div>
      )}
      {leaving.dialog}
      {overrideDialog}
    </section>
  );
}

/** A page of the firm's Word file, as the steps take it (10 Dec 2026), with its heading when it opens with one. */
type AgreementPage = { part: string; number: number; of: number; fields: number; blank: number; title: string | null };

/**
 * The drawn file's pages, each named by the part of the agreement it is in (10 Dec 2026): the agreement's clauses (the
 * cover is not drawn since 12 Dec 2026), then each schedule from the page whose first line is its heading
 * ("SCHEDULE 2(A)") to the next.
 */
function pagesOf(root: HTMLElement): AgreementPage[] {
  const sections = [...root.querySelectorAll<HTMLElement>("section.docx")];
  const parts: string[] = [];
  let part = "The agreement";
  sections.forEach((section) => {
    const first = [...section.querySelectorAll("article p")].map((one) => one.textContent?.trim() ?? "").find((text) => text !== "") ?? "";
    const schedule = /^SCHEDULE\s+(\d+(?:\([A-Z]\))?)$/i.exec(first);
    if (schedule) part = `Schedule ${schedule[1]!.toUpperCase()}`;
    parts.push(part);
  });
  return sections.map((section, index) => {
    const boxes = [...section.querySelectorAll<HTMLElement>(".agreement-field")];
    const same = parts.filter((one) => one === parts[index]).length;
    const number = parts.slice(0, index + 1).filter((one) => one === parts[index]).length;
    // The page's heading (12 Dec 2026): its first line after "SCHEDULE …", when short enough to be one.
    // A clause number is drawn apart from its words, so a space is put between them.
    const lines = [...section.querySelectorAll("article p")].map((one) => {
      const copy = one.cloneNode(true) as HTMLElement;
      copy.querySelectorAll(".agreement-num").forEach((number) => number.append(" "));
      return (copy.textContent ?? "").replace(/\s+/g, " ").trim();
    })
      .filter((text) => text !== "" && !/^SCHEDULE\s/i.test(text));
    const title = lines[0] && lines[0].length <= 100 ? lines[0] : null;
    return {
      part: parts[index]!,
      number,
      of: same,
      fields: boxes.length + section.querySelectorAll(".agreement-box").length,
      blank: boxes.filter((box) => (box.textContent ?? "").trim() === "").length,
      title,
    };
  });
}

/** The last step: each part of the agreement, what of it is still blank, and a way back to it. */
function AgreementReview({ pages, onGo }: { pages: AgreementPage[]; onGo: (step: number) => void }) {
  const parts: { name: string; first: number; fields: number; blank: number }[] = [];
  pages.forEach((page, index) => {
    const part = parts.find((one) => one.name === page.part);
    if (part) {
      part.fields += page.fields;
      part.blank += page.blank;
    } else {
      parts.push({ name: page.part, first: index, fields: page.fields, blank: page.blank });
    }
  });
  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-line">
      <table className="w-full text-sm">
        <thead className="bg-canvas text-left text-xs text-ink-muted">
          <tr><th className="px-4 py-2 font-semibold">Part</th><th className="px-4 py-2 font-semibold">Fields</th><th className="px-4 py-2 font-semibold">Blank</th><th /></tr>
        </thead>
        <tbody>
          {parts.map((part) => (
            <tr key={part.name} className="border-t border-line">
              <td className="px-4 py-2 font-semibold">{part.name}</td>
              <td className="px-4 py-2 tabular-nums">{part.fields}</td>
              <td className={cn("px-4 py-2 tabular-nums", part.blank > 0 ? "text-amber-700" : "text-emerald-700")}>{part.blank > 0 ? part.blank : "✓"}</td>
              <td className="px-4 py-2 text-right">
                <button type="button" className="text-xs font-semibold text-primary-700 hover:underline" onClick={() => onGo(part.first)}>Open</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The prospect's Self-Certification Form tab (25 Nov 2026; its own tab since 10 Dec 2026): the self-certification as it
 * is being filled in for onboarding, typed into in place, taken a step at a time as the onboarding pop-up asks (each
 * holder's opening, Part 1, Part 2, Part 3, then the paper's instructions and definitions), every word of the paper kept.
 * Each holder's form is signed by the Admin for the firm on its own (10 Dec 2026); a signed form takes no more typing.
 * The details the Investment Advisory Agreement holds are shown on it as the agreement's, typed there only (11 Dec 2026),
 * and once it is sent to the Admin the form shows what was sent, read only, signed or not. Since 13 Dec 2026 as the other
 * prospect tabs (the user: "Yes, same way"): kept only by Save, which locks it; it opens read only and Edit opens it;
 * another step, form, holder, tab or page asks Save or discard first. Until then it saved once typing paused.
 */
export function ProspectSelfCertification({ prospectId, entity, locked, holderKey, onLeave }: {
  prospectId: string;
  entity: boolean;
  /** The holders' forms Compliance approved ("h0", "h1"…, or "entity"), read only for good (11 Dec 2026, the Forms tab). */
  locked?: ReadonlySet<string>;
  /** The holder picked on the Forms tab ("h0", "h1"…, or "entity"): the form opens on their first step. */
  holderKey?: string;
  /** The form's Save or discard question, for the tab and the page (13 Dec 2026). */
  onLeave?: LeaveAsk;
}) {
  const user = useStaffUser();
  const queryClient = useQueryClient();
  const prospect = useGetProspect<ProspectDetail, ApiError>(prospectId);
  const caseId = prospect.data?.onboardingCaseId ?? null;
  const name = prospect.data?.prospect.fullName ?? "client";
  const onboarding = useGetOnboardingCase<CaseDetail, ApiError>(caseId ?? "", { query: { enabled: Boolean(caseId) } });
  const pages = useRef<HTMLDivElement>(null);
  // Saved locked (3 Dec 2026): the firm password until they are a client, then theirs (4 Dec 2026).
  const paper = useLockedPaper();

  // The form as it is being typed into (27 Nov 2026): taken once from the onboarding details, then each change made to
  // this copy and kept into the onboarding details on Save (13 Dec 2026; once typing paused until then), so the
  // onboarding forms read the same.
  const [draft, setDraft] = useState<FormApplication | null>(null);
  const [draftFor, setDraftFor] = useState<string | null>(null);
  const [savedJson, setSavedJson] = useState<string | null>(null);
  if (onboarding.data && caseId && draftFor !== caseId) {
    const form = toForm(onboarding.data.application);
    setDraftFor(caseId);
    setDraft(form);
    setSavedJson(JSON.stringify(form));
  }
  // Sent to the Admin (11 Dec 2026): what was sent, which the signed forms keep however the onboarding forms change.
  const certs = useSelfCertifications(prospectId);
  const sentCopy = certs.data?.application ?? null;
  const kept = useMemo(() => (sentCopy ? toForm(sentCopy as unknown as OnboardingApplication) : null), [sentCopy]);
  // Until then, the onboarding details with what the agreement holds over them, those fields typed on the agreement only:
  // each holder's agreement over their own place (14 Dec 2026).
  const agreement = useGetProspectAgreement<AgreementState, ApiError>(prospectId);
  const values = useAllAgreementValues(prospectId, entity, agreement.data?.holders,
    !sentCopy && Boolean(caseId) && !agreement.isPending);
  const trust = Boolean(agreement.data?.inTheNameOf);
  const fill = useMemo(() => (draft && values.data ? fillFromAgreements(draft, values.data, entity, trust) : null), [draft, values.data, entity, trust]);
  const application = kept ?? fill?.application ?? draft;
  const agreed = useMemo(() => fill?.written ?? new Set<string>(), [fill]);
  const current = useRef<FormApplication | null>(null);
  useEffect(() => {
    current.current = draft;
  }, [draft]);
  // RM/Operations fill it in; the Admin reads it, then signs it or sends it back (11 Dec 2026).
  const mayEdit = Boolean(onboarding.data && !onboarding.data.closed) && !kept && certs.isSuccess
    && (user.activeRole === "ADVISOR" || user.activeRole === "OPERATIONS")
    && hasAnyAuthority(user, "ONBOARD_CLIENTS:CHANGE", "ONBOARD_CLIENTS:OWN_CLIENTS");
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [problem, setProblem] = useState<string>();
  // Open to type into, with no Edit (14 Dec 2026, point 9): changing a saved answer asks "Override what was saved?" first.
  const writing = mayEdit;
  // Empty boxes filled from Onboard details for RM/Operations (13 Dec 2026), shown at once. Since 15 Dec 2026 also kept at
  // once, so opening the form is no change to save or discard (the user: "Yes, fix the self-cert too", then "Save them on
  // open"); if the server doesn't keep them they stay filled, to be kept on Save as before. Approved holders' forms aren't
  // filled, as the server keeps them.
  const [filledFor, setFilledFor] = useState<string | null>(null);
  const [toKeep, setToKeep] = useState<{ before: string; filled: FormApplication } | null>(null);
  if (mayEdit && draft && caseId && filledFor !== caseId) {
    setFilledFor(caseId);
    const filled = fillFromOnboardDetails(draft, locked);
    if (filled !== draft) {
      setDraft(filled);
      setToKeep({ before: JSON.stringify(draft), filled });
    }
  }
  const keptFill = useRef<FormApplication | null>(null);
  useEffect(() => {
    if (!toKeep || !caseId || keptFill.current === toKeep.filled) return;
    keptFill.current = toKeep.filled;
    const json = JSON.stringify(toKeep.filled);
    void saveOnboardingDraft(caseId, toKeep.filled).then((detail) => {
      queryClient.setQueryData(getGetOnboardingCaseQueryKey(caseId), detail);
      void queryClient.invalidateQueries({ queryKey: prospectFormsKey(prospectId) });
      // What is saved now, unless a Save of the user's own came first.
      setSavedJson((was) => (was === toKeep.before ? json : was));
    }, () => undefined);
  }, [toKeep, caseId, queryClient, prospectId]);
  async function save(): Promise<boolean> {
    const now = current.current;
    if (!now || !caseId) return true;
    const json = JSON.stringify(now);
    if (json === savedJson) return true;
    setSaving(true);
    try {
      const detail = await saveOnboardingDraft(caseId, now);
      queryClient.setQueryData(getGetOnboardingCaseQueryKey(caseId), detail);
      void queryClient.invalidateQueries({ queryKey: prospectFormsKey(prospectId) });
      setSavedJson(json);
      setSavedAt(new Date());
      setProblem(undefined);
      override.reset();
      return true;
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "That couldn't be saved.");
      return false;
    } finally {
      setSaving(false);
    }
  }
  const dirty = draft !== null && savedJson !== null && JSON.stringify(draft) !== savedJson;
  const leaving = useSaveOrDiscard("The self-certification form", {
    enabled: mayEdit,
    isDirty: () => mayEdit && current.current !== null && savedJson !== null && JSON.stringify(current.current) !== savedJson,
    save,
    discard: () => {
      if (savedJson === null) return;
      const back = JSON.parse(savedJson) as FormApplication;
      current.current = back;
      setDraft(back);
      setProblem(undefined);
      override.reset();
    },
  });
  useEffect(() => {
    onLeave?.(leaving.ask);
    return () => onLeave?.(null);
  }, [onLeave, leaving.ask]);
  const editing = useMemo(() => (writing && draft && application ? {
    application,
    change: (edit: (one: FormApplication) => void) => {
      if (!current.current) return;
      const next = structuredClone(current.current);
      edit(next);
      current.current = next;
      setDraft(next);
    },
  } : null), [writing, draft, application]);

  // Asked as questions (13 Dec 2026, mockup approved: "Yes, build it"), one holder's form at a time, the steps the
  // onboarding pop-up asked; the paper itself stays behind "View the form", read only, and the PDF (user: "Keep all three").
  const key = holderKey ?? (entity ? "entity" : "h0");
  const questions = useMemo(() => (application ? certQuestions(application, key) : []), [application, key]);
  const [at, setAt] = useState(0);
  const [whole, setWhole] = useState(false);
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  if (openedOn !== key) {
    setOpenedOn(key);
    setAt(0);
  }
  const byKey = application ? formsByKey(application, certs.data?.forms ?? []) : {};
  const firm = firmSignatures(byKey);
  // A form signed for the firm (10 Dec 2026) or approved by Compliance takes no more typing.
  const closed = Boolean(byKey[key]?.signedAt) || Boolean(locked?.has(key));
  const mayType = mayEdit && !closed;
  const typable = writing && !closed;
  const override = useOverrideAsk("The self-certification form", { enabled: typable });
  const { region: overrideRegion, dialog: overrideDialog } = override;
  const typing = typable ? editing : null;
  const checked = useMemo(() => (application ? reviewApplication(application, undefined) : null), [application]);
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const field = (id: string) => ({
    error: typable && touched.has(id) ? checked?.problems[id] : undefined,
    onBlur: () => setTouched((seen) => (seen.has(id) ? seen : new Set(seen).add(id))),
    locked: agreed.has(id),
  });
  const done = (id: string) => checked?.steps.find((one) => one.id === id)?.complete ?? false;
  const question = questions[Math.min(at, Math.max(0, questions.length - 1))];
  const who = key === "entity" ? application?.entity.legalName?.trim() || name
    : application?.holders[Number(/^h(\d+)$/.exec(key)?.[1] ?? 0)]?.fullName?.trim() || name;
  function go(next: number) {
    const to = Math.max(0, Math.min(next, questions.length - 1));
    if (to === at) return;
    // Moving between steps doesn't ask (13 Dec 2026, the user): what is typed stays and is asked about on leaving the tab or page.
    setAt(to);
    pages.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="flex flex-col items-start gap-5 lg:flex-row">
    <section ref={pages} aria-labelledby="agreement-self-cert" className="w-full min-w-0 flex-1 scroll-mt-28 rounded-2xl border border-line bg-white px-6 py-5">
      {leaving.dialog}
      {overrideDialog}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold tracking-widest text-primary-700 uppercase">Self-Certification Form · {who}</p>
          <h2 id="agreement-self-cert" className="text-lg font-bold">
            {whole ? `Self-Certification Form – ${entity ? "Entity" : "Individual"}` : question?.label ?? "Self-Certification Form"}
          </h2>
          {kept && agreement.data?.stage !== "ONBOARDED" && (
            <p className="mt-0.5 text-xs text-ink-muted">Sent to the Admin: the form is locked.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" disabled={!application} onClick={() => setWhole(!whole)}>
            {whole ? "Back to the questions" : "View the form"}
          </Button>
          <Button variant="secondary" size="sm" disabled={!application || paper.pending !== null}
            onClick={() => paper.print(`Self-Certification Form - ${name}.pdf`, { prospectId })}>
            <Download aria-hidden="true" className="size-4" />{paper.pending ? "Preparing…" : "Download PDF"}
          </Button>
        </div>
      </div>
      {!caseId ? (
        <p className="mt-4 text-sm text-ink-muted">Nothing yet: the self-certification is filled in at onboarding, once documents have started.</p>
      ) : onboarding.isError ? (
        <Alert tone="danger">The onboarding forms couldn't be loaded.</Alert>
      ) : !application ? (
        <p className="mt-4 text-sm text-ink-muted">Opening the self-certification…</p>
      ) : whole ? (
        // The paper, read only (13 Dec 2026).
        <div className="agreement-cert mt-3">
          <div className="op-doc op-brand">
            <CertStepProvider value={null}>
              <FirmSignedProvider value={firm}>
                <CertAgreedProvider value={agreed}>
                  <CertEditProvider value={null}><SelfCertificationPages application={application} /></CertEditProvider>
                </CertAgreedProvider>
              </FirmSignedProvider>
            </CertStepProvider>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {questions.map((one, place) => (
              <button key={one.id} type="button" onClick={() => go(place)}
                className={cn("rounded-full px-3 py-1 text-xs font-semibold",
                  place === at ? "bg-primary-600 text-white" : done(one.id) ? "bg-emerald-50 text-emerald-800" : "bg-canvas text-ink-muted hover:text-ink")}>
                {one.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink-muted">Step {Math.min(at, questions.length - 1) + 1} of {questions.length}</p>
          <fieldset ref={overrideRegion} disabled={!typable} className={cn("mt-4 min-w-0", SENTENCE_LABELS)}>
            {question && (
              <CertQuestionBody application={application} id={question.id} field={field}
                change={(edit) => typing?.change(edit)} />
            )}
          </fieldset>
          {/* Back · Save · Next; Save grey while nothing is unsaved, no Edit (14 Dec 2026, point 9). */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-xs font-semibold" aria-live="polite">
              {problem ? <span className="text-red-700">{problem}</span>
                : saving ? <span className="text-ink-muted">Saving…</span>
                : dirty ? <span className="text-ink-muted">Unsaved changes</span>
                : savedAt ? <span className="text-emerald-700">✓ Saved {formatDateTime(savedAt.toISOString())}</span>
                : null}
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={at === 0} onClick={() => go(at - 1)}>Back</Button>
              {mayType && (
                <Button variant="secondary" size="sm" disabled={!dirty || saving} onClick={() => void save()}>
                  <Save aria-hidden="true" />Save
                </Button>
              )}
              <Button size="sm" disabled={at >= questions.length - 1} onClick={() => go(at + 1)}>Next</Button>
            </div>
          </div>
        </>
      )}
      {application && paper.pending && (
        <FirmSignedProvider value={firm}>
          <OnboardingPdf application={application} fileName={paper.pending.fileName} of={paper.pending.of}
            selfCertificationOnly onDone={paper.pending.settle} />
        </FirmSignedProvider>
      )}
    </section>
    </div>
  );
}
