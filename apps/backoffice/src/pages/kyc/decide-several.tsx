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
 * remarks on all or particular"): one remark for all, and any paper's own remark in its place. Every paper needs one,
 * its own or the one for all, as a paper decided on its own screen does.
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
  // A paper's own remark; absent while it takes the one for all.
  const [own, setOwn] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const remarkOf = (id: string) => (own[id]?.trim() ? own[id].trim() : forAll.trim());
  const ready = papers.length > 0 && papers.every((one) => remarkOf(one.id).length > 0);
  const word = approve ? "remark" : "reason";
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
        <Field id="several-for-all" label={approve ? "Remark for all" : "Reason for all"}>
          <TextArea id="several-for-all" rows={3} maxLength={MOST_CHARACTERS} value={forAll}
            onChange={(event) => setForAll(event.target.value)} />
        </Field>
        <ul className="max-h-[45vh] space-y-2 overflow-y-auto">
          {papers.map((one) => {
            const writing = own[one.id] !== undefined;
            return (
              <li key={one.id} className="rounded-xl border border-line px-3 py-2">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0">
                    <span className="font-semibold" title={one.kindTitle}>{shortTitle(one.kindTitle)}</span>
                    <span className="ml-2 text-xs text-ink-muted">{one.fileName}</span>
                  </span>
                  <button type="button" className="shrink-0 text-xs font-semibold text-primary-700 hover:underline"
                    onClick={() => setOwn((was) => {
                      const next = { ...was };
                      if (writing) delete next[one.id];
                      else next[one.id] = "";
                      return next;
                    })}>
                    {writing ? `Remove own ${word}` : `Own ${word}`}
                  </button>
                </div>
                {writing && (
                  <TextArea aria-label={`Own ${word} for ${one.kindTitle}`} rows={2} maxLength={MOST_CHARACTERS}
                    className="mt-2" value={own[one.id]}
                    onChange={(event) => setOwn((was) => ({ ...was, [one.id]: event.target.value }))} />
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant={approve ? "primary" : "danger"} disabled={busy || !ready} onClick={() => void record()}>
            {approve && <Check aria-hidden="true" />}
            {busy ? "Recording…" : `${approve ? "Approve" : "Reject"} ${count}`}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
