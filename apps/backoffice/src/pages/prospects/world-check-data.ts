import { http, type ApiError } from "@atomprive/api-client";
import { useQuery } from "@tanstack/react-query";

/**
 * The prospect's World-Check as its tab shows it (11 Dec 2026, the user: "whatever comp have mentioned or any file they
 * have attached should come to new tab in PC"): Compliance's decisions, every one, the latest first, and what the desk
 * sent them, each file with Compliance's answer. Read with a hand-written call until the API client is next generated.
 */
export type WorldCheckThread = {
  worldCheck?: "PENDING" | "CLEARED" | "STOPPED" | null;
  decisions: WorldCheckPastDecision[];
  sends: WorldCheckSent[];
};

/** A further file or a web link Compliance attached (11 Dec 2026): a file has its name, a link its address. */
export type WorldCheckAttachment = {
  id: string;
  fileName?: string | null;
  sizeBytes?: number | null;
  url?: string | null;
  label?: string | null;
};

export type WorldCheckPastDecision = {
  /** Null for the decision in force; an earlier one's, for its report. */
  earlierId?: string | null;
  decision: "GO_AHEAD" | "STOP";
  remark: string;
  /** The first file Compliance attached, the World-Check report. */
  fileName: string;
  sizeBytes: number;
  decidedBy: string;
  decidedAt: string;
  attachments?: WorldCheckAttachment[];
};

export type WorldCheckSent = {
  id: string;
  kind: "REVIEW_AGAIN" | "EXTRA";
  note: string;
  sentBy: string;
  sentByRole?: string | null;
  sentAt: string;
  files: WorldCheckSentFile[];
};

export type WorldCheckSentFile = {
  id: string;
  fileName: string;
  sizeBytes: number;
  /** Null for a file sent for review again, as the World-Check is decided again instead. */
  status?: "WAITING" | "APPROVED" | "REJECTED" | null;
  answer?: {
    remark?: string | null;
    fileName?: string | null;
    sizeBytes?: number | null;
    by: string;
    at: string;
    attachments?: WorldCheckAttachment[];
  } | null;
};

export const threadPath = (prospectId: string) => `/api/backoffice/prospects/${prospectId}/world-check`;

export const threadKey = (prospectId: string) => [`${threadPath(prospectId)}/thread`] as const;

export function useWorldCheckThread(prospectId: string, wanted = true) {
  return useQuery<WorldCheckThread, ApiError>({
    queryKey: threadKey(prospectId),
    queryFn: () => http<WorldCheckThread>(`${threadPath(prospectId)}/thread`),
    enabled: wanted && Boolean(prospectId),
    refetchOnWindowFocus: true,
  });
}

/** The states a sent file shows, in the order they stand on a send card's top. */
const FILE_STATES = [
  { status: "WAITING", tone: "warning", word: "Waiting" },
  { status: "APPROVED", tone: "success", word: "Approved" },
  { status: "REJECTED", tone: "danger", word: "Rejected" },
] as const;

/**
 * What a send card's top shows (12 Dec 2026, the user: "approve rejected sab ka upar rkho jaise approve ka hai"): each
 * state its files stand in, with how many; `mixed` when they don't all stand the same, and only then does each file keep
 * its own word. A file sent for review again has no state.
 */
export function sendStates(files: WorldCheckSentFile[]) {
  const states = FILE_STATES.map((state) => ({ ...state, count: files.filter((file) => file.status === state.status).length }))
    .filter((state) => state.count > 0);
  return { states, mixed: states.length > 1 || (states.length === 1 && states[0].count < files.length) };
}

/** The files waiting for Compliance, the one sent first first. */
export function waitingFiles(thread: WorldCheckThread | undefined): WorldCheckSentFile[] {
  return [...(thread?.sends ?? [])].reverse().flatMap((one) => one.files.filter((file) => file.status === "WAITING"));
}

/** A web link and its description as typed in Compliance's form. */
export type LinkDraft = { url: string; label: string };

/** Files and links appended to a form as the server reads them: every file, then each link beside its description. */
export function appendAttachments(form: FormData, files: File[], links: LinkDraft[]) {
  files.forEach((one) => form.append("files", one));
  links.filter((one) => one.url.trim() || one.label.trim()).forEach((one) => {
    form.append("linkUrl", one.url.trim());
    form.append("linkLabel", one.label.trim());
  });
}

/** One thing on a prospect's World-Check: a send from the desk, or one of Compliance's decisions. */
export type WorldCheckEvent =
  | { at: string; send: WorldCheckSent; decision?: undefined }
  | { at: string; decision: WorldCheckPastDecision; send?: undefined };

/**
 * Everything on a prospect's World-Check, the latest first (12 Dec 2026, the user: "last in first show"): the desk's
 * sends and Compliance's decisions in one line. With `waitingFirst` (Compliance's page), a send with a file waiting on
 * Compliance comes before everything else, as it is what waits on them.
 */
export function newestFirst(thread: WorldCheckThread, waitingFirst = false): WorldCheckEvent[] {
  const waits = (event: WorldCheckEvent) => waitingFirst && Boolean(event.send?.files.some((file) => file.status === "WAITING"));
  const events: WorldCheckEvent[] = [
    ...thread.sends.map((send) => ({ at: send.sentAt, send })),
    ...thread.decisions.map((decision) => ({ at: decision.decidedAt, decision })),
  ];
  return events.sort((a, b) => Number(waits(b)) - Number(waits(a)) || Date.parse(b.at) - Date.parse(a.at));
}
