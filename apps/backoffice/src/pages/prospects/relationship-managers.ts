import type { Assignee, StaffMember } from "@atomprive/api-client/backoffice";

/**
 * Several relationship managers on a prospect (29 Nov 2026). Read by cast until the API client is next generated.
 */

/** Somebody to choose, with their photo and how many open prospects they are on. */
export type AssigneeChoice = Assignee & { photo?: string | null; prospects?: number };

/** Every relationship manager on a prospect, the one it is assigned to first; empty for nobody yet. */
export function rmsOf(row: { assignedTo?: Assignee | null }): StaffMember[] {
  const all = (row as { relationshipManagers?: StaffMember[] }).relationshipManagers;
  if (all) return all;
  return row.assignedTo ? [{ id: row.assignedTo.id, fullName: row.assignedTo.fullName, photo: null }] : [];
}

/** Their names in one line: "Priya Nair, Charlotte Webb". */
export function rmNames(row: { assignedTo?: Assignee | null }): string {
  return rmsOf(row).map((one) => one.fullName).join(", ");
}
