import { describe, expect, it } from "vitest";
import { closedOn, openList, type FormItem } from "./agreement-form-read";

type Grid = Extract<FormItem, { kind: "grid" }>;

// The shareholders' list as the Word file has it: a numbered row, then three lines more of its controllers.
const shareholders: Grid = {
  kind: "grid",
  columns: ["No", "Name", "% Shares", "Controlled by"],
  rows: [1, 2, 3].flatMap((number) => [
    { label: String(number), cells: [{ key: `n${number}` }, { key: `p${number}` }, { key: `c${number}a` }] },
    ...["b", "c", "d"].map((line) => ({ label: "", cells: [{ text: "" }, { text: "" }, { key: `c${number}${line}` }] })),
  ]),
};

describe("a numbered list's Add row and Add name (13 Dec 2026)", () => {
  it("opens row 1 and its first line only, with the rest closed", () => {
    const list = openList(shareholders, {}, {})!;
    expect(list.open).toBe(1);
    expect(list.left).toBe(true);
    expect(list.records[0]!.more).toHaveLength(0);
    expect(list.records[0]!.left).toBe(true);
    // Row 1's three more lines, and rows 2 and 3 whole (three boxes and three lines each).
    expect(list.closed).toHaveLength(3 + 6 + 6);
  });

  it("keeps open every row and line up to the last filled, and what Add row and Add name opened", () => {
    const list = openList(shareholders, { n2: "ABC Ltd", c1b: "Priya" }, { "rows:n1": 3, "lines:n2": 1 })!;
    expect(list.open).toBe(3);
    expect(list.left).toBe(false);
    expect(list.records.map((record) => record.open)).toEqual([1, 1, 0]);
    expect(list.closed.sort()).toEqual(["c1c", "c1d", "c2c", "c2d", "c3b", "c3c", "c3d"]);
  });

  it("leaves a table without numbered rows whole", () => {
    const signatures: Grid = { kind: "grid", columns: ["Signature", ""], rows: [{ label: "Place", cells: [{ key: "s1" }] }] };
    expect(openList(signatures, {}, {})).toBeNull();
    expect(closedOn([signatures, shareholders], { n1: "x" }, {})).toHaveLength(15);
  });
});

describe("what must still be filled on a page (13 Dec 2026)", () => {
  it("counts an empty * box once and a * question with no tick once, nothing else", async () => {
    const { mustBlank } = await import("./agreement-form-read");
    const items: FormItem[] = [
      { kind: "text", key: "t1", label: "Full name" },
      { kind: "text", key: "t2", label: "Fax" },
      { kind: "sentence", text: "Dated this ① Day of ②", keys: ["t3", "t4"], names: ["Day", "Month"], choices: [null, null] },
      { kind: "ticks", question: "Gender", boxes: [{ key: "c1", label: "Male" }, { key: "c2", label: "Female" }] },
      { kind: "ticks", question: "Marital status", boxes: [{ key: "c3", label: "Single" }, { key: "c4", label: "Married" }] },
    ];
    const must = new Set(["t1", "t3", "t4", "c1", "c2", "c3", "c4"]);
    expect(mustBlank(items, {}, must)).toBe(5);
    expect(mustBlank(items, { t1: "Roger", t3: "5th", c2: true, t2: "" }, must)).toBe(2);
    expect(mustBlank(items, { t1: " ", t4: "May", c3: true }, must)).toBe(3);
  });
});

describe("the blanks Go to first blank goes to (14 Dec 2026)", () => {
  const items: FormItem[] = [
    { kind: "heading", text: "Client" },
    { kind: "text", key: "t1", label: "Full name" },
    { kind: "text", key: "t2", label: "Fax" },
    { kind: "ticks", question: "Gender", boxes: [{ key: "c1", label: "Male" }, { key: "c2", label: "Female" }] },
    { kind: "sentence", text: "Dated this ① Day of ②", keys: ["t3", "t4"], names: ["Day", "Month"], choices: [null, null] },
  ];

  it("lists the * boxes mustBlank counts, in the page's order, a question by its first * box", async () => {
    const { mustBlank, mustBlankKeys } = await import("./agreement-form-read");
    const must = new Set(["t1", "t4", "c2"]);
    expect(mustBlankKeys(items, {}, must)).toEqual(["t1", "c2", "t4"]);
    expect(mustBlankKeys(items, { t1: "Roger", c1: true }, must)).toEqual(["t4"]);
    expect(mustBlankKeys(items, { t1: "Roger", c1: true }, must)).toHaveLength(mustBlank(items, { t1: "Roger", c1: true }, must));
  });

  it("lists every empty box while the * boxes aren't known, a list's closed rows left out", async () => {
    const { emptyKeys } = await import("./agreement-form-read");
    expect(emptyKeys(items, { t2: "x" }, [])).toEqual(["t1", "t3", "t4"]);
    expect(emptyKeys([shareholders], { n1: "ABC Ltd" }, closedOn([shareholders], { n1: "ABC Ltd" }, {}))).toEqual(["p1", "c1a"]);
  });
});
