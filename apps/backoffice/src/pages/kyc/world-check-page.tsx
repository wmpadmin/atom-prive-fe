import { http } from "@atomprive/api-client";
import { Alert, Avatar, Badge, Button, Field, TextArea, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toFormErrors } from "../../lib/api-errors";
import { countryName } from "../../lib/countries";
import { formatDate, formatDateTime } from "../../lib/labels";
import { KYC_NEWS_KEY } from "./kyc-news";
import {
  appendAttachments, newestFirst, threadKey, useWorldCheckThread, waitingFiles, type LinkDraft, type WorldCheckSentFile,
} from "../prospects/world-check-data";
import {
  AttachInputs, DecisionBadge, DecisionRead, DetailRows, SendCard,
} from "../prospects/world-check-thread";
import {
  WAITING, WORLD_CHECK_KEY, WORLD_CHECK_TAB, linesOf, useWorldCheckDecided, useWorldCheckWaiting, type WorldCheckWaiting,
} from "./world-check";

/** What the World-Check tab shows once a decision brings Compliance back to it. */
export type WorldCheckNotice = { worldCheckNotice: string };

/**
 * One prospect's World-Check on a page of its own (11 Dec 2026, the user: "yeh alag screen me khule", mockup approved).
 * Since 12 Dec 2026 (the user: "last in first show", mockup approved) the latest first: what waits on Compliance at the
 * top, then the desk's sends and the decisions, newest first; the prospect's details narrow at the right; no card
 * stretched to match another. While they wait Compliance decides here,
 * Approve or Reject (the user renamed Go-ahead and Stop, 11 Dec 2026) with a remark, the report and any further files
 * and web links, and goes back to the World-Check tab; once decided the page reads the decision back, with every file
 * and link.
 */
export function WorldCheckPage() {
  const { prospectId = "" } = useParams();
  const waiting = useWorldCheckWaiting(true);
  const decided = useWorldCheckDecided(true);
  const queryClient = useQueryClient();
  const line = waiting.data && decided.data
    ? linesOf(waiting.data, decided.data).find((one) => one.row.id === prospectId)
    : undefined;
  // New while waiting, or while files from the desk wait that the reader hasn't seen (11 Dec 2026).
  const isNew = line?.row.isNew === true;
  const thread = useWorldCheckThread(prospectId, Boolean(line));
  const [picked, setPicked] = useState<string | null>(null);

  // Opened: no longer new to this Compliance reader.
  useEffect(() => {
    if (!isNew) return;
    void http(`${WAITING}/${prospectId}/opened`, { method: "POST" })
      .then(() => Promise.all([
        queryClient.invalidateQueries({ queryKey: WORLD_CHECK_KEY }),
        queryClient.invalidateQueries({ queryKey: KYC_NEWS_KEY }),
      ]))
      .catch(() => {
        // Only the New tag hangs on it.
      });
  }, [isNew, prospectId, queryClient]);

  const failed = waiting.error?.message ?? decided.error?.message;
  if (!line) {
    return (
      <div className="space-y-4">
        <BackLink />
        {failed ? <Alert tone="danger">{failed}</Alert>
          : waiting.data && decided.data ? <Alert tone="warning">This prospect isn't on the World-Check list.</Alert>
            : <p className="text-sm text-ink-muted">Loading…</p>}
      </div>
    );
  }

  const { row } = line;
  const filesWaiting = waitingFiles(thread.data);
  // The file answered: the one picked, or else the first waiting in the top card, the latest send (12 Dec 2026).
  const latestFirst = (thread.data?.sends ?? []).flatMap((one) => one.files.filter((file) => file.status === "WAITING"));
  const answering = latestFirst.find((one) => one.id === picked) ?? latestFirst.at(0);
  return (
    <div className="space-y-6">
      <BackLink />

      <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-white px-6 py-5">
        <div className="flex items-center gap-3">
          <Avatar name={row.fullName} />
          <div>
            <h1 className="text-[1.625rem] font-bold">{row.fullName}</h1>
            <p className="mt-0.5 text-xs text-ink-muted">
              {[row.clientType === "ENTITY" ? "Entity" : "Individual", row.reference, row.country ? countryName(row.country) : null]
                .filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">World-Check</p>
          <p className="mt-1 flex flex-wrap justify-end gap-1.5">
            {line.decided ? <DecisionBadge decision={line.decided.decision} /> : <Badge tone="warning">Waiting</Badge>}
            {filesWaiting.length > 0 && (
              <Badge tone="warning">{filesWaiting.length} {filesWaiting.length === 1 ? "file" : "files"} waiting</Badge>
            )}
          </p>
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_27rem]">
        <div className="min-w-0 space-y-6">
          {!line.decided && <DecisionCard row={row} />}
          {thread.data && newestFirst(thread.data, true).map((event) => event.send ? (
            <SendCard key={`send-${event.send.id}`} prospectId={row.id} one={event.send} title="Sent by the desk"
              waitingLabel="Waiting on you" picked={answering?.id} onPick={setPicked}
              answerBox={answering && event.send.files.some((file) => file.id === answering.id)
                ? <AnswerBox key={answering.id} prospectId={row.id} file={answering} /> : undefined} />
          ) : (
            <DecisionRead key={`decision-${event.decision.earlierId ?? "now"}`} prospectId={row.id} one={event.decision} />
          ))}
        </div>
        <Card title="Prospect details">
          <Details row={row} />
        </Card>
      </div>
      {thread.isError && <Alert tone="danger">{thread.error.message}</Alert>}
    </div>
  );
}

