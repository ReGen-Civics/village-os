/**
 * THE WORDS THE SERVER'S REFUSALS SAY, in the reader's language (phase 2a of the no-hard-coded-English effort).
 *
 * A refusal the server sends carries `{ error, code, values? }` (server/lib/refuse.ts). `error` is the English,
 * and it never moves, so an older reader or an outside client reads what it always read. `code` names one of the
 * messages below, and the page draws that message through `i18n._` (client/src/lib/serverWords/install.ts), so
 * these are ordinary Lingui messages: Spanish has them, and Edit words finds them like any other words. A code
 * this table does not know shows `error`, so a server ahead of its client never shows a blank.
 *
 * THE ENGLISH IS WRITTEN ON BOTH SIDES ON PURPOSE, because the server's copy is the fallback. The test beside
 * this file (serverWords.test.ts) fails when a `refuse(` call in server/ names a code that is not here, when a
 * code here has no call, or when the two English texts differ, so drift is a red test and not a silent gap.
 * `{name}` is a value the server sends in `values`.
 *
 * This file loads on the first refusal that has a code, and never with a page: it is imported lazily
 * (install.ts), so it adds nothing to a first view.
 */
// A value import of the runtime: precompileEnglish compiles the messages of a file that imports it and skips one
// that only uses `msg` (client/src/config/navWords.ts says the same).
import { i18n as appI18n, type I18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const SERVER_WORDS: Readonly<Record<string, MessageDescriptor>> = {
  // Signing in and signing up.
  "auth.login.missing": msg({ message: "Missing email or password", context: "server message: sign-in" }),
  "auth.tooMany": msg({ message: "Too many attempts. Try again in a few minutes.", context: "server message: sign-in and sign-up, too many tries" }),
  "auth.login.invalid": msg({ message: "Invalid credentials", context: "server message: sign-in" }),
  "auth.register.missing": msg({ message: "Missing required fields", context: "server message: sign-up" }),
  "auth.password.short": msg({ message: "Choose a password of at least 8 characters.", context: "server message: sign-up" }),
  "auth.password.long": msg({ message: "Choose a password under 200 characters.", context: "server message: sign-up" }),
  "auth.name.needed": msg({ message: "Add your name.", context: "server message: sign-up" }),
  "auth.name.long": msg({ message: "Keep your name under 120 characters.", context: "server message: sign-up" }),
  "auth.register.badAddress": msg({ message: "That address cannot hold an account. Sign up with the address you read your mail at.", context: "server message: sign-up" }),
  "auth.register.exists": msg({ message: "Email already exists", context: "server message: sign-up" }),

  // The proposal form and its confirmation link.
  "apply.notSent": msg({ message: "We couldn't send the confirmation email just now. Try again later.", context: "server message: proposal form" }),
  "apply.tooManyTries": msg({ message: "That's a lot of tries from this connection in a short while. Please wait about an hour and try again.", context: "server message: proposal form" }),
  "apply.closed": msg({ message: "This page isn't taking proposals right now.", context: "server message: proposal form" }),
  "apply.noCurrentSeason": msg({ message: "The village has no season running right now, so there's nothing to propose for this moon. Check back soon.", context: "server message: proposal form" }),
  "apply.noSeason": msg({ message: "The village hasn't set its next season yet, so there's nothing to propose for right now. Check back soon.", context: "server message: proposal form" }),
  "apply.tooMany": msg({ message: "We've already received five proposals from this connection in the last hour, so we can't take another one yet. Nothing you wrote is lost on this page. Please try again in about an hour, or send from a different connection.", context: "server message: proposal form" }),
  "apply.tooManyForAddress": msg({ message: "This email address already has three proposals waiting today. Check your inbox for the confirmation links, or try again tomorrow.", context: "server message: proposal form" }),
  "apply.tooBusy": msg({ message: "We're receiving a lot of proposals right now and can't send another confirmation email yet. Please try again in about an hour.", context: "server message: proposal form" }),
  "apply.tooManyOpens": msg({ message: "That link has been opened many times from this connection. Please wait about an hour and try again.", context: "server message: proposal, the link in the confirmation email" }),
  "apply.confirmGone": msg({ message: "That link has run out or was already used. If you opened it before, your proposal is already with us, and the email we sent then has the link to its page. If not, send your proposal again and open the new link within 48 hours.", context: "server message: proposal, the link in the confirmation email" }),

  // Claiming and turning in a quest.
  "quest.notFound": msg({ message: "Quest not found", context: "server message: quest board" }),
  "quest.claim.closed": msg({ message: "This quest is closed, so it is not taking new claims. The board has others open.", context: "server message: quest claim" }),
  "quest.claim.stage": msg({ message: "This quest opens at the {stage} stage. Keep walking the path and it will unlock.", context: "server message: quest claim" }),
  "quest.claim.role": msg({ message: "This quest is reserved for {role}. Ask a founder about joining.", context: "server message: quest claim" }),
  "quest.claim.already": msg({ message: "Already claimed", context: "server message: quest claim" }),
  "quest.submit.evidence": msg({ message: "Share a link or a few words as evidence of your work", context: "server message: quest turn-in" }),
  "quest.submit.noClaim": msg({ message: "No active claim for this quest", context: "server message: quest turn-in" }),
  "quest.submit.stepOwed": msg({ message: "Step {step} needs something from you before you turn this in.", context: "server message: quest turn-in" }),
  "quest.submit.stepsOwed": msg({ message: "Steps {steps} need something from you before you turn this in.", context: "server message: quest turn-in" }),

  // Voting.
  "ballot.vote.choice": msg({ message: "A vote is yes, no, or abstain", context: "server message: voting" }),
  "ballot.vote.noBallot": msg({ message: "No such ballot", context: "server message: voting" }),
  "ballot.vote.ended": msg({ message: "The voting period has ended. Votes are locked until a human closes the ballot", context: "server message: voting" }),
  "ballot.vote.consentReason": msg({ message: "A no in consent mode is an objection, and an objection carries its reasoning. Say why", context: "server message: voting" }),
  "ballot.vote.outsideElectorate": msg({ message: "You are outside this ballot's electorate, so this vote is not open to you", context: "server message: voting" }),
  "ballot.vote.warning": msg({ message: "A warning on your account is holding voting back at the moment, so you were not on the roll when this vote opened", context: "server message: voting" }),
  "ballot.vote.notOnRoll": msg({ message: "You are not on this ballot's roll. Voting is not open to your account at the moment, so you were not on the roll when this vote opened", context: "server message: voting" }),
  "ballot.vote.rollFrozen": msg({ message: "You are not on this ballot's roll. It froze when this vote opened and you were not on it then. A vote opened from now on takes the roll as it stands at that moment", context: "server message: voting" }),

  // Sending appreciation.
  "appreciation.send.noHandle": msg({ message: "No villager with that handle. A member's handle sits under their name on their profile page.", context: "server message: sending appreciation" }),
  "appreciation.send.wholeAmounts": msg({ message: "Send {token} in whole amounts, such as {examples}.", context: "server message: sending appreciation" }),
  "appreciation.send.needRecipient": msg({ message: "Recipient and a positive amount are required", context: "server message: sending appreciation" }),
  "appreciation.send.needWords": msg({ message: "A few words of appreciation are required", context: "server message: sending appreciation" }),
  "appreciation.send.noMemberId": msg({ message: "No member here with that id", context: "server message: sending appreciation" }),
  "appreciation.send.noMemberEmail": msg({ message: "No member found with that email", context: "server message: sending appreciation" }),
  "appreciation.send.toOthers": msg({ message: "Send {token} to others", context: "server message: sending appreciation" }),
  "appreciation.send.example": msg({ message: "That is a standing example, not a member. Appreciation flows to real people.", context: "server message: sending appreciation" }),
  "appreciation.send.budgetLocked": msg({ message: "Your sending budget unlocks as you progress on the path", context: "server message: sending appreciation" }),
  "appreciation.send.budgetLeft": msg({ message: "Only {left} left in your budget this cycle", context: "server message: sending appreciation" }),
  "appreciation.send.acknowledged": msg({ message: "You have already acknowledged this", context: "server message: sending appreciation" }),
  "appreciation.send.noMember": msg({ message: "No such member", context: "server message: sending appreciation" }),
};

/**
 * The refusal `code` in the reader's language, or null for a code this table does not know (the caller then
 * shows the server's own English). `runtime` is the app's i18n; a test passes its own.
 */
export function serverWord(code: string, values?: Record<string, string | number>, runtime: I18n = appI18n): string | null {
  if (!Object.prototype.hasOwnProperty.call(SERVER_WORDS, code)) return null;
  if (runtime === appI18n) remember(code, values);
  return runtime._({ ...SERVER_WORDS[code], values });
}

/** The values a message may name: strings and numbers, whatever else the server sent is dropped. */
function plainValues(values: unknown): Record<string, string | number> | undefined {
  if (!values || typeof values !== "object") return undefined;
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(values)) if (typeof v === "string" || typeof v === "number") out[k] = v;
  return out;
}

