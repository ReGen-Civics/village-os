/**
 * WRITING BACK TO SOMEBODY WHO SENT A FORM (shared/formLetter.ts). The sibling of server/lib/applicantLetter.ts: the
 * record says who wrote (the `wrote` step, on the form's card ref), and the post office sends the letter in the village's
 * frame. The words go to the post office only; the record keeps none of them, and no answer here carries the address.
 */
import type { Pool } from "mysql2/promise";
import type { ApplicantLetterIn } from "../../shared/applicantLetter";
import { formLetterKey, formLetterNonce, mayWriteToForm, type FormReply, type FormWriter } from "../../shared/formLetter";
import { formIdOf, formRefOf } from "../../shared/gateInbound";
import { answerOfPost, type LetterAnswer } from "../../shared/letterAnswer";
import { greetingName } from "../../shared/openProposalDecide";
import type { AppDeps } from "./appDeps";
import * as review from "../repos/applicationReview";
import { listFormLetters } from "../repos/formLetters";
import { readInbound, type InboundRow } from "../repos/gateInbound";
import { languageForNewProposal } from "./applicantLanguage";
import { framedLetter, type TellDeps } from "./applicantUpdates";
import { singlePublicAddress } from "./publicAddress";
import { voiceViewerOf } from "./voiceForViewer";

/** The name a form gave, else the account's it was sent from. */
export const nameOnForm = (f: Pick<InboundRow, "data" | "userName">): string | null =>
  (typeof f.data.name === "string" && f.data.name.trim() ? f.data.name.trim() : f.userName) || null;

/** The one address the form itself carries, or null when it names none or several. */
export const addressOnForm = (f: Pick<InboundRow, "data">): string | null => singlePublicAddress(f.data.email);

export interface FormWriterDeps {
  getPool(): Pool;
  /** The forms desk's own gate (`GET /api/admin/submissions`). */
  isAdmin(req: any): Promise<boolean>;
  /** Whether this person holds `intake.moderate`, asked of the one gate, answering nobody. */
  answersForms(req: any, user: any): Promise<boolean>;
}

/** The one capability gate, asked with a refusal nobody sees (as the Gate's inbound read asks it). */
export function answersFormsWith(guardCapability: AppDeps["guardCapability"]) {
  return async (req: any): Promise<boolean> => {
    const quiet: any = { status: () => quiet, json: () => quiet };
    return guardCapability(req, quiet, "intake.moderate");
  };
}

/** What this reader brings to any form (`mayWriteToForm` decides with it, form by form). */
export async function formWriterOf(deps: FormWriterDeps, req: any, user: any): Promise<FormWriter> {
  const opens = await deps.isAdmin(req);
  return {
    opens,
    answers: opens && (await deps.answersForms(req, user)),
    adminOrFounder: opens && (await voiceViewerOf(req, deps.getPool(), user)).admin,
    userId: String(user.id),
  };
}

/** The form a ref names, when this person may write to whoever sent it. */
export async function formToWriteTo(deps: FormWriterDeps, req: any, user: any, ref: string): Promise<InboundRow | null> {
  const id = formIdOf(ref);
  const form = id ? await readInbound(deps.getPool(), id) : null;
  return form && mayWriteToForm(await formWriterOf(deps, req, user), form) ? form : null;
}

/** The record that somebody wrote: once per letter, so the same letter pressed twice is written once. */
export const recordFormLetter = (pool: Pool, formId: string, nonce: string, writerId: string): Promise<boolean> =>
  review.stampStep(pool, { ref: formRefOf(formId), kind: "wrote", subject: formLetterNonce(nonce), at: new Date(), actorUserId: writerId });

export type FormLetterOut = { ok: true; answer: LetterAnswer; again: boolean } | { ok: false; code: "no_address" };

export async function sendFormLetter(deps: TellDeps, form: InboundRow, writer: { id: string; firstName: string | null }, l: ApplicantLetterIn): Promise<FormLetterOut> {
  const pool = deps.getPool();
  const email = addressOnForm(form);
  if (!email) return { ok: false, code: "no_address" };
  const fresh = await recordFormLetter(pool, form.id, l.nonce, writer.id);
  const lang = await languageForNewProposal(deps, { clientLocale: form.data.locale, email, acceptLanguage: undefined });
  const name = greetingName(nameOnForm(form));
  const text = `${name ? `${name},\n\n` : ""}${l.body}${writer.firstName ? `\n\n${writer.firstName}` : ""}`;
  const framed = await framedLetter(deps, lang, { subject: l.subject, text }, null);
  const r = await deps.postEmail({ idempotencyKey: formLetterKey(form.id, l.nonce), kind: "essential", origin: "form.personal", to: { email, ...(name ? { name } : {}) }, subject: l.subject, ...framed, html: framed.html });
  return { ok: true, answer: answerOfPost(r), again: !fresh };
}

/** The last letter written to each form's sender, by the form's id. */
export async function formReplies(pool: Pool, nameOf: (userId: string) => Promise<string | null>): Promise<Record<string, FormReply>> {
  const out: Record<string, FormReply> = {};
  const names = new Map<string, string | null>();
  for (const l of await listFormLetters(pool)) {
    if (l.by && !names.has(l.by)) names.set(l.by, String((await nameOf(l.by).catch(() => null)) ?? "").trim().split(/\s+/)[0] || null);
    // Oldest first, so the newest stands. A letter the post office has no row for was never handed to it.
    out[l.formId] = { at: l.at.toISOString(), by: l.by ? (names.get(l.by) ?? null) : null, letter: l.status ? answerOfPost({ status: l.status, reason: l.reason }).state : "not_sent" };
  }
  return out;
}
