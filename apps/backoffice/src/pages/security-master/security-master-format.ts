/**
 * How the Security master shows a cell: as the file sent it, in the template's own units — a percentage in percent
 * points, a spread in bp, a (mn) column in millions. A number gets the decimals the template asks for (Last Price to
 * 2), never fewer than it was sent with, and the thousands grouped; a date is written the reader's way.
 */

/**
 * The asset classes, in the template's order, with the tone each is tagged in; the mutual funds the client's Bloomberg
 * export lists ("Equity MF", "FI - MF") after the ETFs (2 Dec 2026).
 */
export const ASSET_CLASSES = [
  { id: "EQUITY", label: "Equity", tone: "bg-primary-50 text-primary-700" },
  { id: "FIXED_INCOME", label: "Fixed Income", tone: "bg-emerald-50 text-emerald-700" },
  { id: "EQUITY_ETF", label: "Equity ETF", tone: "bg-violet-50 text-violet-700" },
  { id: "FIXED_INCOME_ETF", label: "Fixed Income ETF", tone: "bg-amber-50 text-amber-800" },
  { id: "EQUITY_FUND", label: "Equity Fund", tone: "bg-sky-50 text-sky-700" },
  { id: "FIXED_INCOME_FUND", label: "Fixed Income Fund", tone: "bg-orange-50 text-orange-700" },
] as const;

/** The types a structured product is of (25 Dec 2026), in the same tones as the classes they go under. */
export const PRODUCT_TYPES = [
  { id: "EQUITY", label: "Equity", tone: "bg-primary-50 text-primary-700" },
  { id: "FIXED_INCOME", label: "Fixed Income", tone: "bg-emerald-50 text-emerald-700" },
  { id: "ALTERNATIVE", label: "Alternative", tone: "bg-amber-50 text-amber-800" },
] as const;

export type AssetClass = (typeof ASSET_CLASSES)[number]["id"];

export function assetClassLabel(id: string | undefined): string {
  return ASSET_CLASSES.find((one) => one.id === id)?.label ?? id ?? "";
}

const NUMERIC = new Set(["NUMBER", "PERCENT", "MILLIONS", "INTEGER"]);

/** The columns that name a country, by ISO code in the client's export for bonds and funds (IN, GB). */
export const COUNTRY_COLUMNS = new Set(["country_domicile", "country_risk"]);

const REGIONS = new Intl.DisplayNames(["en"], { type: "region" });

/** UK is no ISO code, but files write it; it is the United Kingdom. Every country is written in full (2 Dec 2026). */
const SHORT: Record<string, string> = { UK: "United Kingdom" };

/**
 * A country as the file names it, a two-letter ISO code written out by the standard list of countries (IN as India;
 * 2 Dec 2026, "proper name jaise equity ka hai"), US and UK too, in full ("vo bhi full form me short me nhi"); a name the
 * file writes in full is kept as is.
 */
export function countryName(value: string): string {
  const code = value.trim();
  if (!/^[A-Z]{2}$/.test(code)) return value;
  if (SHORT[code]) return SHORT[code];
  try {
    const name = REGIONS.of(code);
    return name && name !== code ? name : value;
  }
  catch {
    return value;
  }
}

/** Whether a column's values line up on the right, as numbers do. */
export function isNumeric(type: string): boolean {
  return NUMERIC.has(type);
}

/** A cell for the screen, or null when the file left it blank. */
export function cellText(column: { key: string; type: string; decimals: number | null },
  value: string | undefined, day: (iso: string) => string): string | null {
  if (value == null || value === "") return null;
  if (column.key === "asset_class") return assetClassLabel(value);
  if (column.key === "product_type") return PRODUCT_TYPES.find((one) => one.id === value)?.label ?? value;
  if (COUNTRY_COLUMNS.has(column.key)) return countryName(value);
  if (column.type === "DATE") return day(value);
  if (!isNumeric(column.type)) return value;
  const number = Number(value);
  if (!Number.isFinite(number)) return value;
  const sent = value.includes(".") ? value.split(".")[1]!.length : 0;
  const decimals = Math.max(column.type === "INTEGER" ? 0 : (column.decimals ?? 0), sent);
  return number.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Whether a column applies to a security's asset class; one that does not is left blank, with no "—" in it. */
export function applies(column: { appliesTo: string[] }, assetClass: string | undefined): boolean {
  return assetClass == null || column.appliesTo.includes(assetClass);
}

/** The template's bands (row 1) over the columns: each run of columns sharing a category, in order. */
export function bands<T extends { category: string }>(columns: T[]): { category: string; span: number }[] {
  const out: { category: string; span: number }[] = [];
  for (const column of columns) {
    const last = out[out.length - 1];
    if (last && last.category === column.category) last.span += 1;
    else out.push({ category: column.category, span: 1 });
  }
  return out;
}

/**
 * A Country of Domicile group named the way the firm's own sub-assets are, the country then its class (2 Dec 2026, "US
 * Equities - S&P 500 ese rkho, bas country k name change"): China as China Equities, a bond's US as US Fixed Income.
 * A name that already says its class, as the file's "US Equities - S&P 500" does, is kept exactly as written.
 */
export function countryGroup(value: string, assetClass: string): string {
  if (/equit|fixed income/i.test(value)) return value;
  const kind = assetClass.startsWith("FIXED_INCOME") ? "Fixed Income" : "Equities";
  return `${countryName(value)} ${kind}`;
}

/**
 * The groups a Real workspace holding sits under when the Security master gives it no Country of Domicile (2 Dec 2026),
 * named by the server (portfolio.SecurityGroups) and shown as they are.
 */
export const SECURITY_GROUPS: readonly string[] = ["ISIN masked", "ISIN doesn't match", "No ISIN", "No Country of Domicile"];

/** The group for a holding no Security master gives a Country of Domicile. */
export const DOMICILE_NOT_STATED = "No Country of Domicile in the Security master";

/**
 * A holding's Country of Domicile group on the client's screens (2 Dec 2026), named the way the Security master tree
 * names it: the file's own words where they say their class ("US Equities - S&P 500"), else the country then the class
 * word given (Switzerland Equities); nothing stated is {@link DOMICILE_NOT_STATED}. A bank's own sub-asset name, which PM
 * groups by where the Security master has none (29 Dec 2026), is no country and is shown exactly as it is.
 */
export function domicileGroup(said: string | null | undefined, classWord: "Equities" | "Fixed Income" | "", bankNamed = false): string {
  const value = said?.trim();
  if (!value) return DOMICILE_NOT_STATED;
  if (bankNamed) return value;
  if (SECURITY_GROUPS.includes(value)) return value;
  if (/equit|fixed income/i.test(value)) return value;
  return classWord ? `${countryName(value)} ${classWord}` : countryName(value);
}

/** The class word for a class's code or name: Equities for equity, Fixed Income for bonds, none for the rest. */
export function classWordOf(assetClass: string | null | undefined): "Equities" | "Fixed Income" | "" {
  const name = (assetClass ?? "").toLowerCase();
  return name.startsWith("equit") ? "Equities" : name.startsWith("fixed") || name.startsWith("bond") ? "Fixed Income" : "";
}
