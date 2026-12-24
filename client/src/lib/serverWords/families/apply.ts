/**
 * The words of the "apply" family of the server's refusals (client/src/lib/serverWords/words.ts merges every family).
 * One message per code; the server's `refuse(...)` call names the code and carries the same English, and
 * serverWords.test.ts fails when the two differ. Appended by scripts/i18n-refuse-codemod.mjs; the English is edited
 * together with the server call, never alone.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it, and skips one that
// only has the type (words.ts says the same). "compiledBy" is what keeps the import a value; nothing reads it.
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const compiledBy = i18n;

export const words: Readonly<Record<string, MessageDescriptor>> = {
  "apply.closed": msg({ message: "This page isn't taking proposals right now.", context: "server message: proposal form" }),
  "apply.confirmCleared": msg({ message: "This proposal is closed, and its details were removed. You're welcome to make a proposal again any time.", context: "server message: proposal, the link in the confirmation email" }),
  "apply.confirmGone": msg({ message: "That link has run out or was already used. If you opened it before, your proposal is already with us, and the email we sent then has the link to its page. If not, send your proposal again and open the new link within 48 hours.", context: "server message: proposal, the link in the confirmation email" }),
  "apply.confirmLate": msg({ message: "That link has run out, and your proposal is with us all the same. There is nothing to send again: we write to you by email.", context: "server message: proposal, the link in the confirmation email" }),
  "apply.confirmUsed": msg({ message: "You confirmed this a while ago, and this link has run out. We can send a new one to the address you wrote from.", context: "server message: proposal, the link in the confirmation email" }),
  "apply.confirmWithdrawn": msg({ message: "This proposal was withdrawn. You're welcome to make a proposal again any time.", context: "server message: proposal, the link in the confirmation email" }),
  "apply.decisionNothingStop": msg({ message: "A {replace} decision has nothing to stop.", context: "server message: apply due" }),
  "apply.longerThanRecordHoldsCharacters": msg({ message: "That is longer than the record holds. 4000 characters maximum.", context: "server message: apply due" }),
  "apply.noCurrentSeason": msg({ message: "The village has no season running right now, so there's nothing to propose for this moon. Check back soon.", context: "server message: proposal form" }),
  "apply.noSeason": msg({ message: "The village hasn't set its next season yet, so there's nothing to propose for right now. Check back soon.", context: "server message: proposal form" }),
  "apply.notSent": msg({ message: "We couldn't send the confirmation email just now. Try again later.", context: "server message: proposal form" }),
  "apply.oneAlreadyLandedBringingBack": msg({ message: "This one has already landed. Bringing it back is a new proposal.", context: "server message: apply due" }),
  "apply.oneAlreadyStopped": msg({ message: "This one was already stopped.", context: "server message: apply due" }),
  "apply.oneTookEffectMomentCarried": msg({ message: "This one took effect the moment it carried, so there is no window on it.", context: "server message: apply due" }),
  "apply.somebodyGotOneFirstLanded": msg({ message: "Somebody got to this one first, or it landed while you were reading it.", context: "server message: apply due" }),
  "apply.tooBusy": msg({ message: "We're receiving a lot of proposals right now and can't send another confirmation email yet. Please try again in about an hour.", context: "server message: proposal form" }),
  "apply.tooMany": msg({ message: "We've already received five proposals from this connection in the last hour, so we can't take another one yet. Nothing you wrote is lost on this page. Please try again in about an hour, or send from a different connection.", context: "server message: proposal form" }),
  "apply.tooManyForAddress": msg({ message: "This email address already has three proposals waiting today. Check your inbox for the confirmation links, or try again tomorrow.", context: "server message: proposal form" }),
  "apply.tooManyOpens": msg({ message: "That link has been opened many times from this connection. Please wait about an hour and try again.", context: "server message: proposal, the link in the confirmation email" }),
  "apply.tooManyTries": msg({ message: "That's a lot of tries from this connection in a short while. Please wait about an hour and try again.", context: "server message: proposal form" }),
  "apply.vetoCarriesReasonSayWhat": msg({ message: "A veto carries a reason. Say what you saw, so the village can answer it.", context: "server message: apply due" }),
};
