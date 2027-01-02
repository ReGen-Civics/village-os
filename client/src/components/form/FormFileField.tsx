/**
 * ONE FILE ON A FORM (lib/formFile.ts): the button, the file once it is attached, and the way to take it off. What is
 * wrong with a file is said here, beside it, when it is picked.
 */
import { useState } from "react";
import { useLingui } from "@lingui/react/macro";
import { Paperclip, X } from "lucide-react";
import { FORM_FILE_KINDS, FORM_FILE_MAX_BYTES, acceptOf } from "@shared/proposalFileKinds";
import { NO_FILE, formFileProblem, sendFormFile, type FormFile } from "@/lib/formFile";

const ACCEPT = acceptOf(FORM_FILE_KINDS);

export default function FormFileField({
  value,
  onChange,
  gone,
  onBusy,
}: {
  value: FormFile;
  onChange: (next: FormFile) => void;
  /** The name of a file an older draft had, which the server no longer keeps. */
  gone?: string | null;
  /** True while a file is on its way, so the form can wait for it. */
  onBusy?: (busy: boolean) => void;
}) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const mb = FORM_FILE_MAX_BYTES / 1024 / 1024;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const name = file.name;
    const wrong = formFileProblem(file);
    if (wrong) {
      setProblem(
        wrong === "tooBig"
          ? t({ message: `${name} is over ${mb} MB. Attach a smaller copy, or put a link to it in your answer.`, context: "a form's one file, refused when picked" })
          : t({ message: `We can't take ${name} as it is. Save it as a PDF and attach that.`, context: "a form's one file, refused when picked" }),
      );
      return;
    }
    setProblem(null);
    setBusy(true);
    onBusy?.(true);
    const sent = await sendFormFile(file);
    setBusy(false);
    onBusy?.(false);
    if (sent.ok) onChange(sent.file);
    else setProblem(sent.message ?? t({ message: "That file didn't attach. Try again.", context: "work with us, form, error when a file would not attach" }));
  };

  return (
    <div className="grid gap-2" data-form-file="">
      <p className="text-sm text-muted-foreground">
        {t({ message: `One file, up to ${mb} MB: PDF, Word, Excel, PowerPoint, text, a picture, sound, video or a zip.`, context: "a form's one file" })}
      </p>
      {value.attachment ? (
        <div className="flex w-fit max-w-full items-center gap-2 rounded-lg border border-border bg-muted pl-3 text-sm text-foreground">
          <Paperclip className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 truncate" data-form-file-name="">{value.attachmentName || t({ message: "Attached", context: "work with us, form, label of an attached file with no name" })}</span>
          <button
            type="button"
            onClick={() => onChange(NO_FILE)}
            aria-label={t({ message: `Remove ${value.attachmentName}`, context: "open proposal attachments" })}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted-foreground hover:text-destructive focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <label className="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
          <Paperclip className="h-4 w-4" aria-hidden="true" />
          {busy ? t({ message: "Attaching…", context: "work with us, form, attach button while uploading" }) : t({ message: "Attach a file", context: "work with us, form, attach button" })}
          <input
            type="file"
            accept={ACCEPT}
            disabled={busy}
            className="sr-only"
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      )}
      {gone && !value.attachment && !problem && (
        <p className="text-sm text-foreground" data-form-file-gone="">
          {t({ message: `Your words are here. We no longer have ${gone}: attach it again.`, context: "a form's one file, after a draft is reopened days later" })}
        </p>
      )}
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
    </div>
  );
}
