/**
 * THE GUIDE'S QUESTIONS (the fix desk, spec 2.2 step 3 and 5.1). One call: the person's words in, and back what the
 * guide understood (a kind, a title, two or three sentences) and at most two short questions.
 *
 * ANYTHING ELSE IS THE FALLBACK, and the fallback is today's form: a non-200, `{ fallback: true }`, a body that is not
 * the shape below, a network failure, or eight seconds of silence all return null, and the form carries on with the
 * three kind tiles and the local title. The form never shows an error for the guide's absence and never blocks a send.
 */
import { gameFetch } from "@/lib/gameApi";
import { FEEDBACK_TITLE_MAX, isFeedbackKind, type FeedbackKind } from "@shared/feedbackItems";

export const UNDERSTAND_PATH = "/api/feedback/understand";
/** How long the guide may think before the form goes on without it. */
export const UNDERSTAND_WAIT_MS = 8000;
/** The most questions the guide may ask. */
export const MAX_QUESTIONS = 2;

export interface GuideReply {
  kind: FeedbackKind;
  title: string;
  understood: string;
  questions: string[];
}

export interface GuideAnswer {
  q: string;
  a: string;
}

/** The guide's answer, checked; null for the fallback or anything malformed. Pure. */
export function readGuideReply(d: unknown): GuideReply | null {
  if (!d || typeof d !== "object") return null;
  const o = d as Record<string, unknown>;
  if (o.fallback) return null;
  if (!isFeedbackKind(o.kind)) return null;
  const title = typeof o.title === "string" ? o.title.trim().slice(0, FEEDBACK_TITLE_MAX) : "";
  const understood = typeof o.understood === "string" ? o.understood.trim().slice(0, 1200) : "";
  if (!title || !understood) return null;
  const questions = Array.isArray(o.questions)
    ? o.questions
        .filter((q): q is string => typeof q === "string" && q.trim().length > 0)
        .map((q) => q.trim().slice(0, 300))
        .slice(0, MAX_QUESTIONS)
    : [];
  return { kind: o.kind, title, understood, questions };
}

/** Ask the guide. Resolves to its reply, or null for the fallback; it never throws and never waits past `wait`. */
export async function askGuide(
  body: { words: string; pagePath: string; answers?: GuideAnswer[] },
  { wait = UNDERSTAND_WAIT_MS, fetcher = gameFetch }: { wait?: number; fetcher?: typeof gameFetch } = {},
): Promise<GuideReply | null> {
  const ctl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const silence = new Promise<null>((done) => {
    timer = setTimeout(() => {
      ctl.abort();
      done(null);
    }, wait);
  });
  const work = (async () => {
    const r = await fetcher(UNDERSTAND_PATH, { method: "POST", body: JSON.stringify(body), signal: ctl.signal });
    if (r.status !== 200) return null;
    return readGuideReply(await r.json().catch(() => null));
  })().catch(() => null);
  try {
    return await Promise.race([work, silence]);
  } finally {
    clearTimeout(timer);
  }
}
