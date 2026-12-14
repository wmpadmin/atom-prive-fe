import type { AgreementValues } from "./agreement-docx";

/**
 * The agreement's blanks as a form (12 Dec 2026, the user: "make aggremetn also how forms are … mujhe pta nhi chalega k
 * kya kya enter krna hai and vo blue box jaha type krna hai vo bhut ganda lg raha hai"; mockup "Form, page on request"
 * approved: "Yes, build it"). Each page of the drawn Word file is read for its fields, in the file's order, each named
 * by the file's own words: the cell to its left, else the sentence it stands in with ____ where it goes (a sentence with
 * several blanks said once, its blanks numbered ① ② ③, a box for each under it); tick boxes
 * by their own words under the row's question; numbered lists as a small table under the file's column headings. The
 * same fields as on the page (same keys), so typing here is typing there.
 */
export type FormItem =
  | { kind: "heading"; text: string }
  | { kind: "text"; key: string; label: string }
  /**
   * A sentence with several blanks, said once with them numbered ①②③, a box for each under it, each box with a short
   * name when one is known (13 Dec 2026), or "" for the number alone.
   */
  | { kind: "sentence"; text: string; keys: string[]; names: string[]; choices: (string[] | null)[] }
  | { kind: "ticks"; question: string; boxes: { key: string; label: string }[] }
  | { kind: "grid"; columns: string[]; rows: { label: string; cells: ({ key: string } | { text: string })[] }[] };

const FIELD = ".agreement-field, .agreement-box";
const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
const isBox = (element: Element): element is HTMLInputElement => element.classList.contains("agreement-box");
const keyOf = (element: Element) => (element as HTMLElement).dataset.key ?? "";

/**
 * An element's words, a field in it read as "____" when it is the one named and "…" when another; tick boxes left out.
 * `gaps`: a long run of spaces, which the file uses to set two labels apart in one cell, read as " · ".
 */
function wordsOf(element: Element, self?: Element, gaps = false): string {
  let said = "";
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) said += node.nodeValue ?? "";
    else if (node instanceof HTMLElement && node.classList.contains("agreement-field")) said += node === self ? " ____ " : " … ";
    else if (node instanceof HTMLElement && node.classList.contains("agreement-box")) said += " ";
    else if (node instanceof HTMLElement && node.classList.contains("agreement-num")) said += `${node.textContent ?? ""} `;
    else if (node instanceof HTMLElement && (node.tagName === "P" || node.tagName === "BR")) {
      said += " ";
      node.childNodes.forEach(walk);
      said += " ";
    } else node.childNodes.forEach(walk);
  };
  walk(element);
  return gaps ? tidy(said.replace(/[ \t\u00a0]{3,}/g, " · ")).replace(/^·\s*|\s*·$/g, "") : tidy(said);
}

const NUMBERS = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
/** The mark of the nth blank in a sentence: ① to ⑳, then (21). */
export const numberMark = (at: number) => NUMBERS[at] ?? `(${at + 1})`;

/**
 * Short names for the boxes of a sentence with several blanks (13 Dec 2026, the user on "Dated this ① Day of ② 2026" and
 * the boxes under it: "this is not making any sense aggrement thik kro"; chose "Name every box"). The firm's sentence
 * stays as the file has it; the names only say what each box takes. Both Word files ask the same ten such sentences.
 */
/** The date as the file words it, "Dated this 13th Day of December" (13 Dec 2026, the user: "isme dropdown do"; chose "1st to 31st"). */
export const DAYS = Array.from({ length: 31 }, (_, at) => {
  const day = at + 1;
  const end = day % 100 >= 11 && day % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][day % 10] ?? "th";
  return `${day}${end}`;
});
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const SENTENCE_NAMES: { says: RegExp; names: string[]; choices?: (string[] | null)[] }[] = [
  { says: /^Dated this .+ Day of /, names: ["Day", "Month"], choices: [DAYS, MONTHS] },
  { says: /incorporated under the laws of the .+ registered office is at /,
    names: ["Client's name", "Client type", "Country (laws of)", "Address", "City and country"] },
  { says: /The Client is incorporated as a .+ under the laws of /, names: ["Client type", "Country (laws of)"] },
];