/**
 * Compliance answers a file the desk sent once the prospect was cleared (11 Dec 2026, the user: "approve reject and
 * also attach also if they want any desc also"): Approve or Reject, needed; a description, files and web links of their own
 * (several, 11 Dec 2026), not. Right under the file, inside the send's card (12 Dec 2026, mockup approved).
 */
function AnswerBox({ prospectId, file }: { prospectId: string; file: WorldCheckSentFile }) {
  const [verdict, setVerdict] = useState<"APPROVE" | "REJECT">("APPROVE");
  const [remark, setRemark] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [links, setLinks] = useState<LinkDraft[]>([{ url: "", label: "" }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const filled = (field: string) => setErrors(({ [field]: _gone, ...rest }) => rest);
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();

  async function save() {
    setBusy(true);
    try {
      const form = new FormData();
      form.append("decision", verdict);
      if (remark.trim()) form.append("remark", remark.trim());
      appendAttachments(form, files, links);
      await http(`${WAITING}/${prospectId}/files/${file.id}`, { method: "POST", body: form });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: threadKey(prospectId) }),
        queryClient.invalidateQueries({ queryKey: WORLD_CHECK_KEY }),
        queryClient.invalidateQueries({ queryKey: KYC_NEWS_KEY }),
      ]);
    } catch (caught) {
      const said = toFormErrors(caught);
      setErrors({ ...said.fields, ...(said.form ? { form: said.form } : {}) });
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-5 border-t border-dashed border-line pt-4">
      {errors.form && <Alert tone="danger">{errors.form}</Alert>}
      <Field id="world-check-answer" label="Decision" required error={errors.decision}>
        <div id="world-check-answer" role="radiogroup" aria-label="Decision"
          className="grid grid-cols-2 divide-x divide-line overflow-hidden rounded-lg border border-line text-sm font-semibold">
          {([["APPROVE", "Approve"], ["REJECT", "Reject"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="radio" aria-checked={verdict === id} onClick={() => setVerdict(id)}
              className={cn("px-4 py-2", verdict === id
                ? (id === "APPROVE" ? "bg-emerald-600 text-white" : "bg-red-600 text-white")
                : "text-ink-soft hover:bg-canvas")}>
              {label}
            </button>
          ))}
        </div>
      </Field>
      <Field id="world-check-answer-remark" label="Description" error={errors.remark}>
        <TextArea id="world-check-answer-remark" rows={4} maxLength={1000} value={remark} onChange={(event) => setRemark(event.target.value)} />
      </Field>
      <AttachInputs id="world-check-answer" files={files} onFiles={setFiles} links={links} onLinks={setLinks}
        errors={errors} onFilled={filled} />
      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={() => {
          setVerdict("APPROVE");
          setRemark("");
          setFiles([]);
          setLinks([{ url: "", label: "" }]);
          setErrors({});
        }}>Cancel</Button>
        <Button variant={verdict === "REJECT" ? "danger" : "primary"} onClick={() => void save()} disabled={busy}>
          {verdict === "REJECT" ? "Reject" : "Approve"}
        </Button>
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link to={WORLD_CHECK_TAB} className="inline-flex items-center gap-1 text-sm font-medium text-ink-muted hover:text-primary-700">
      <ChevronLeft aria-hidden="true" className="size-4" />
      KYC review queue
    </Link>
  );
}

