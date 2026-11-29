/**
 * WHEN THE PRESS CANNOT WORK, the desk says why before the press and offers the way forward (design/TOWER.md 2.4,
 * the table under stone 3). No dead button is drawn: a reason here takes the press's place.
 *
 * Read from what the routes already answer, never guessed: the letters read's status and `ready`, the preview's count
 * and confirmation, today's letter limit through the same rule the server keeps (`capProblem`, shared). Pure.
 */
import { capProblem } from "@shared/comms/letters";
import type { LettersAnswer, PreviewAnswer } from "@/components/admin/comms/lettersApi";

export type DeskBlock =
  /** The letters routes refused this person: running the village's email is an appointment. */
  | { kind: "refused" }
  /** The comms module is off, so the letters routes are not there. */
  | { kind: "comms-off" }
  /** Nobody in the chosen group said yes to letters (D1). */
  | { kind: "nobody" }
  /** No key or no sender: nothing can be sent or scheduled. */
  | { kind: "not-connected" }
  /** Today's limit, in the server's own sentence. Scheduling still works. */
  | { kind: "limit"; sentence: string };

/** A status that is a REFUSAL, not a failure to load: the server answered, and the answer was no (401 or 403). The one rule every Tower read follows. */
export const isRefusalStatus = (status: number): boolean => status === 401 || status === 403;

/** Why the letters read failed, as a block, or null when it is not one the desk can name. */
export function blockOfRead(status: number): DeskBlock | null {
  if (isRefusalStatus(status)) return { kind: "refused" };
  if (status === 404) return { kind: "comms-off" };
  return null;
}

/** Why the press cannot be drawn for this check, or null when it can. `now` is true when the letter goes at once. */
export function blockOfPress(letters: LettersAnswer | null, preview: PreviewAnswer, now: boolean): DeskBlock | null {
  if (preview.count === 0 || !preview.confirmToken) return { kind: "nobody" };
  if (letters && !letters.ready) return { kind: "not-connected" };
  if (letters && now) {
    const sentence = capProblem(letters.limit.today, letters.limit.minutesSinceLast, letters.limit.perDay);
    if (sentence) return { kind: "limit", sentence };
  }
  return null;
}