/**
 * The same response with `error` replaced by the message for the body's `code`, in the reader's language, and
 * everything else as it was; the response itself when the code is unknown or the words are the server's own.
 */
export function wordedResponse(res: Response, body: { error: string; code: string; values?: unknown }): Response {
  const said = serverWord(body.code, plainValues(body.values));
  if (said === null || said === body.error) return res;
  const headers = new Headers(res.headers);
  // The body is a new, plain one: a length or an encoding that described the old bytes would lie about it.
  headers.delete("content-length");
  headers.delete("content-encoding");
  const next = new Response(JSON.stringify({ ...body, error: said }), { status: res.status, statusText: res.statusText, headers });
  for (const key of ["url", "redirected"] as const) Object.defineProperty(next, key, { value: res[key] });
  return next;
}

/**
 * EDIT WORDS CAN FIND A REFUSAL, WHENEVER IT WAS DRAWN.
 *
 * The words index (client/src/i18n/wordsIndex.ts) learns a message when it passes through the app's one i18n
 * instance, and `serverWord` above goes through that instance, so a refusal drawn while edit mode is on is already
 * recorded. But the refusal is drawn once, at fetch time, and then lives on the page as plain text: a refusal shown
 * before edit mode was switched on, or one the index forgot at a page change, would never be drawn again. So the last
 * few are kept here and drawn again whenever the instance announces a change, which is what switching edit mode on
 * and a page change both do (runtime.tsx `setWordsTap`, wordsIndex.ts `onPageChange`). With no tap that redraw
 * records nothing and costs a handful of messages. The listener is put on the first time a refusal is drawn, so a
 * page that is never refused carries none.
 */
const KEPT = 12;
const drawn = new Map<string, { code: string; values?: Record<string, string | number> }>();
let listening = false;

function remember(code: string, values?: Record<string, string | number>): void {
  const key = JSON.stringify([code, values ?? null]);
  drawn.delete(key);
  drawn.set(key, { code, values });
  if (drawn.size > KEPT) drawn.delete(drawn.keys().next().value as string);
  if (!listening) {
    listening = true;
    appI18n.on("change", () => {
      drawn.forEach((d) => appI18n._({ ...SERVER_WORDS[d.code], values: d.values }));
    });
  }
}