/** A blank named by the words right around it: (“Billing Cycle”) after it, US$ or a % sign beside it. */
export function blankName(before: string, after: string): string {
  const defined = /^\s*\(\s*[“"]([^”"]{1,40})[”"]\s*\)/.exec(after);
  if (defined) return defined[1]!.trim();
  if (/US\$\s*$/.test(before)) return "Amount in US$";
  if (/United States Dollars\s*$/i.test(before)) return "Amount in words";
  if (/^\s*%/.test(after)) return "Percent";
  if (/^\s*percentage\b/i.test(after)) return "Percent in words";
  return "";
}

/** The names of a sentence's boxes, in order: the sentence's own when it is one of the known ones, else each by its words. */
export function sentenceNames(text: string, around: { before: string; after: string }[]): string[] {
  const known = SENTENCE_NAMES.find((one) => one.says.test(text));
  return around.map((one, at) => known?.names[at] ?? blankName(one.before, one.after));
}

/** The choices a sentence's box is picked from, when it has a set list (the date's Day and Month); null when typed. */
export function sentenceChoices(text: string, count: number): (string[] | null)[] {
  const known = SENTENCE_NAMES.find((one) => one.says.test(text));
  return Array.from({ length: count }, (_, at) => known?.choices?.[at] ?? null);
}

/** A line's words with each of its blanks numbered in turn, the blanks' keys in that order, and each one's name. */
function numbered(line: Element): { text: string; keys: string[]; names: string[]; choices: (string[] | null)[] } {
  const keys: string[] = [];
  // The words between blanks, so each blank's words before and after it can be read.
  const runs: string[] = [""];
  let said = "";
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      said += node.nodeValue ?? "";
      runs[runs.length - 1] += node.nodeValue ?? "";
    } else if (node instanceof HTMLElement && node.classList.contains("agreement-field")) {
      said += ` ${numberMark(keys.length)} `;
      keys.push(keyOf(node));
      runs.push("");
    } else if (node instanceof HTMLElement && node.classList.contains("agreement-box")) said += " ";
    else if (node instanceof HTMLElement && node.classList.contains("agreement-num")) said += `${node.textContent ?? ""} `;
    else node.childNodes.forEach(walk);
  };
  walk(line);
  const text = tidy(said);
  const around = keys.map((_, at) => ({ before: tidy(runs[at]!), after: tidy(runs[at + 1]!) }));
  return { text, keys, names: sentenceNames(text, around), choices: sentenceChoices(text, keys.length) };
}

/** A line whose blanks are asked as one sentence: two or more of them, with words of its own around them. */
const sentenceOf = (line: Element) => {
  const blanks = line.querySelectorAll(".agreement-field").length;
  return blanks >= 2 && wordsOf(line).replace(/…/g, "").trim() !== "" ? numbered(line) : null;
};

/** A cell's words without its fields, its lines kept apart: "Registered address · Building name". */
function cellLabel(cell: Element): string {
  const lines = [...cell.querySelectorAll("p")].map((line) => wordsOf(line, undefined, true).replace(/…/g, "").trim()).filter(Boolean);
  return lines.length > 0 ? lines.join(" · ") : wordsOf(cell, undefined, true).replace(/…/g, "").trim();
}

/** A blank named by the sentence it stands in; "Country: ____" reads simply "Country". */
function sentenceLabel(field: Element, around: Element): string {
  const sentence = wordsOf(around, field);
  const plain = /^(.{1,80}?):?\s*____$/.exec(sentence);
  return plain ? plain[1]!.trim() : sentence;
}

/** The words a tick box stands for: the line it is on, without the box. */
function tickLabel(box: Element): string {
  const line = box.closest("p") ?? box.parentElement;
  return line ? wordsOf(line).replace(/\s*…\s*/g, " ").trim() || "Tick" : "Tick";
}

