import { Check, Copy } from "lucide-react";
import { useCallback, useState, type ReactNode } from "react";
import { Button } from "./button";
import { Dialog } from "./dialog";
import { Field, TextInput } from "./form";
import { SelectInput } from "./select-input";
import { ProtectContext, type DownloadChoices, type DownloadLock, type DownloadOf, type ProtectedFile } from "./use-protect-file";

const LOCKS: { id: DownloadLock; label: string }[] = [
  { id: "DATE_OF_BIRTH", label: "Date of birth" },
  { id: "TRADE_LICENCE", label: "Trade licence number" },
  { id: "FIRM", label: "Firm password" },
  { id: "RANDOM", label: "Random password" },
];

/** What a random password is made of: letters and digits without those read as another (0 O o, 1 I l). The server holds the same. */
const RANDOM_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/** How long a random password is (10 Dec 2026, the user's choice). */
const RANDOM_LENGTH = 10;

/** A new random password, from the browser's own random source; every letter equally likely. */
function randomPassword(): string {
  const fair = Math.floor(256 / RANDOM_LETTERS.length) * RANDOM_LETTERS.length;
  const letters: string[] = [];
  const draw = new Uint8Array(RANDOM_LENGTH * 2);
  while (letters.length < RANDOM_LENGTH) {
    crypto.getRandomValues(draw);
    for (const one of draw) {
      if (one < fair && letters.length < RANDOM_LENGTH) letters.push(RANDOM_LETTERS[one % RANDOM_LETTERS.length]);
    }
  }
  return letters.join("");
}

/** A choice in the box: a random password is made the moment it is picked. */
interface Picked {
  picked: DownloadLock;
  random: string | null;
}

function picking(lock: DownloadLock): Picked {
  return { picked: lock, random: lock === "RANDOM" ? randomPassword() : null };
}

/**
 * Every report downloaded from the back office opens only with a password (3 Dec 2026), which nobody types (4 Dec
 * 2026). A download of one client's file first opens a box with the password to pick, on the client's saved choice
 * (4 Dec 2026); a firm-wide file goes straight to the firm password. A prospect's file has no box (12 Dec 2026, the
 * user: "it should download directly with DOB if DOB not there then a random password"): it is locked with their date
 * of birth, or else with a random password made for it, shown once with Copy. One place for the whole app: it makes
 * the file, says so while it does, and says why when the server refuses it.
 *
 * @param choices reads what the box offers for whose file it is
 * @param withPassword runs a download with the picked password sent along
 */
