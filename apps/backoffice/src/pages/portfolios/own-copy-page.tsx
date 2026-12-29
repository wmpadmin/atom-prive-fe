import type { ApiError } from "@atomprive/api-client";
import { getGetClientOwnModelQueryKey, useGetClientOwnModel, useSaveClientOwnModel, type OwnModelClass, type OwnModelView } from "@atomprive/api-client/backoffice";
import { Alert, Badge, Button, TextInput, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { ClientScreenHeader } from "./client-screen-header";
import { classKey, classesTotal, complete, draftOf, lineKey, linesTotal, shareOf, toSave, type Draft } from "./own-copy";
import { percentText } from "./rebalance-lines";
import { HEAD_ROW, Head } from "./rebalance-parts";

/** A client's own copy of the firm's model: their share of each class and sub-asset, and nobody else's. */
export function OwnCopyPage() {
  const { customerId = "" } = useParams();
  // Read afresh each time it opens, and not again while somebody is typing into it.
  const read = useGetClientOwnModel<OwnModelView, ApiError>(customerId, { query: { staleTime: Infinity, refetchOnMount: "always" } });
  const view = read.data;
  return (
    <div className="space-y-6">
      <ClientScreenHeader to={`/bulk-rebalancing/${customerId}`} list={view?.clientName ?? "Bulk rebalancing"} client={view}>
        {view && `${view.clientCode} · Copy of ${view.modelName}`}
      </ClientScreenHeader>
      {read.isError && <Alert tone="danger">{read.error.message}</Alert>}
      {(read.isPending || read.isFetching) && <p className="text-sm text-ink-muted">Loading…</p>}
      {view && !read.isFetching && <CopyForm view={view} />}
    </div>
  );
}

/** A share as it was given: "12.5%". */
const plain = (share: number) => `${share}%`;

const RIGHT = "px-4 py-2.5 text-right tabular-nums whitespace-nowrap";

export function CopyForm({ view }: { view: OwnModelView }) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(view));
  const [open, setOpen] = useState<ReadonlySet<string>>(() => {
    const fresh = view.classes.filter((one) => one.lines.some((line) => line.share === null));
    return new Set((fresh.length > 0 ? fresh : view.classes.slice(0, 1)).map(classKey));
  });
  const navigate = useNavigate();
  const back = () => void navigate(`/bulk-rebalancing/${view.customerId}`);
  const queryClient = useQueryClient();
  const saving = useSaveClientOwnModel<ApiError>({
    mutation: {
      onSuccess: (after) => {
        queryClient.setQueryData(getGetClientOwnModelQueryKey(view.customerId), after);
        // Their drift and what is suggested to buy and sell are read against it now.
        void queryClient.invalidateQueries();
        back();
      },
    },
  });
  const type = (key: string, typed: string) => setDraft((was) => ({ ...was, [key]: typed }));
  const fold = (key: string) => setOpen((was) => {
    const next = new Set(was);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  const totals = [
    { name: "Classes", total: classesTotal(view, draft) },
    ...view.classes.filter((one) => one.lines.length > 0)
      .map((one) => ({ key: classKey(one), name: one.assetClassName, total: linesTotal(one, draft) }))
      .filter((one) => open.has(one.key) || one.total !== 100),
  ];
  return (
    <form className="overflow-hidden rounded-2xl border border-line bg-white"
      onSubmit={(event) => { event.preventDefault(); saving.mutate({ customerId: view.customerId, data: toSave(view, draft) }); }}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[44rem] text-sm">
          <thead>
            <tr className={HEAD_ROW}>
              <Head>Sub-asset</Head>
              <Head right>{view.modelName}</Head>
              <Head right>{view.copyName}</Head>
              <Head right>Model, of portfolio</Head>
              <Head right>In portfolio</Head>
            </tr>
          </thead>
          {view.classes.map((one) => (
            <ClassRows key={one.assetClass} one={one} draft={draft} open={open.has(classKey(one))} onFold={() => fold(classKey(one))} onType={type} />
          ))}
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line px-4 py-3">
        <p className="text-sm text-ink-muted" aria-live="polite">
          {totals.map((one, at) => (
            <span key={one.name}>{at > 0 && " · "}{one.name} <b className={one.total === 100 ? "text-ink" : "text-red-700"}>{plain(one.total)}</b></span>
          ))}
        </p>
        <div className="flex items-center gap-3">
          <Button variant="secondary" onClick={back}>Cancel</Button>
          <Button type="submit" disabled={!complete(view, draft) || saving.isPending}>{saving.isPending ? "Saving…" : "Save copy"}</Button>
        </div>
      </div>
      {saving.isError && <div className="px-4 pb-4"><Alert tone="danger">{saving.error.message}</Alert></div>}
    </form>
  );
}

function ClassRows({ one, draft, open, onFold, onType }: {
  one: OwnModelClass;
  draft: Draft;
  open: boolean;
  onFold: () => void;
  onType: (key: string, typed: string) => void;
}) {
  const folds = one.lines.length > 0;
  const ofPortfolio = shareOf(draft[classKey(one)] ?? "");
  const held = (share: number) => share === 0 ? <span className="text-ink-muted">Not held</span> : percentText(share);
  return (
    <tbody className="border-t border-line first-of-type:border-t-0">
      <tr className="bg-canvas/60 font-semibold">
        <th scope="row" className="px-4 py-2.5 text-left font-semibold">
          <div className="flex items-center gap-1.5">
            {folds ? (
              <button type="button" aria-expanded={open} aria-label={`${one.assetClassName}, sub-assets`} onClick={onFold}
                className="grid size-7 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink">
                <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} />
              </button>
            ) : <span className="size-7 shrink-0" />}
            {one.assetClassName}
          </div>
        </th>
        <td className={RIGHT}>{one.model === null ? "—" : plain(one.model)}</td>
        <td className={RIGHT}><Share label={one.assetClassName} value={draft[classKey(one)] ?? ""} onType={(typed) => onType(classKey(one), typed)} /></td>
        <td className={RIGHT}>{ofPortfolio === null ? "—" : percentText(ofPortfolio)}</td>
        <td className={RIGHT}>{held(one.inPortfolio)}</td>
      </tr>
      {open && one.lines.map((line) => {
        const key = lineKey(one, line.name);
        const share = shareOf(draft[key] ?? "");
        return (
          <tr key={line.name} className={cn("border-t border-line/60", line.share === null && "bg-primary-50/50")}>
            <th scope="row" className="py-2.5 pr-4 pl-12 text-left font-medium">
              {line.name}
              {line.share === null && <span className="ml-2"><Badge tone="info">New</Badge></span>}
            </th>
            <td className={RIGHT}>{line.model === null ? "—" : plain(line.model)}</td>
            <td className={RIGHT}><Share label={line.name} value={draft[key] ?? ""} onType={(typed) => onType(key, typed)} /></td>
            <td className={RIGHT}>{share === null || ofPortfolio === null ? "—" : percentText((share * ofPortfolio) / 100)}</td>
            <td className={RIGHT}>{held(line.inPortfolio)}</td>
          </tr>
        );
      })}
    </tbody>
  );
}

function Share({ label, value, onType }: { label: string; value: string; onType: (typed: string) => void }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <TextInput inputMode="decimal" aria-label={label} aria-invalid={value !== "" && shareOf(value) === null} value={value}
        onChange={(event) => onType(event.target.value)} className="h-9 w-20 text-right tabular-nums" />
      <span aria-hidden="true" className="text-ink-muted">%</span>
    </span>
  );
}
