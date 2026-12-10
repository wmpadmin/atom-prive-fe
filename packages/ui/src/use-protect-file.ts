import { createContext, useContext } from "react";

/** The shortest the firm password for downloads may be (the user, 3 Dec 2026). The server holds the same rule. */
export const FILE_PASSWORD_SHORTEST = 8;

/** A file about to be saved locked: what it is called, and how it is made. */
export interface ProtectedFile {
  /** What it will be saved as, named while it is being made and if it can't be. */
  name: string;
  /**
   * Makes and saves the file, locked by the server with the password it opens with (4 Dec 2026: nobody types it).
   * Rejects with what went wrong, such as a client's date of birth not on file, which is shown.
   */
  save: () => Promise<void>;
  /**
   * Whose file it is, for a download of one client's file: a box opens first with the password to pick (4 Dec 2026, the
   * user: "wherever I download any document it should give me dropdown"). Left out for a firm-wide file, which is locked
   * with the firm password and needs no box.
   */
  of?: DownloadOf;
}

/** Whose one file is, by whichever the screen holds. */
export type DownloadOf = { customerId: string } | { caseId: string } | { prospectId: string } | { formId: string }
  | { reportId: string };

/**
 * The passwords a download can be locked with. RANDOM is made in the box for that one download, for a prospect's files
 * only (10 Dec 2026), and kept nowhere.
 */
export type DownloadLock = "DATE_OF_BIRTH" | "TRADE_LICENCE" | "FIRM" | "RANDOM";

/** What the download box offers: the choice it opens on, which details are on file, and whether a random one may be made. */
export interface DownloadChoices {
  preselected: DownloadLock;
  dateOfBirthOnFile: boolean;
  tradeLicenceOnFile: boolean;
  firmSet: boolean;
  randomAllowed: boolean;
}

/** Saves a locked file, as the {@link FilePasswordProvider} around the app holds it. */
export const ProtectContext = createContext<((file: ProtectedFile) => void) | null>(null);

/**
 * Saves a locked file: its `save` runs at once, a note says it is being made, and if the server refuses it (a detail
 * the password is read from isn't on file, say) a box says why.
 */
export function useProtectFile(): (file: ProtectedFile) => void {
  const protect = useContext(ProtectContext);
  if (!protect) throw new Error("useProtectFile is used outside FilePasswordProvider");
  return protect;
}
