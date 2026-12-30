import type { AllocationRow } from "@atomprive/api-client/backoffice";

/**
 * A key of its own for every row of a plan, in the order the server sends them: a class, then each line inside it with
 * its own lines under it. It is the whole path from the class down, because a line may be named after the one it sits in,
 * "Asian Equities" inside "Asian Equities", and two lines may each hold one of the same name.
 */
export function rowKeys(rows: Pick<AllocationRow, "assetClass" | "subClass" | "depth">[]): string[] {
  let path: string[] = [];
  return rows.map(({ assetClass, subClass, depth }) => {
    path = depth === 0 ? [assetClass] : [assetClass, ...path.slice(1, depth), subClass ?? ""];
    return path.join("\u001f");
  });
}

/**
 * What a class is made of: its sub-assets that ask for something, and not the lines inside them. Those are already part
 * of the sub-asset they sit in, so counting them beside it has a class of 17.6% coming to 26.4%.
 */
export function subAssetsOf<Row extends Pick<AllocationRow, "assetClass" | "depth" | "target">>(assetClass: string, rows: Row[]): Row[] {
  return rows.filter((one) => one.assetClass === assetClass && one.depth === 1 && one.target > 0);
}
