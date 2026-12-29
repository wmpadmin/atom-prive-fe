import { ChevronDown, Landmark, UserRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { useMyTrusts, useOpenTrust, viewerOf } from "../lib/trusts";

/**
 * Which trust is open, at the top of every page (29 Dec 2026): one person signs in once and picks among the trusts they
 * are on, and their own portal where they are a client too. Not drawn for a client on no trust.
 */
export function TrustPicker() {
  const mine = useMyTrusts().data;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const pick = useOpenTrust(() => {
    setOpen(false);
    // One proposal or account is the last trust's own; its list is where the next one's are.
    const [, , place, one] = pathname.split("/");
    if (one) void navigate(`/new/${place}`, { replace: true });
  });

  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  if (!mine || mine.trusts.length === 0) return null;
  const { trust } = viewerOf(mine);
  const places = [
    ...(mine.ownPortal ? [{ id: null, name: mine.name, note: "Own portal" }] : []),
    ...mine.trusts.map((one) => ({ id: one.trustId, name: one.trustName, note: `Trust · ${one.accountId}` })),
  ];
  const several = places.length > 1;
  const now = places.find((one) => one.id === (trust?.trustId ?? null)) ?? places[0]!;
  const Icon = now.id ? Landmark : UserRound;
  const face = (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <span className="min-w-0 text-left leading-tight">
        <span className="block truncate text-sm font-bold text-ink">{now.name}</span>
        <span className="block text-xs text-ink-muted">{now.note}</span>
      </span>
    </>
  );

  if (!several) return <div className="flex min-w-0 items-center gap-3">{face}</div>;
  return (
    <div ref={box} className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        className="flex max-w-full items-center gap-3 rounded-xl py-1.5 pr-2 pl-1.5 hover:bg-white"
      >
        {face}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
      </button>
      {open && (
        <div role="menu" className="absolute left-0 z-30 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-white p-1.5 shadow-lg">
          {places.map((one) => (
            <button
              key={one.id ?? "own"}
              type="button"
              role="menuitemradio"
              aria-checked={one.id === now.id}
              disabled={pick.isPending}
              onClick={() => (one.id === now.id ? setOpen(false) : pick.mutate(one.id))}
              className={`block w-full rounded-lg px-3 py-2 text-left disabled:opacity-60 ${one.id === now.id ? "bg-primary-50" : "hover:bg-sidebar"}`}
            >
              <span className="block truncate text-sm font-semibold text-ink">{one.name}</span>
              <span className="block text-xs text-ink-muted">{one.note}</span>
            </button>
          ))}
          {pick.isError && <p role="alert" className="px-3 py-2 text-xs text-red-600">{pick.error.message}</p>}
        </div>
      )}
    </div>
  );
}