/** Reads one drawn page of the agreement as a form, every field on it once, in the file's order. */
export function formOf(page: HTMLElement): FormItem[] {
  const items: FormItem[] = [];
  const named = new Map<string, number>();
  const label = (wanted: string) => {
    const said = wanted || "Blank";
    const times = (named.get(said) ?? 0) + 1;
    named.set(said, times);
    return times > 1 ? `${said} (${times})` : said;
  };
  const tick = (question: string, box: Element) => {
    const last = items[items.length - 1];
    const entry = { key: keyOf(box), label: tickLabel(box) };
    if (last?.kind === "ticks" && (question === "" || last.question === question)) last.boxes.push(entry);
    else items.push({ kind: "ticks", question, boxes: [entry] });
  };
  const paragraph = (line: Element, fallback: string) => {
    const sentence = sentenceOf(line);
    if (sentence) {
      line.querySelectorAll(".agreement-box").forEach((box) => tick("", box));
      items.push({ kind: "sentence", ...sentence });
      return;
    }
    for (const field of line.querySelectorAll(FIELD)) {
      if (isBox(field)) tick("", field);
      else {
        const said = sentenceLabel(field, line);
        items.push({ kind: "text", key: keyOf(field), label: label(said === "____" ? fallback : said) });
      }
    }
  };
  const table = (grid: HTMLTableElement) => {
    const rows = [...grid.rows].filter((row) => row.closest("table") === grid);
    let header: string[] | null = null;
    let heading = "";
    let question = "";
    let open: Extract<FormItem, { kind: "grid" }> | null = null;
    for (const row of rows) {
      const cells = [...row.cells];
      if (cells.some((cell) => cell.querySelector("table"))) {
        // A table laid out inside a cell: its own fields, as they come.
        open = null;
        for (const cell of cells) blocks(cell, heading);
        continue;
      }
      const fields = cells.some((cell) => cell.querySelector(FIELD));
      if (!fields) {
        open = null;
        const said = cells.map((cell) => cellLabel(cell)).filter(Boolean);
        if (said.length >= 2) header = cells.map((cell) => cellLabel(cell));
        else if (said.length === 1) {
          header = null;
          heading = said[0]!;
          items.push({ kind: "heading", text: heading });
        }
        continue;
      }
      // A numbered list under its column headings: a row a line of boxes.
      const first = cells[0]!;
      const textBoxes = cells.filter((cell) => cell.querySelector(".agreement-field")).length;
      if (header && header.length === cells.length && !first.querySelector(FIELD) && textBoxes >= 1
        && !cells.some((cell) => cell.querySelector(".agreement-box"))) {
        if (!open) {
          open = { kind: "grid", columns: header, rows: [] };
          items.push(open);
        }
        open.rows.push({
          label: cellLabel(first),
          cells: cells.slice(1).map((cell) => {
            const box = cell.querySelector(".agreement-field");
            return box ? { key: keyOf(box) } : { text: cellLabel(cell) };
          }),
        });
        // Any other field in the row's cells (a second box in one cell) is asked on its own after the list.
        for (const cell of cells.slice(1)) {
          [...cell.querySelectorAll(".agreement-field")].slice(1).forEach((extra) =>
            items.push({ kind: "text", key: keyOf(extra), label: label(`${cellLabel(first)} · ${header![cells.indexOf(cell)] ?? ""}`) }));
        }
        continue;
      }
      open = null;
      header = null;
      // A labelled row: the first cell names it, unless it holds a field itself.
      const rowName = first.querySelector(FIELD) ? "" : cellLabel(first);
      if (rowName) question = rowName;
      for (const cell of first.querySelector(FIELD) ? cells : cells.slice(1)) {
        const sentences = new Set<Element>();
        for (const field of cell.querySelectorAll(FIELD)) {
          if (field.closest("table") !== grid) continue;
          const line = field.closest("p") ?? cell;
          if (line !== cell && cell.contains(line) && !isBox(field)) {
            if (sentences.has(line)) continue;
            const sentence = sentenceOf(line);
            if (sentence) {
              sentences.add(line);
              items.push({ kind: "sentence", ...sentence });
              continue;
            }
          }
          if (isBox(field)) {
            tick(rowName || question, field);
            continue;
          }
          const own = wordsOf(line, field).replace(/____|…/g, "").trim();
          let said = own ? sentenceLabel(field, line) : rowName || question || heading;
          // A box ahead of its words ("____ (only if different from above)") is named by its row first.
          if (own && said.startsWith("____ ") && (rowName || question)) said = `${rowName || question} ${said.slice(5)}`;
          items.push({ kind: "text", key: keyOf(field), label: label(said) });
        }
      }
    }
  };
  const blocks = (container: Element, fallback: string) => {
    let last = fallback;
    for (const block of container.children) {
      if (block instanceof HTMLTableElement) table(block);
      else if (block.tagName === "P") {
        if (block.querySelector(FIELD)) paragraph(block, last);
        else {
          const said = wordsOf(block);
          if (said) last = said;
        }
      } else if (block.querySelector("table, p")) blocks(block, last);
    }
  };
  for (const article of page.querySelectorAll(":scope > article, :scope > div > article")) blocks(article, "");
  if (page.querySelectorAll("article").length === 0) blocks(page, "");
  // Any field the walk above missed is still asked, named by its sentence, so nothing on the page is left out.
  const asked = new Set(items.flatMap((item) => item.kind === "text" ? [item.key]
    : item.kind === "sentence" ? item.keys
    : item.kind === "ticks" ? item.boxes.map((box) => box.key)
    : item.kind === "grid" ? item.rows.flatMap((row) => row.cells.flatMap((cell) => "key" in cell ? [cell.key] : [])) : []));
  for (const field of page.querySelectorAll(FIELD)) {
    if (asked.has(keyOf(field))) continue;
    if (isBox(field)) tick("", field);
    else items.push({ kind: "text", key: keyOf(field), label: label(sentenceLabel(field, field.closest("p, td") ?? page)) });
  }
  return items;
}

