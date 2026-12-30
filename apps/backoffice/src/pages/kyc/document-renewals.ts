import { ApiError, http } from "@atomprive/api-client";
import { useQuery } from "@tanstack/react-query";

/** What a client's model is written for, or that they are on none (30 Dec 2026). */
export type ModelGroup = "CONSERVATIVE" | "BALANCED" | "AGGRESSIVE" | "NO_MODEL";

/** How often a client's documents are asked for again. */
export type RenewalOften = "ONCE_IN_2_YEARS" | "ONCE_A_YEAR" | "TWICE_A_YEAR" | "THREE_TIMES_A_YEAR" | "EVERY_QUARTER";

export type RenewalSettings = { models: { model: ModelGroup; howOften: RenewalOften; clients: number }[] };

/** One client whose documents are due again within 30 days or overdue: read with a hand-written call until the API client is next generated. */
export type ClientRenewal = {
  customerId: string;
  clientName: string;
  clientCode: string;
  clientType: "INDIVIDUAL" | "ENTITY";
  model: ModelGroup;
  howOften: RenewalOften;
  lastApproved: string;
  dueOn: string;
  due: "DUE_SOON" | "OVERDUE";
  rms: string[];
  operations: string[];
  reminded: string[];
};

export const RENEWAL_OFTEN: Record<RenewalOften, string> = {
  ONCE_IN_2_YEARS: "Once in 2 years",
  ONCE_A_YEAR: "Once a year",
  TWICE_A_YEAR: "Twice a year",
  THREE_TIMES_A_YEAR: "Three times a year",
  EVERY_QUARTER: "Every quarter",
};

/** A model's name, and how high it is with its colour. */
export const MODEL_GROUP: Record<ModelGroup, { name: string; level?: string; tone?: string }> = {
  CONSERVATIVE: { name: "Conservative", level: "Low", tone: "bg-emerald-50 text-emerald-700" },
  BALANCED: { name: "Balanced", level: "Medium", tone: "bg-amber-50 text-amber-800" },
  AGGRESSIVE: { name: "Aggressive", level: "High", tone: "bg-red-50 text-red-700" },
  NO_MODEL: { name: "No model yet" },
};

export const documentRenewalKey = ["/api/backoffice/config/document-renewal"] as const;

/** How often for each model, the Admin's under Config data. */
export function useDocumentRenewal() {
  return useQuery<RenewalSettings, ApiError>({
    queryKey: documentRenewalKey,
    queryFn: () => http<RenewalSettings>("/api/backoffice/config/document-renewal"),
  });
}

export function changeDocumentRenewal(model: ModelGroup, howOften: RenewalOften) {
  return http<RenewalSettings>("/api/backoffice/config/document-renewal", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, howOften }),
  });
}

/** Every client whose documents are due again, soonest first: the KYC review queue's Due again tab. */
export function useClientsDueAgain() {
  return useQuery<ClientRenewal[], ApiError>({
    queryKey: ["/api/backoffice/kyc/due-again/clients"],
    queryFn: () => http<ClientRenewal[]>("/api/backoffice/kyc/due-again/clients"),
  });
}

/** The ones the reader looks after, or everyone's for Compliance and the Head of Operations: the alert on their dashboard. */
export function useMyClientsDueAgain() {
  return useQuery<ClientRenewal[], ApiError>({
    queryKey: ["/api/backoffice/dashboard/documents-due"],
    queryFn: () => http<ClientRenewal[]>("/api/backoffice/dashboard/documents-due"),
  });
}
