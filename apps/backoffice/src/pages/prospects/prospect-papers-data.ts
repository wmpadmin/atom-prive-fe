import type { ApiError } from "@atomprive/api-client";
import { useGetProspectReviewHistory, type ReviewEvent } from "@atomprive/api-client/backoffice";
import { useProtectFile } from "@atomprive/ui";
import { FileText, Link2, type LucideIcon } from "lucide-react";
import { lockedPaperName, saveLockedFile, saveLockedUpload } from "../../lib/download";
import { formatRelative } from "../../lib/labels";
import type { ExtraRow } from "./wealth-and-agreement";
import { threadPath, useWorldCheckThread, type WorldCheckAttachment, type WorldCheckSentFile } from "./world-check-data";

/**
 * One line of the client file's Documents list from the prospect they came from (12 Dec 2026), in the list's columns:
 * what it is, its file (or web link), where it stands and who decided or added it when.
 */
export type DocLineData = {
  key: string;
  title: string;
  row: ExtraRow;
  icon: LucideIcon;
  file: string | null;
  when: string;
  save?: () => void;
  view?: () => void;
  /** A web link Compliance added, opened in a new tab rather than downloaded. */
  href?: string;
  busy?: boolean;
};

/** When, and the name of whoever approved, signed or added it ("Yesterday by WMP Admin"). */
export const said = (at: string | null | undefined, by: string | null | undefined) =>
  at ? `${formatRelative(at)}${by ? ` by ${by}` : ""}` : "";

const decided = (label: string, done: boolean): ExtraRow => ({ label, tone: "", done, started: true });
const APPROVED = decided("Approved", true);
const REJECTED = decided("Rejected", false);

/**
 * The World-Check's files and links (12 Dec 2026): each report Compliance decided with, the files and links they
 * attached, the files the desk sent them afterwards and Compliance's answers. Empty for a reader who may not open the
 * prospect's World-Check.
 */
export function useWorldCheckLines(prospectId: string): DocLineData[] {
  const protect = useProtectFile();
  const thread = useWorldCheckThread(prospectId).data;
  if (!thread) return [];
  const path = threadPath(prospectId);
  const download = (fileName: string, url: string) => () => {
    const name = lockedPaperName(fileName);
    protect({ name, of: { prospectId }, save: () => saveLockedUpload(url, fileName) });
  };
  const attached = (key: string, list: WorldCheckAttachment[] | undefined, row: ExtraRow, when: string): DocLineData[] =>
    (list ?? []).flatMap((one): DocLineData[] => one.url
      ? [{ key: `${key}-${one.id}`, title: "World-Check · link", row, icon: Link2, file: one.label || one.url, when, href: one.url }]
      : one.fileName
        ? [{ key: `${key}-${one.id}`, title: "World-Check · Compliance's file", row, icon: FileText, file: one.fileName, when,
          save: download(one.fileName, `${path}/attachments/${one.id}`) }]
        : []);
  const sentRow = (file: WorldCheckSentFile) => file.status === "APPROVED" ? APPROVED : file.status === "REJECTED" ? REJECTED
    : file.status === "WAITING" ? decided("With Compliance", false) : decided("Sent", false);
  const decisions = [...thread.decisions].sort((a, b) => a.decidedAt.localeCompare(b.decidedAt)).flatMap((one) => {
    const row = one.decision === "GO_AHEAD" ? APPROVED : REJECTED;
    const when = said(one.decidedAt, one.decidedBy);
    const key = `wc-${one.earlierId ?? "now"}`;
    return [
      { key, title: one.earlierId ? "World-Check report · earlier" : "World-Check report", row, icon: FileText, file: one.fileName,
        when, save: download(one.fileName, one.earlierId ? `${path}/earlier/${one.earlierId}/report` : `${path}/report`) },
      ...attached(key, one.attachments, row, when),
    ];
  });
  const sent = thread.sends.flatMap((send) => send.files.flatMap((file) => {
    const row = sentRow(file);
    const answer = file.answer;
    return [
      { key: `wc-sent-${file.id}`, title: "World-Check · file sent", row, icon: FileText, file: file.fileName,
        when: said(send.sentAt, send.sentBy), save: download(file.fileName, `${path}/files/${file.id}`) },
      ...(answer?.fileName ? [{ key: `wc-answer-${file.id}`, title: "World-Check · Compliance's answer", row, icon: FileText,
        file: answer.fileName, when: said(answer.at, answer.by), save: download(answer.fileName, `${path}/files/${file.id}/answer`) }] : []),
      ...(answer ? attached(`wc-answer-${file.id}`, answer.attachments, row, said(answer.at, answer.by)) : []),
    ];
  }));
  return [...decisions, ...sent];
}

/**
 * The files Compliance attached to their review (12 Dec 2026): those of this holder's decisions and the whole account's.
 * Empty for a reader who may not open the prospect's history with Compliance.
 */
export function useReviewLines(prospectId: string, customerId: string): DocLineData[] {
  const protect = useProtectFile();
  const history = useGetProspectReviewHistory<ReviewEvent[], ApiError>(prospectId, { query: { enabled: Boolean(prospectId), retry: false } }).data;
  return (history ?? [])
    .filter((one) => one.holder === null || one.holder === customerId)
    .flatMap((one) => {
      const row = one.kind.endsWith("APPROVED") ? APPROVED : one.kind.endsWith("REJECTED") ? REJECTED : decided("Sent back", false);
      return one.files.map((file): DocLineData => ({
        key: `review-${file.id}`, title: "Compliance's file", row, icon: FileText, file: file.fileName,
        when: said(file.uploadedAt, file.uploadedBy),
        save: () => {
          const name = lockedPaperName(file.fileName);
          protect({ name, of: { prospectId },
            save: () => saveLockedFile(`/api/backoffice/prospects/${prospectId}/compliance/files/${file.id}`, name) });
        },
      }));
    });
}
