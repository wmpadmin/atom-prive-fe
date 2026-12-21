import { ApiError, http } from "@atomprive/api-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useStaffUser } from "../../auth/session";
import { formatDate, formatDayTime } from "../../lib/labels";

/**
 * The prospects Compliance are waiting on the desk for (14 Dec 2026, the user: "the row on the dot should only come any
 * doc asked my comp"): a paper they rejected or asked for with no file on it since, or a wealth table or form they
 * rejected and not sent again. The warning sign beside the name on Prospective Clients (the user: "agar koi reject ya koi
 * remark hai toh rm and op k pc client me ek esa dal do", mockup approved) and the red dot on the menu; the same for
 * everyone who sees the prospect, gone once the paper is uploaded. Read with a hand-written call until the API client is
 * next generated.
 *
 * Widened for an RM and Operations on 19 Dec 2026 (the user: "add an indicator on PC tab for rm/op whenever anything new
 * or somthing that need their action comes", "add green ind where its go head from comp"; mockup approved): the warning
 * sign for everything that needs their action, a green tick for a go-ahead from Compliance and a red dot for other news,
 * those two until the person opens the prospect.
 */
export type ProspectNews = {
  prospects: string[];
  /** What waits on the desk, latest first (14 Dec 2026, for the box beside the warning sign). */
  waiting?: Waiting[];
  /** What happened on each prospect since the reader last opened it, latest first (19 Dec 2026). */
  news?: News[];
};

/** One thing waiting on the desk: whose, which paper, form or table, what was said, and by when. */
export type Waiting = {
  prospectId: string;
  kind: "REJECTED" | "RE_UPLOAD" | "ASKED" | "ASKED_BY_DATE" | "WEALTH_REJECTED" | "FORM_REJECTED" | "PROFILE_REJECTED"
    | "SIGN_OFF_REJECTED" | "WORLD_CHECK_REJECTED" | "AGREEMENT_TO_SEND" | "AGREEMENT_REJECTED";
  holder: string;
  paper: string;
  note?: string | null;
  dueOn?: string | null;
};

/** One thing that happened on a prospect since the reader last opened it: a go-ahead from Compliance, or other news. */
export type News = {
  prospectId: string;
  kind: "WORLD_CHECK_APPROVED" | "DOCUMENTS_APPROVED" | "WEALTH_APPROVED" | "FORMS_APPROVED" | "ALL_APPROVED" | "SIGNED_OFF"
    | "ASSIGNED" | "WITH_YOU_BY_DEFAULT" | "FOLLOW_UP_DUE";
  goAhead: boolean;
  count: number;
  at: string;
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
 * The dot beside Prospective Clients in the menu (14 Dec 2026): how many prospects have any mark, and green while all of
 * it is go-aheads from Compliance, red once anything else is there (19 Dec 2026). Nought off those desks.
 */
export function menuMark(news: ProspectNews | undefined): { count: number; tone: "red" | "green" } {
  const marked = new Set([...(news?.prospects ?? []), ...(news?.news ?? []).map((one) => one.prospectId)]);
  const onlyGoAheads = !news?.prospects.length && (news?.news ?? []).every((one) => one.goAhead);
  return { count: marked.size, tone: marked.size > 0 && onlyGoAheads ? "green" : "red" };
}

export function useProspectMenuMark() {
  return menuMark(useProspectNews().data);
}

/**
 * The reader has this prospect's page open (19 Dec 2026): what is new on it is no longer new to them, nor is anything
 * that comes while they are on it. An RM's and Operations' only, who have those marks.
 */
export function useMarkProspectOpened(id: string, shown: boolean) {
  const role = useStaffUser().activeRole;
  const desk = role === "ADVISOR" || role === "OPERATIONS";
  const queryClient = useQueryClient();
  const data = useProspectNews().data;
  const fresh = [
    ...(data?.news ?? []).filter((one) => one.prospectId === id).map((one) => `${one.kind} ${one.at}`),
    ...(data?.waiting ?? []).filter((one) => one.prospectId === id && one.kind === "WORLD_CHECK_REJECTED").map((one) => one.kind),
  ].join();
  const told = useRef<string | null>(null);
  useEffect(() => {
    if (!desk || !shown || (told.current === id && fresh === "")) return;
    told.current = id;
    void http(`${NEWS}/${id}/opened`, { method: "POST" })
      .then(() => queryClient.invalidateQueries({ queryKey: PROSPECT_NEWS_KEY }))
      .catch(() => {
        // Only the marks on the list hang on it; the page itself is unaffected.
      });
  }, [desk, shown, id, fresh, queryClient]);
}

const NEWS_WORDS: Record<News["kind"], (count: number) => string> = {
  WORLD_CHECK_APPROVED: () => "World-Check approved by Compliance",
  DOCUMENTS_APPROVED: (count) => `${count} ${count === 1 ? "document" : "documents"} approved by Compliance`,
  WEALTH_APPROVED: (count) => `${count === 1 ? "Wealth table" : `${count} wealth tables`} approved by Compliance`,
  FORMS_APPROVED: (count) => `${count} ${count === 1 ? "form" : "forms"} approved by Compliance`,
  ALL_APPROVED: () => "Everything approved by Compliance",
  SIGNED_OFF: () => "Signed off by the Admin",
  ASSIGNED: () => "Assigned to you",
  WITH_YOU_BY_DEFAULT: () => "With you until somebody in Operations is assigned",
  FOLLOW_UP_DUE: () => "Follow-up due",
};

/** What one piece of news reads as: what happened, then when. */
export function newsLine(one: News): { lead: string; rest: string } {
  return { lead: NEWS_WORDS[one.kind](one.count), rest: `· ${one.dueOn ? formatDate(one.dueOn) : formatDayTime(one.at)}` };
}

/** What one thing reads as: whose paper, then what was said and by when. */
export function waitingLine(one: Waiting): { lead: string; rest: string } {
  const note = one.note ? `: ${one.note}` : "";
  const due = one.dueOn ? `, upload by ${formatDate(one.dueOn)}` : "";
  const rest = one.kind === "RE_UPLOAD" ? `a better copy asked for${note}`
    : one.kind === "ASKED" || one.kind === "ASKED_BY_DATE" ? `asked by Compliance${due}${note}`
      : one.kind === "AGREEMENT_TO_SEND" ? "to fill in and send to the Admin"
        : one.kind === "AGREEMENT_REJECTED" || one.kind === "SIGN_OFF_REJECTED" ? `rejected by the Admin${note}`
          : one.kind === "PROFILE_REJECTED" ? `rejected by Compliance${note}`
            : `rejected${note}`;
  return { lead: `${one.paper}, ${one.holder}`, rest };
}
