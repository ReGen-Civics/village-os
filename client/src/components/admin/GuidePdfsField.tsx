/**
 * ADMIN, MAKE THIS YOURS, PICTURES: "How-to guides". Two PDFs the village uploads, one for Fixes & features and one for
 * Edit words (Rye, 7-8 Dec 2026). They show this village's own screens, so the platform ships none. Each is one field in the
 * brand overlay's `images` section (`fixesGuidePdf`, `editWordsGuidePdf`) holding the address an upload came back with.
 *
 * Once a guide is set and saved, members see a small download icon beside that button (feedback/GuideDownload.tsx). The
 * server keeps the field to an uploaded PDF of this village's own (shared/guidePdfs.ts); this control only ever hands it
 * the address `POST /api/admin/brand/image` returned, the same door every other brand file uses.
 *
 * It edits the wizard's `brand.images` the way the pictures do, so the page's save bar counts it and saves it with them.
 */
import { useState } from "react";
import { toast } from "sonner";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { API_BASE, authHeaders, refusal } from "@/components/admin/adminApi";
import { GUIDE_PDF_KEYS, isGuidePdfAddress, type GuideKey } from "@shared/guidePdfs";

const BUTTON =
  "inline-flex min-h-[44px] items-center rounded-lg border border-border bg-card px-3 py-2 text-sm font-medium text-card-foreground hover:bg-muted focus-within:ring-2 focus-within:ring-ring";

function GuideRow({ field, name, value, password, onChange }: { field: GuideKey; name: string; value: string; password: string; onChange: (key: GuideKey, value: string) => void }) {
  const { t } = useLingui();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const id = `guide-pdf-${field}`;
  const set = isGuidePdfAddress(value) && value !== "";

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setNote("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`${API_BASE}/admin/brand/image`, { method: "POST", headers: authHeaders(password), body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(data, t({ message: "The upload did not go through.", context: "Admin, how-to guides: an upload failed" })));
      // Only a PDF this village now holds can be a guide. A picture or a text file went through the same door, so say no here.
      if (!isGuidePdfAddress(data.url) || data.url === "") throw new Error(t({ message: "That file is not a PDF. Pick the guide as a PDF file.", context: "Admin, how-to guides: the file was not a PDF" }));
      onChange(field, data.url);
      setNote(t({ message: "Uploaded. Press Save to publish it.", context: "Admin, how-to guides: after an upload" }));
    } catch (e: any) {
      toast.error(e?.message || t({ message: "The upload did not go through.", context: "Admin, how-to guides: an upload failed" }));
    }
    setBusy(false);
  };

  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg border border-border px-3 py-2.5" data-guide-field={field}>
      <div className="min-w-[10rem] flex-1">
        <p className="text-sm font-medium text-foreground">{name}</p>
        <p className="text-xs text-muted-foreground">
          {set ? t({ message: "A PDF is set", context: "Admin, how-to guides: a guide has a file" }) : t({ message: "No PDF yet", context: "Admin, how-to guides: a guide has no file" })}
        </p>
        {note ? <p className="text-xs text-open">{note}</p> : null}
      </div>
      <label htmlFor={id} className={`${BUTTON} cursor-pointer`}>
        {busy ? t({ message: "Uploading…", context: "Admin, how-to guides: while a file uploads" }) : set ? t({ message: "Replace PDF", context: "Admin, how-to guides: the button that swaps the file" }) : t({ message: "Upload PDF", context: "Admin, how-to guides: the button that adds the file" })}
        <input
          id={id}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.currentTarget.value = "";
          }}
        />
      </label>
      {set ? (
        <>
          <a href={value} target="_blank" rel="noopener noreferrer" className={BUTTON}>
            <Trans context="Admin, how-to guides: the link that opens the file">Open</Trans>
          </a>
          <button type="button" className={BUTTON} onClick={() => { onChange(field, ""); setNote(t({ message: "Removed. Press Save to publish that.", context: "Admin, how-to guides: after a removal" })); }}>
            <Trans context="Admin, how-to guides: the button that takes the file away">Remove</Trans>
          </button>
        </>
      ) : null}
    </li>
  );
}

/** The block: a name and an Upload, Replace, Remove and Open for each of the two guides. */
export default function GuidePdfsField({ images, password, onChange }: { images: Record<string, unknown>; password: string; onChange: (key: GuideKey, value: string) => void }) {
  const { t } = useLingui();
  const names: Record<GuideKey, string> = {
    fixesGuidePdf: t(msg({ message: "Fixes & features guide", context: "Admin, how-to guides: the name of the first guide" })),
    editWordsGuidePdf: t(msg({ message: "Edit words guide", context: "Admin, how-to guides: the name of the second guide" })),
  };
  return (
    <section className="mt-6" data-guide-pdfs="">
      <h3 className="text-sm font-semibold text-foreground">
        <Trans context="Admin, how-to guides: the heading">How-to guides</Trans>
      </h3>
      <p className="mb-3 mt-1 text-xs text-muted-foreground">
        <Trans context="Admin, how-to guides: what they are for">
          Upload a PDF that shows how Fixes & features and Edit words work on your own screens. Once one is saved, members see a small download icon beside that button, in the menus and in the footer.
        </Trans>
      </p>
      <ul className="space-y-2">
        {GUIDE_PDF_KEYS.map((key) => (
          <GuideRow key={key} field={key} name={names[key]} value={typeof images[key] === "string" ? (images[key] as string) : ""} password={password} onChange={onChange} />
        ))}
      </ul>
    </section>
  );
}
