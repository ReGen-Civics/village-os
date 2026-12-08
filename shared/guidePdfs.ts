/**
 * THE TWO HOW-TO GUIDES, AS PDFS A VILLAGE UPLOADS (Rye, 7-8 Dec 2026: "we should have a little download icon next to the
 * buttons ... so that users can download the PDF's that share how they work").
 *
 * They show one village's own screens, so the repository ships none. Each is one optional field in the brand overlay's
 * `images` section holding the address an upload came back with (`POST /api/admin/brand/image` answers
 * `/api/uploads/<name>.pdf`). The field can hold only that: an address on this village's own uploads that ends `.pdf`,
 * or nothing. An outside link is refused at the save, so the download icon can never lead a member off the site.
 *
 * Pure: no DOM, no pool, no clock.
 */

/** The brand keys, one per guide. */
export const GUIDE_PDF_KEYS = ["fixesGuidePdf", "editWordsGuidePdf"] as const;
export type GuideKey = (typeof GUIDE_PDF_KEYS)[number];

/** The village's own uploads, one flat folder: no sub-folders, no dots that climb, ending .pdf. */
const UPLOAD_PDF = /^\/api\/uploads\/[A-Za-z0-9][A-Za-z0-9._-]*\.pdf$/i;

/** True for a guide address that may be stored: empty (no guide) or one of this village's own uploaded PDFs. */
export function isGuidePdfAddress(value: unknown): boolean {
  if (value === "" || value === null || value === undefined) return true;
  return typeof value === "string" && value.length <= 200 && !value.includes("..") && UPLOAD_PDF.test(value);
}

/** The first guide field in an `images` section that may not be stored, or null when all may. */
export function badGuidePdf(images: unknown): GuideKey | null {
  if (!images || typeof images !== "object") return null;
  const bag = images as Record<string, unknown>;
  for (const key of GUIDE_PDF_KEYS) if (key in bag && !isGuidePdfAddress(bag[key])) return key;
  return null;
}

/** The guides a brand overlay holds, well formed and non-empty only, for the public config. */
export function guidePdfs(images: Record<string, unknown> | null | undefined): Partial<Record<GuideKey, string>> {
  const out: Partial<Record<GuideKey, string>> = {};
  for (const key of GUIDE_PDF_KEYS) {
    const v = images?.[key];
    if (typeof v === "string" && v !== "" && isGuidePdfAddress(v)) out[key] = v;
  }
  return out;
}
