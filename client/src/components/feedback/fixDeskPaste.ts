/**
 * PASTE A PICTURE ANYWHERE (the fix desk, spec 2.1; Rye, 4 Dec 2026: "Let's go with the desktop paste anywhere").
 *
 * A paste event is the only time the page reads the clipboard: nothing here ever asks the clipboard API. The form
 * takes a paste only when all three hold:
 *
 *   1. the clipboard holds an image (a text-only paste is left alone);
 *   2. the event did not land in something a person types into (an input, a textarea, a select, contenteditable);
 *   3. no dialog that takes pictures is open (one with a file input, or one that says `data-takes-pictures`, as the
 *      fix desk's own panel does), so a picture meant for that dialog is never taken from it.
 *
 * Anything else returns null and the caller does nothing at all: it never calls `preventDefault` on a paste the form
 * does not take, so every page's own paste keeps working exactly as before.
 */

const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** Whether the paste landed somewhere a person types. */
export function editableTarget(target: EventTarget | null): boolean {
  const el = target as (Element & { isContentEditable?: boolean }) | null;
  if (!el || typeof el.closest !== "function") return false;
  return !!el.isContentEditable || !!el.closest(EDITABLE);
}

/** Whether an open dialog takes pictures of its own. */
export function pictureDialogOpen(doc: Document): boolean {
  const open = doc.querySelectorAll('[role="dialog"], [role="alertdialog"], dialog[open], [data-takes-pictures]');
  for (const d of Array.from(open)) {
    if (d.matches("[data-takes-pictures]") || d.querySelector('input[type="file"], [data-takes-pictures]')) return true;
  }
  return false;
}

/** The pasted picture, when the form should take this paste; null when it should leave the paste alone. */
export function pastedPicture(e: ClipboardEvent, doc: Document = document): File | null {
  if (e.defaultPrevented) return null;
  if (editableTarget(e.target)) return null;
  if (pictureDialogOpen(doc)) return null;
  return imageIn(e);
}

/** The first image the paste carries, or null for a paste of text alone. Reads only the event's own data. */
export function imageIn(e: ClipboardEvent): File | null {
  const data = e.clipboardData;
  if (!data) return null;
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const f = item.getAsFile();
      if (f) return f;
    }
  }
  for (const f of Array.from(data.files ?? [])) if (f.type.startsWith("image/")) return f;
  return null;
}