/** Every field's value as the drawn file holds it: typed text, or whether a box is ticked. */
export function valuesOf(root: HTMLElement): AgreementValues {
  const values: AgreementValues = {};
  root.querySelectorAll<HTMLElement>(FIELD).forEach((field) => {
    values[keyOf(field)] = isBox(field) ? (field as HTMLInputElement).checked : (field.textContent ?? "");
  });
  return values;
}

type Grid = Extract<FormItem, { kind: "grid" }>;
type GridRow = Grid["rows"][number];

/** How far Add row and Add name have opened a list, by the ids `openList` gives. */
export type Opened = Record<string, number>;

/** A numbered list as far as it shows: its open rows, each with its open further lines, and what is closed. */
export interface OpenList {
  id: string;
  /** How many rows are open, and whether Add row can open another. */
  open: number;
  left: boolean;
  records: { id: string; row: GridRow; more: GridRow[]; open: number; left: boolean }[];
  /** The closed rows' and lines' boxes: not shown, and not counted as blank. */
  closed: string[];
}

const rowKeys = (row: GridRow) => row.cells.flatMap((cell) => ("key" in cell ? [cell.key] : []));
const numberedRow = (label: string) => /^\d+\.?$/.test(label);

/**
 * What of a numbered list shows (13 Dec 2026, the user: "add row ho fr hi niche box khule"; chose "Row 1, then Add
 * row" and "One line, then Add name"): row 1, every row up to the last one with anything in it, and as many as Add row
 * has opened, up to the file's own count. A row's unnumbered lines under it (a shareholder's controllers) open the same
 * way with Add name. The rest is closed and not counted as blank ("Don't count them"). Null for a table whose rows the
 * file doesn't number (the signature table), which shows whole.
 */
