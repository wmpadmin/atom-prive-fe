import { ApiError } from "@atomprive/api-client";
import { useStaffUser } from "../../auth/session";
import { SigningAs } from "../../components/signature";
import {
  getGetClientManagementOverviewQueryKey,
  getGetProspectQueryKey,
  getListProspectsQueryKey,
  useConvertProspect,
  useGetProspect,
  useLogProspectFollowUp,
  useMarkProspectLost,
  useReopenProspect,
  type FollowUpRequestMethod,
  type FollowUpRequestStatus,
  type LostRequestReason,
  type ProspectDetail,
} from "@atomprive/api-client/backoffice";
import { Alert, Button, DateInput, Dialog, Field, SelectInput, TextArea, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { LayoutGrid, X } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { PanelEdge } from "../../components/panel-edge";
import { EntityParties } from "./entity-parties";
import { TrustParties } from "./trust-parties";
import { LayoutStack, useViewLayout, type LayoutMeta } from "../layout/custom-view";
import { formatDate, formatDateTime } from "../../lib/labels";
import { isTrust } from "../../lib/client-kind";
import { rmNames } from "./relationship-managers";
import {
  PROSPECT_PANEL_DEFAULT,
  PROSPECT_PANEL_NARROWEST,
  PROSPECT_PANEL_WIDEST,
  usePreferences,
} from "../../lib/preferences";
import {
  LOST_REASONS,
  METHOD_LABELS,
  OPEN_STATUSES,
  STATUS_LABELS,
  STATUS_PILLS,
  statusLabel,
} from "./prospect-labels";

// No email section (12 Dec 2026): prospects are no longer emailed from the platform.
type Section = "details" | "people" | "follow-ups";

/** The panel's sections, moved or hidden by each reader for every prospect they open. */
const SECTIONS: Record<Section, LayoutMeta> = {
  details: { title: "Details", area: "side" },
  people: { title: "Stakeholders", area: "side" },
  "follow-ups": { title: "Follow-ups", area: "side" },
};

const DEFAULT_SECTIONS = Object.keys(SECTIONS) as Section[];

const today = () => new Date().toLocaleDateString("en-CA");

/** Bounds for dates that may be any day, past or future: when a follow-up happened is not limited. */
const LONG_AGO = new Date(2000, 0, 1);
const FAR_AHEAD = new Date(2100, 0, 1);

/**
 * A prospect opened, in a panel over the list rather than on a page of its own: the list is where the work is
 * done, and a reader moving from one prospect to the next keeps their place in it.
 */
export function ProspectPanel({ id, onClose, onEdit }: {
  id: string;
  onClose: () => void;
  onEdit: (detail: ProspectDetail) => void;
}) {
  const prospect = useGetProspect(id);
  const [logging, setLogging] = useState(false);
  const [losing, setLosing] = useState(false);
  const [converting, setConverting] = useState(false);
  const { preferences, change } = usePreferences();
  const view = useViewLayout("prospect-panel", SECTIONS, DEFAULT_SECTIONS);
  // Live while a drag is in flight; what is on file otherwise, as with the assistant's panel.
  const [dragged, setDragged] = useState<number | null>(null);
  const width = dragged ?? preferences.prospectPanelWidth;
  const held = useCallback(
    (to: number) => Math.min(Math.max(Math.round(to), PROSPECT_PANEL_NARROWEST), PROSPECT_PANEL_WIDEST),
    [],
  );
  const onDrag = useCallback((to: number) => setDragged(held(to)), [held]);
  const onSettled = useCallback(
    (to: number) => {
      change("prospectPanelWidth", held(to));
      setDragged(null);
    },
    [change, held],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !losing && !converting) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, losing, converting]);

  const detail = prospect.data;
  const row = detail?.prospect;
  const open = row ? OPEN_STATUSES.includes(row.status) : false;

  return (
    <>
      <div className="fixed inset-0 z-30 bg-slate-900/20" onClick={onClose} aria-hidden="true" />
      <aside
        aria-label={row ? row.fullName : "Prospective client"}
        style={{ width }}
        className="fixed top-0 right-0 bottom-0 z-40 flex max-w-full flex-col border-l border-line bg-white shadow-2xl"
      >
        <PanelEdge
          label="How wide the prospect's panel is"
          width={width}
          narrowest={PROSPECT_PANEL_NARROWEST}
          widest={PROSPECT_PANEL_WIDEST}
          opensAt={PROSPECT_PANEL_DEFAULT}
          onDrag={onDrag}
          onSettled={onSettled}
        />
        {!detail || !row ? (
          <div className="p-6 text-sm text-ink-muted">{prospect.isError ? "This prospect couldn't be opened." : "Opening…"}</div>
        ) : (
          <>
            <header className="space-y-4 border-b border-line px-6 py-5">
              <div className="flex items-start gap-4">
                <div className="min-w-0 flex-1">
                  <h2 className="flex flex-wrap items-center gap-2 text-xl font-bold">
                    {row.fullName}
                    <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_PILLS[row.status])}>
                      {STATUS_LABELS[row.status]}
                    </span>
                  </h2>
                </div>
                {!view.editing && (
                  <button type="button" onClick={view.begin} title="Move or hide this panel's sections"
                    className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-100 hover:text-ink">
                    <LayoutGrid className="size-5" aria-hidden="true" />
                    <span className="sr-only">Customize the panel</span>
                  </button>
                )}
                <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-ink-muted hover:bg-slate-100 hover:text-ink">
                  <X className="size-5" aria-hidden="true" />
                  <span className="sr-only">Close</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {detail.mayConvert && open && (
                  <Button size="sm" onClick={() => setConverting(true)}>Convert to Client</Button>
                )}
                {detail.mayChange && open && (
                  <Button size="sm" variant="secondary" onClick={() => setLogging((was) => !was)}>Log follow-up</Button>
                )}
                {detail.mayChange && open && (
                  <Button size="sm" variant="secondary" onClick={() => onEdit(detail)}>Edit</Button>
                )}
                {detail.mayChange && open && (
                  <Button size="sm" variant="secondary" onClick={() => setLosing(true)}>Mark as inactive</Button>
                )}
                {detail.mayChange && row.status === "LOST" && <Reopen id={row.id} />}
                {row.status === "CONVERTED" && detail.onboardingCaseId && (
                  <Link
                    to={`/onboarding/${detail.onboardingCaseId}`}
                    className="inline-flex h-8 items-center rounded-lg bg-primary-600 px-3 text-xs font-semibold text-on-accent hover:bg-primary-700"
                  >
                    Open their onboarding
                  </Link>
                )}
              </div>
            </header>

            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
              {logging && <LogFollowUp detail={detail} onDone={() => setLogging(false)} />}

              <LayoutStack view={view} screen="Prospect panel" render={{
                details: (
                  <dl className="grid grid-cols-[8.5rem_1fr] gap-x-3 gap-y-2 text-sm">
                    <Fact label="Reference">{row.reference}</Fact>
                    <Fact label="Assigned to">{rmNames(row) || <Muted>Nobody yet</Muted>}</Fact>
                    <Fact label="Email">{row.email ?? <Muted>None given</Muted>}</Fact>
                    <Fact label="Phone">{row.phone ?? <Muted>None given</Muted>}</Fact>
                    <Fact label="Next follow up">
                      {row.nextFollowUp ? (
                        <span className={cn(row.overdue && "font-semibold text-red-700")}>
                          {formatDate(row.nextFollowUp)}{row.overdue && " · overdue"}
                        </span>
                      ) : <Muted>Not set</Muted>}
                    </Fact>
                    {detail.lostReason && <Fact label="Inactive because">{LOST_REASONS[detail.lostReason]}</Fact>}
                    <Fact label="Notes">{detail.notes ? <span className="whitespace-pre-wrap">{detail.notes}</span> : <Muted>None</Muted>}</Fact>
                  </dl>
                ),
                people: isTrust(row) ? (
                  <TrustParties prospectId={row.id} mayChange={detail.mayChange && open} />
                ) : row.clientType === "ENTITY" ? (
                  <EntityParties prospectId={row.id} entityName={row.fullName} mayChange={detail.mayChange && open} />
                ) : (
                  <p className="text-xs text-ink-muted">Directors, owners and signatories are kept for entity prospects.</p>
                ),
                "follow-ups": (
                  <section>
                    <h3 className="mb-3 text-2xs font-bold tracking-wider text-ink-muted uppercase">Follow-ups</h3>
                    <ol className="space-y-4 border-l-2 border-line pl-5">
                      {detail.followUps.map((one) => (
                        <li key={one.id} className="relative text-sm">
                          <span className="absolute top-1 -left-[1.6rem] size-2.5 rounded-full border-2 border-primary-600 bg-white" aria-hidden="true" />
                          <p className="text-xs text-ink-muted">
                            {formatDate(one.happenedOn)} · {METHOD_LABELS[one.method]} · {one.writtenBy}
                          </p>
                          <p className="font-semibold">
                            {one.emailSubject ? `Email: ${one.emailSubject}` : `Status: ${statusLabel(one.statusAfter)}`}
                          </p>
                          {one.notes && <p className="mt-0.5 whitespace-pre-wrap text-ink-soft">{one.notes}</p>}
                          {one.nextFollowUp && <p className="mt-0.5 text-xs text-ink-muted">Next follow up {formatDate(one.nextFollowUp)}</p>}
                        </li>
                      ))}
                      <li className="relative text-sm">
                        <span className="absolute top-1 -left-[1.6rem] size-2.5 rounded-full border-2 border-slate-300 bg-white" aria-hidden="true" />
                        <p className="text-xs text-ink-muted">{formatDateTime(detail.createdAt)} · {detail.createdBy}</p>
                        <p className="font-semibold">Added as a prospective client</p>
                      </li>
                    </ol>
                  </section>
                ),
              }} />
            </div>
          </>
        )}
      </aside>
      {detail && <LostDialog open={losing} detail={detail} onClose={() => setLosing(false)} />}
      {detail && <ConvertDialog open={converting} detail={detail} onClose={() => setConverting(false)} />}
    </>
  );
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-ink-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return <span className="text-ink-muted">{children}</span>;
}

