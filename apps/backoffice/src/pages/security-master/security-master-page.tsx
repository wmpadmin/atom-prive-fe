import { ApiError } from "@atomprive/api-client";
import type { SecurityMasterColumn, SecurityMasterRows, SecurityMasterUpload } from "@atomprive/api-client/backoffice";
import { Alert, Button, cn, Pagination, useProtectFile } from "@atomprive/ui";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, CloudUpload, Database, Download, History, Home, Search } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useStaffUser } from "../../auth/session";
import { saveLockedFile } from "../../lib/download";
import { formatDate } from "../../lib/labels";
import { PAGE_SIZES } from "../../lib/page-sizes";
import { counted, SECURITIES, useMaster, type MasterKind } from "./master-kinds";
import { applies, bands, cellText, isNumeric } from "./security-master-format";
import { SecurityTree } from "./security-master-tree";
import { UploadSecurityMasterDialog } from "./upload-security-master-dialog";

/**
 * The Security master: the latest day's security data from Bloomberg, one row per security, as the client's template
 * lays it out — columns A to F (Asset Class to Security Name) held in place while the other 174 scroll, the
 * template's bands over the columns. Earlier days are on the History screen. Uploaded by whoever the permission matrix
 * gives Full access; View only reads it. The Structured product master is this same screen, told so by its kind.
 */
export function SecurityMasterPage({ kind = SECURITIES }: { kind?: MasterKind }) {
  const protect = useProtectFile();
  const master = useMaster(kind);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [uploaded, setUploaded] = useState<SecurityMasterUpload | null>(null);
  const [downloadProblem, setDownloadProblem] = useState<string | null>(null);

  const data = master.data;
  const latest = data?.days[0] ?? null;

  // Locked with the firm password (4 Dec 2026); filled in and uploaded still locked, the upload opens it.
  const download = () => {
    setDownloadProblem(null);
    protect({ name: kind.templateFile, save: () => saveLockedFile(kind.templateUrl(), kind.templateFile) });
  };

  const saved = (one: SecurityMasterUpload) => {
    setUploading(false);
    setUploaded(one);
    void queryClient.invalidateQueries({ queryKey: kind.masterKey() });
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <SecurityMasterCrumbs kind={kind} />
          <h1 className="mt-2 text-[1.625rem] font-bold">{kind.title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-ink-muted">
            {latest
              ? `${formatDate(latest.asOf)} · ${counted(kind, latest.rowCount)}`
              : kind.about}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Every day's upload on a screen of its own (26 Nov 2026), rather than in the side panel. */}
          <Button variant="secondary" onClick={() => navigate(`${kind.path}/history`)}>
            <History aria-hidden="true" className="size-4" />
            History
          </Button>
          <Button variant="secondary" onClick={download}>
            <Download aria-hidden="true" className="size-4" />
            Download template
          </Button>
          {data?.canUpload && (
            <Button onClick={() => setUploading(true)}>
              <CloudUpload aria-hidden="true" className="size-4" />
              {kind.uploadLabel}
            </Button>
          )}
        </div>
      </header>

      {downloadProblem && <Alert tone="danger">{downloadProblem}</Alert>}
      {uploaded && (
        <Alert tone="success">
          Uploaded {uploaded.fileName}: {formatDate(uploaded.asOf)}, {counted(kind, uploaded.rowCount)}.
          {latest && latest.id !== uploaded.id && " It is an earlier day than the latest, so it is on the History screen."}
        </Alert>
      )}
      {master.isError && <Alert tone="danger">{master.error.message}</Alert>}
      {master.isPending && <p className="text-sm text-ink-muted">Loading the {kind.named}…</p>}

      {data && data.uploads.length === 0 && (
        <section className="rounded-2xl border border-line bg-white px-6 py-14 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-primary-50 text-primary-700">
            <Database aria-hidden="true" className="size-6" />
          </span>
          <h2 className="mt-4 text-base font-bold">{kind.empty.heading}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-ink-muted">{kind.empty.text}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button variant="secondary" onClick={download}>
              <Download aria-hidden="true" className="size-4" />
              Download template
            </Button>
            {data.canUpload && (
              <Button onClick={() => setUploading(true)}>
                <CloudUpload aria-hidden="true" className="size-4" />
                Upload the first one
              </Button>
            )}
          </div>
        </section>
      )}

      {data && latest && <SecurityDay key={latest.id} kind={kind} uploadId={latest.id} columns={data.columns} />}

      {uploading && <UploadSecurityMasterDialog kind={kind} onClose={() => setUploading(false)} onSaved={saved} />}
    </div>
  );
}

/**
 * One upload opened from the History screen, on a screen of its own (26 Nov 2026): its day and file over the same
 * table, and Back to the History screen.
 */
export function SecurityMasterUploadPage({ kind = SECURITIES }: { kind?: MasterKind }) {
  const master = useMaster(kind);
  const { uploadId = "" } = useParams();
  const navigate = useNavigate();
  const upload = master.data?.uploads.find((one) => one.id === uploadId);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <SecurityMasterCrumbs kind={kind} here="History" also={upload ? formatDate(upload.asOf) : undefined} />
          <h1 className="mt-2 text-[1.625rem] font-bold">
            {kind.title}{upload && ` · ${formatDate(upload.asOf)}`}
          </h1>
          {upload && (
            <p className="mt-1 max-w-3xl text-sm text-ink-muted">
              {upload.fileName} · {counted(kind, upload.rowCount)}{" · "}{upload.replacedAt ? "Replaced" : "Current"}
            </p>
          )}
        </div>
        <Button variant="secondary" onClick={() => navigate(`${kind.path}/history`)}>
          <ChevronLeft aria-hidden="true" className="size-4" />
          Back to history
        </Button>
      </header>

      {master.isError && <Alert tone="danger">{master.error.message}</Alert>}
      {master.isPending && <p className="text-sm text-ink-muted">Loading the upload…</p>}
      {master.data && !upload && <Alert tone="danger">No such {kind.named} upload.</Alert>}
      {master.data && upload && <SecurityDay key={upload.id} kind={kind} uploadId={upload.id} columns={master.data.columns} />}
    </div>
  );
}

