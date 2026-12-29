import { ApiError } from "@atomprive/api-client";
import { useBelowHeading } from "../../lib/below-heading";
import { kindOfClient } from "../../lib/client-kind";
import {
  getGetOwnListQueryKey,
  getListOwnListPeopleQueryKey,
  useClearOwnList,
  useGetOwnList,
  useListOwnListPeople,
  useSaveOwnList,
  type OwnListPaper,
  type OwnListPerson,
  type OwnListView,
} from "@atomprive/api-client/backoffice";
import { Alert, Avatar, Badge, Button, Dialog, Field, SelectInput, TextInput, cn } from "@atomprive/ui";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Search, X } from "lucide-react";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { formatDateTime } from "../../lib/labels";
import { SECTIONS } from "../prospects/entity-checklist";

/** Under a person's name: their kind, and whose account they hold jointly or which prospect they are. */
function whoLine(person: OwnListPerson) {
  // Somebody around a trust (28 Dec 2026): their role in it, and which.
  if (person.role && kindOfClient(person) !== "Trust") return `${person.role} · ${person.prospectName}`;
  if (person.mainHolder) {
    return `${kindOfClient(person)} · joint holder of ${person.mainHolder}`;
  }
  return person.prospectName === person.name ? `${kindOfClient(person)} · Prospective client`
    : `${kindOfClient(person)} · ${person.prospectName}`;
}

/**
 * One prospect holder's own document list (10 Dec 2026, the user): pick a holder of a prospect still being onboarded,
 * keep only the papers wanted from the firm's default list, add any others for that holder only, and save. The saved
 * list replaces the default one on the prospect's Documents tab. Compliance only.
 */