function Card({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white">
      <h2 className="border-b border-line px-6 py-4 text-base font-bold">{title}</h2>
      <div className="flex-1 px-6 py-5">{children}</div>
      {footer && <footer className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</footer>}
    </section>
  );
}

/**
 * What Compliance screens, a line between each row (11 Dec 2026, the user: the card "looks very odd"), with an
 * individual's date of birth and passport number, what World-Check is run against.
 */
function Details({ row }: { row: WorldCheckWaiting }) {
  const people = row.people.length > 0 ? row.people.map((one) => `${one.fullName} (${one.role})`).join(", ") : "None";
  const individual = row.clientType !== "ENTITY";
  const details: [string, ReactNode][] = [
    ["Client type", individual ? "Individual" : "Entity"],
    ...(individual ? [
      ["Date of birth", row.dateOfBirth ? formatDate(row.dateOfBirth) : "—"],
      ["Passport number", row.passportNumber ?? "—"],
    ] satisfies [string, ReactNode][] : []),
    ["Country", row.country ? countryName(row.country) : "—"],
    ["Email", row.email ?? "—"],
    ["Phone", row.phone ?? "—"],
    [individual ? "Other holders" : "People", people],
    ["Relationship managers", row.relationshipManagers.length > 0 ? row.relationshipManagers.join(", ") : "—"],
    ["Added", `${formatDateTime(row.addedAt)} by ${row.addedBy}`],
  ];
  return <DetailRows rows={details} narrow />;
}

/**
 * Compliance decide: Approve or Reject, a remark and the World-Check report, all three needed; further files and web
 * links, each with a description, if they want (11 Dec 2026, the user: "comp should be able to attach multiple file any
 * url any description"). The first file is kept as the report.
 */
function DecisionCard({ row }: { row: WorldCheckWaiting }) {
  const [decision, setDecision] = useState<"GO_AHEAD" | "STOP" | null>(null);
  const [remark, setRemark] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [links, setLinks] = useState<LinkDraft[]>([{ url: "", label: "" }]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // A message goes once its box is filled in.
  const filled = (field: string) => setErrors(({ [field]: _gone, ...rest }) => rest);
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function save() {
    const missing: Record<string, string> = {};
    if (!decision) missing.decision = "Choose Approve or Reject.";
    if (!remark.trim()) missing.remark = "Write a remark.";
    if (files.length === 0) missing.files = "Attach the World-Check report.";
    setErrors(missing);
    if (Object.keys(missing).length > 0 || !decision) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("decision", decision);
      form.append("remark", remark.trim());
      appendAttachments(form, files, links);
      await http(`${WAITING}/${row.id}`, { method: "POST", body: form });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: WORLD_CHECK_KEY }),
        queryClient.invalidateQueries({ queryKey: KYC_NEWS_KEY }),
      ]);
      // Back to the tab, where the next one waiting is (mockup, 11 Dec 2026).
      const notice: WorldCheckNotice = {
        worldCheckNotice: decision === "GO_AHEAD"
          ? `${row.fullName} approved at World-Check.`
          : `${row.fullName} rejected at World-Check and moved to Inactive.`,
      };
      void navigate(WORLD_CHECK_TAB, { state: notice });
    } catch (caught) {
      const said = toFormErrors(caught);
      setErrors({ ...said.fields, ...(said.form ? { form: said.form } : {}) });
      setBusy(false);
    }
  }

  return (
    <Card title="Decision" footer={<>
      <Button variant="ghost" onClick={() => void navigate(WORLD_CHECK_TAB)}>Cancel</Button>
      <Button variant={decision === "STOP" ? "danger" : "primary"} onClick={() => void save()} disabled={busy}>
        {decision === "STOP" ? "Reject" : "Approve"}
      </Button>
    </>}>
      <div className="space-y-5">
        {errors.form && <Alert tone="danger">{errors.form}</Alert>}

        <Field id="world-check-decision" label="Decision" required error={errors.decision}>
          <div id="world-check-decision" role="radiogroup" aria-label="Decision"
            className="grid grid-cols-2 divide-x divide-line overflow-hidden rounded-lg border border-line text-sm font-semibold">
            {([["GO_AHEAD", "Approve"], ["STOP", "Reject"]] as const).map(([id, label]) => (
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

        <AttachInputs id="world-check" files={files} onFiles={setFiles} links={links} onLinks={setLinks} filesRequired
          errors={errors} onFilled={filled} />
      </div>
    </Card>
  );
}
