import { describe, expect, it } from "vitest";
import { matchFolder, shortRow, wordsOf } from "./folder-match";

const ROWS = [
  { title: "Client Write-Up which includes at least the following" },
  { title: "Searches" },
  { title: "Screening searches (Lexis Nexis)" },
  { title: "Identification Documents" },
  { title: "Proof of Address" },
  { title: "Evidence of Source of Wealth & Source of Funds (including Joint Account if applicable)" },
];

const file = (name: string, size = 1000) => new File([new Uint8Array(size)], name);
const once = () => false;

describe("matchFolder", () => {
  it("matches each file to its row by its name", () => {
    const found = matchFolder(
      [file("passport_raj.pdf"), file("Proof of Address - DEWA bill.jpg"), file("Client write-up.pdf"),
        file("LexisNexis screening.pdf"), file("SOW and SOF.pdf")],
      ROWS, once,
    );
    const by = Object.fromEntries(found.map((one) => [one.file.name, one.row?.title ?? null]));
    expect(by["passport_raj.pdf"]).toBe("Identification Documents");
    expect(by["Proof of Address - DEWA bill.jpg"]).toBe("Proof of Address");
    expect(by["Client write-up.pdf"]).toBe("Client Write-Up which includes at least the following");
    expect(by["LexisNexis screening.pdf"]).toBe("Screening searches (Lexis Nexis)");
    expect(by["SOW and SOF.pdf"]).toBe("Evidence of Source of Wealth & Source of Funds (including Joint Account if applicable)");
  });

  it("leaves a name that says nothing for the uploader to pick", () => {
    const [one] = matchFolder([file("scan_0042.pdf")], ROWS, once);
    expect(one.row).toBeNull();
    expect(one.leftOut).toBeNull();
  });

  it("leaves out what isn't a PDF or photo, what is too big and hidden files", () => {
    const found = matchFolder([file("notes.txt"), file("big passport.pdf", 11 * 1024 * 1024), file(".DS_Store")], ROWS, once);
    expect(found.map((one) => [one.file.name, one.leftOut])).toEqual([
      ["big passport.pdf", "Over 10 MB"],
      ["notes.txt", "Not a PDF or photo"],
    ]);
  });

  it("gives a row that takes one file to one file only", () => {
    const found = matchFolder([file("passport front.pdf"), file("passport back.pdf")], ROWS, once);
    expect(found.filter((one) => one.row?.title === "Identification Documents")).toHaveLength(1);
    const many = matchFolder([file("passport front.pdf"), file("passport back.pdf")], ROWS, () => true);
    expect(many.filter((one) => one.row?.title === "Identification Documents")).toHaveLength(2);
  });
});

it("tells a joint holder's papers from the client's own", () => {
  const rows = [
    { title: "Identification Documents" }, { title: "Identification Documents of Joint Account" },
    { title: "Proof of Address" }, { title: "Proof of Address of Joint Account (if applicable)" },
    { title: "Tax Residency Declaration / CRS / FATCA" }, { title: "Tax Residency Declaration of Joint Account / CRS / FATCA (if applicable)" },
  ];
  const found = matchFolder(
    [file("Passport - Raj.pdf"), file("Passport - Joint holder.pdf"), file("Proof of Address - DEWA bill.png"),
      file("Proof of Address - Joint holder.pdf"), file("Tax Residency Declaration CRS FATCA.pdf"),
      file("Tax Residency Declaration CRS FATCA - Joint Account.pdf")],
    rows, once,
  );
  const by = Object.fromEntries(found.map((one) => [one.file.name, one.row?.title ?? null]));
  expect(by["Passport - Raj.pdf"]).toBe("Identification Documents");
  expect(by["Passport - Joint holder.pdf"]).toBe("Identification Documents of Joint Account");
  expect(by["Proof of Address - DEWA bill.png"]).toBe("Proof of Address");
  expect(by["Proof of Address - Joint holder.pdf"]).toBe("Proof of Address of Joint Account (if applicable)");
  expect(by["Tax Residency Declaration CRS FATCA.pdf"]).toBe("Tax Residency Declaration / CRS / FATCA");
  expect(by["Tax Residency Declaration CRS FATCA - Joint Account.pdf"]).toBe("Tax Residency Declaration of Joint Account / CRS / FATCA (if applicable)");
});

it("matches nothing on the wrong section", () => {
  const system = [{ title: "Complete the Client Risk Assessment" }, { title: "Due Diligence Form" },
    { title: "Confirm deferral and waiver tracker is updated (if any deferrals or waivers provided)" }];
  const onboarding = [{ title: "Have the assessments of screening hits been recorded in the Screenings Tracker?" },
    { title: "Prospect / Client Consent Form (for GDPR purposes) - EU and UK clients only" }];
  expect(matchFolder([file("Client Risk Assessment.pdf"), file("Due Diligence Form.pdf"), file("Deferral and waiver tracker.pdf")],
    onboarding, () => true).filter((one) => one.row)).toEqual([]);
  expect(matchFolder([file("Client Consent Form GDPR.pdf")], system, () => true)[0].row).toBeNull();
  expect(matchFolder([file("Client Risk Assessment.pdf"), file("Due Diligence Form.pdf"), file("Deferral and waiver tracker.pdf")],
    system, () => true).every((one) => one.row)).toBe(true);
});

describe("wordsOf", () => {
  it("drops the extension, numbers and filler", () => {
    expect(wordsOf("Proof_of_Address-2026.pdf")).toEqual(["proof", "address"]);
  });
});

describe("shortRow", () => {
  it("keeps the number and the words before a dash, bracket, colon or question mark", () => {
    expect(shortRow({ serial: 13, title: "Persons Acting on Behalf — for any natural person acting on behalf of the Client" })).toBe("13 · Persons Acting on Behalf");
    expect(shortRow({ serial: 16, title: "Evidence of Source of Wealth & Source of Funds (including Joint Account if applicable)" })).toBe("16 · Evidence of Source of Wealth & Source of…");
    expect(shortRow({ serial: 4, title: "Have the assessments of screening hits been recorded in the Screenings Tracker?" })).toBe("4 · Have the assessments of screening hits be…");
    expect(shortRow({ serial: 2, title: "Searches" })).toBe("2 · Searches");
  });
});
