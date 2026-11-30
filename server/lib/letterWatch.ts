/**
 * THE LETTER AN ACT REALLY SENT, ANSWERED BY THE ROUTE (QA pass 4, P4-3; shared/letterAnswer.ts).
 *
 * The applicant's letters leave through several doors (the update teller, the stage letters, the decide routes' own
 * letters), each awaited inside the request. Rather than thread a result back up through every one of them, the route
 * runs inside a watch (`letterAnswered`, an Express middleware), the mail door every applicant letter goes through is
 * wrapped once (`watchedPost`), and each letter the post office answers for is noted in the watch of the request that
 * posted it. When the route answers with success, its JSON gains `letter`: sent, queued, not sent (with why), or none.
 *
 * ADDITIVE ONLY. A route's existing fields are untouched, a refusal (status 400 and up) is untouched, and a mail door
 * outside any watch behaves exactly as before. Only letters to an applicant are noted (`origin` starting
 * `open_proposal`), so a notice to a team member that shares a door never counts as the applicant's letter.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import { letterAnswerOf, type PostedLetter } from "../../shared/letterAnswer";

const watch = new AsyncLocalStorage<PostedLetter[]>();
const WATCHED = Symbol("letter-watched");

/** Whether an email is a letter to an applicant (every applicant letter's origin starts `open_proposal`). */
export const isApplicantLetter = (email: Pick<OutgoingEmail, "origin">): boolean => String(email.origin ?? "").startsWith("open_proposal");

/** Note one posted letter in the current request's watch, if there is one. */
export function noteLetter(r: PostedLetter): void {
  watch.getStore()?.push({ status: r.status, reason: r.reason ?? null });
}

type Post = ((email: OutgoingEmail) => Promise<PostResult>) & { [WATCHED]?: true };

/** The mail door, noting each applicant letter it posts. Wrapping a door twice notes once. */
export function watchedPost(post: Post): Post {
  if (post[WATCHED]) return post;
  const wrapped: Post = async (email) => {
    try {
      const r = await post(email);
      if (isApplicantLetter(email)) noteLetter(r);
      return r;
    } catch (e) {
      if (isApplicantLetter(email)) noteLetter({ status: "failed", reason: null });
      throw e;
    }
  };
  wrapped[WATCHED] = true;
  return wrapped;
}

/** Run `fn` inside a fresh watch, and say what became of the letters it posted. For a caller with no route. */
export async function withLetterWatch<T>(fn: () => Promise<T>) {
  const notes: PostedLetter[] = [];
  const value = await watch.run(notes, fn);
  return { value, letter: letterAnswerOf(notes) };
}

/**
 * What became of the applicant letters this request has posted SO FAR, for a handler whose own words depend on it (a
 * message that says a letter went must not be said when none did). Null outside a watch.
 */
export function letterSoFar(): ReturnType<typeof letterAnswerOf> | null {
  const notes = watch.getStore();
  return notes ? letterAnswerOf(notes) : null;
}

/**
 * The middleware: the handler after it runs inside a watch, and a successful JSON object answer gains `letter`.
 * Put it before the handler: `app.post(path, letterAnswered, handler)`.
 */
export function letterAnswered(_req: any, res: any, next: () => void): void {
  const notes: PostedLetter[] = [];
  const json = res.json.bind(res);
  res.json = (body: unknown) => {
    const ok = (res.statusCode ?? 200) < 400 && !!body && typeof body === "object" && !Array.isArray(body);
    return json(ok ? { ...(body as Record<string, unknown>), letter: letterAnswerOf(notes) } : body);
  };
  watch.run(notes, () => next());
}
