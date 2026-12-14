import { Button, Dialog, cn } from "@atomprive/ui";
import { Download } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormApplication } from "../onboarding/application";
import { SelfCertificationPages } from "../onboarding/onboarding-print";
import { agreementFields, certChips, drawAgreement } from "./agreement-download";
import "./agreement-word.css";

/**
 * The agreement opened from Documents (8 Dec 2026): the firm's Word file drawn read-only with what was kept in its
 * fields, as on the Agreement tab, in a box over the page with its download.
 */
export function AgreementViewer({ prospectId, entity, holderId = null, fileName, onDownload, onClose }: {
  prospectId: string;
  entity: boolean;
  /** Whose agreement (14 Dec 2026, one per holder); the main holder's when none. */
  holderId?: string | null;
  fileName: string;
  onDownload: () => void;
  onClose: () => void;
}) {
  const paper = useRef<HTMLDivElement>(null);
  const [drawing, setDrawing] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => {
    const root = paper.current;
    if (!root) return;
    let gone = false;
    void (async () => {
      try {
        const { values } = await agreementFields(prospectId, entity, holderId);
        if (gone) return;
        const drawn = await drawAgreement(root, entity, values, false, () => {}, () => gone);
        if (drawn) setDrawing("ready");
      } catch {
        if (!gone) setDrawing("failed");
      }
    })();
    return () => {
      gone = true;
    };
  }, [prospectId, entity, holderId]);
  return (
    <Dialog open size="2xl" tall title={fileName} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="agreement-paper min-h-0 flex-1">
          {drawing !== "ready" && (
            <p className="p-10 text-center text-sm text-ink-muted">
              {drawing === "failed" ? "The Word file couldn't be opened." : "Opening the Word file…"}
            </p>
          )}
          <div ref={paper} className={cn(drawing !== "ready" && "invisible h-0 overflow-hidden")} />
        </div>
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onDownload}><Download aria-hidden="true" />Download Word</Button>
        </div>
      </div>
    </Dialog>
  );
}

/**
 * The self-certification opened from Documents (8 Dec 2026): the same pages as the Agreement tab and its Download PDF,
 * read-only, a chip for each form, in a box over the page with its download.
 */
export function SelfCertificationViewer({ application, name, fileName, busy, onDownload, onClose }: {
  application: FormApplication;
  name: string;
  fileName: string;
  busy: boolean;
  onDownload: () => void;
  onClose: () => void;
}) {
  const pages = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  const chips = useMemo(() => certChips(application, name), [application, name]);
  function go(at: number) {
    setShown(at);
    const box = pages.current;
    const section = box?.querySelectorAll<HTMLElement>(".op-doc > section")[at];
    if (box && section) box.scrollTo({ top: section.offsetTop - 16, behavior: "smooth" });
  }
  return (
    <Dialog open size="2xl" tall title={fileName} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        {chips.length > 1 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Go to a form">
            {chips.map((label, at) => (
              <button key={label} type="button" onClick={() => go(at)}
                className={cn("rounded-full border px-3 py-1 text-xs font-semibold",
                  shown === at ? "border-primary-200 bg-primary-50 text-primary-700" : "border-line bg-white text-ink-soft hover:bg-canvas")}>
                {label}
              </button>
            ))}
          </div>
        )}
        <div ref={pages} className="agreement-cert min-h-0 flex-1">
          <div className="op-doc op-brand"><SelfCertificationPages application={application} /></div>
        </div>
        <div className="flex justify-end">
          <Button variant="secondary" disabled={busy} onClick={onDownload}>
            <Download aria-hidden="true" />{busy ? "Preparing…" : "Download PDF"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

