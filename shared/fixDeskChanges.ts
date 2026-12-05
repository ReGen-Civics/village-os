/**
 * WHAT PEOPLE'S REPORTS CHANGED (docs/FIX_DESK_SPEC.md section 7d): the contract between `GET /api/feedback/changes`
 * and the members' page /fixes.
 *
 * Rye, 4 Dec 2026: "everyday regular users will be using this game and giving feedback and helping co-create it." This
 * page is where they see that it mattered: every fix that is live on this village, newest first, in the judge's own
 * short words, with how many people reported it, and the first names of only those reporters who chose to be named
 * ("Show my name beside fixes I reported", in Your reports, off unless they turn it on).
 *
 * WHAT A ROW NEVER CARRIES: a reporter's words, the work order beyond its first line, the page's state, a picture, the
 * lane, or anything at all about a reporter who did not choose to be named (no id, no name, nothing but the count).
 * A fix the judge sorted red (money, safety, sign-in, members' data) carries no words of the judge's either: the page
 * says a fix was made in a careful area and keeps the detail private, even after it is fixed.
 *
 * Pure: no I/O.
 */

/**
 * The window event Your reports fires once the name switch has saved, so an open /fixes reads its list again (the
 * panel can sit over the page itself, and closing it does not remount the page).
 */
export const SHOW_NAME_CHANGED = "fix-desk:show-name-changed";

/** The most fixes one read answers. */
export const CHANGES_PAGE_MAX = 50;
/** What one read answers when the reader asks for no particular number. */
export const CHANGES_PAGE_DEFAULT = 20;

/** One live fix, exactly as the route answers it. */
export interface ChangeItem {
  /** The root report's id: the list's key and the paging cursor's half. Names nobody. */
  id: string;
  /** "bug" is a fix, "idea" a feature. */
  kind: "bug" | "idea";
  /** The judge's short words for it (its work order's first line), or null when there are none to show. */
  title: string | null;
  /** True for a fix in a careful area (the judge's red lane): no words of the judge's are sent, ever. */
  guarded: boolean;
  /** When it went live on this village. */
  liveAt: string;
  /** How many different people reported it: the first report and every repeat. */
  people: number;
  /** The first names of the reporters who chose to be named, still members, and people (never an example or an agent). */
  names: string[];
}

/** Every key of a row, in order. A test pins the answer to exactly this list. */
export const CHANGE_ITEM_KEYS = ["id", "kind", "title", "guarded", "liveAt", "people", "names"] as const satisfies readonly (keyof ChangeItem)[];

export interface ChangesAnswer {
  items: ChangeItem[];
  /** The cursor for the next, older page, or null when this page reached the end. */
  older: string | null;
}

/** The paging cursor: the last row's time live (whole seconds since 1970) and its id. Pure. */
export function changesCursor(liveSeconds: number, id: string): string {
  return `${Math.max(0, Math.floor(liveSeconds))}_${id}`;
}

const CURSOR = /^(\d{1,12})_([A-Za-z0-9_-]{1,64})$/;

/** A cursor read back, or null for anything that is not one. Pure. */
export function readChangesCursor(raw: unknown): { liveSeconds: number; id: string } | null {
  if (typeof raw !== "string") return null;
  const m = CURSOR.exec(raw);
  return m ? { liveSeconds: Number(m[1]), id: m[2] } : null;
}

/** The page size a reader asked for, held to 1..CHANGES_PAGE_MAX. Pure. */
export function changesLimit(raw: unknown): number {
  const n = Math.floor(Number(raw));
  if (!Number.isFinite(n) || n < 1) return CHANGES_PAGE_DEFAULT;
  return Math.min(CHANGES_PAGE_MAX, n);
}

/** The answer as the page reads it: every row checked against the shape above; a row of the wrong shape is left out. Pure. */
export function readChanges(d: unknown): ChangesAnswer | null {
  const o = d as { items?: unknown; older?: unknown } | null;
  if (!o || !Array.isArray(o.items)) return null;
  const items = o.items.flatMap((r): ChangeItem[] => {
    if (!r || typeof r !== "object") return [];
    const x = r as Record<string, unknown>;
    if (typeof x.id !== "string" || (x.kind !== "bug" && x.kind !== "idea") || typeof x.liveAt !== "string") return [];
    const guarded = x.guarded === true;
    const people = typeof x.people === "number" && Number.isFinite(x.people) ? Math.max(1, Math.floor(x.people)) : 1;
    const names = Array.isArray(x.names) ? x.names.filter((n): n is string => typeof n === "string" && n.trim().length > 0).slice(0, people) : [];
    return [{ id: x.id, kind: x.kind, title: !guarded && typeof x.title === "string" && x.title.trim() ? x.title : null, guarded, liveAt: x.liveAt, people, names }];
  });
  return { items, older: typeof o.older === "string" && o.older ? o.older : null };
}
