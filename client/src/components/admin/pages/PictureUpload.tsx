/**
 * "Upload a picture" beside a picture box in Admin, Pages.
 *
 * A picture box (a `link` field marked `picture`, such as a page's share
 * card) takes the address of a picture the village uploaded, and until now
 * nothing in Admin handed that address back: a founder had to find it some
 * other way and paste it. This posts the file to the one brand upload door,
 * `POST /api/admin/brand/image` (server/routes/brandUploads.ts), which shrinks
 * it and stores it as WebP, and puts the address it returns in the box. The
 * founder still presses Save, so nothing is published by the upload alone.
 *
 * The admin password reaches the box through context, so the section and list
 * editors between the page and the box do not each carry it.
 */
import { createContext, useContext, useId, useState } from "react";
import { Upload } from "lucide-react";
import { useLingui } from "@lingui/react/macro";
import { isResizableUpload } from "@shared/uploadVariants";
import { API_BASE, authHeaders, refusal } from "../adminApi";

/** The admin password for uploads; null where the editor is drawn without one (a test, a preview). */
export const PictureUploadPassword = createContext<string | null>(null);

/** The picture types a browser offers to pick; the server decides by the bytes either way. */
const ACCEPT = "image/jpeg,image/png,image/webp,image/avif";

export default function PictureUpload({ onUploaded }: { onUploaded: (address: string) => void }) {
  const password = useContext(PictureUploadPassword);
  const { t } = useLingui();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  if (password === null) return null;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setNote(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`${API_BASE}/admin/brand/image`, { method: "POST", headers: authHeaders(password), body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(refusal(data, t({ message: "The picture did not upload.", context: "admin pages editor, picture box: an upload failed" })));
      // The same door takes documents too; only a picture belongs in a picture box.
      const address = typeof data.url === "string" ? data.url : "";
      if (!isResizableUpload(address)) throw new Error(t({ message: "That file is not a picture. Pick a JPG, PNG or WebP.", context: "admin pages editor, picture box: the file was not a picture" }));
      onUploaded(address);
      setNote({ ok: true, text: t({ message: "Uploaded. Press Save to use it.", context: "admin pages editor, picture box: after an upload" }) });
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error && e.message ? e.message : t({ message: "The picture did not upload.", context: "admin pages editor, picture box: an upload failed" }) });
    }
    setBusy(false);
  };

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2">
      <label
        htmlFor={id}
        className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-3 text-xs font-medium text-teal-deep hover:bg-muted/40 focus-within:ring-2 focus-within:ring-teal-deep/40 ${busy ? "opacity-60" : ""}`}
      >
        <Upload className="h-3.5 w-3.5" aria-hidden="true" />
        {busy
          ? t({ message: "Uploading...", context: "admin pages editor, picture box: while a picture uploads" })
          : t({ message: "Upload a picture", context: "admin pages editor, picture box: the button that uploads a picture" })}
        <input
          id={id}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {note && (
        <span role="status" className={`text-xs ${note.ok ? "text-teal-deep" : "text-destructive"}`}>
          {note.text}
        </span>
      )}
    </div>
  );
}
