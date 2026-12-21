import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { newsLine, waitingLine, type News, type Waiting } from "./prospect-news";

/** The box's width, in pixels: placed to the mark's left when there is no room on its right. */
const BOX_WIDTH = 360;

type Line = { lead: string; rest: string };

/**
 * A mark beside a prospect's name on Prospective Clients. Pointing at it, or tabbing to it, shows what it is about, above
 * the page so the table never cuts it off.
 */
function RowMark({ label, lines, children }: { label: string; lines: Line[]; children: ReactNode }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  function show(sign: HTMLElement) {
    const box = sign.getBoundingClientRect();
    const roomRight = window.innerWidth - box.right - 16 >= BOX_WIDTH;
    setAt({ left: roomRight ? box.right + 8 : Math.max(8, box.left - 8 - BOX_WIDTH), top: box.top - 6 });
  }
  return (
    <button type="button" aria-label={`${label}: ${lines.map((line) => `${line.lead} ${line.rest}`).join(". ")}`}
      onMouseEnter={(event) => show(event.currentTarget)} onMouseLeave={() => setAt(null)}
      onFocus={(event) => show(event.currentTarget)} onBlur={() => setAt(null)}
      className="ml-2 inline-grid -translate-y-px place-items-center rounded align-middle focus-visible:outline-2 focus-visible:outline-primary-500">
      {children}
      {at && lines.length > 0 && createPortal(
        <div role="tooltip" style={{ left: at.left, top: at.top, width: BOX_WIDTH }}
          className="pointer-events-none fixed z-50 space-y-1 rounded-lg bg-slate-900 px-3 py-2.5 text-left text-xs leading-normal font-medium text-white shadow-lg">
          {lines.map((line, index) => (
            <p key={index}><b className="font-semibold text-amber-200">{line.lead}</b> {line.rest}</p>
          ))}
        </div>,
        document.body,
      )}
    </button>
  );
}

/**
 * The warning sign (14 Dec 2026, the user: "agar koi reject ya koi remark hai toh rm and op k pc client me ek esa dal do",
 * with a yellow warning sign; mockup approved): Compliance are waiting on the desk; since 19 Dec 2026 anything that needs
 * an RM's or Operations' action.
 */
export function ComplianceWaitingSign({ items }: { items: Waiting[] }) {
  const lines = items.map(waitingLine);
  return (
    <RowMark label="Needs action" lines={lines.length > 0 ? lines : [{ lead: "Compliance", rest: "are waiting on a paper" }]}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[1.125rem]">
        <path d="M12 2.6 22.4 20.6H1.6Z" fill="#fcd34d" stroke="#1f2937" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M12 9v5.2" stroke="#1f2937" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="12" cy="17.3" r="1.25" fill="#1f2937" />
      </svg>
    </RowMark>
  );
}

/**
 * What is new on a prospect since the reader last opened it (19 Dec 2026, mockup approved): a green tick for a go-ahead
 * from Compliance (the user: "add green ind where its go head from comp"), a red dot for the rest.
 */
export function ProspectNewsMarks({ items }: { items: News[] }) {
  const goAheads = items.filter((one) => one.goAhead).map(newsLine);
  const others = items.filter((one) => !one.goAhead).map(newsLine);
  return (
    <>
      {goAheads.length > 0 && (
        <RowMark label="Go-ahead from Compliance" lines={goAheads}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
            <circle cx="12" cy="12" r="11" fill="#16a34a" />
            <path d="M6.8 12.4l3.5 3.5 7-7.4" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </RowMark>
      )}
      {others.length > 0 && (
        <RowMark label="New" lines={others}>
          <span aria-hidden="true" className="m-1 size-2.5 rounded-full bg-red-600" />
        </RowMark>
      )}
    </>
  );
}
