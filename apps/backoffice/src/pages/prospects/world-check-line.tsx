import { http, type ApiError } from "@atomprive/api-client";
import { Button, useProtectFile } from "@atomprive/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Download } from "lucide-react";
import { lockedPaperName, saveLockedFile } from "../../lib/download";
import { formatDateTime } from "../../lib/labels";

/** Compliance's World-Check decision as kept (10 Dec 2026). Read with a hand-written call until the API client is next generated. */
type WorldCheckDecided = {
  decision: "GO_AHEAD" | "STOP";
  remark: string;
  fileName: string;
  sizeBytes: number;
  decidedBy: string;
  decidedAt: string;
};

/**
 * The World-Check decision on the prospect's Client details (10 Dec 2026): Compliance's go-ahead, its remark and the
 * report, which downloads locked like every other paper. Nothing is drawn for a prospect from before World-Check.
 */
export function WorldCheckLine({ prospectId, row }: {
  prospectId: string;
  row: (label: string, value: ReactNode) => ReactNode;
}) {
  const decided = useQuery<WorldCheckDecided | undefined, ApiError>({
    queryKey: [`/api/backoffice/prospects/${prospectId}/world-check`],
    queryFn: () => http<WorldCheckDecided | undefined>(`/api/backoffice/prospects/${prospectId}/world-check`),
  });
  const protect = useProtectFile();
  const one = decided.data;
  if (!one) return null;
  const name = lockedPaperName(one.fileName);
  return row("World-Check", (
    <div className="space-y-1.5">
      <p>
        <span className="font-semibold">{one.decision === "GO_AHEAD" ? "Go-ahead" : "Stopped"}</span>
        {` · ${formatDateTime(one.decidedAt)} by ${one.decidedBy}`}
      </p>
      <p className="whitespace-pre-line text-ink-soft">{one.remark}</p>
      <Button variant="secondary" size="sm" onClick={() => protect({
        name, of: { prospectId },
        save: () => saveLockedFile(`/api/backoffice/prospects/${prospectId}/world-check/report`, name),
      })}>
        <Download aria-hidden="true" />
        Download report
      </Button>
    </div>
  ));
}
