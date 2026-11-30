/**
 * THE LAST LETTER ANSWER FOR EACH APPLICATION (QA pass 4, P4-3). The routes an act on an application runs answer with
 * `letter` (shared/letterAnswer.ts): sent, queued, not sent and why, or none. The press sites on the deciders' page
 * (Walkthrough, the decide panel, Send to the circle) note that answer here as they get it, and the Gate's Next act
 * panel takes it after the page reloads, so the line it says after a press is the server's answer, never the act's
 * promise. Tiny and member-safe: the deciders' page is a page members open, so nothing here is admin code.
 */
import { readLetterAnswer, type LetterAnswer } from "@shared/letterAnswer";

const last = new Map<string, LetterAnswer>();

/** Note the `letter` a route answered with for this application. An answer without one notes nothing. */
export function noteLetterAnswer(ref: string, body: unknown): void {
  const a = readLetterAnswer(body);
  if (a) last.set(ref, a);
}

/** The last answer noted for this application, once: taking it clears it. Null when none was noted. */
export function takeLetterAnswer(ref: string): LetterAnswer | null {
  const a = last.get(ref) ?? null;
  last.delete(ref);
  return a;
}
