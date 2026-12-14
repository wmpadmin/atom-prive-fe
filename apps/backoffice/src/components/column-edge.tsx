import { useCallback, useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";

/**
 * A column heading's right edge, which is also the handle for how wide the column is. Built like a side panel's edge:
 * the arrow keys move it a step at a time (Shift for a bigger step), and Home or a double-click puts the column back to
 * its own width. The width is written down once, on release. Pressing it never starts the heading's own drag to move
 * the column.
 */
export function ColumnEdge({ label, width, narrowest, widest, onDrag, onSettled }: {
  /** What the handle is called to a screen reader, such as "How wide the Paper column is". */
  label: string;
  /** The column's width now, in pixels; read off the heading when the reader has not set one. */
  width: number | undefined;
  narrowest: number;
  widest: number;
  onDrag: (to: number) => void;
  /** Undefined puts the column back to its own width. */
  onSettled: (to: number | undefined) => void;
}) {
  const handle = useRef<HTMLDivElement>(null);
  const took = useRef<{ from: number; width: number } | null>(null);
  const latest = useRef(width);
  useEffect(() => {
    latest.current = width;
  }, [width]);
  const within = useCallback((to: number) => Math.min(widest, Math.max(narrowest, Math.round(to))), [narrowest, widest]);
  /** The heading's width as laid out, when the reader has not set one. */
  const measured = () => handle.current?.parentElement?.getBoundingClientRect().width ?? narrowest;

  useEffect(() => {
    const moved = (event: PointerEvent) => {
      const holding = took.current;
      if (!holding) return;
      event.preventDefault();
      latest.current = within(holding.width + event.clientX - holding.from);
      onDrag(latest.current);
    };
    const released = () => {
      if (!took.current) return;
      took.current = null;
      onSettled(latest.current);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
    };
    window.addEventListener("pointermove", moved);
    window.addEventListener("pointerup", released);
    window.addEventListener("pointercancel", released);
    return () => {
      window.removeEventListener("pointermove", moved);
      window.removeEventListener("pointerup", released);
      window.removeEventListener("pointercancel", released);
    };
  }, [onDrag, onSettled, within]);

  const byKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Home") {
      event.preventDefault();
      onSettled(undefined);
      return;
    }
    const step = event.shiftKey ? 48 : 16;
    // The handle is on the right, so moving it right makes the column wider.
    const by = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
    if (by === 0) return;
    event.preventDefault();
    latest.current = within((latest.current ?? measured()) + by);
    onSettled(latest.current);
  };

  return (
    <div
      ref={handle}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width === undefined ? undefined : Math.round(width)}
      aria-valuemin={narrowest}
      aria-valuemax={widest}
      tabIndex={0}
      onKeyDown={byKey}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onSettled(undefined);
      }}
      onClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => {
        // Not the heading's own press, which would start moving the column.
        event.stopPropagation();
        if (event.button !== 0) return;
        event.preventDefault();
        took.current = { from: event.clientX, width: width ?? measured() };
        document.body.style.setProperty("cursor", "col-resize");
        document.body.style.setProperty("user-select", "none");
      }}
      className="absolute top-0 -right-1 z-10 h-full w-2 cursor-col-resize
        before:absolute before:inset-y-2 before:left-1/2 before:w-0.5 before:-translate-x-1/2 before:rounded-full
        before:bg-line hover:before:bg-primary-600 focus-visible:before:bg-primary-600 focus-visible:outline-none"
    />
  );
}
