/**
 * A VISITOR'S LOOK: the profile a verified visitor fills out, the same one a member does (the lead, 7 Dec
 * 2026, Q1: "in the profile section just like other members"; Q2: Human Design and Gene Keys "open for
 * visitor accounts as well").
 *
 * WHERE IT LIVES, AND WHY NOT AN ACCOUNT. On the visitor's verified address (`portal_visitor_looks`,
 * migration 0459), beside their visitor profile (shared/visitorProfile.ts). A users row of any kind is
 * already a guest on the ladder, passes every members-lifecycle module and opens every signed-in read, so
 * a light account would have needed the one capability gate changed to keep it powerless. A look on the
 * address grants nothing, by construction: no route that answers a member reads it.
 *
 * WHAT IT HOLDS: their roots (up to five characters, the first leads), a photo, a few words about them,
 * and, while the Gene Keys module is on for members, their Gene Keys and Human Design lines. NEVER their
 * birth date, time or place: the chart is read in their own browser, as for a member (drizzle/0272).
 *
 * WHO READS IT: the visitor, and nobody else. A promotion copies it into the new member's own records,
 * with their Gene Keys hidden until they choose to show them.
 *
 * Pure: types and small helpers only.
 */

/** As many roots as a member may walk (client/src/pages/Characters.tsx: "Pick one to five"). */
export const VISITOR_ROOTS_MAX = 5;
/** The most characters the few words about them may carry. */
export const VISITOR_BIO_MAX = 1000;

export const VISITOR_PRESENTATIONS = ["f", "m"] as const;
export const VISITOR_TONES = ["deep", "olive", "light"] as const;
export type VisitorPresentation = (typeof VISITOR_PRESENTATIONS)[number];
export type VisitorTone = (typeof VISITOR_TONES)[number];

/** One root as the look keeps it. */
export interface VisitorRoot {
  archetypeKey: string;
  presentation: VisitorPresentation;
  tone: VisitorTone;
}

/** What `/api/visitor/me/look` answers. */
export interface VisitorLook {
  bio: string | null;
  /** The photo's address on `/api/uploads`, or null. */
  photo: string | null;
  roots: VisitorRoot[];
  /** Whether Gene Keys is open (it follows the module's state for members). */
  geneKeysOn: boolean;
  /** Their Human Design and Gene Keys headline, when they saved a chart. */
  geneKeys: { profile: string | null; hdType: string | null; hdAuthority: string | null; savedAt: string } | null;
}

export function isVisitorPresentation(v: unknown): v is VisitorPresentation {
  return typeof v === "string" && (VISITOR_PRESENTATIONS as readonly string[]).includes(v);
}

export function isVisitorTone(v: unknown): v is VisitorTone {
  return typeof v === "string" && (VISITOR_TONES as readonly string[]).includes(v);
}

/** The few words, tidied, or null for none; false when there are too many. */
export function cleanVisitorBio(v: unknown): string | null | false {
  if (v === null) return null;
  if (typeof v !== "string") return false;
  const s = v.replace(/\r\n?/g, "\n").trim();
  if (!s) return null;
  return s.length > VISITOR_BIO_MAX ? false : s;
}

/**
 * The stored roots, read back defensively: anything that is not a well-formed root is dropped, a class
 * appears once (the first wins), and never more than the cap.
 */
export function rootsFrom(raw: unknown): VisitorRoot[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out: VisitorRoot[] = [];
  const seen = new Set<string>();
  for (const r of list) {
    if (!r || typeof r !== "object") continue;
    const { archetypeKey, presentation, tone } = r as Record<string, unknown>;
    if (typeof archetypeKey !== "string" || !/^[a-z0-9_-]{1,64}$/i.test(archetypeKey) || seen.has(archetypeKey)) continue;
    if (!isVisitorPresentation(presentation) || !isVisitorTone(tone)) continue;
    seen.add(archetypeKey);
    out.push({ archetypeKey, presentation, tone });
    if (out.length >= VISITOR_ROOTS_MAX) break;
  }
  return out;
}

/** The id a visitor's root answers to on the Characters page: stable, and their own. */
export function visitorRootId(archetypeKey: string): string {
  return `vr-${archetypeKey}`;
}

/** The class a root id names, or null. */
export function archetypeOfRootId(id: string): string | null {
  const m = /^vr-([a-z0-9_-]{1,64})$/i.exec(String(id ?? ""));
  return m ? m[1] : null;
}