export function OwnListTab() {
  const [searchParams, setSearchParams] = useSearchParams();
  const people = useListOwnListPeople<OwnListPerson[], ApiError>({ query: { refetchOnWindowFocus: true } });
  const [query, setQuery] = useState("");
  const [onlyOwn, setOnlyOwn] = useState(false);

  if (people.isPending) {
    return <p className="text-sm text-ink-muted">Reading the prospective clients…</p>;
  }
  if (people.isError) {
    return <Alert tone="danger">{people.error.message}</Alert>;
  }
  if (people.data.length === 0) {
    return <Alert tone="info">No prospective client is being onboarded.</Alert>;
  }
  const said = query.trim().toLowerCase();
  const shown = people.data
    .filter((one) => !onlyOwn || one.ownList)
    .filter((one) => !said || [one.name, one.prospectName, one.mainHolder ?? ""].some((text) => text.toLowerCase().includes(said)));
  const asked = searchParams.get("person");
  const chosen = people.data.find((one) => one.customerId === asked) ?? people.data[0]!;
  const choose = (id: string) => setSearchParams({ tab: "client", person: id }, { replace: true });

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
      <section className="overflow-hidden rounded-2xl border border-line bg-white" aria-label="Prospective clients">
        <div className="space-y-2.5 p-3">
          <div className="relative">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
            <TextInput aria-label="Search by name" placeholder="Search by name" value={query} className="pl-9"
              onChange={(event) => setQuery(event.target.value)} />
          </div>
          <div className="flex gap-1.5">
            {([[false, "All"], [true, "Own list"]] as const).map(([own, label]) => (
              <button key={label} type="button" aria-pressed={onlyOwn === own} onClick={() => setOnlyOwn(own)}
                className={cn("rounded-lg border px-2.5 py-1 text-xs font-semibold whitespace-nowrap",
                  onlyOwn === own ? "border-ink bg-ink text-white" : "border-line text-ink-soft hover:text-ink")}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <ul>
          {shown.map((one) => {
            const on = one.customerId === chosen.customerId;
            return (
              <li key={one.customerId}>
                <button type="button" aria-current={on} onClick={() => choose(one.customerId)}
                  className={cn("flex w-full items-center gap-3 border-t border-line px-4 py-2.5 text-left",
                    on ? "bg-primary-50 shadow-[inset_3px_0_0] shadow-primary-600" : "hover:bg-slate-50")}>
                  <Avatar name={one.name} className={cn(one.clientType === "ENTITY" && "bg-violet-100 text-violet-700")} />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      <span className="truncate">{one.name}</span>
                      {one.ownList && <Badge tone="info">Own list</Badge>}
                    </span>
                    <span className="block truncate text-xs text-ink-muted">{whoLine(one)}</span>
                  </span>
                </button>
              </li>
            );
          })}
          {shown.length === 0 && <li className="border-t border-line px-4 py-6 text-center text-sm text-ink-muted">Nobody found.</li>}
        </ul>
      </section>
      <PersonList key={chosen.customerId} person={chosen} onMoved={choose} />
    </div>
  );
}

/**
 * One holder's list. A holder of a prospect whose onboarding hadn't started is a client once the first list is saved
 * (13 Dec 2026), so the screen follows them to it.
 */
function PersonList({ person, onMoved }: { person: OwnListPerson; onMoved: (id: string) => void }) {
  const queryClient = useQueryClient();
  const list = useGetOwnList<OwnListView, ApiError>(person.customerId);
  if (list.isPending) {
    return <p className="text-sm text-ink-muted">Reading {person.name}'s list…</p>;
  }
  if (list.isError) {
    return <Alert tone="danger">{list.error.message}</Alert>;
  }
  return (
    <Editor key={list.data.savedAt ?? "default"} view={list.data}
      onSaved={(next) => {
        queryClient.setQueryData(getGetOwnListQueryKey(next.person.customerId), next);
        void queryClient.invalidateQueries({ queryKey: getListOwnListPeopleQueryKey() });
        if (next.person.customerId !== person.customerId) onMoved(next.person.customerId);
      }} />
  );
}

/**
 * A paper added for this holder with Add (10 Dec 2026): one of the firm's, or a new name; under a checklist section or a
 * section made for this holder; unticked ones stay on the list.
 */
type Added = { paperId?: string; name: string; section?: string; ownSection?: string; ticked: boolean };

/** A section on the screen: a checklist one by its id, one made for this holder by its name, or the rest of the firm's. */
type Group = { key: string; title: string; choosable: boolean; rows: Row[] };

type Row = { kind: "firm"; paper: OwnListPaper } | { kind: "added"; paper: Added };

const NEW_SECTION = "new";

function Editor({ view, onSaved }: { view: OwnListView; onSaved: (next: OwnListView) => void }) {
  const defaults = view.papers.filter((paper) => paper.onDefaultList);
  const [ticked, setTicked] = useState(() => new Set(view.papers.filter((paper) => !paper.added && paper.ticked)
    .map((paper) => paper.paperId)));
  const [added, setAdded] = useState<Added[]>(() => view.papers.filter((paper) => paper.added)
    .map((paper) => ({ paperId: paper.paperId, name: paper.title, section: paper.section ?? undefined,
      ownSection: paper.ownSection ?? undefined, ticked: paper.ticked })));
  // Add asks for the section, then the paper's name, and puts it on the list; Save list saves it (10 Dec 2026, the
  // user's word).
  const [naming, setNaming] = useState(false);
  const [where, setWhere] = useState("");
  const [newSection, setNewSection] = useState("");
  const [typed, setTyped] = useState("");
  const [nameProblem, setNameProblem] = useState<string>();
  const [sectionProblem, setSectionProblem] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [goingBack, setGoingBack] = useState(false);
  const save = useSaveOwnList<ApiError>();
  const clear = useClearOwnList<ApiError>();
  const person = view.person;

  // Every paper of the firm's (10 Dec 2026, the user): the default ones in their sections, each added one in the section
  // it was put under, then sections made for this holder, then the rest of the firm's papers, unticked unless ticked.
  const movedIn = new Set(added.flatMap((paper) => (paper.paperId ? [paper.paperId] : [])));
  const checklistSections = SECTIONS.filter((section) => section.id !== "OTHER");
  const firstId = checklistSections.find((section) => defaults.some((paper) => paper.section === section.id))?.id
    ?? checklistSections[0]!.id;
  const groups: Group[] = [
    ...checklistSections.map((section) => ({
      key: `id:${section.id}`,
      title: section.title,
      choosable: true,
      rows: [
        ...defaults.filter((paper) => paper.section === section.id)
          .sort((x, y) => (x.serial ?? 999) - (y.serial ?? 999))
          .map((paper): Row => ({ kind: "firm", paper })),
        ...added.filter((paper) => !paper.ownSection && (paper.section ?? firstId) === section.id)
          .map((paper): Row => ({ kind: "added", paper })),
      ],
    })),
    ...[...new Set(added.flatMap((paper) => (paper.ownSection ? [paper.ownSection] : [])))].map((name) => ({
      key: `own:${name}`,
      title: name,
      choosable: true,
      rows: added.filter((paper) => paper.ownSection === name).map((paper): Row => ({ kind: "added", paper })),
    })),
    {
      key: "rest",
      title: "Other papers on the firm's list",
      choosable: false,
      rows: view.papers.filter((paper) => !paper.onDefaultList && !paper.added && !movedIn.has(paper.paperId))
        .map((paper): Row => ({ kind: "firm", paper })),
    },
  ].filter((group) => group.rows.length > 0);

  function flip(paperId: string, on: boolean) {
    setTicked((before) => {
      const next = new Set(before);
      if (on) next.add(paperId); else next.delete(paperId);
      return next;
    });
  }

  function flipAdded(paper: Added, on: boolean) {
    setAdded((before) => before.map((one) => (one === paper ? { ...one, ticked: on } : one)));
  }

  /** A whole section ticked or unticked at once (15 Dec 2026, the user: "give option to deselect cat whole"). */
  function flipGroup(group: Group, on: boolean) {
    setTicked((before) => {
      const next = new Set(before);
      group.rows.forEach((row) => {
        if (row.kind !== "firm") return;
        if (on) next.add(row.paper.paperId); else next.delete(row.paper.paperId);
      });
      return next;
    });
    const theirs = new Set(group.rows.flatMap((row) => (row.kind === "added" ? [row.paper] : [])));
    setAdded((before) => before.map((one) => (theirs.has(one) ? { ...one, ticked: on } : one)));
  }

  function openAdd() {
    setWhere(groups.find((group) => group.choosable)?.key ?? `id:${firstId}`);
    setNewSection("");
    setTyped("");
    setNameProblem(undefined);
    setSectionProblem(undefined);
    setNaming(true);
  }

  /** The paper typed in Add, put on the list under the section chosen (not saved till Save list). */
  function addToList() {
    const tidy = (text: string) => text.trim().replace(/\s+/g, " ");
    const same = (x: string, y: string) => x.toLowerCase() === y.toLowerCase();
    const name = tidy(typed);
    let place: Pick<Added, "section" | "ownSection">;
    if (where === NEW_SECTION) {
      const called = tidy(newSection);
      if (!called) {
        setSectionProblem("Write the section's name.");
        return;
      }
      // A name the screen already has is that section, not a second one.
      const existing = groups.find((group) => group.choosable && same(group.title, called));
      place = existing ? (existing.key.startsWith("own:") ? { ownSection: existing.title }
        : { section: existing.key.slice(3) }) : { ownSection: called };
    }
    else {
      place = where.startsWith("own:") ? { ownSection: where.slice(4) } : { section: where.slice(3) };
    }
    if (!name) {
      setNameProblem("Write the document's name.");
      return;
    }
    const there = groups.find((group) => group.key !== "rest" && group.rows.some((row) =>
      same(row.kind === "firm" ? row.paper.title : row.paper.name, name)));
    if (there) {
      setNameProblem(`It's already on the list, under ${there.title}.`);
      return;
    }
    // One of the rest of the firm's papers moves to the section chosen, ticked.
    const firms = view.papers.find((paper) => !paper.onDefaultList && !paper.added && same(paper.title, name));
    if (firms) {
      flip(firms.paperId, false);
    }
    setAdded((before) => [...before, { ...place, ticked: true,
      ...(firms ? { paperId: firms.paperId, name: firms.title } : { name }) }]);
    setNaming(false);
  }

  async function saveList() {
    setProblem(undefined);
    try {
      onSaved(await save.mutateAsync({
        customerId: person.customerId,
        data: {
          paperIds: [...ticked].filter((id) => !movedIn.has(id)),
          added: added.map((paper) => ({ paperId: paper.paperId ?? null, name: paper.paperId ? null : paper.name,
            section: paper.ownSection ? null : (paper.section ?? firstId), ownSection: paper.ownSection ?? null,
            ticked: paper.ticked })),
        },
      }));
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : "The list couldn't be saved. Try again.");
    }
  }

  async function backToDefault() {
    setProblem(undefined);
    try {
      onSaved(await clear.mutateAsync({ customerId: person.customerId }));
      setGoingBack(false);
    } catch (caught) {
      setGoingBack(false);
      setProblem(caught instanceof ApiError ? caught.message : "The list couldn't be put back. Try again.");
    }
  }

  const keptCount = defaults.filter((paper) => ticked.has(paper.paperId)).length;
  const belowHeading = useBelowHeading();
  return (
    <section className="rounded-2xl border border-line bg-white" aria-labelledby="own-list-title">
      {/* The client's name and Save stay in sight under the screen's heading while the list scrolls (10 Dec 2026). */}
      <header style={{ top: belowHeading }}
        className="sticky z-10 flex flex-wrap items-start justify-between gap-3 rounded-t-2xl border-b border-line bg-white px-5 pt-4 pb-3">
        <div className="min-w-0">
          <h2 id="own-list-title" className="flex items-center gap-2 text-lg font-bold">
            {person.name}
            {view.savedAt && <Badge tone="info">Own list</Badge>}
          </h2>
          <p className="mt-0.5 text-sm text-ink-muted">
            {kindOfClient(person)} · {keptCount} of {view.defaultCount} default papers
            {added.length > 0 && ` · ${added.length} added`}
            {view.savedAt && ` · saved by ${view.savedBy ?? "Compliance"}, ${formatDateTime(view.savedAt)}`}
          </p>
        </div>
        <div className="flex gap-2">
          {view.savedAt && (
            <Button variant="secondary" onClick={() => setGoingBack(true)}>Back to the default list</Button>
          )}
          {/* Beside Save list (10 Dec 2026, the user's word). */}
          <Button variant="secondary" onClick={openAdd}><Plus aria-hidden="true" />Add</Button>
          {/* Never faded (10 Dec 2026, the user's word): saving with nothing changed saves the list again. */}
          <Button disabled={save.isPending} onClick={() => void saveList()}>
            {save.isPending ? "Saving…" : "Save list"}
          </Button>
        </div>
      </header>
      {problem && <div className="px-5 pt-3"><Alert tone="danger">{problem}</Alert></div>}

      <div className="overflow-hidden rounded-b-2xl">
        {groups.map((group, at) => {
          const on = group.rows.filter((row) => (row.kind === "firm" ? ticked.has(row.paper.paperId) : row.paper.ticked)).length;
          return (
          <div key={group.key}>
            <div className={cn("flex items-center justify-between bg-slate-50 px-5 py-2.5", at > 0 && "border-t border-line")}>
              {/* The section's own box ticks or unticks every paper in it; half-filled while only some are ticked. */}
              <label className="flex cursor-pointer items-center gap-3">
                <input type="checkbox" checked={on === group.rows.length} aria-label={`Every paper in ${group.title}`}
                  ref={(box) => { if (box) box.indeterminate = on > 0 && on < group.rows.length; }}
                  onChange={() => flipGroup(group, on < group.rows.length)}
                  className="size-4 shrink-0 accent-primary-600" />
                <h3 className="text-sm font-bold text-ink-soft">{group.title}</h3>
              </label>
              <span className="text-xs font-semibold text-ink-muted">
                {on}{" "}of {group.rows.length} ticked
              </span>
            </div>
            <ul>
              {group.rows.map((row) => {
                if (row.kind === "added") {
                  const paper = row.paper;
                  return (
                    <li key={`added:${paper.paperId ?? paper.name}`} className="flex items-center border-t border-slate-100 pr-3 hover:bg-slate-50">
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2.5 pl-5 text-sm">
                        <input type="checkbox" checked={paper.ticked} onChange={(event) => flipAdded(paper, event.target.checked)}
                          className="size-4 shrink-0 accent-primary-600" />
                        <span className="w-8 shrink-0" />
                        <span className={cn("min-w-0", !paper.ticked && "text-ink-muted")}>{paper.name}</span>
                        <Badge tone="warning">Added</Badge>
                      </label>
                      <button type="button" aria-label={`Remove ${paper.name}`}
                        onClick={() => setAdded((before) => before.filter((one) => one !== paper))}
                        className="ml-2 rounded p-1 text-ink-muted hover:bg-slate-100 hover:text-ink">
                        <X aria-hidden="true" className="size-4" />
                      </button>
                    </li>
                  );
                }
                const paper = row.paper;
                const on = ticked.has(paper.paperId);
                return (
                  <li key={paper.paperId} className="border-t border-slate-100">
                    <label className="flex cursor-pointer items-center gap-3 px-5 py-2.5 text-sm hover:bg-slate-50">
                      <input type="checkbox" checked={on} onChange={(event) => flip(paper.paperId, event.target.checked)}
                        className="size-4 shrink-0 accent-primary-600" />
                      <span className="w-8 shrink-0 text-right text-ink-muted tabular-nums">{paper.serialLabel ?? paper.serial ?? ""}</span>
                      <span className={cn("min-w-0 flex-1", !on && "text-ink-muted")}>{paper.title}</span>
                      {paper.afterOnboarding && <Badge tone="info">After onboarding</Badge>}
                      {!on && paper.hasFile && <Badge tone="warning">Has a file</Badge>}
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>
          );
        })}
      </div>

      <Dialog open={naming} title={`Add a document for ${person.name}`} onClose={() => setNaming(false)}>
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); addToList(); }}>
          <Field id="own-list-section" label="Section" required>
            <SelectInput id="own-list-section" value={where}
              onChange={(event) => { setWhere(event.target.value); setSectionProblem(undefined); }}>
              {groups.filter((group) => group.choosable).map((group) => (
                <option key={group.key} value={group.key}>{group.title}</option>
              ))}
              <option value={NEW_SECTION}>+ New section</option>
            </SelectInput>
          </Field>
          {where === NEW_SECTION && (
            <Field id="own-list-new-section" label="Name of the new section" required error={sectionProblem}>
              <TextInput id="own-list-new-section" value={newSection} maxLength={80} autoFocus
                onChange={(event) => { setNewSection(event.target.value); setSectionProblem(undefined); }} />
            </Field>
          )}
          <Field id="own-list-new-paper" label="Name of the document" required error={nameProblem}>
            <TextInput id="own-list-new-paper" value={typed} maxLength={120} autoFocus={where !== NEW_SECTION}
              onChange={(event) => { setTyped(event.target.value); setNameProblem(undefined); }} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setNaming(false)}>Cancel</Button>
            <Button type="submit">Add</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={goingBack} title={`Put ${person.name} back on the default list?`} onClose={() => setGoingBack(false)}>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setGoingBack(false)}>Cancel</Button>
          <Button disabled={clear.isPending} onClick={() => void backToDefault()}>
            {clear.isPending ? "Putting back…" : "Back to the default list"}
          </Button>
        </div>
      </Dialog>
    </section>
  );
}
