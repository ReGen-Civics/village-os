/**
 * A REFUSAL THAT CARRIES A CODE, SO THE CLIENT CAN SAY IT IN THE READER'S LANGUAGE.
 *
 * Until now a refusal reached the page as English text inside `error`, which Edit words cannot find and
 * Spanish cannot reach (the no-hard-coded-English effort, phase 2a). `refuse` sends the same English in
 * `error`, unchanged, and beside it a `code` (and `values`, for a sentence that names something). The
 * client (client/src/lib/serverWords/) holds one ordinary Lingui message per code and draws that; an
 * unknown code, or no code, shows `error` exactly as before. Every older reader, test and outside client
 * keeps working because `error` never moved.
 *
 * Two rules the gate (client/src/lib/serverWords/serverWords.test.ts) holds:
 *   - The English is a literal at the call, with `{name}` for each value, so the same sentence is written
 *     on both sides and a difference fails a test. `{name}` is filled from `values` here, so `error` reads
 *     as a finished sentence.
 *   - A refusal that says the same thing for two causes, so that it leaks nothing, keeps ONE code for both.
 *     Never split such a message to be more helpful: that is the leak it was written to avoid.
 *
 * The code is `area.what` (`quest.claim.closed`).
 */
import type { Response } from "express";

/** What a sentence names. Strings and numbers only: it travels in the body and is read by the client. */
export type RefusalValues = Record<string, string | number>;

/** The words of one refusal, as a body or an outcome carries them. */
export interface RefusalWords {
  error: string;
  code: string;
  values?: RefusalValues;
}

/** `{name}` filled from `values`; a name with no value stays as written, so a slip shows rather than vanishes. */
export function fillWords(english: string, values?: RefusalValues): string {
  if (!values) return english;
  return english.replace(/\{(\w+)\}/g, (whole, key: string) => (Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : whole));
}

/** Several of them as one English text, for the record and for whoever reads no codes. */
export const sentences = (said: readonly RefusalWords[]): string => said.map((s) => s.error).join(". ");

/** The three fields of a coded refusal. Spread it into an outcome (`{ ok: false, status, ...refusalWords(...) }`). */
export function refusalWords(code: string, english: string, values?: RefusalValues): RefusalWords {
  return values ? { error: fillWords(english, values), code, values } : { error: english, code };
}

/**
 * Answer with a refusal: `{ error, code, values? }` and, for a body that has always carried more (a field
 * name, the claim that was already there), `extra` spread FIRST, so an `extra` that holds `error` or `code` can never replace the
 * words (it would turn one refusal into another). Same status as the line it replaces.
 */
export function refuse(res: Response, status: number, code: string, english: string, values?: RefusalValues, extra?: Record<string, unknown>): Response {
  return res.status(status).json({ ...extra, ...refusalWords(code, english, values) });
}

/**
 * Answer with an outcome a library returned: its `error`, and its `code` and `values` when it has them. An outcome whose `error` may be
 * missing is accepted as it is: `json({ error: r.error })` said nothing for it too (the codemod hands every such line on, one for one).
 */
export function refuseWith(res: Response, status: number, outcome: { error?: string; code?: string; values?: RefusalValues }, extra?: Record<string, unknown>): Response {
  return res.status(status).json({ ...extra, error: outcome.error, ...(outcome.code ? { code: outcome.code, ...(outcome.values ? { values: outcome.values } : {}) } : {}) });
}
