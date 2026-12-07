/**
 * THE BUILDER'S PICTURES AND THE DESK'S WORD, AS DATA (docs/FIX_DESK_SPEC.md 7b): what the open card reads from
 * `GET /api/admin/feedback/:id/pictures` and from the answer to `POST /api/admin/feedback/:id/review`.
 *
 * Pure: no React, no I/O. Anything that does not match the shape is dropped, never drawn half-read.
 */
import { isDeskReviewVerdict, isPictureWhich, readMeasure, type DeskReviewVerdict, type FixMeasure, type PictureWhich } from "@shared/fixDeskOrders";

export interface BoardPicture {
  id: string;
  which: PictureWhich;
  caption: string | null;
}

export interface BoardReview {
  verdict: DeskReviewVerdict;
  note: string | null;
  at: string;
}

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** A stored review, or null when there is none or it is not one the board knows. */
export function readReview(v: unknown): BoardReview | null {
  const r = obj(v);
  if (!r || !isDeskReviewVerdict(r.verdict)) return null;
  return { verdict: r.verdict, note: typeof r.note === "string" && r.note.trim() ? r.note : null, at: typeof r.at === "string" ? r.at : "" };
}

/**
 * The list route's answer, or null when it is not that answer (a failed read is never drawn as "no pictures"). The
 * befores come first, then the afters, each in the order they were attached. `measure` is the builder's own count of
 * its change (files, changed lines, a migration or not), or null when it sent none or what came is not one. `claimedBy`
 * is the label of the builder who claimed the order, drawn as text.
 */
export function readPictures(body: unknown): { pictures: BoardPicture[]; review: BoardReview | null; measure: FixMeasure | null; claimedBy: string | null } | null {
  const b = obj(body);
  if (!b || !Array.isArray(b.pictures)) return null;
  const pictures = b.pictures.flatMap((x): BoardPicture[] => {
    const p = obj(x);
    if (!p || typeof p.id !== "string" || !p.id || !isPictureWhich(p.which)) return [];
    return [{ id: p.id, which: p.which, caption: typeof p.caption === "string" && p.caption.trim() ? p.caption : null }];
  });
  const rank = (w: PictureWhich) => (w === "before" ? 0 : 1);
  pictures.sort((a, c) => rank(a.which) - rank(c.which));
  const claimedBy = typeof b.claimedBy === "string" && b.claimedBy.trim() ? b.claimedBy.trim() : null;
  return { pictures, review: readReview(b.review), measure: readMeasure(b.measure) || null, claimedBy };
}

/** What the review press kept, read off the server's answer: only a success carrying the stored review counts. */
export function reviewSaid(json: unknown): BoardReview | null {
  const j = obj(json);
  if (!j || j.success !== true) return null;
  return readReview(j.review);
}
