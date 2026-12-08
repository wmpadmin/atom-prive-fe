/**
 * Shapes the client overview still reads and lays out, kept here since the API client was regenerated on 4 Dec 2026:
 * the endpoints behind them (saved overview views, loans, owned assets, cashflows) were taken off the backend with the
 * old PPM client page on 3 Dec 2026, so the generated client no longer has them. Copied as they were generated.
 */

export interface PanelConfig {
  title: string | null;
  attribute: string | null;
  grouping: string | null;
  timeRange: string | null;
  chartType: string | null;
  figures: string[] | null;
  columns: string[] | null;
  groupings: string[] | null;
  tableType: string | null;
}

export interface ViewCell {
  id: string;
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  config: PanelConfig | null;
}

export interface ViewSettings {
  assetClasses: string[] | null;
  sectors: string[] | null;
  countries: string[] | null;
  hideEmptyRows: boolean;
  benchmarks: string[] | null;
}

export interface ViewDefinition {
  cells: ViewCell[];
  settings: ViewSettings | null;
}

export interface CashflowRow {
  id: string;
  happenedOn: string;
  amount: number;
  currency: string;
  note: string | null;
  recordedBy: string | null;
  recordedAt: string;
}

export interface CashflowList {
  items: CashflowRow[];
  paidIn: number;
  takenOut: number;
  currency: string;
  joinedOn: string | null;
}

export type LoanRowSecuredOn = "PORTFOLIO" | "NON_FINANCIAL";

export interface LoanRow {
  id: string;
  description: string;
  valueAmount: number;
  securedOn: LoanRowSecuredOn;
}

export interface ClientLoans {
  customerId: string;
  currency: string;
  total: number;
  againstThePortfolio: number;
  againstNonFinancial: number;
  loans: LoanRow[];
}

export interface NonFinancialAssetRow {
  id: string;
  item: string;
  description: string | null;
  valueAmount: number;
}

export interface ClientNonFinancialAssets {
  customerId: string;
  currency: string;
  total: number;
  items: NonFinancialAssetRow[];
}
