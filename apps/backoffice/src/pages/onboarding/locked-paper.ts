import { useProtectFile } from "@atomprive/ui";
import { useState } from "react";
import type { PaperOf } from "../../lib/download";

/** A paper waiting to be laid out and saved, locked with the password of whose it is. */
export type PendingPaper = { fileName: string; of: PaperOf; settle: (problem?: unknown) => void };

/**
 * Prints a paper locked with a password (3 Dec 2026) that nobody types (4 Dec 2026): `print` names the file and whose
 * it is, and `pending` holds them for an `OnboardingPdf` to lay the paper out with and settle. A note says it is being
 * made, and a box says why if the server refuses it (a date of birth not on file, say).
 */
export function useLockedPaper() {
  const protect = useProtectFile();
  const [pending, setPending] = useState<PendingPaper | null>(null);
  const print = (fileName: string, of: PaperOf) => protect({
    name: fileName,
    of,
    save: () => new Promise<void>((resolve, reject) => {
      setPending({
        fileName, of,
        settle: (problem) => {
          setPending(null);
          if (problem) reject(problem);
          else resolve();
        },
      });
    }),
  });
  return { print, pending };
}