export function openList(grid: Grid, values: AgreementValues, opened: Opened): OpenList | null {
  const records: { row: GridRow; more: GridRow[] }[] = [];
  for (const row of grid.rows) {
    if (numberedRow(row.label)) records.push({ row, more: [] });
    else if (row.label === "" && records.length > 0) records.at(-1)!.more.push(row);
    else return null;
  }
  if (records.length === 0 || rowKeys(records[0]!.row).length === 0) return null;
  const filled = (row: GridRow) => rowKeys(row).some((key) => {
    const held = values[key];
    return typeof held === "string" ? held.trim() !== "" : held === true;
  });
  const lastFilled = (rows: GridRow[]) => rows.reduce((last, row, index) => (filled(row) ? index : last), -1);
  const id = `rows:${rowKeys(records[0]!.row)[0]!}`;
  const open = Math.min(records.length,
    Math.max(1, records.findLastIndex((record) => filled(record.row) || record.more.some(filled)) + 1, opened[id] ?? 0));
  const closed: string[] = [];
  const shown = records.map((record, index) => {
    const lines = `lines:${rowKeys(record.row)[0] ?? index}`;
    const linesOpen = Math.min(record.more.length, Math.max(lastFilled(record.more) + 1, opened[lines] ?? 0));
    if (index >= open) closed.push(...[record.row, ...record.more].flatMap(rowKeys));
    else closed.push(...record.more.slice(linesOpen).flatMap(rowKeys));
    return { id: lines, row: record.row, more: record.more.slice(0, linesOpen), open: linesOpen, left: linesOpen < record.more.length };
  });
  return { id, open, left: open < records.length, records: shown.slice(0, open), closed };
}

/** The boxes on a page that a list keeps closed: not counted as blank (13 Dec 2026, "Don't count them"). */
export function closedOn(items: FormItem[], values: AgreementValues, opened: Opened): string[] {
  return items.flatMap((item) => (item.kind === "grid" ? openList(item, values, opened)?.closed ?? [] : []));
}

/**
 * What must still be filled on a page (13 Dec 2026, the user: "haan sirf must wale count kro"): each empty box marked *,
 * and each question marked * with nothing ticked, once.
 */
export function mustBlank(items: FormItem[], values: AgreementValues, must: ReadonlySet<string>): number {
  return mustBlankKeys(items, values, must).length;
}

/**
 * The boxes `mustBlank` counts, in the page's order (14 Dec 2026, "Go to first blank"): each empty box marked *, and for
 * a question marked * with nothing ticked, its first box marked *.
 */
export function mustBlankKeys(items: FormItem[], values: AgreementValues, must: ReadonlySet<string>): string[] {
  const filled = (key: string) => {
    const held = values[key];
    return typeof held === "string" ? held.trim() !== "" : held === true;
  };
  const empty = (keys: string[]) => keys.filter((key) => must.has(key) && !filled(key));
  return items.flatMap((item) => {
    if (item.kind === "text") return empty([item.key]);
    if (item.kind === "sentence") return empty(item.keys);
    if (item.kind === "grid") return empty(gridKeys(item));
    if (item.kind === "ticks") {
      const keys = item.boxes.map((box) => box.key);
      const first = keys.find((key) => must.has(key));
      return first !== undefined && !keys.some(filled) ? [first] : [];
    }
    return [];
  });
}

/** Every empty box on a page, a list's closed rows left out: the blanks while the must-fill boxes are not known. */
export function emptyKeys(items: FormItem[], values: AgreementValues, closed: readonly string[]): string[] {
  const empty = (key: string) => String(values[key] ?? "").trim() === "" && !closed.includes(key);
  return items.flatMap((item) => {
    if (item.kind === "text") return [item.key].filter(empty);
    if (item.kind === "sentence") return item.keys.filter(empty);
    if (item.kind === "grid") return gridKeys(item).filter(empty);
    return [];
  });
}

function gridKeys(item: Extract<FormItem, { kind: "grid" }>): string[] {
  return item.rows.flatMap((row) => row.cells.flatMap((cell) => ("key" in cell ? [cell.key] : [])));
}
