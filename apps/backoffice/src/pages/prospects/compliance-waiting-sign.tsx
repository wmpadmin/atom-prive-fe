import { useState } from "react";
import { createPortal } from "react-dom";
import { waitingLine, type Waiting } from "./prospect-news";

/** The box's width, in pixels: placed to the sign's left when there is no room on its right. */
const BOX_WIDTH = 360;

/**
 * The warning sign beside a prospect's name on Prospective Clients (14 Dec 2026, the user: "agar koi reject ya koi remark
 * hai toh rm and op k pc client me ek esa dal do", with a yellow warning sign; mockup approved): Compliance are waiting
 * on the desk. Pointing at it, or tabbing to it, shows what they said, above the page so the table never cuts it off.
 */
export function ComplianceWaitingSign({ items }: { items: Waiting[] }) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const lines = items.map(waitingLine);
  function show(sign: HTMLElement) {
    const box = sign.getBoundingClientRect();
    const roomRight = window.innerWidth - box.right - 16 >= BOX_WIDTH;
    setAt({ left: roomRight ? box.right + 8 : Math.max(8, box.left - 8 - BOX_WIDTH), top: box.top - 6 });
  }
  const said = lines.length > 0 ? lines.map((line) => `${line.lead} ${line.rest}`).join(". ")
    : "Compliance are waiting on a paper";
  return (
    <button type="button" aria-label={`Compliance: ${said}`}
      onMouseEnter={(event) => show(event.currentTarget)} onMouseLeave={() => setAt(null)}
      onFocus={(event) => show(event.currentTarget)} onBlur={() => setAt(null)}
      className="ml-2 inline-grid -translate-y-px place-items-center rounded align-middle focus-visible:outline-2 focus-visible:outline-primary-500">
      <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[1.125rem]">
        <path d="M12 2.6 22.4 20.6H1.6Z" fill="#fcd34d" stroke="#1f2937" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M12 9v5.2" stroke="#1f2937" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="12" cy="17.3" r="1.25" fill="#1f2937" />
      </svg>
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
