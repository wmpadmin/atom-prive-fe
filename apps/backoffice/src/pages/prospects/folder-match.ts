import { shortTitle } from "../../lib/short-title";

/**
 * Which checklist row each file of an uploaded folder belongs to, read from the file's name (4 Dec 2026, the user: "if
 * i have a folder ... can the system auto map each doc with their respective field and upload"). Only the rows of the
 * section the folder was uploaded on are considered; whoever uploads checks every match before anything is saved.
 */

/** A row a file can go to. */
export type MatchRow = { title: string };

/** What becomes of one file of the folder. */
export type FolderFile<Row extends MatchRow> = {
  file: File;
  /** Where its name says it goes; null when nothing matched. */
  row: Row | null;
  /** Why it is not taken at all: not a PDF or photo, or too big. */
  leftOut: string | null;
};

/** The types a paper is taken in (the same as one uploaded on its own). */
const TAKEN = ["pdf", "jpg", "jpeg", "png"];

/**
 * How well a name must fit a row to be matched (4 Dec 2026): one shared word such as "form" or "assessment" is not
 * enough. Below this the file is left for the uploader to pick.
 */
export const LEAST_FIT = 0.3;

/** The largest file taken: 10 MB, as for one uploaded on its own. */
export const MOST_BYTES = 10 * 1024 * 1024;

/** Words that say nothing about which paper it is. */
const FILLER = new Set([
  "a", "an", "and", "the", "of", "for", "to", "in", "on", "or", "by", "with", "if", "applicable", "any", "all", "etc",
  "e", "g", "eg", "including", "which", "includes", "at", "least", "following", "only", "is", "are", "be", "been", "has",
  "have", "this", "that", "their", "its", "s", "copy", "copies", "scan", "scanned", "final", "signed", "doc", "document",
  "documents", "file", "client", "clients", "customer", "customers", "pdf", "jpg", "jpeg", "png", "updated", "refreshed",
  "new", "latest", "v", "page", "img", "image",
]);

/** Words people write in a file name for the words a row's title uses. */
const SAME_AS: Record<string, string[]> = {
  passport: ["identification", "identity"],
  passports: ["identification", "identity"],
  id: ["identification", "identity"],
  eid: ["identification", "identity"],
  emirates: ["identification"],
  identity: ["identification"],
  kyc: [],
  poa: ["proof", "address"],
  utility: ["address"],
  bill: ["address"],
  dewa: ["address"],
  tenancy: ["address"],
  ejari: ["address"],
  sow: ["source", "wealth"],
  sof: ["source", "funds"],
  fund: ["funds"],
  lexis: ["screening", "lexis"],
  nexis: ["screening", "nexis"],
  lexisnexis: ["screening", "lexis", "nexis"],
  ima: ["ima", "agreement"],
  iaa: ["iaa", "agreement"],
  gdpr: ["consent"],
  writeup: ["write", "up"],
  trustdeed: ["trust", "deed"],
  moa: ["memorandum", "association"],
  aoa: ["articles", "association"],
  coi: ["certificate", "incorporation"],
  incumbency: ["incumbency", "certificate"],
  licence: ["license", "licence"],
  license: ["license", "licence"],
  ubo: ["beneficial", "owner"],
  ubos: ["beneficial", "owner"],
};

/** The words of a name, lower case, without punctuation, the file's extension or filler. */
export function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,4}$/, "")
    .replace(/([a-z])([0-9])|([0-9])([a-z])/g, "$1$3 $2$4")
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0 && !FILLER.has(word) && !/^[0-9]+$/.test(word));
}

/** What one word of a file's name stands for: itself, without a plural s, and its usual meanings. */
function meanings(word: string): string[] {
  return [word, word.replace(/s$/, ""), ...(SAME_AS[word] ?? [])];
}

/**
 * How well a file's name fits a row, 0 to 1: how much of the row's title the name has, and how much of the name the title
 * explains, taken together. Both count, so "Proof of Address - Joint holder" fits the joint account's row, not the
 * holder's own.
 */
function fit(fileName: string, row: MatchRow): number {
  const title = wordsOf(row.title);
  const name = wordsOf(fileName);
  if (title.length === 0 || name.length === 0) return 0;
  const titleSays = new Set(title.flatMap((word) => [word, word.replace(/s$/, "")]));
  const nameSays = new Set(name.flatMap(meanings));
  const found = title.filter((word) => nameSays.has(word) || nameSays.has(word.replace(/s$/, ""))).length;
  if (found === 0) return 0;
  const explained = name.filter((word) => meanings(word).some((one) => titleSays.has(one))).length;
  const recall = found / title.length;
  // One shared word fits only a short title it is half of ("Passport" for Identification Documents), not a longer one
  // that happens to have it ("Form" in Due Diligence Form).
  if (found === 1 && recall < 0.5) return 0;
  const precision = explained / name.length;
  return precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
}

/**
 * Each file of the folder matched to the row its name fits best, among the rows given. A file goes only to its own best
 * row; a tie between rows is left for the uploader to pick. A row that takes one file goes to the file that fits it best,
 * and the others that wanted it are left to pick.
 */
export function matchFolder<Row extends MatchRow>(files: File[], rows: Row[], takesMore: (row: Row) => boolean): FolderFile<Row>[] {
  const shown = files.filter((file) => !file.name.startsWith(".")).sort((a, b) => a.name.localeCompare(b.name));
  const results: FolderFile<Row>[] = shown.map((file) => {
    const kind = file.name.toLowerCase().split(".").pop() ?? "";
    if (!TAKEN.includes(kind)) return { file, row: null, leftOut: "Not a PDF or photo" };
    if (file.size > MOST_BYTES) return { file, row: null, leftOut: "Over 10 MB" };
    return { file, row: null, leftOut: null };
  });
  const wanted = results
    .filter((one) => one.leftOut === null)
    .flatMap((one) => {
      const scored = rows.map((row) => ({ row, score: fit(one.file.name, row) }))
        .filter((pair) => pair.score >= LEAST_FIT)
        .sort((a, b) => b.score - a.score);
      const [best, next] = scored;
      return best && !(next && next.score === best.score) ? [{ one, row: best.row, score: best.score }] : [];
    })
    .sort((a, b) => b.score - a.score);
  const given = new Set<Row>();
  for (const { one, row } of wanted) {
    if (given.has(row) && !takesMore(row)) continue;
    one.row = row;
    given.add(row);
  }
  return results;
}

/**
 * A row's short name for the check screen (4 Dec 2026, the user: show half of it): its number and the words before any
 * dash, bracket, colon or question mark, at most 42 characters; the full title shows on hover.
 */
export function shortRow(paper: { title: string; serial?: number | null; serialLabel?: string | null }) {
  const number = paper.serialLabel ?? (paper.serial != null ? String(paper.serial) : "");
  const short = shortTitle(paper.title);
  return number ? `${number} · ${short}` : short;
}
