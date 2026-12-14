import { http } from "@atomprive/api-client";
import type { WealthView } from "@atomprive/api-client/backoffice";
import { decisionOf, sentAtOf } from "./wealth-stands";

/**
 * The supporting documents on each holder's wealth table (12 Dec 2026, the user: "agar rm/op kuch supporting doc dalna
 * chahiye toh vo dal de and comp ko bhej de"): sent to Compliance with the table and decided with it.
 */
export interface WealthFile {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  description: string | null;
  uploadedBy: string | null;
  uploadedAt: string;
}

type Holder = WealthView["holders"][number];

/** A holder's documents, oldest first. Read by shape until the API client is next generated. */
export const filesOf = (holder: Holder): WealthFile[] => (holder as { files?: WealthFile[] }).files ?? [];

/** The kinds, size and number the server takes. */
export const ACCEPTED = ".pdf,.jpg,.jpeg,.png,.xlsx,.docx,application/pdf,image/jpeg,image/png,"
  + "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const TYPES = new Set(["application/pdf", "image/jpeg", "image/png",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]);
export const MOST_BYTES = 10 * 1024 * 1024;
export const MOST_FILES = 20;
export const LONGEST_DESCRIPTION = 200;

/** Why a chosen file can't go, before it is sent; null when it can. */
export function refusal(file: File): string | null {
  if (!TYPES.has(file.type)) return "Not a PDF, JPG, PNG, Excel or Word file.";
  if (file.size > MOST_BYTES) return "Over 10 MB.";
  if (file.size === 0) return "The file is empty.";
  return null;
}

const base = (prospectId: string) => `/api/backoffice/prospects/${prospectId}/wealth`;

/** One document with its description, one a request so none runs past the upload limit. */
export function addWealthFile(prospectId: string, holderId: string, file: File, description: string) {
  const body = new FormData();
  body.append("file", file);
  if (description.trim()) body.append("description", description.trim());
  return http<WealthView>(`${base(prospectId)}/holders/${holderId}/files`, { method: "POST", body });
}

export const removeWealthFile = (prospectId: string, fileId: string) =>
  http<WealthView>(`${base(prospectId)}/files/${fileId}`, { method: "DELETE" });

export const wealthFileUrl = (prospectId: string, fileId: string) => `${base(prospectId)}/files/${fileId}`;

/** Went to Compliance with the table and still with them: it stays until they decide (as the server rules it). */
export function wentWithTable(holder: Holder, file: WealthFile): boolean {
  const sent = sentAtOf(holder);
  return Boolean(sent) && !decisionOf(holder).decision && Date.parse(file.uploadedAt) <= Date.parse(sent as string);
}

/** Added while the table waits on Compliance: theirs at once, shown to them as New. */
export function addedAfterSending(holder: Holder, file: WealthFile): boolean {
  const sent = sentAtOf(holder);
  return Boolean(sent) && !decisionOf(holder).decision && Date.parse(file.uploadedAt) > Date.parse(sent as string);
}

/** Where a document stands, following its table. */
export function fileStands(holder: Holder, file: WealthFile, approved: boolean): { label: string; tone: string } {
  const decided = decisionOf(holder);
  if (approved || decided.decision === "APPROVED") return { label: "Approved", tone: "bg-emerald-50 text-emerald-700" };
  if (decided.decision === "REJECTED") {
    // Seen by Compliance when they rejected the table; one added since waits for the next send.
    return decided.decidedAt && Date.parse(file.uploadedAt) <= Date.parse(decided.decidedAt)
      ? { label: "Rejected", tone: "bg-red-50 text-red-700" }
      : { label: "Not sent", tone: "bg-amber-50 text-amber-800" };
  }
  if (sentAtOf(holder)) return { label: "With Compliance", tone: "bg-primary-50 text-primary-700" };
  return { label: "Not sent", tone: "bg-amber-50 text-amber-800" };
}

/** A size as people read it: 412 KB, 2.1 MB. */
export function sizeOf(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