type DayTab = "classes" | "all";

/**
 * One upload's securities in two tabs, like Bank holdings (1 Dec 2026): By asset class, a tree of asset class, sub-asset
 * and the one under it; and All data, every column of the template.
 */
function SecurityDay({ kind, uploadId, columns }: { kind: MasterKind; uploadId: string; columns: SecurityMasterColumn[] }) {
  const [tab, setTab] = useState<DayTab>("classes");
  const tabs: [DayTab, string][] = [["classes", kind.treeTab], ["all", "All data"]];
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="View" className="flex w-fit gap-1 rounded-xl border border-line bg-white p-1">
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold",
              tab === id ? "bg-primary-50 text-primary-700 ring-1 ring-primary-100" : "text-ink-muted hover:text-ink")}>
            {label}
          </button>
        ))}
      </div>
      {tab === "classes" ? <SecurityTree kind={kind} uploadId={uploadId} columns={columns} /> : <AllData kind={kind} uploadId={uploadId} columns={columns} />}
    </div>
  );
}

/** One upload's securities: a tab per asset class, a search of the identifiers, the table and its pages. */
function AllData({ kind, uploadId, columns }: { kind: MasterKind; uploadId: string; columns: SecurityMasterColumn[] }) {
  const [only, setOnly] = useState<string>("ALL");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(PAGE_SIZES[PAGE_SIZES.length - 1] ?? 50);

  // The search goes to the server once the typing pauses, not on every key.
  useEffect(() => {
    const wait = setTimeout(() => { setSearch(query.trim()); setPage(0); }, 300);
    return () => clearTimeout(wait);
  }, [query]);

  const asked = { only: only === "ALL" ? undefined : only, search: search || undefined, page, size };
  const rows = useQuery<SecurityMasterRows, ApiError>({
    queryKey: [kind.path, uploadId, asked],
    queryFn: ({ signal }) => kind.rows(uploadId, asked, signal),
    placeholderData: keepPreviousData,
  });

  // The table fits the window under the page's heading (1 Dec 2026, "table heading bhi freeze kro"): only its rows scroll,
  // under its own frozen heading. Taller than the window, the page scrolled it up under the screen's sticky heading and
  // its heading went out of sight.
  const box = useRef<HTMLDivElement>(null);
  const below = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<number | null>(null);
  const shownRows = rows.data?.rows.length ?? 0;
  useLayoutEffect(() => {
    const measure = () => {
      if (!box.current) return;
      const top = box.current.getBoundingClientRect().top + window.scrollY;
      const under = below.current?.getBoundingClientRect().height ?? 0;
      setFit(Math.max(240, Math.floor(window.innerHeight - top - under - 40)));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [shownRows]);

  return (
    <section className="rounded-2xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label={kind.classHeading} className="flex flex-wrap gap-1 rounded-xl border border-line p-1">
          {[{ id: "ALL", label: "All" }, ...kind.classes].map((one) => (
            <button key={one.id} type="button" role="tab" aria-selected={only === one.id}
              onClick={() => { setOnly(one.id); setPage(0); }}
              className={cn("rounded-lg px-3 py-1.5 text-sm font-semibold",
                only === one.id ? "bg-primary-50 text-primary-700 ring-1 ring-primary-100" : "text-ink-muted hover:text-ink")}>
              {one.label}
              <span className="ml-1.5 font-medium text-ink-muted tabular-nums">{rows.data?.counts[one.id] ?? "—"}</span>
            </button>
          ))}
        </div>
        <label className="relative ml-auto min-w-64">
          <span className="sr-only">{kind.search.label}</span>
          <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
          <input type="search" value={query} placeholder={kind.search.placeholder}
            onChange={(event) => setQuery(event.target.value)}
            className="h-10 w-full rounded-xl border border-line bg-white pr-3 pl-9 text-sm placeholder:text-ink-muted focus-visible:ring-2 focus-visible:ring-primary-200 focus-visible:outline-none" />
        </label>
      </div>

      {rows.isError && <div className="mt-4"><Alert tone="danger">{rows.error.message}</Alert></div>}
      <div className="mt-4">
        <SecurityTable kind={kind} columns={columns} rows={rows.data} loading={rows.isPending} boxRef={box} maxHeight={fit} />
      </div>
      <div ref={below}>
      {kind.dataNote && <p className="mt-2 text-xs text-ink-muted">{kind.dataNote}</p>}
      {rows.data && rows.data.total > 0 && (
        <div className="mt-3">
          <Pagination page={page} pageSize={size} totalItems={rows.data.total} onPageChange={setPage}
            pageSizes={PAGE_SIZES} onPageSizeChange={(next) => { setSize(next); setPage(0); }}
            noun={kind.noun} />
        </div>
      )}
      </div>
    </section>
  );
}

/**
 * Where the Security master sits on the reader's menu: under Portfolio management for the desk, under Home for the rest.
 * Its History screen is one step under it, and an upload opened from there one more.
 */
export function SecurityMasterCrumbs({ kind, here, also }: { kind: MasterKind; here?: string; also?: string }) {
  const user = useStaffUser();
  return (
    <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
      <Link to="/" aria-label="Home" className="hover:text-ink"><Home aria-hidden="true" className="size-4" /></Link>
      {user.activeRole === "PORTFOLIO_MANAGER" && (
        <>
          <ChevronRight aria-hidden="true" className="size-3.5" />
          <span>Portfolio management</span>
        </>
      )}
      <ChevronRight aria-hidden="true" className="size-3.5" />
      {here ? (
        <>
          <Link to={kind.path} className="hover:text-ink">{kind.title}</Link>
          <ChevronRight aria-hidden="true" className="size-3.5" />
          {also ? (
            <>
              <Link to={`${kind.path}/history`} className="hover:text-ink">{here}</Link>
              <ChevronRight aria-hidden="true" className="size-3.5" />
              <span aria-current="page" className="font-semibold text-ink">{also}</span>
            </>
          ) : (
            <span aria-current="page" className="font-semibold text-ink">{here}</span>
          )}
        </>
      ) : (
        <span aria-current="page" className="font-semibold text-ink">{kind.title}</span>
      )}
    </nav>
  );
}

/**
 * The day's securities under the template's 180 columns: its bands on top, the labels under them, A to F held at
 * the left while the rest scroll sideways, and both heading rows held at the top while the rows scroll down.
 */
function SecurityTable({ kind, columns, rows, loading, boxRef, maxHeight }: {
  kind: MasterKind;
  columns: SecurityMasterColumn[]; rows: SecurityMasterRows | undefined; loading: boolean;
  boxRef?: RefObject<HTMLDivElement | null>;
  /** How tall the box may be to fit the window; the old fixed limit until it is measured. */
  maxHeight?: number | null;
}) {
  const frozen = columns.filter((one) => one.frozen);
  const rest = columns.filter((one) => !one.frozen);
  const restBands = useMemo(() => bands(rest), [rest]);
  const day = (iso: string) => formatDate(iso);
  const widths = kind.frozenWidths;
  // Where each frozen column starts: the widths of the ones before it, added up.
  const left = (index: number) => `calc(${widths.slice(0, index).join(" + ") || "0rem"})`;
  const pinned = (index: number): CSSProperties => ({
    position: "sticky", left: left(index), width: widths[index], minWidth: widths[index], maxWidth: widths[index],
  });
  const lastFrozen = "shadow-[6px_0_6px_-4px_rgba(15,23,42,0.18)] border-r border-slate-300";

  return (
    // Its own layer (isolate): the frozen header and columns stack only against the rest of this table, so a page scrolled
    // under the sticky heading no longer shows them painted over the title (1 Dec 2026).
    <div ref={boxRef} style={maxHeight ? { maxHeight } : undefined}
      className={cn("isolate min-h-48 overflow-auto rounded-xl border border-line", !maxHeight && "max-h-[calc(100vh-17rem)]")}>
      <table className="border-separate border-spacing-0 text-sm whitespace-nowrap">
        <thead>
          <tr className="text-[0.6875rem] font-bold tracking-wide text-ink-soft uppercase">
            <th scope="colgroup" style={pinned(0)}
              className="sticky top-0 z-30 h-8 border-b border-line bg-slate-100 px-3 text-left">{kind.classHeading}</th>
            <th scope="colgroup" colSpan={frozen.length - 1}
              style={{ position: "sticky", left: left(1) }}
              className={cn("sticky top-0 z-30 h-8 border-b border-line bg-slate-100 px-3 text-left", lastFrozen)}>
              Identifiers
            </th>
            {restBands.map((band, index) => (
              <th key={index} scope="colgroup" colSpan={band.span}
                className="sticky top-0 z-10 h-8 border-r border-b border-line bg-slate-50 px-3 text-left">
                {band.category}
              </th>
            ))}
          </tr>
          <tr className="text-[0.6875rem] font-semibold tracking-wide text-ink-muted uppercase">
            {frozen.map((column, index) => (
              <th key={column.key} scope="col" style={pinned(index)} title={[column.bloomberg, column.description].filter(Boolean).join(" · ")}
                className={cn("sticky top-8 z-30 h-9 border-b border-line bg-slate-50 px-3 text-left",
                  index === frozen.length - 1 && lastFrozen)}>
                <Label column={column} classes={kind.classes.length} />
              </th>
            ))}
            {rest.map((column) => (
              <th key={column.key} scope="col" title={[column.bloomberg, column.description].filter(Boolean).join(" · ")}
                className={cn("sticky top-8 z-10 h-9 border-b border-line bg-slate-50 px-3",
                  isNumeric(column.type) ? "text-right" : "text-left")}>
                <Label column={column} classes={kind.classes.length} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading && (
            <tr><td colSpan={columns.length} className="px-3 py-6 text-ink-muted">Loading {kind.noun[1]}…</td></tr>
          )}
          {rows && rows.rows.length === 0 && (
            <tr><td colSpan={columns.length} className="px-3 py-6 text-ink-muted">No {kind.noun[0]} matches.</td></tr>
          )}
          {rows?.rows.map((row) => {
            const assetClass = row.cells[kind.classKey];
            const tone = kind.classes.find((one) => one.id === assetClass)?.tone ?? "bg-slate-100 text-ink-soft";
            return (
              <tr key={row.rowNo} className="group">
                {frozen.map((column, index) => {
                  const text = cellText(column, row.cells[column.key], day);
                  return (
                    <td key={column.key} style={pinned(index)}
                      className={cn("z-20 overflow-hidden border-b border-line bg-white px-3 py-2 text-ellipsis group-hover:bg-slate-50",
                        index === frozen.length - 1 && lastFrozen,
                        column.key === kind.nameKey && "font-semibold",
                        (column.key === "isin" || column.key === "figi") && "font-mono text-xs")}
                      title={text ?? undefined}>
                      {column.key === kind.classKey && text
                        ? <span className={cn("rounded-md px-1.5 py-0.5 text-xs font-semibold", tone)}>{text}</span>
                        : text ?? <span className="text-slate-400">—</span>}
                    </td>
                  );
                })}
                {rest.map((column) => {
                  const text = cellText(column, row.cells[column.key], day);
                  const fits = applies(column, assetClass);
                  return (
                    <td key={column.key}
                      className={cn("border-b border-line px-3 py-2 group-hover:bg-slate-50",
                        isNumeric(column.type) && "text-right tabular-nums")}>
                      {text ?? (fits ? <span className="text-slate-400">—</span> : null)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** A column's label as row 4 of the template writes it, with the red * of one every row must fill. */
function Label({ column, classes }: { column: SecurityMasterColumn; classes: number }) {
  return (
    <>
      {column.label}
      {column.requiredFor.length === classes && <span className="text-red-600">*</span>}
    </>
  );
}
