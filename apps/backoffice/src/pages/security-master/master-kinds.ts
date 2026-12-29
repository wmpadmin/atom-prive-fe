import type { ApiError } from "@atomprive/api-client";
import {
  getCheckSecurityMasterUrl,
  getCheckStructuredProductMasterUrl,
  getGetSecurityMasterQueryKey,
  getGetSecurityMasterTemplateUrl,
  getGetStructuredProductMasterQueryKey,
  getGetStructuredProductMasterTemplateUrl,
  getSecurityMaster,
  getSecurityMasterRows,
  getStructuredProductMaster,
  getStructuredProductMasterRows,
  getUploadSecurityMasterUrl,
  getUploadStructuredProductMasterUrl,
  type SecurityMaster,
  type SecurityMasterRows,
} from "@atomprive/api-client/backoffice";
import { useQuery } from "@tanstack/react-query";
import { ASSET_CLASSES, PRODUCT_TYPES } from "./security-master-format";

/** Which rows of an upload are asked for: one class of them or all, those a search finds, and the page. */
export interface RowsAsked {
  only?: string;
  search?: string;
  page: number;
  size: number;
}

/**
 * What differs between the masters uploaded a day at a time: the Security master, and since 25 Dec 2026 the Structured
 * product master beside it. Their screens are the same ones, told which of the two they show.
 */
export interface MasterKind {
  path: string;
  /** The screen's name, and the same inside a sentence. */
  title: string;
  named: string;
  /** One of what it lists, and several. */
  noun: [string, string];
  /** The heading over the names in the tree, and over the count on the History screen. */
  nameHeading: string;
  countHeading: string;
  about: string;
  uploadLabel: string;
  templateFile: string;
  empty: { heading: string; text: string };
  /** The field keys that say what class a row is of and what it is called, and the classes there are. */
  classKey: string;
  nameKey: string;
  classes: readonly { id: string; label: string; tone: string }[];
  classHeading: string;
  treeTab: string;
  search: { label: string; placeholder: string; keys: string[] };
  tree: {
    /** The column each class is grouped by. */
    level: string;
    /** The columns shown after the name, some under a shorter heading than the template's. */
    shown: string[];
    headings: Record<string, string>;
    /** What a group's row says under a column: a sum, an average, or the one value its rows share, else how many. */
    added: ReadonlySet<string>;
    averaged: ReadonlySet<string>;
    shared: Record<string, [string, string]>;
    note: string | null;
  };
  /** The widths of the frozen columns A to F, so each knows where the one before it ends. */
  frozenWidths: string[];
  /** Under the All data table. */
  dataNote: string | null;
  upload: { description: string; hint: string };
  masterKey: () => readonly unknown[];
  load: (signal?: AbortSignal) => Promise<SecurityMaster>;
  rows: (uploadId: string, asked: RowsAsked, signal?: AbortSignal) => Promise<SecurityMasterRows>;
  templateUrl: () => string;
  checkUrl: () => string;
  uploadUrl: (replace: boolean) => string;
}