/** Puts a prospect's new state everywhere it is shown: the panel, the list and the overview. */
function useSettled() {
  const queryClient = useQueryClient();
  return (detail: ProspectDetail) => {
    queryClient.setQueryData(getGetProspectQueryKey(detail.prospect.id), detail);
    void queryClient.invalidateQueries({ queryKey: getListProspectsQueryKey().slice(0, 1) });
    void queryClient.invalidateQueries({ queryKey: getGetClientManagementOverviewQueryKey() });
  };
}

export function LogFollowUp({ detail, onDone }: { detail: ProspectDetail; onDone: () => void }) {
  const settled = useSettled();
  const me = useStaffUser();
  const [happenedOn, setHappenedOn] = useState(today());
  const [method, setMethod] = useState<FollowUpRequestMethod>("CALL");
  const [status, setStatus] = useState<FollowUpRequestStatus>(detail.prospect.status as FollowUpRequestStatus);
  const [notes, setNotes] = useState("");
  const [next, setNext] = useState("");
  const log = useLogProspectFollowUp<ApiError>({
    mutation: {
      onSuccess: (saved) => {
        settled(saved);
        onDone();
      },
    },
  });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    log.mutate({
      id: detail.prospect.id,
      data: { happenedOn, method, status, notes: notes.trim() || null, nextFollowUp: next || null },
    });
  };
  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-primary-100 bg-primary-50/40 p-4">
      <h3 className="text-sm font-bold">Log a follow-up</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="follow-up-on" label="When" required>
          <DateInput id="follow-up-on" name="happenedOn" value={happenedOn} min={LONG_AGO} max={new Date()} onChange={setHappenedOn} />
        </Field>
        <Field id="follow-up-how" label="How" required>
          <SelectInput id="follow-up-how" value={method} onChange={(event) => setMethod(event.target.value as FollowUpRequestMethod)}>
            {(["CALL", "MEETING", "MESSAGE", "EMAIL", "NOTE"] as const).map((one) => (
              <option key={one} value={one}>{METHOD_LABELS[one]}</option>
            ))}
          </SelectInput>
        </Field>
        <Field id="follow-up-status" label="Status now" required>
          <SelectInput id="follow-up-status" value={status} onChange={(event) => setStatus(event.target.value as FollowUpRequestStatus)}>
            {OPEN_STATUSES.map((one) => (
              <option key={one} value={one}>{STATUS_LABELS[one]}</option>
            ))}
          </SelectInput>
        </Field>
        <Field id="follow-up-next" label="Next follow up">
          <DateInput id="follow-up-next" name="nextFollowUp" value={next} min={new Date()} max={FAR_AHEAD} clearable onChange={setNext} />
        </Field>
      </div>
      <Field id="follow-up-notes" label="What happened">
        <TextArea id="follow-up-notes" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} />
      </Field>
      {log.error && <Alert tone="danger">{log.error.message}</Alert>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <span className="mr-auto"><SigningAs name={me.fullName} /></span>
        <Button variant="secondary" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={log.isPending}>Sign and save</Button>
      </div>
    </form>
  );
}

