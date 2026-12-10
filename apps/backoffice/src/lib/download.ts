import { httpFile } from "@atomprive/api-client";
import { getLockPaperUrl } from "@atomprive/api-client/backoffice";
import { formatDate } from "./labels";

/**
 * Saves a file the API holds under the name the API gave it. Used for exports that are not text — a report on
 * the firm's letterhead — and for the ones that are, since the API already says which it is sending and the
 * filename already carries the right extension.
 */
export async function saveApiFile(url: string, filename: string): Promise<void> {
  const blob = await httpFile(url);
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoking straight away can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(href), 1_000);
}

/**
 * Opens a file the API holds — a client's passport, an attached document — in a new tab. The API is behind
 * the session's token, which a plain link in a new tab does not carry, so the file is fetched here and the
 * tab is pointed at what came back. The tab is opened first, while the click is still the user's, or the
 * browser takes it for a pop-up.
 */
export async function openApiFile(url: string, fileName?: string): Promise<void> {
  // Opened while the click is still the user's, or the browser takes it for a pop-up. No "noopener" here:
  // with it the browser hands back nothing, and there is no tab left to point at the file.
  const tab = window.open("", "_blank");
  try {
    const blob = await httpFile(url);
    const href = URL.createObjectURL(blob);
    if (tab) {
      tab.location.href = href;
    } else {
      // Pop-ups are blocked, so the file is saved instead of shown.
      const link = document.createElement("a");
      link.href = href;
      link.download = fileName ?? "document";
      document.body.append(link);
      link.click();
      link.remove();
    }
    // Long enough for the tab to have taken it; the browser frees it with the tab.
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  } catch (caught) {
    tab?.close();
    throw caught;
  }
}

/** Saves a file the browser holds into the downloads, under the given name. */
export function saveBlob(blob: Blob, filename: string) {
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // Revoking straight away can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(href), 1_000);
}

/**
 * A report the API holds or makes, saved under the given name, locked by the API with the password it opens with
 * (3 Dec 2026: every report downloaded opens only with a password; 4 Dec 2026: nobody types it, a client's open with
 * their date of birth or trade licence number, the rest with the firm password).
 */
export async function saveLockedFile(url: string, filename: string): Promise<void> {
  saveBlob(await httpFile(url), filename);
}

/** The same for a report the API makes from what the screen sends: an Excel or a PDF of a screen or a list. */
export async function saveLockedPost(url: string, body: unknown, filename: string): Promise<void> {
  const blob = await httpFile(url, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });
  saveBlob(blob, filename);
}

/** Whose a paper made in the browser is: an onboarding's (Client 1's password) or a prospect's. */
export type PaperOf = { caseId: string } | { prospectId: string };

/**
 * A paper laid out here in the browser — the onboarding form, the self-certification, the agreement in Word — locked
 * by the API with the password of whose it is and saved under the given name. Only the file is sent; nothing is kept.
 */
export async function saveLockedPaper(paper: Blob, filename: string, of: PaperOf): Promise<void> {
  // Said by the name: a Word file made here comes out of its zip with no type of its own.
  const type = filename.toLowerCase().endsWith(".docx")
    ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "application/pdf";
  const blob = await httpFile(getLockPaperUrl(of), { method: "POST", body: paper, headers: { "Content-Type": type } });
  saveBlob(blob, filename);
}

/**
 * An uploaded paper or a template, saved locked (4 Dec 2026): the same address the app shows it from, asked for as a
 * download. Shown in the app it stays as it is; saved, it carries the password. A photograph comes as a PDF, since a
 * photograph can't carry a password, so it is saved under its name ending .pdf.
 */
export async function saveLockedUpload(url: string, fileName: string): Promise<void> {
  await saveLockedFile(`${url}${url.includes("?") ? "&" : "?"}download=true`, lockedPaperName(fileName));
}

/** The name a paper is saved under once locked: a photograph's ends .pdf. */
export function lockedPaperName(fileName: string): string {
  return /\.(jpe?g|png)$/i.test(fileName) ? fileName.replace(/\.(jpe?g|png)$/i, ".pdf") : fileName;
}

/** What a zip of every paper on a Documents tab is saved as (9 Dec 2026): whose papers they are, and the day. */
export function documentsZipName(whose: string): string {
  return `${whose} · Documents ${formatDate(new Date().toISOString())}.zip`.replace(/[\\/:*?"<>|]/g, " ");
}
