import {
  chooseClientDownloadPassword as choose,
  getClientDownloadPassword,
  getFirmDownloadPassword,
  getGetClientDownloadPasswordQueryKey,
  getGetFirmDownloadPasswordQueryKey,
  setFirmDownloadPassword as setFirm,
  showFirmDownloadPassword as showFirm,
  type ClientDownloadPassword,
  type ClientDownloadPasswordKind,
  type FirmDownloadPassword,
} from "@atomprive/api-client/backoffice";
import { useQuery } from "@tanstack/react-query";

/**
 * What downloaded documents open with (4 Dec 2026, the client's point: "For each client, the Ops team should be able to
 * choose the password type from a dropdown"): a client's own date of birth or trade licence number, read from their
 * onboarding form, or the firm password, set by the Admin, for what belongs to no single client. Nobody types it.
 */
export type DownloadPasswordKind = ClientDownloadPasswordKind;
export type { ClientDownloadPassword, FirmDownloadPassword };

export const DOWNLOAD_PASSWORD_LABELS: Record<DownloadPasswordKind, string> = {
  DATE_OF_BIRTH: "Date of birth",
  TRADE_LICENCE: "Trade licence number",
};

/** What a client's files open with, said in a line under a download menu. */
export const OPENS_WITH: Record<DownloadPasswordKind, string> = {
  DATE_OF_BIRTH: "Opens with the client's date of birth (DDMMYYYY).",
  TRADE_LICENCE: "Opens with the client's trade licence number.",
};

export const OPENS_WITH_FIRM = "Opens with the firm password.";

export const clientDownloadPasswordKey = (customerId: string) => getGetClientDownloadPasswordQueryKey(customerId);
export const firmDownloadPasswordKey = getGetFirmDownloadPasswordQueryKey();

export function useClientDownloadPassword(customerId: string | undefined) {
  return useQuery({
    queryKey: clientDownloadPasswordKey(customerId ?? ""),
    queryFn: () => getClientDownloadPassword(customerId!),
    enabled: Boolean(customerId),
  });
}

export function chooseClientDownloadPassword(customerId: string, kind: DownloadPasswordKind) {
  return choose(customerId, { kind });
}

export function useFirmDownloadPassword() {
  return useQuery({ queryKey: firmDownloadPasswordKey, queryFn: () => getFirmDownloadPassword() });
}

export function setFirmDownloadPassword(password: string) {
  return setFirm({ password });
}

/** Shown to the Admin only, to pass on; the showing is on the audit trail. */
export function showFirmDownloadPassword() {
  return showFirm();
}
