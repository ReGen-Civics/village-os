/**
 * SEND A PERSON'S OWN LETTER TO SOMEBODY PROPOSING (shared/applicantLetter.ts). The caller has already checked who may
 * write. Here: the review records who wrote it (the `wrote` step, its subject the letter's nonce, so the same letter
 * pressed twice is written once), and the post office sends it, in the village's frame, with the person's page linked.
 * The words go to the post office only; the step keeps none of them.
 */
import { answerOfPost, type LetterAnswer } from "../../shared/letterAnswer";
import { applicantLetterKey, type ApplicantLetterIn } from "../../shared/applicantLetter";
import { greetingName } from "../../shared/openProposalDecide";
import { framedLetter, statusLinkFor, statusLinkIn, type TellDeps } from "./applicantUpdates";
import { languageOf } from "./applicantLanguage";
import * as review from "../repos/applicationReview";
import { readOpenProposal } from "../repos/openProposals";

export type ApplicantLetterOut = { ok: true; answer: LetterAnswer; again: boolean } | { ok: false; status: number; code: "no_address" };

export async function sendApplicantLetter(deps: TellDeps, ref: string, writer: { id: string; firstName: string | null }, l: ApplicantLetterIn): Promise<ApplicantLetterOut> {
  const pool = deps.getPool();
  const p = await readOpenProposal(pool, ref);
  if (!p || !p.email) return { ok: false, status: 409, code: "no_address" };
  const fresh = await review.stampStep(pool, { ref, kind: "wrote", subject: l.nonce, at: new Date(), actorUserId: writer.id });
  const lang = languageOf(p);
  const name = greetingName(p.name);
  const link = await statusLinkFor(deps, ref);
  const sign = writer.firstName ? `\n\n${writer.firstName}` : "";
  const text = `${name ? `${name},\n\n` : ""}${l.body}${sign}${link ? `\n\n${link}` : ""}`;
  const framed = await framedLetter(deps, lang, { subject: l.subject, text }, statusLinkIn(text));
  // The post office keys the letter by its nonce too: a retry after a lost answer sends nothing twice.
  const r = await deps.postEmail({ idempotencyKey: applicantLetterKey(ref, l.nonce), kind: "essential", origin: "open_proposal.personal", to: { email: p.email, ...(name ? { name } : {}) }, subject: l.subject, ...framed, html: framed.html });
  return { ok: true, answer: answerOfPost(r), again: !fresh };
}
