import type { KycDocumentRow, WealthView } from "@atomprive/api-client/backoffice";
import type { HolderForm } from "../prospects/prospect-forms-api";
import { decisionOf, sentAtOf } from "../prospects/wealth-stands";

/**
 * Where one part of a holder's file stands on Compliance's screen (13 Dec 2026, the user: "maine pehle doc submit kiya
 * fr wealth toh pehle doc aye fr wealth; agar maine doc approve krdiye to doc niche chale jaye and wealth upar aye"):
 * what waits on Compliance first, the one sent last on top; then what they have decided, the latest decision first;
 * then what has not been sent.
 */
export type Standing = { rank: 0 | 1 | 2; at: number };

const NOT_SENT: Standing = { rank: 2, at: 0 };
const latest = (times: (string | null | undefined)[]) => Math.max(0, ...times.map((at) => (at ? Date.parse(at) : 0)));

/** The papers: waiting while any is with Compliance, since the last of those came in. */
export function papersStanding(papers: KycDocumentRow[], waiting: KycDocumentRow[]): Standing {
  if (waiting.length > 0) return { rank: 0, at: latest(waiting.map((one) => one.uploadedAt)) };
  if (papers.length > 0) return { rank: 1, at: latest(papers.map((one) => one.decidedAt)) };
  return NOT_SENT;
}

/** The holder's wealth table: waiting from its send until Compliance approve or reject it. */
export function wealthStanding(table: WealthView["holders"][number] | undefined): Standing {
  if (!table || !sentAtOf(table)) return NOT_SENT;
  const decided = decisionOf(table);
  if (decided.decision === "APPROVED" || decided.decision === "REJECTED") return { rank: 1, at: latest([decided.decidedAt]) };
  return { rank: 0, at: latest([sentAtOf(table)]) };
}

/** The holder's forms: waiting while either is with Compliance, since the last of those was sent. */
export function formsStanding(forms: HolderForm[]): Standing {
  const waiting = forms.filter((one) => one.state === "WAITING");
  if (waiting.length > 0) return { rank: 0, at: latest(waiting.map((one) => one.sentAt)) };
  const decided = forms.filter((one) => one.decidedAt);
  if (decided.length > 0) return { rank: 1, at: latest(decided.map((one) => one.decidedAt)) };
  return NOT_SENT;
}

/** Each part's place on the screen, 0 first; parts that stand alike keep the order given. */
export function placesOf<K extends string>(parts: Record<K, Standing>): Record<K, number> {
  const keys = Object.keys(parts) as K[];
  const sorted = [...keys].sort((one, other) =>
    parts[one].rank - parts[other].rank || parts[other].at - parts[one].at);
  return Object.fromEntries(sorted.map((key, at) => [key, at])) as Record<K, number>;
}
