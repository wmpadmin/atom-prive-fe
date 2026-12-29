import { http, type ApiError } from "@atomprive/api-client";
import { Alert, Badge, Button, Field, TextInput, cn } from "@atomprive/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";

/** One list as the server keeps it; `role` is the role's own name, null for the trust's, a company's and its directors'. */
type TrustList = {
  code: string;
  title: string;
  role: string | null;
  alwaysNeeded: boolean;
  retired: boolean;
  papers: { paperId: string; name: string }[];
};
type TrustListsView = { lists: TrustList[] };

const TRUST_LISTS = "/api/backoffice/kyc/trust-lists";
const tidy = (text: string) => text.trim().replace(/\s+/g, " ");

/**
 * The Trust tab of What KYC asks for (28 Dec 2026, the firm's brief: "Admin should be able to change the roles and
 * checklists without development work"; the user: "Admin and Compliance"; mockup approved): the trust's own list, then
 * each role with its name and the documents asked of whoever holds it. Each change is saved as it is made.
 */
export function TrustListsTab() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [newRole, setNewRole] = useState("");
  const lists = useQuery<TrustListsView, ApiError>({
    queryKey: [TRUST_LISTS],
    queryFn: () => http<TrustListsView>(TRUST_LISTS),
    refetchOnWindowFocus: true,
  });
  const change = useMutation<TrustListsView, ApiError, { path: string; method: "POST" | "PUT" | "DELETE"; body?: object }>({
    mutationFn: ({ path, method, body }) => http<TrustListsView>(`${TRUST_LISTS}/${path}`, {
      method, ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) }),
    onSuccess: (next) => {
      queryClient.setQueryData([TRUST_LISTS], next);
      // Reaches every trust at once: its Documents tab, its people's KYC and the Role in trust choices read again.
      void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== TRUST_LISTS });
    },
  });

  if (lists.isPending) return <p className="text-sm text-ink-muted">Reading a trust's lists…</p>;
  if (lists.isError) return <Alert tone="danger">{lists.error.message}</Alert>;
  const all = lists.data.lists;
  const chosen = all.find((one) => one.code === searchParams.get("list")) ?? all[0];
  if (!chosen) return null;
  const choose = (code: string) => {
    change.reset();
    setSearchParams({ tab: "trust", list: code }, { replace: true });
  };

  async function addRole(event: FormEvent) {
    event.preventDefault();
    const name = tidy(newRole);
    if (!name) return;
    const next = await change.mutateAsync({ path: "roles", method: "POST", body: { name } }).catch(() => null);
    if (!next) return;
    setNewRole("");
    const added = next.lists.find((one) => !all.some((was) => was.code === one.code));
    if (added) choose(added.code);
  }

  const row = (one: TrustList) => (
    <li key={one.code}>
      <button type="button" aria-current={one === chosen} onClick={() => choose(one.code)}
        className={cn("flex w-full items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-left text-sm font-semibold",
          one === chosen ? "bg-primary-50 text-primary-700 shadow-[inset_3px_0_0] shadow-primary-600" : "hover:bg-slate-50")}>
        <span className="min-w-0 break-words">{one.title}</span>
        {one.retired && <Badge tone="neutral">Retired</Badge>}
      </button>
    </li>
  );
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <section className="overflow-hidden rounded-2xl border border-line bg-white" aria-label="Lists">
        <ul className="-mt-px">
          {row(all[0]!)}
          <li className="border-t border-line bg-slate-50 px-4 py-2 text-2xs font-semibold tracking-wider text-ink-muted uppercase">Roles</li>
          {all.slice(1).map(row)}
        </ul>
        <form onSubmit={(event) => void addRole(event)} className="flex gap-2 border-t border-line p-3">
          <TextInput aria-label="New role" placeholder="New role" value={newRole} maxLength={80} onChange={(event) => setNewRole(event.target.value)} />
          <Button type="submit" variant="secondary" disabled={change.isPending}>Add</Button>
        </form>
      </section>
      <ListCard key={chosen.code} list={chosen} busy={change.isPending} problem={change.error?.message}
        onChange={(path, method, body) => change.mutateAsync({ path, method, body })} />
    </div>
  );
}

function ListCard({ list, busy, problem, onChange }: {
  list: TrustList;
  busy: boolean;
  problem?: string;
  onChange: (path: string, method: "POST" | "PUT" | "DELETE", body?: object) => Promise<unknown>;
}) {
  const [name, setName] = useState(list.role ?? "");
  const [paper, setPaper] = useState("");
  async function rename() {
    const next = tidy(name) || (list.role ?? "");
    setName(next);
    if (next !== list.role) await onChange(`roles/${list.code}`, "PUT", { name: next }).catch(() => undefined);
  }
  async function addPaper(event: FormEvent) {
    event.preventDefault();
    if (!tidy(paper)) return;
    if (await onChange(`${list.code}/papers`, "POST", { name: tidy(paper) }).catch(() => null)) setPaper("");
  }
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-white p-5" aria-label={list.title}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        {list.role === null ? <h2 className="text-lg font-bold">{list.title}</h2> : (
          <>
            <div className="w-full max-w-xs">
              <Field id="trust-role-name" label="Role name">
                <TextInput id="trust-role-name" value={name} maxLength={80} onChange={(event) => setName(event.target.value)}
                  onBlur={() => void rename()} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />
              </Field>
            </div>
            {list.alwaysNeeded ? <Badge tone="info">Always needed</Badge> : (
              <Button variant="secondary" disabled={busy}
                onClick={() => void onChange(`roles/${list.code}/retirement`, "POST", { retired: !list.retired }).catch(() => undefined)}>
                {list.retired ? "Bring back" : "Retire"}
              </Button>
            )}
          </>
        )}
      </div>
      {problem && <Alert tone="danger">{problem}</Alert>}
      <div>
        <h3 className="text-2xs font-semibold tracking-wider text-ink-muted uppercase">Documents asked</h3>
        <ul className="mt-1 divide-y divide-line border-b border-line text-sm">
          {list.papers.map((one) => (
            <li key={one.paperId} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0 break-words">{one.name}</span>
              <button type="button" aria-label={`Remove ${one.name}`} disabled={busy} className="shrink-0 font-semibold text-red-600 hover:underline"
                onClick={() => void onChange(`${list.code}/papers/${one.paperId}`, "DELETE").catch(() => undefined)}>Remove</button>
            </li>
          ))}
          {list.papers.length === 0 && <li className="py-2.5 text-ink-muted">None</li>}
        </ul>
        <form onSubmit={(event) => void addPaper(event)} className="mt-3 flex gap-2">
          <TextInput aria-label="New document" placeholder="New document" value={paper} maxLength={300} onChange={(event) => setPaper(event.target.value)} />
          <Button type="submit" variant="secondary" disabled={busy}>Add</Button>
        </form>
      </div>
    </section>
  );
}
