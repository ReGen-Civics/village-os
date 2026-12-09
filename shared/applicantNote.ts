/**
 * THE NEUTRAL AI NOTE ON AN APPLICATION (the lead, 8 Dec 2026: "the neutral AI note version with details and comparing
 * other candidates in the most matter-of fact way without saying if they're for or against the candidate, no votes").
 * It takes the place of the AI vote, which is not built.
 *
 * WHAT IT IS. For the people reviewing an application, and nobody else: what the applicant wrote against the role
 * card's requirements, each marked stated, not stated or unclear in the applicant's own words or close to them; what is
 * missing; questions to ask in the conversation; and the same facts for everyone proposing for that role, in the order
 * they arrived, never sorted and nothing marked out.
 *
 * WHAT IT NEVER IS. A vote, a score, a rank, a rating, a recommendation or a shortlist, a word for or against the
 * person, or an adjective about them. A note whose words carry any of that is refused whole (`judgingWordsIn`) and
 * nothing is shown in its place but the plain fact that no note was kept.
 *
 * WHAT IT READS. The application's own words through the guide's allow-list (server/lib/guideApplications.ts
 * GUIDE_APPLICATION_SHAPE), and the role card's own requirements. Never a photo, a link, a voice, a reference, the
 * place answers, anybody's vote or comment, or anything personal. A fact the note was not allowed to read is said so,
 * so "not stated" never reads as a gap in the person.
 *
 * Pure, so the page and the server import it alike.
 */

/** The role card's requirements the note reads against, in this order. */
export const NOTE_FACTS = ["experience", "location", "languages", "qualifications", "availability", "startDate"] as const;
export type NoteFact = (typeof NOTE_FACTS)[number];

export const NOTE_STATUSES = ["stated", "not_stated", "unclear"] as const;
export type NoteStatus = (typeof NOTE_STATUSES)[number];

export const NOTE_WORDS = {
  /** Said once on every note, as the lead asked. */
  disclaimer: "A factual summary to help reviewers. It does not judge or rank anyone; people decide.",
  facts: {
    experience: "Experience",
    location: "Location, or living near",
    languages: "Languages",
    qualifications: "Qualifications",
    availability: "Availability",
    startDate: "Start date",
  } satisfies Record<NoteFact, string>,
  status: { stated: "stated", not_stated: "not stated", unclear: "unclear" } satisfies Record<NoteStatus, string>,
} as const;

/** One fact, as the note gives it: its status and, when stated or unclear, the applicant's words or close to them. */
export interface NoteFactLine {
  fact: NoteFact;
  status: NoteStatus;
  words: string;
}

/** One applicant's note. */
export interface ApplicantNote {
  facts: NoteFactLine[];
  missing: string[];
  questions: string[];
}

/** A kept note: the note, the application version it was written from, and when. */
export interface KeptNote {
  note: ApplicantNote;
  version: string;
  at: string;
}

const LIMITS = { words: 400, item: 300, items: 8 } as const;

const clean = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

/**
 * WORDS THAT JUDGE, by which a note is refused whole. A vote, a score, a rank, a rating, a recommendation or a
 * shortlist; "meets" and "fails" (the facts are stated or not, never met); for-or-against wording; and the adjectives a
 * judgement of a person reaches for. Matched as whole words, case aside.
 */
export const JUDGING_WORDS: readonly string[] = [
  "vote", "votes", "voted", "score", "scores", "scored", "rank", "ranks", "ranked", "ranking", "rating", "rated",
  "recommend", "recommends", "recommended", "recommendation", "shortlist", "shortlisted", "strongest", "weakest",
  "best fit", "good fit", "poor fit", "fit for", "meets", "fails", "fail", "failed", "for or against",
  "in favour", "in favor", "against", "strong", "weak", "ideal", "excellent", "impressive", "outstanding", "great",
  "poor", "better", "best", "worse", "worst", "suitable", "unsuitable", "qualified", "unqualified", "perfect",
  "promising", "concerning", "red flag", "hire", "reject", "approve",
];

/** Built on first use, never at load: a module-level call would ride into every page that imports this file. */
let judging: RegExp | null = null;
const JUDGING = (): RegExp =>
  (judging ??= new RegExp(`\\b(${JUDGING_WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")).join("|")})\\b`, "i"));

/** A fact's words with the applicant's own quoted words taken out: what is left is the note's own wording. */
export const outsideQuotes = (t: string): string => t.replace(/"[^"]*"|\u201c[^\u201d]*\u201d/g, " ");

/**
 * Every judging word in the note's OWN words, as found: everything it says in what is missing and in its questions,
 * and a fact's words outside quotation marks. The applicant's own words, quoted, are theirs to choose. An empty list
 * is a note that may be kept.
 */
export function judgingWordsIn(note: ApplicantNote): string[] {
  const found: string[] = [];
  const text = [...note.facts.map((f) => outsideQuotes(f.words)), ...note.missing, ...note.questions];
  for (const t of text) {
    const m = JUDGING().exec(t);
    if (m) found.push(m[1].toLowerCase());
  }
  return found;
}

/** A model's answer, read strictly: anything that is not a note is null. Never throws. */
export function noteOf(raw: unknown): ApplicantNote | null {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!o || !Array.isArray(o.facts)) return null;
  const facts: NoteFactLine[] = [];
  for (const fact of NOTE_FACTS) {
    const line = (o.facts as unknown[]).find((x) => x && typeof x === "object" && (x as Record<string, unknown>).fact === fact) as Record<string, unknown> | undefined;
    const status = (NOTE_STATUSES as readonly string[]).includes(String(line?.status)) ? (line!.status as NoteStatus) : "not_stated";
    const words = status === "not_stated" ? "" : clean(line?.words, LIMITS.words);
    facts.push({ fact, status: status !== "not_stated" && !words ? "unclear" : status, words });
  }
  const list = (v: unknown) => (Array.isArray(v) ? v.map((x) => clean(x, LIMITS.item)).filter(Boolean).slice(0, LIMITS.items) : []);
  return { facts, missing: list(o.missing), questions: list(o.questions) };
}

/** A stored note, read back safely, or null. */
export function keptNoteOf(raw: unknown): KeptNote | null {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  const note = o ? noteOf(o.note) : null;
  if (!o || !note || typeof o.version !== "string" || typeof o.at !== "string") return null;
  return { note, version: o.version, at: o.at };
}

/**
 * The application's version: a short fingerprint of exactly what the note reads (the application's own words and the
 * role card's requirements). It changes whenever either does, and the note is written again; its source line names it.
 */
export function noteVersionOf(input: unknown): string {
  const text = JSON.stringify(input) ?? "";
  // FNV-1a, 32 bits, twice with different seeds: a fingerprint, never a secret.
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x01000193) >>> 0;
  }
  return `v-${a.toString(16).padStart(8, "0")}${b.toString(16).padStart(8, "0")}`;
}

/** One row of the side-by-side table: an applicant, in the order they arrived, and their facts. */
export interface NoteTableRow {
  ref: string;
  name: string;
  arrivedAt: string | null;
  facts: NoteFactLine[] | null;
}

/** The table's rows in the order the applicants arrived, never sorted any other way. Ties keep their order. */
export function inArrivalOrder<T extends { arrivedAt: string | null }>(rows: readonly T[]): T[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((x, y) => (Date.parse(x.r.arrivedAt ?? "") || Infinity) - (Date.parse(y.r.arrivedAt ?? "") || Infinity) || x.i - y.i)
    .map((x) => x.r);
}