export const SECURITIES: MasterKind = {
  path: "/security-master",
  title: "Security master",
  named: "security master",
  noun: ["security", "securities"],
  nameHeading: "Security",
  countHeading: "Securities",
  about: "Each day's security data from Bloomberg, one row per security, in the client's template.",
  uploadLabel: "Upload security master",
  templateFile: "Security Master Template.xlsx",
  empty: {
    heading: "No security master uploaded yet",
    text: "Upload the day's file in the client's template (sheet \"Holdings Data\"). One file per day; every asset class goes in the same sheet.",
  },
  classKey: "asset_class",
  nameKey: "security_name",
  classes: ASSET_CLASSES,
  classHeading: "Asset class",
  treeTab: "By asset class",
  search: {
    label: "Search ISIN, name, ticker or issuer",
    placeholder: "Search ISIN, name, ticker, issuer…",
    keys: ["isin", "security_name", "ticker", "bbg_security", "issuer"],
  },
  tree: {
    // The one level under each asset class (2 Dec 2026, the user: "sirf 3 hoga, asset, uske ander Country of Domicile, fr
    // uske sare securities"), where the client's export writes its own grouping ("US Equities - S&P 500", "China"), then
    // the securities themselves. No level the file does not give.
    level: "country_domicile",
    shown: ["isin", "ticker", "currency", "country_risk", "px_last", "mkt_cap", "volume", "chg_1d", "chg_ytd"],
    headings: {},
    // 1 Dec 2026, the user's "Sums and averages": market cap and volume added up, the price changes averaged, currency and
    // country the one value its securities share or how many there are. The rest cannot be totalled: one security's ISIN or
    // price says nothing about a group.
    added: new Set(["mkt_cap", "volume"]),
    averaged: new Set(["chg_1d", "chg_ytd"]),
    shared: { currency: ["currency", "currencies"], country_risk: ["country", "countries"] },
    note: "Every class by Country of Domicile, then its securities. A group adds up Volume, and Market Cap where its securities share one currency, and averages the price changes.",
  },
  frozenWidths: ["9rem", "7.5rem", "9rem", "11rem", "9rem", "16rem"],
  dataNote: "Blank: the column does not apply to that asset class. —: it applies, but the file left it blank. Figures as sent: percentages in percent points, spreads in bp, (mn) in millions.",
  upload: {
    description: "The day's file in the client's template (sheet Holdings Data). One as-of date per file.",
    hint: "The client's template or their Bloomberg export, every asset class in one sheet. Up to 10 MB.",
  },
  masterKey: getGetSecurityMasterQueryKey,
  load: (signal) => getSecurityMaster({ signal }),
  rows: (uploadId, { only, ...asked }, signal) => getSecurityMasterRows(uploadId, { ...asked, assetClass: only }, { signal }),
  templateUrl: getGetSecurityMasterTemplateUrl,
  checkUrl: getCheckSecurityMasterUrl,
  uploadUrl: (replace) => getUploadSecurityMasterUrl({ replace }),
};

export const STRUCTURED_PRODUCTS: MasterKind = {
  path: "/structured-product-master",
  title: "Structured product master",
  named: "structured product master",
  noun: ["product", "products"],
  nameHeading: "Product",
  countHeading: "Products",
  about: "Each day's structured products, one row per product.",
  uploadLabel: "Upload structured products",
  templateFile: "Structured Product Master Template.xlsx",
  empty: {
    heading: "No structured products uploaded yet",
    text: "Upload the day's file in the template (sheet \"Structured Products\"). One file per day.",
  },
  classKey: "product_type",
  nameKey: "product_name",
  classes: PRODUCT_TYPES,
  classHeading: "Product type",
  treeTab: "By type",
  search: {
    label: "Search ISIN, name or issuer",
    placeholder: "Search ISIN, name, issuer…",
    keys: ["isin", "product_name", "bbg_security", "issuer"],
  },
  tree: {
    level: "category",
    shown: ["isin", "issuer", "issuer_rating", "currency", "underlying", "bid_price", "coupon", "maturity", "min_size"],
    headings: { bid_price: "Bid (%)", coupon: "Coupon (%)", maturity: "Maturity" },
    added: new Set(),
    averaged: new Set(),
    shared: { issuer: ["issuer", "issuers"], currency: ["currency", "currencies"] },
    note: null,
  },
  frozenWidths: ["9rem", "8.5rem", "9rem", "11rem", "9rem", "16rem"],
  dataNote: null,
  upload: {
    description: "The day's file in the template (sheet Structured Products). One as-of date per file.",
    hint: "Every product type in one sheet. Up to 10 MB.",
  },
  masterKey: getGetStructuredProductMasterQueryKey,
  load: (signal) => getStructuredProductMaster({ signal }),
  rows: (uploadId, { only, ...asked }, signal) => getStructuredProductMasterRows(uploadId, { ...asked, productType: only }, { signal }),
  templateUrl: getGetStructuredProductMasterTemplateUrl,
  checkUrl: getCheckStructuredProductMasterUrl,
  uploadUrl: (replace) => getUploadStructuredProductMasterUrl({ replace }),
};

/** A master's columns, its days and its uploads. */
export function useMaster(kind: MasterKind) {
  return useQuery<SecurityMaster, ApiError>({ queryKey: kind.masterKey(), queryFn: ({ signal }) => kind.load(signal) });
}

/** So many of what a master lists: "1 security", "8 products". */
export function counted(kind: MasterKind, count: number): string {
  return `${count.toLocaleString()} ${kind.noun[count === 1 ? 0 : 1]}`;
}