export function Reopen({ id }: { id: string }) {
  const settled = useSettled();
  const reopen = useReopenProspect<ApiError>({ mutation: { onSuccess: settled } });
  return (
    <Button size="sm" variant="secondary" disabled={reopen.isPending} onClick={() => reopen.mutate({ id })}>
      Reopen
    </Button>
  );
}

export function LostDialog({ open, detail, onClose }: { open: boolean; detail: ProspectDetail; onClose: () => void }) {
  const settled = useSettled();
  const [reason, setReason] = useState<LostRequestReason>("NOT_INTERESTED");
  const [note, setNote] = useState("");
  const lost = useMarkProspectLost<ApiError>({
    mutation: {
      onSuccess: (saved) => {
        settled(saved);
        onClose();
      },
    },
  });
  return (
    <Dialog open={open} title={`Mark ${detail.prospect.fullName} as inactive`} onClose={onClose}>
      <div className="space-y-4">
        <Field id="lost-reason" label="Why" required>
          <SelectInput id="lost-reason" value={reason} onChange={(event) => setReason(event.target.value as LostRequestReason)}>
            {Object.entries(LOST_REASONS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </SelectInput>
        </Field>
        <Field id="lost-note" label="Note">
          <TextArea id="lost-note" rows={3} value={note} onChange={(event) => setNote(event.target.value)} />
        </Field>
        {lost.error && <Alert tone="danger">{lost.error.message}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button
            variant="danger"
            disabled={lost.isPending}
            onClick={() => lost.mutate({ id: detail.prospect.id, data: { reason, note: note.trim() || null } })}
          >
            Mark as inactive
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** Converting starts their onboarding with what is known about them; they stay a prospect until onboarded. */
export function ConvertDialog({ open, detail, onClose }: { open: boolean; detail: ProspectDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const convert = useConvertProspect<ApiError>({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListProspectsQueryKey().slice(0, 1) });
        void queryClient.invalidateQueries({ queryKey: getGetProspectQueryKey(detail.prospect.id) });
        void queryClient.invalidateQueries({ queryKey: getGetClientManagementOverviewQueryKey() });
        // They stay a prospect until onboarded (23 Nov 2026): their page opens where the documents are collected.
        void navigate(`/prospective-clients/${detail.prospect.id}?tab=details`);
        onClose();
      },
    },
  });
  return (
    <Dialog
      open={open}
      title={`Start collecting documents for ${detail.prospect.fullName}`}
      description="They stay a prospect while their documents are collected and Compliance look at them. Once Compliance approve and the agreement is signed, they become a client on their own."
      onClose={onClose}
    >
      <div className="space-y-4">
        {convert.error && <Alert tone="danger">{convert.error.message}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button disabled={convert.isPending} onClick={() => convert.mutate({ id: detail.prospect.id })}>
            Start collecting documents
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
