import { ApiError, http } from "@atomprive/api-client";
import { useQuery } from "@tanstack/react-query";

/**
 * The prospect's Forms tab (11 Dec 2026): each holder's Risk Profiling Questionnaire and Self-Certification Form, sent by
 * RM/Operations and approved or rejected by Compliance one by one, as the server keeps them.
 */
export type FormKind = "RISK_PROFILE" | "SELF_CERT";

export type FormState = "NOT_SENT" | "CHANGED" | "WAITING" | "APPROVED" | "REJECTED";

export interface FormFile {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string | null;
  uploadedAt: string;
}

export interface HolderForm {
  form: FormKind;
  title: string;
  asked: boolean;
  started: boolean;
  complete: boolean;
  missing: number;
  firstMissing: string | null;
  state: FormState;
  sentAt: string | null;
  sentBy: string | null;
  decidedAt: string | null;
  decidedBy: string | null;
  reason: string | null;
  profile: "CONSERVATIVE" | "BALANCED" | "AGGRESSIVE" | null;
  files: FormFile[];
}

export interface HolderForms {
  customerId: string;
  name: string;
  primary: boolean;
  index: number;
  forms: HolderForm[];
}

export interface ModelPick {
  profile: "CONSERVATIVE" | "BALANCED" | "AGGRESSIVE" | null;
  fromHolder: string | null;
  models: { id: string; name: string }[];
  pickedAt: string | null;
}

export interface FormsView {
  stage: string | null;
  entity: boolean;
  holders: HolderForms[];
  model: ModelPick | null;
}

const base = (prospectId: string) => `/api/backoffice/prospects/${prospectId}/forms`;

export const prospectFormsKey = (prospectId: string) => ["prospect-forms", prospectId] as const;

export function useProspectForms(prospectId: string, enabled = true) {
  return useQuery<FormsView, ApiError>({
    queryKey: prospectFormsKey(prospectId),
    queryFn: () => http<FormsView>(base(prospectId)),
    enabled: Boolean(prospectId) && enabled,
    retry: false,
  });
}

export const sendProspectForms = (prospectId: string) =>
  http<FormsView>(`${base(prospectId)}/send`, { method: "POST", body: JSON.stringify({}), headers: { "Content-Type": "application/json" } });

export const decideProspectForm = (prospectId: string, customerId: string, form: FormKind, verified: boolean, reason: string) =>
  http<FormsView>(`${base(prospectId)}/${customerId}/${form}/decision`, {
    method: "POST",
    body: JSON.stringify({ verified, reason }),
    headers: { "Content-Type": "application/json" },
  });

export function attachProspectFormFile(prospectId: string, customerId: string, form: FormKind, file: File) {
  const body = new FormData();
  body.append("file", file);
  return http<FormsView>(`${base(prospectId)}/${customerId}/${form}/files`, { method: "POST", body });
}

export const removeProspectFormFile = (prospectId: string, fileId: string) =>
  http<FormsView>(`${base(prospectId)}/files/${fileId}`, { method: "DELETE" });

export const prospectFormFileUrl = (prospectId: string, fileId: string) => `${base(prospectId)}/files/${fileId}`;

export const profileWord = { CONSERVATIVE: "Conservative", BALANCED: "Balanced", AGGRESSIVE: "Aggressive" } as const;

/** Where a form stands, as the tab's Status column says it. */
export function stateLabel(form: HolderForm): string {
  switch (form.state) {
    case "APPROVED": return "Approved";
    case "REJECTED": return "Rejected";
    case "WAITING": return "With Compliance";
    case "CHANGED": return "Changed · send again";
    default: return "Not sent";
  }
}
