import type { HoldingsPosition, IpsAllocationRow } from "@atomprive/api-client/backoffice";
import { DOMICILE_NOT_STATED } from "../security-master/security-master-format";

/**
 * What a click on a sub-asset's row opens: its holdings in the row's own class, since one name may sit in two ("France" in
 * equities and in bonds). A line inside a sub-asset opens its own holdings only, and may carry its sub-asset's name
 * ("Asian Equities" inside "Asian Equities") (29 Dec 2026). The row for holdings with no sub-asset carries words for it,
 * while the holdings themselves carry no name.
 */
export function subTarget(row: Pick<IpsAllocationRow, "name" | "parent" | "under">) {
  return {
    by: "subClass" as const, key: row.under ?? (row.name === DOMICILE_NOT_STATED ? "" : row.name), name: row.name,
    within: row.parent ?? undefined, inside: row.under == null ? undefined : row.name,
  };
}

/** Whether a holding is in the sub-asset, or the line inside it, a click opened. */
export function inSubAsset(target: { key: string; within?: string; inside?: string },
  one: Pick<HoldingsPosition, "assetClass" | "subClass" | "subSubClass">) {
  return (one.subClass ?? "") === target.key && (!target.within || one.assetClass === target.within)
    && (target.inside == null || one.subSubClass === target.inside);
}
