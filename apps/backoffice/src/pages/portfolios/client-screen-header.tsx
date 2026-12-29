import { Avatar } from "@atomprive/ui";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";

/** The top of a client's own screen under a list of clients: the way back, who it is, and where they stand. */
export function ClientScreenHeader({ to, list, client, badges, tile, children }: {
  /** The list it was opened from, by address and by name. */
  to: string;
  list: string;
  client: { clientName: string; clientPhoto: string | null } | undefined;
  badges?: ReactNode;
  /** A figure at the right, over the last of three tabs under it. */
  tile?: ReactNode;
  /** The line under the name. */
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  const fromList = (useLocation().state as { fromList?: boolean } | null)?.fromList === true;
  return (
    <header className={tile ? "grid items-end gap-4 sm:grid-cols-3" : undefined}>
      <div className={tile ? "sm:col-span-2" : undefined}>
      {/* Back to the list as it was left; the plain list for a reader who came another way. */}
      <Link to={to} className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-primary-700 hover:underline"
        onClick={(event) => {
          if (!fromList || event.metaKey || event.ctrlKey || event.shiftKey) return;
          event.preventDefault();
          void navigate(-1);
        }}>
        <ChevronLeft aria-hidden="true" className="size-4" />
        {list}
      </Link>
      {client && (
        <div className="flex items-center gap-3">
          <Avatar name={client.clientName} photo={client.clientPhoto} className="size-11" />
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h1 className="text-[1.625rem] leading-tight font-bold">{client.clientName}</h1>
              {badges}
            </div>
            <p className="mt-0.5 text-sm text-ink-muted">{children}</p>
          </div>
        </div>
      )}
      </div>
      {tile}
    </header>
  );
}
