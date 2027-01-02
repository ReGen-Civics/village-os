/**
 * A PROPOSAL'S LINKS AND FILES (Rye, 10 Nov 2026; the contract is
 * shared/proposalAttachments.ts).
 *
 *   AttachmentFields   on the open form: up to five labelled https links and
 *                      up to six files, with the data promise under them
 *   AttachedView       on the proposal's page, for the people who decide it
 *
 * The form checks what it can before sending (count, size, https), so most
 * mistakes are answered at once; the server checks everything again, and
 * reads each file's type from its own bytes.
 *
 * A link is drawn as text the decider chooses to open, in a new tab, with no
 * referrer and no opener: the page never fetches or previews it.
 */
import { useLingui } from "@lingui/react/macro";
import { LimitSigns } from "@/components/form/LimitSigns";
import { Paperclip, Plus, X } from "lucide-react";
import {
  PROPOSAL_FILES_MAX,
  PROPOSAL_FILE_MAX_BYTES,
  PROPOSAL_LINKS_MAX,
  PROPOSAL_LINK_LABEL_MAX,
  PROPOSAL_LINK_URL_MAX,
  fileSizeWords,
  kindNamed,
  safeHttpsUrl,
  type ProposalLink,
} from "@shared/proposalAttachments";
import { PROPOSAL_FILE_ACCEPT } from "@shared/proposalFileKinds";
import MicInput from "@/components/form/MicInput";

const FIELD = "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const SMALL_BUTTON =
  "inline-flex min-h-11 items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-sm font-semibold text-foreground hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The address bar's own prefix, the same in every language. */
const HTTPS = "https://";

export const EMPTY_LINK: ProposalLink = { label: "", url: "" };

/** The links worth sending: blank rows dropped (shared/proposalAttachments.ts). */
export { linksToSend } from "@shared/proposalAttachments";

