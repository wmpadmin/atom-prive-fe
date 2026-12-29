import type { ClientDrift, ClientDriftMark, DriftLine } from "@atomprive/api-client/backoffice";

/** How Drift & deviations writes its figures (29 Dec 2026). Every range, room and verdict is the server's own. */

export const markLabels: Record<ClientDriftMark, string> = { DEVIATING: "Deviating", SUB_ASSET_OUT: "Sub-asset out", IN_RANGE: "In range" };

export const markTones = { DEVIATING: "danger", SUB_ASSET_OUT: "warning", IN_RANGE: "success" } as const;

/** Rounded half up, as the server's own two decimals are: 1.65 is 1.7. */
const rounded = (share: number, places: number) => (Math.round(share * 10 ** places + 1e-6) / 10 ** places).toFixed(places);

/** "40%", "5.25%": a target or an end of a range, with only the decimals it has. */
const plain = (share: number) => String(Number(rounded(share, 2)));

/**
 * A class's share to one decimal, or two beside an end of its range, where one would round it onto the edge. A sub-asset
 * always has two: its whole range may be a point wide.
 */
export function heldText({ share, lowestShare, highestShare }: DriftLine, subAsset = false) {
  const beside = [lowestShare, highestShare].some((edge) => share !== edge && Math.abs(share - edge) < 0.05);
  return `${rounded(share, subAsset || beside ? 2 : 1)}%`;
}

export const targetText = (line: DriftLine) => `${plain(line.targetShare)}%`;

export const allowedText = (line: DriftLine) => `${plain(line.lowestShare)}–${plain(line.highestShare)}%`;

/** Money kept short for a cell: "2.94M", "575K", "94.2K", "640". */
export function shortMoney(amount: number) {
  if (amount >= 999_500) return `${(amount / 1_000_000).toFixed(2)}M`;
  if (amount >= 99_950) return `${Math.round(amount / 1_000)}K`;
  if (amount >= 999.5) return `${(amount / 1_000).toFixed(1)}K`;
  return String(Math.round(amount));
}

/** Room as a share of the portfolio, to as many decimals as the row's own shares have. */
export const roomShare = (room: number, client: ClientDrift, subAsset = false) => `${rounded((room / client.underManagement) * 100, subAsset ? 2 : 1)}%`;

/** Cash is added and used, never bought and sold. */
export const actionWords = (assetClass: string): [buy: string, sell: string] => (assetClass === "CASH" ? ["Add", "Use"] : ["Buy", "Sell"]);

/** What a class out of its range must do to come back, and how far it may go; nothing where a waiting plan already covers it. */
export function mustDo(line: DriftLine) {
  const [buy, sell] = actionWords(line.assetClass);
  if (line.mustSell > 0) return { action: sell, least: line.mustSell, most: line.roomToSell };
  if (line.mustBuy > 0) return { action: buy, least: line.mustBuy, most: line.roomToBuy };
  return null;
}

/** The share a class's sub-asset bars end at: just past the furthest any of them reaches. */
export const barTop = (lines: DriftLine[]) => Math.max(1, ...lines.flatMap((one) => [one.highestShare, one.share])) * 1.12;