export function FilePasswordProvider({ children, choices, withPassword }: {
  children: ReactNode;
  choices?: (of: DownloadOf) => Promise<DownloadChoices>;
  withPassword?: (picked: DownloadLock, run: () => Promise<void>, random?: string) => Promise<void>;
}) {
  const [making, setMaking] = useState<string[]>([]);
  const [refused, setRefused] = useState<{ name: string; why: string } | null>(null);
  const [asking, setAsking] = useState<({ file: ProtectedFile; offered: DownloadChoices } & Picked) | null>(null);
  const [copied, setCopied] = useState(false);
  // The random password a prospect's file was just locked with, shown once.
  const [shown, setShown] = useState<{ name: string; password: string } | null>(null);

  /** Makes and saves the file; whether it was saved. */
  const run = useCallback((file: ProtectedFile, picked?: DownloadLock, random?: string): Promise<boolean> => {
    setMaking((names) => [...names, file.name]);
    const saving = picked && withPassword ? withPassword(picked, file.save, random) : file.save();
    return saving
      .then(() => true)
      .catch((caught: unknown) => {
        setRefused({ name: file.name, why: reason(caught) });
        return false;
      })
      .finally(() => setMaking((names) => {
        const at = names.indexOf(file.name);
        return at === -1 ? names : [...names.slice(0, at), ...names.slice(at + 1)];
      }));
  }, [withPassword]);

  const protect = useCallback((file: ProtectedFile) => {
    if (!file.of || !choices) {
      void run(file);
      return;
    }
    choices(file.of)
      .then((offered) => {
        // A prospect's file: their date of birth, else a random password, with no box (12 Dec 2026).
        if (offered.randomAllowed) {
          if (offered.dateOfBirthOnFile) {
            void run(file, "DATE_OF_BIRTH");
            return;
          }
          const random = randomPassword();
          void run(file, "RANDOM", random).then((saved) => {
            if (!saved) return;
            setCopied(false);
            setShown({ name: file.name, password: random });
          });
          return;
        }
        setCopied(false);
        setAsking({ file, offered, ...picking(usable(offered, offered.preselected) ? offered.preselected : firstUsable(offered)) });
      })
      .catch((caught: unknown) => setRefused({ name: file.name, why: reason(caught) }));
  }, [choices, run]);

  return (
    <ProtectContext.Provider value={protect}>
      {children}
      {making.length > 0 && (
        <p role="status" className="fixed right-5 bottom-5 z-50 max-w-sm truncate rounded-full border border-line bg-white px-4 py-2 text-sm text-ink shadow-lg">
          Preparing {making[0]}…
        </p>
      )}
      <Dialog open={asking !== null} title="Download" description={asking?.file.name} onClose={() => setAsking(null)}>
        {asking && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const { file, picked, random } = asking;
              setAsking(null);
              void run(file, picked, random ?? undefined);
            }}
          >
            <Field id="download-password-pick" label="Password">
              <SelectInput id="download-password-pick" value={asking.picked}
                onChange={(event) => {
                  setCopied(false);
                  setAsking({ ...asking, ...picking(event.target.value as DownloadLock) });
                }}>
                {LOCKS.filter((one) => one.id !== "RANDOM" || asking.offered.randomAllowed).map((one) => (
                  <option key={one.id} value={one.id} disabled={!usable(asking.offered, one.id)}>
                    {usable(asking.offered, one.id) ? one.label : `${one.label} · not on file`}
                  </option>
                ))}
              </SelectInput>
            </Field>
            {asking.random && (
              <div className="mt-3 flex gap-2">
                <TextInput readOnly value={asking.random} aria-label="Random password" className="font-mono tracking-wide"
                  onFocus={(event) => event.currentTarget.select()} />
                <Button type="button" variant="secondary"
                  onClick={() => void navigator.clipboard?.writeText(asking.random ?? "").then(() => setCopied(true))}>
                  {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setAsking(null)}>Cancel</Button>
              <Button type="submit" disabled={!usable(asking.offered, asking.picked)}>Download</Button>
            </div>
          </form>
        )}
      </Dialog>
      <Dialog open={shown !== null} title="Download" description={shown?.name} onClose={() => setShown(null)}>
        {shown && (
          <div>
            <Field id="download-random-password" label="Password">
              <div className="flex gap-2">
                <TextInput id="download-random-password" readOnly value={shown.password} className="font-mono tracking-wide"
                  onFocus={(event) => event.currentTarget.select()} />
                <Button type="button" variant="secondary"
                  onClick={() => void navigator.clipboard?.writeText(shown.password).then(() => setCopied(true))}>
                  {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
            </Field>
            <div className="mt-5 flex justify-end">
              <Button onClick={() => setShown(null)}>OK</Button>
            </div>
          </div>
        )}
      </Dialog>
      <Dialog open={refused !== null} title="The file can't be downloaded yet" description={refused?.name} onClose={() => setRefused(null)}>
        {refused && (
          <div>
            <p role="alert" className="text-sm text-ink">{refused.why}</p>
            <div className="mt-5 flex justify-end">
              <Button onClick={() => setRefused(null)}>OK</Button>
            </div>
          </div>
        )}
      </Dialog>
    </ProtectContext.Provider>
  );
}

/** Whether the detail a choice is read from is on file (the firm password: set by the Admin; a random one: a prospect's file). */
function usable(offered: DownloadChoices, lock: DownloadLock): boolean {
  if (lock === "DATE_OF_BIRTH") return offered.dateOfBirthOnFile;
  if (lock === "TRADE_LICENCE") return offered.tradeLicenceOnFile;
  if (lock === "RANDOM") return offered.randomAllowed;
  return offered.firmSet;
}

function firstUsable(offered: DownloadChoices): DownloadLock {
  return LOCKS.find((one) => usable(offered, one.id))?.id ?? offered.preselected;
}

/** What went wrong, in the server's words or the screen's own ("There is nothing in this list to report"), never a browser's. */
function reason(caught: unknown): string {
  const problem = (caught as { problem?: { detail?: string } } | null)?.problem;
  if (problem?.detail) return problem.detail;
  if (caught instanceof Error && caught.name === "Error" && caught.message) return caught.message;
  return "The file could not be made. Try again.";
}
