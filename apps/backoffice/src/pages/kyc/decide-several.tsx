import { http } from "@atomprive/api-client";
import type { KycDocumentRow } from "@atomprive/api-client/backoffice";
import { Alert, Button, Dialog, Field, TextArea } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { toFormErrors } from "../../lib/api-errors";
import { shortTitle } from "../../lib/short-title";

/** The longest a remark can be, as the API allows. */
const MOST_CHARACTERS = 500;

/** A tick box in a row the page opens: the click is the box's own. */
export function TickBox({ label, checked, partly = false, onChange }: {
  label: string;
  checked: boolean;
  partly?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={checked}
      onClick={(event: MouseEvent<HTMLInputElement>) => event.stopPropagation()}
      ref={(element) => {
        if (element) element.indeterminate = partly;
      }}
      onChange={(event) => onChange(event.target.checked)}
      className="size-4 cursor-pointer rounded border-line accent-primary-600"
    />
  );
}

/**
 * Several of one holder's papers approved or rejected at once (9 Dec 2026, the user: "approve all … or select … and give
 * remarks on all or particular"). 10 Dec 2026 (mockup `4 Mockups/Compliance/remark-per-paper/`): every paper has its own
 * box, always open, under one remark for all written once; a paper keeps both, the one for all first (the server joins
 * them). Every paper needs one or the other, as a paper decided on its own screen needs a remark.
 */
export function DecideSeveral({ approve, papers, holderName, onClose, onDone }: {
  approve: boolean;
  papers: KycDocumentRow[];
  holderName: string;
  onClose: () => void;
  onDone: (count: number) => void;
}) {
  const queryClient = useQueryClient();
  const [forAll, setForAll] = useState("");
  // Each paper's own remark, kept after the one for all.
  const [own, setOwn] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const hasRemark = (id: string) => forAll.trim().length > 0 || (own[id]?.trim().length ?? 0) > 0;
  const withRemark = papers.filter((one) => hasRemark(one.id)).length;
  const ready = papers.length > 0 && withRemark === papers.length;
  // No red boxes on a fresh box: only once something has been typed.
  const started = forAll.trim().length > 0 || Object.values(own).some((one) => one.trim().length > 0);
  const word = approve ? "remark" : "reason";
  const Word = approve ? "Remark" : "Reason";
  const count = `${papers.length} paper${papers.length === 1 ? "" : "s"}`;

  async function record() {
    setBusy(true);
    setProblem(undefined);
    try {
      await http("/api/backoffice/kyc/documents/decisions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approved: approve,
          reason: forAll.trim(),
          papers: papers.map((one) => (own[one.id]?.trim()
            ? { documentId: one.id, reason: own[one.id].trim() }
            : { documentId: one.id })),
        }),
      });
      void queryClient.invalidateQueries();
      onDone(papers.length);
    } catch (caught) {
      const said = toFormErrors(caught);
      setProblem(said.form ?? said.fields?.reason ?? "That couldn't be recorded.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open title={`${approve ? "Approve" : "Reject"} ${count} · ${holderName}`} size="lg" onClose={onClose}>
      <div className="space-y-3">
        {problem && <Alert tone="danger">{problem}</Alert>}
        <Field id="several-for-all" label={`${Word} for all`}>
          <TextArea id="several-for-all" rows={2} maxLength={MOST_CHARACTERS} value={forAll}
            onChange={(event) => setForAll(event.target.value)} />
        </Field>
        <ul className="max-h-[50vh] divide-y divide-line overflow-y-auto rounded-xl border border-line">
          {papers.map((one) => (
            <li key={one.id} className="grid grid-cols-[minmax(0,14rem)_minmax(0,1fr)] items-center gap-3 px-3 py-2">
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold" title={one.kindTitle}>{shortTitle(one.kindTitle)}</span>
                <span className="block truncate text-xs text-ink-muted" title={one.fileName}>{one.fileName}</span>
              </span>
              <TextArea aria-label={`Own ${word} for ${one.kindTitle}`} rows={2} maxLength={MOST_CHARACTERS}
                placeholder={`Own ${word}`} value={own[one.id] ?? ""}
                aria-invalid={started && !hasRemark(one.id) ? true : undefined}
                onChange={(event) => setOwn((was) => ({ ...was, [one.id]: event.target.value }))} />
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-ink-muted">
            <span className="font-bold text-ink">{withRemark} of {papers.length}</span> have a {word}
          </span>
          <span className="flex gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button variant={approve ? "primary" : "danger"} disabled={busy || !ready} onClick={() => void record()}>
              {approve && <Check aria-hidden="true" />}
              {busy ? "Recording…" : `${approve ? "Approve" : "Reject"} ${count}`}
            </Button>
          </span>
        </div>
      </div>
    </Dialog>
  );
}
