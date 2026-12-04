/**
 * THE FIX DESK'S WORDS, said once for the server and the pages that read it (docs/FIX_DESK_SPEC.md sections 4 and 5).
 *
 * In code the feature is the fix desk; on a page it is "Fixes & features". The five statuses of a report stay
 * exactly as they were (`new`, `seen`, `planned`, `done`, `declined`); the columns here say how far accepted work
 * has got, which lane the judge put it in, and who accepted it.
 *
 * Pure: no I/O.
 */

export const JUDGE_LANES = ["green", "yellow", "red"] as const;
export type JudgeLane = (typeof JUDGE_LANES)[number];
export const isJudgeLane = (v: unknown): v is JudgeLane => typeof v === "string" && (JUDGE_LANES as readonly string[]).includes(v);

/** Who accepted a report: a person at the desk, a founder's own report, or a green report while the green lane is on. */
export const ACCEPTED_HOW = ["person", "founder", "green"] as const;
export type AcceptedHow = (typeof ACCEPTED_HOW)[number];
export const isAcceptedHow = (v: unknown): v is AcceptedHow => typeof v === "string" && (ACCEPTED_HOW as readonly string[]).includes(v);

export const WORK_STATES = ["queued", "claimed", "in_review", "live", "reopened", "gave_up"] as const;
export type WorkState = (typeof WORK_STATES)[number];

export const REPORTER_VERDICTS = ["fixed", "not_fixed"] as const;
export type ReporterVerdict = (typeof REPORTER_VERDICTS)[number];

export const NOTE_AUTHORS = ["reporter", "desk", "judge", "builder"] as const;
export type NoteAuthor = (typeof NOTE_AUTHORS)[number];

/** The statuses as the table holds them, unchanged by the fix desk. */
export const FEEDBACK_STATUSES = ["new", "seen", "planned", "done", "declined"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export const isFeedbackStatus = (v: unknown): v is FeedbackStatus => typeof v === "string" && (FEEDBACK_STATUSES as readonly string[]).includes(v);

/** The statuses a report may be accepted from: it still waits on the desk. */
export const ACCEPTABLE_STATUSES: readonly FeedbackStatus[] = ["new", "seen"];

/** The longest read-back the person confirms. */
export const UNDERSTOOD_MAX = 2000;
/** The guide asks at most two questions. */
export const ANSWERS_MAX = 2;
export const ANSWER_QUESTION_MAX = 300;
export const ANSWER_TEXT_MAX = 2000;
/** The longest note between the reporter and the desk. */
export const NOTE_MAX = 4000;
/** The longest work order the desk may write or correct. */
export const WORK_BRIEF_MAX = 8000;
/** A report's id, as `recordFeedback` mints it, is never longer than its column. */
export const FEEDBACK_ID_MAX = 64;

export interface GuideAnswer {
  q: string;
  a: string;
}

const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/** A person's own words as they may be stored: control characters out (line breaks kept), trimmed, bounded. Null when empty. Pure. */
export function cleanWords(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const out = v.replace(CONTROL, " ").trim().slice(0, max).trim();
  return out || null;
}

/**
 * The guide's questions and the person's answers, as they may be stored: at most two pairs, each a question and an
 * answer of bounded length, unknown keys dropped, a pair with no answer dropped (a skipped question). Takes an array
 * or the JSON string a multipart form carries. Null when nothing usable is left. Pure.
 */
export function sanitizeAnswers(raw: unknown): GuideAnswer[] | null {
  let input: unknown = raw;
  if (typeof raw === "string") {
    if (raw.length > (ANSWER_QUESTION_MAX + ANSWER_TEXT_MAX) * ANSWERS_MAX * 2) return null;
    try {
      input = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(input)) return null;
  const out: GuideAnswer[] = [];
  for (const item of input.slice(0, ANSWERS_MAX)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const q = cleanWords((item as Record<string, unknown>).q, ANSWER_QUESTION_MAX);
    const a = cleanWords((item as Record<string, unknown>).a, ANSWER_TEXT_MAX);
    if (q && a) out.push({ q, a });
  }
  return out.length ? out : null;
}

/** The stored answers read back, or an empty list. Never throws. */
export function readStoredAnswers(raw: unknown): GuideAnswer[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    return sanitizeAnswers(JSON.parse(raw)) ?? [];
  } catch {
    return [];
  }
}

/** The anchor a report's card opens at, on the page it came from. */
export const reportAnchor = (id: string): string => `#report-${id}`;
