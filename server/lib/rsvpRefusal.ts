/**
 * WHAT A REFUSED ANSWER TO A GATHERING SAYS, at every door that answers in a sentence: the calendar page, an assistant's draft and an
 * agent. The status, the sentence and the reason as a word, in one place, so the doors say the same thing.
 *
 * `unpaid` brings its own sentence, because only the ledger knows what was asked and what the balance is. `price_changed` is said in the
 * member's language from the words the price itself uses (shared/seatPriceWords.ts), so no page carries a message of its own for it.
 */
import type { Response } from "express";
import { seatPriceChangedSentence } from "../../shared/seatPriceWords";
import { languageOfMember } from "./mailLanguage";

export interface RsvpRefused {
  reason: "not_found" | "not_open" | "full" | "unpaid" | "price_changed";
  message?: string;
}

/** Answer a refused RSVP: 404 for a gathering that is not there, 409 for the rest, `{ error, reason }`. */
export function refuseRsvp(res: Response, refused: RsvpRefused, member: object): Response {
  const { reason } = refused;
  const error =
    reason === "not_found" ? "Not found"
    : reason === "price_changed" ? seatPriceChangedSentence(languageOfMember(member))
    : reason === "unpaid" ? (refused.message ?? "Your balance does not cover a place here")
    : reason === "full" ? "This gathering is full"
    : "This gathering is not taking answers";
  return res.status(reason === "not_found" ? 404 : 409).json({ error, reason });
}
