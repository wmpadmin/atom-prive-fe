import { ApiError, http } from "@atomprive/api-client";
import { useQuery } from "@tanstack/react-query";
import { useStaffUser } from "../../auth/session";
import { formatDate } from "../../lib/labels";

/**
 * The prospects Compliance are waiting on the desk for (14 Dec 2026, the user: "the row on the dot should only come any
 * doc asked my comp"): a paper they rejected or asked for with no file on it since, or a wealth table or form they
 * rejected and not sent again. The warning sign beside the name on Prospective Clients (the user: "agar koi reject ya koi
 * remark hai toh rm and op k pc client me ek esa dal do", mockup approved) and the red dot on the menu; the same for
 * everyone who sees the prospect, gone once the paper is uploaded. Read with a hand-written call until the API client is
 * next generated.
 */
export type ProspectNews = {
  prospects: string[];
  /** What Compliance are waiting on, latest first (14 Dec 2026, for the box beside the warning sign). */
  waiting?: Waiting[];
};

/** One thing Compliance are waiting on: whose, which paper, form or table, what they said, and by when. */
export type Waiting = {
  prospectId: string;
  kind: "REJECTED" | "RE_UPLOAD" | "ASKED" | "ASKED_BY_DATE" | "WEALTH_REJECTED" | "FORM_REJECTED";
  holder: string;
  paper: string;
  note?: string | null;
  dueOn?: string | null;
};

const NEWS = "/api/backoffice/prospect-news";

export const PROSPECT_NEWS_KEY = [NEWS] as const;

/** RM, Operations and the Admin; Compliance have their own marks on the KYC review queue. */
function useOnAProspectDesk() {
  const role = useStaffUser().activeRole;
  return role === "ADVISOR" || role === "OPERATIONS" || role === "ADMIN";
}

export function useProspectNews() {
  const desk = useOnAProspectDesk();
  return useQuery<ProspectNews, ApiError>({
    queryKey: PROSPECT_NEWS_KEY,
    queryFn: () => http<ProspectNews>(NEWS),
    enabled: desk,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });
}

/**
 * How many prospects Compliance are waiting on the desk for: the red dot beside Prospective Clients in the menu (14 Dec
 * 2026). Nought off those desks.
 */
export function useProspectNewsCount() {
  return useProspectNews().data?.prospects.length ?? 0;
}

/** What one thing reads as: whose paper, then what Compliance said and by when. */
export function waitingLine(one: Waiting): { lead: string; rest: string } {
  const note = one.note ? `: ${one.note}` : "";
  const due = one.dueOn ? `, upload by ${formatDate(one.dueOn)}` : "";
  const rest = one.kind === "RE_UPLOAD" ? `a better copy asked for${note}`
    : one.kind === "ASKED" || one.kind === "ASKED_BY_DATE" ? `asked by Compliance${due}${note}`
      : `rejected${note}`;
  return { lead: `${one.paper}, ${one.holder}`, rest };
}