export function AttachmentFields({
  links,
  onLinks,
  files,
  onFiles,
  invalid,
  together,
}: {
  links: ProposalLink[];
  onLinks: (next: ProposalLink[]) => void;
  files: File[];
  onFiles: (next: File[]) => void;
  /** The server's refusal, when it is about these fields: the form says it at the top; here the field is marked. */
  invalid?: { field: "links" | "files"; message: string } | null;
  /** The recordings and clips that go with the files (only with the tick), and the room one post has for them all (components/openProposal/uploadSize.ts). */
  together?: { voiceBytes: number; room: number };
}) {
  const { t } = useLingui();
  const rows = links.length ? links : [EMPTY_LINK];
  const setRow = (i: number, next: ProposalLink) => onLinks(rows.map((r, k) => (k === i ? next : r)));
  const tooBig = files.find((f) => f.size > PROPOSAL_FILE_MAX_BYTES);
  // Said when it is picked, so nobody learns it at the end from the server.
  const wrongKind = files.find((f) => !kindNamed(f.name))?.name;
  // Every file picked is kept and listed (the ops request of 19 Nov 2026: nothing dropped unseen); past the count,
  // the list says how many to remove and the send waits.
  const add = (picked: FileList | null) => {
    if (!picked) return;
    onFiles([...files, ...Array.from(picked)]);
  };
  const extra = Math.max(0, files.length - PROPOSAL_FILES_MAX);
  const total = files.reduce((n, f) => n + f.size, 0) + (together?.voiceBytes ?? 0);
  const overTogether = together ? total - together.room : 0;
  const mb = PROPOSAL_FILE_MAX_BYTES / 1024 / 1024;
  return (
    <div className="grid gap-5" data-attachments="">
      <fieldset className="grid gap-3" aria-invalid={invalid?.field === "links" || undefined}>
        <legend className="mb-1 text-sm font-semibold text-card-foreground">{t({ message: "Links to your work (optional)", context: "open proposal attachments" })}</legend>
        <p className="text-sm text-muted-foreground">
          {t`Up to ${PROPOSAL_LINKS_MAX} links, each starting with https://. We never open them for you.`}
        </p>
        {rows.map((r, i) => {
          const bad = r.url.trim() !== "" && !safeHttpsUrl(r.url.trim());
          return (
            <div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]" data-link-row={i}>
              <MicInput
                aria-label={t({ message: `Link ${i + 1}: what it is`, context: "open proposal attachments" })}
                placeholder={t({ message: "What it is", context: "open proposal link label placeholder" })}
                value={r.label}
                onChange={(e) => setRow(i, { ...r, label: e.target.value })}
                className={FIELD}
                aria-invalid={r.label.length > PROPOSAL_LINK_LABEL_MAX || undefined}
              />
              <input
                type="url"
                inputMode="url"
                aria-label={t({ message: `Link ${i + 1}: web address`, context: "open proposal attachments" })}
                placeholder={HTTPS}
                value={r.url}
                onChange={(e) => setRow(i, { ...r, url: e.target.value })}
                className={FIELD}
                aria-invalid={bad || r.url.length > PROPOSAL_LINK_URL_MAX || undefined}
              />
              {rows.length > 1 && (
                <button type="button" className={SMALL_BUTTON} onClick={() => onLinks(rows.filter((_, k) => k !== i))}>
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">{t({ message: `Remove link ${i + 1}`, context: "open proposal attachments" })}</span>
                </button>
              )}
              <div className="sm:col-span-3 grid gap-1 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <LimitSigns value={r.label} max={PROPOSAL_LINK_LABEL_MAX} voice={false} />
                <LimitSigns value={r.url} max={PROPOSAL_LINK_URL_MAX} voice={false} />
              </div>
              {bad && (
                <p className="text-sm text-destructive sm:col-span-3" role="alert">
                  {t`Each link has to be a full web address starting with https://.`}
                </p>
              )}
            </div>
          );
        })}
        {rows.length < PROPOSAL_LINKS_MAX && (
          <div>
            <button type="button" className={SMALL_BUTTON} onClick={() => onLinks([...rows, EMPTY_LINK])}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t({ message: "Add a link", context: "open proposal attachments" })}
            </button>
          </div>
        )}
      </fieldset>

      <fieldset className="grid gap-3" aria-invalid={invalid?.field === "files" || !!tooBig || !!wrongKind || extra > 0 || overTogether > 0 || undefined}>
        <legend className="mb-1 text-sm font-semibold text-card-foreground">{t({ message: "Files (optional)", context: "open proposal attachments" })}</legend>
        <p className="text-sm text-muted-foreground">{t({ message: `Up to ${PROPOSAL_FILES_MAX} files, ${mb} MB each: PDF, Word, Excel, PowerPoint, text, pictures, sound, video or a zip.`, context: "open proposal attachments" })}</p>
        {files.length > 0 && (
          <ul className="grid gap-2">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" data-file-row={i}>
                <span className="flex min-w-0 items-center gap-2">
                  <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{f.name}</span>
                  <span className="shrink-0 text-muted-foreground">{fileSizeWords(f.size)}</span>
                  {/* Which file is over (applicant QA, 20 Nov 2026): the line under the list named no file, and a too-big
                      file kept its row and its place among the six. */}
                  {f.size > PROPOSAL_FILE_MAX_BYTES && (
                    <span className="shrink-0 font-semibold text-destructive" data-file-too-big={i}>
                      {t({ message: "Too big", context: "open proposal attachments: a file over the size limit" })}
                    </span>
                  )}
                  {!kindNamed(f.name) && (
                    <span className="shrink-0 font-semibold text-destructive" data-file-wrong-kind={i}>
                      {t({ message: "Can't take this kind", context: "open proposal attachments: a file of a kind that cannot be sent" })}
                    </span>
                  )}
                </span>
                <button type="button" className={SMALL_BUTTON} onClick={() => onFiles(files.filter((_, k) => k !== i))}>
                  <X className="h-4 w-4" aria-hidden="true" />
                  <span className="sr-only">{t({ message: `Remove ${f.name}`, context: "open proposal attachments" })}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {files.length < PROPOSAL_FILES_MAX && (
          <label className={`${SMALL_BUTTON} w-fit cursor-pointer`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t({ message: "Attach a file", context: "open proposal attachments" })}
            <input
              type="file"
              className="sr-only"
              accept={PROPOSAL_FILE_ACCEPT}
              multiple
              onChange={(e) => {
                add(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
        {tooBig && (
          <p className="text-sm text-destructive" role="alert">
            {t`Each file has to be ${mb} MB or less.`}
          </p>
        )}
        {wrongKind && (
          <p className="text-sm text-destructive" role="alert">
            {t({ message: `We can't take ${wrongKind} as it is. Save it as a PDF and attach that, or put it in a zip.`, context: "open proposal attachments: a file of a kind that cannot be sent" })}
          </p>
        )}
        {extra > 0 && (
          <p className="text-sm font-semibold text-foreground" role="alert" data-files-extra={extra}>
            {t({ message: `You attached ${files.length} files. Up to ${PROPOSAL_FILES_MAX} can be sent: remove ${extra} to send.`, context: "open proposal attachments" })}
          </p>
        )}
        {together && total > 0 && (
          <p className={`text-sm ${overTogether > 0 ? "font-semibold text-foreground" : "text-muted-foreground"}`} data-upload-together="">
            {overTogether > 0
              ? t({ message: `Your files and recordings come to ${fileSizeWords(total)}, ${fileSizeWords(overTogether)} more than one application can carry. Remove a file or a recording to send.`, context: "open proposal attachments" })
              : t({ message: `Files and recordings together: ${fileSizeWords(total)} of ${fileSizeWords(together.room)}.`, context: "open proposal attachments" })}
          </p>
        )}
      </fieldset>
      <p className="text-sm text-muted-foreground" data-attachments-promise="">
        {t`Only the people who decide your proposal can see your links and files. No AI reads them. We delete them when we delete your proposal, or when we remove your name and email.`}
      </p>
    </div>
  );
}
