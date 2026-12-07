/**
 * WHERE "HOW ROLES ARE GOING" OPENS (the lead, 2 Dec 2026: Role progress folds into the Gate's board, with nothing
 * lost). For a reader of the board, the board with its "How roles are going" panel open, and its Circle filter on
 * when a circle is named: that link is the reader's own choice of circle, so the filter is theirs, never the board's.
 * A circle's lead who cannot read the board keeps the page itself, /admin/role-progress (pages/RoleProgress.tsx).
 * Pure: no React, no I/O, so every door can import it.
 */

/** The page a circle's lead reads, and every address shared before the fold. */
export const ROLE_PROGRESS_PAGE = "/admin/role-progress";

/** The board with the panel open, filtered to one circle (by its id) when one is named. */
export function roleProgressOnBoard(circleId?: string | null): string {
  const circle = typeof circleId === "string" && circleId.trim() ? `&circle=${encodeURIComponent(circleId.trim())}` : "";
  return `/admin?place=gate&view=board&progress=open${circle}`;
}
