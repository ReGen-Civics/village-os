/**
 * Account recovery: the one route that can put a member back into a village
 * they are locked out of.
 *
 * MOVED OUT OF server/index.ts BY THIS LANE, unchanged in shape and registered
 * at exactly the point it used to sit, because Express matches in registration
 * order. Two things came with the move:
 *
 *  1. The eligibility rule is now `maySendSetPasswordLink` in
 *     server/lib/oauthAccounts.ts, which is a unit test instead of a truthiness
 *     check on a password hash. That check was the bug: an account that never
 *     set a password got the success message and no email, on every attempt,
 *     forever. Read the reasoning there.
 *  2. A send that did not send is now logged. `sendResendEmail` RETURNS a
 *     result and only throws on an unexpected fault, so the try/catch this
 *     route already had could never see the ordinary failure: no provider
 *     configured, no sender address, an address the provider would not take.
 *     Every one of those left a member waiting for a letter that was never
 *     posted, with nothing in the log to find. The response is unchanged.
 *
 * WHAT DID NOT CHANGE, and must not. Every caller gets one identical 200:
 * unknown address, example identity, tombstone, claim-pending account and
 * ordinary reset are indistinguishable from outside. That is the
 * account-enumeration defence, and it survives the fix because the fix changes
 * which letter is SENT and never what is ANSWERED.
 */
import type { Express, Request, Response } from "express";
import { makeSetPasswordToken } from "../lib/memberTokens";
import { maySendSetPasswordLink } from "../lib/oauthAccounts";
import { languageOfMember } from "../lib/mailLanguage";
import type { MailLanguage } from "../../shared/mailLanguage";
import { passwordMailWords } from "../../shared/passwordMailWords";
import { refuse } from "../lib/refuse";

/** What this module reaches. The complete list. */
export interface RecoveryDeps {
  authSecret: string;
  members: { byEmail(email: string): Promise<any | null>; all(): Promise<any[]> };
  /** True when the caller has already spent its budget. */
  overLimit(bucket: string, max: number, windowMs: number): Promise<boolean>;
  clientIp(req: Request): string;
  /** The live game variable for the per-IP hourly ceiling. */
  resetPerIpHourly(): number;
  sendEmail(opts: {
    to: string[];
    subject: string;
    html: string;
    /** What made it, for Sent mail: `auth.reset` or `auth.first_password`. */
    origin?: string;
  }): Promise<{ sent: boolean; reason?: string }>;
  escapeHtml(s: string): string;
  /** Where this village lives, for the absolute link in the letter. */
  origin(): string;
  projectName(): string;
  recordAudit(text: string, userId: string): void;
  /** Whether the village can send an email at all: a provider key and a sender. Absent reads as yes. */
  sendsEmail?(): boolean;
  /**
   * The account an EXTRA address belongs to, and the address as it was proved
   * (0430). Optional: a village before 0430, or a test, has none.
   */
  attachedAddress?(email: string): Promise<{ userId: string; email: string } | null>;
}

/**
 * WHERE A RESET LETTER GOES: the address that asked, as the account holds it.
 *
 * Typed at the main address, the main address. Typed at an extra address the
 * member proved (0430), that extra address, because essential mail goes to the
 * mailbox that asked for it. Never what was typed: `users.email` and
 * `member_emails.email` compare case- and accent-insensitively, so `wrén@`
 * finds the account held at `wren@`, and a letter sent to the typed form would
 * hand a reset link to a different mailbox. Anything unexpected falls back to
 * the main address, which is where the letter always went.
 */
export async function recoveryAddress(
  deps: Pick<RecoveryDeps, "attachedAddress">,
  user: { id: string; email: string },
  typed: string,
): Promise<string> {
  if (String(user.email).trim().toLowerCase() === typed.trim().toLowerCase()) return user.email;
  const extra = deps.attachedAddress ? await deps.attachedAddress(typed).catch(() => null) : null;
  return extra && extra.userId === user.id ? extra.email : user.email;
}

/**
 * WHETHER THIS VILLAGE CAN STILL BE CLAIMED: true while no member holds the
 * founder or admin role, the same test `POST /api/admin/bootstrap` makes
 * before it will spend the bootstrap password. The home page reads it so a
 * founder who has just deployed can find `/claim` at all (the founder-path
 * pass of 2026-11-01 found the front door never pointed there).
 *
 * It says nothing an attacker can use: claiming still needs the bootstrap
 * password and stays throttled, and the answer flips to false for good the
 * moment a founder exists.
 */
export function claimOpen(all: readonly { role?: unknown }[]): boolean {
  return !all.some((u) => u?.role === "admin" || u?.role === "founder");
}

/** Send one recovery letter and log a send that did not send. Never throws. */
export async function sendRecoveryLetter(
  deps: Pick<RecoveryDeps, "sendEmail">,
  user: { id: string; email: string },
  kind: string,
  letter: { origin: string; subject: string; html: string },
): Promise<void> {
  try {
    const mail = await deps.sendEmail({ to: [user.email], subject: letter.subject, html: letter.html, origin: letter.origin });
    if (!mail.sent) {
      // The member has a 200 in their browser and no letter on the way. On a village that sends no email the answer says so.
      // Somebody has to be able to find that, and the reason names the
      // setting to fix.
      console.error(
        `[auth] recovery email NOT SENT for ${user.id} (${kind}): reason=${mail.reason ?? "unknown"}. ` +
          "No link was sent.",
      );
    }
  } catch (e) {
    console.error(`[auth] recovery email FAILED for ${user.id}: the member got a 200 and no link`, e);
  }
}

/** Which set-password letter. Each says a different fact, so each has its own first line. */
export type PasswordLetterKind = "reset" | "first_password" | "founder_claim" | "founder_created" | "founder_way_back" | "admin_link";

const PASSWORD_LETTER_ORIGIN: Record<PasswordLetterKind, string> = {
  reset: "auth.reset",
  first_password: "auth.first_password",
  founder_claim: "auth.founder_claim",
  founder_created: "auth.founder_claim",
  founder_way_back: "auth.founder_claim",
  admin_link: "auth.admin_password_link",
};

/**
 * EVERY LETTER THAT CARRIES A SET-PASSWORD LINK, built in one place (the coordinator, 26 Nov 2026: "one builder,
 * not four"): the member's reset and first password here, and the founder's claim, a new founder account, the
 * emergency claim and an administrator's link in server/index.ts. In the reader's language (shared/passwordMailWords.ts); English is
 * exactly what each letter said before. `village` and `url` arrive as plain text and are escaped here.
 */
export function passwordLetter(
  kind: PasswordLetterKind,
  i: { escapeHtml(s: string): string; village: string; url: string; lang?: MailLanguage; /** For the emergency claim alone. */ old?: OldPassword },
): { origin: string; subject: string; html: string } {
  const W = passwordMailWords(i.lang);
  const village = i.escapeHtml(i.village);
  const url = i.escapeHtml(i.url);
  const link = (words: string, expiry: string) => `<p><a href="${url}">${words}</a> ${expiry}.</p>`;
  const paste = `<p>${W.paste(url)}</p>`;
  const notYou = `<p>${W.notYou}</p>`;
  const origin = PASSWORD_LETTER_ORIGIN[kind];
  switch (kind) {
    case "reset":
      return { origin, subject: W.reset.subject, html: [`<p>${W.reset.asked(village)}</p>`, link(W.setNew, W.expiresOnce), paste, notYou].join("\n") };
    case "first_password":
      return { origin, subject: W.first.subject, html: [`<p>${W.first.none(village)}</p>`, link(W.setYours, W.expiresOnce), paste, notYou].join("\n") };
    case "founder_claim":
      return { origin, subject: W.founderClaim.subject, html: [link(W.setYours, W.expires), paste].join("\n") };
    case "founder_created":
      return { origin, subject: W.founderMade.subject, html: [`<p>${W.founderMade.made(village)}</p>`, link(W.setYours, W.expires), paste].join("\n") };
    case "founder_way_back": {
      // `notYou` says nothing has changed and may be ignored. Here somebody holds a link, so the letter says what ends it.
      const old = i.old && i.old !== "none" ? ` ${W.founderWayBack[i.old]}` : "";
      return { origin, subject: W.founderWayBack.subject, html: [`<p>${W.founderWayBack.made(village)}${old}</p>`, link(W.setNew, W.expiresOnce), paste, `<p>${W.founderWayBack.notYou}</p>`].join("\n") };
    }
    case "admin_link":
      return { origin, subject: W.adminLink.subject, html: [`<p>${W.adminLink.sent(village)}</p>`, link(W.setNew, W.expiresOnce), paste].join("\n") };
  }
}

/**
 * THE EMERGENCY CLAIM (`POST /api/admin/bootstrap` once a village has a founder), decided here and used by the route.
 * The caller has given the server's own ADMIN_PASSWORD by then, or the route has refused.
 *
 * WHY. docs/PROVISIONING.md promises a locked-out founder this way back in. The claim used to answer success and give
 * no link to a founder who had a password and had forgotten it, and "forgot password" needs an email a village may not
 * send. The lead, asked on 28 December 2026 "May a locked-out founder get back in with the server's emergency
 * password?": "Yes, build it".
 *
 * `mayClaim`: the first claim is open to the address the caller names. After it, only to the one address the server
 * names in BREAK_GLASS_ADMIN_EMAIL, and to nobody on a server that names none.
 */
export function mayClaim(i: { bootstrapped: boolean; address: string; breakGlass: string }): boolean {
  if (!i.address) return false;
  return !i.bootstrapped || (i.breakGlass !== "" && i.address === i.breakGlass);
}

/**
 * The letter that goes with a claim, or null when there is no link to give.
 *
 * The first claim gives a link to a new account and to one without a password: a founder who has one signs in. The
 * emergency claim always gives one, and its letter names the emergency password whatever account it found or made. A
 * password that was never confirmed from its address ends with the claim itself (`raiseToFounder`), and the letter
 * says so.
 *
 * The link works once and for an hour, and using it signs every session out and ends every other link. Each use of
 * the emergency claim is on record before a link exists. The letter goes out when the village sends email.
 */
export function claimLetterFor(i: { bootstrapped: boolean; isNew: boolean; hadPassword: boolean; hasPassword: boolean }): ClaimLetter | null {
  if (!i.bootstrapped) return i.isNew ? { kind: "founder_created" } : i.hasPassword ? null : { kind: "founder_claim" };
  return { kind: "founder_way_back", old: i.isNew ? "newAccount" : i.hasPassword ? "works" : i.hadPassword ? "ended" : "none" };
}
export interface ClaimLetter {
  kind: "founder_claim" | "founder_created" | "founder_way_back";
  old?: OldPassword;
}
/** What became of the old password at an emergency claim: it works, it ended, there was none, or there was no account. */
export type OldPassword = "works" | "ended" | "none" | "newAccount";

/** What "forgot password" answers, to every address alike, on a village that sends no email. */
export const NO_EMAIL_ANSWER =
  "This village sends no email yet, so no link can reach you. Ask an admin to set up email, then try again here. A founder who runs the server can use the emergency claim at /claim.";

export function register(app: Express, deps: RecoveryDeps): void {
  app.get("/api/auth/claim-status", async (_req: Request, res: Response) => {
    res.json({ open: claimOpen(await deps.members.all()) });
  });

  app.post("/api/auth/forgot-password", async (req: Request, res: Response) => {
    // The same for every address. Where the village sends no email it says that, which is about the village and never
    // about the address; the request goes the same way, so Sent mail still shows the letter that did not go.
    const sameAnswer =
      deps.sendsEmail && !deps.sendsEmail()
        ? { success: true, sendsEmail: false, message: NO_EMAIL_ANSWER }
        : { success: true, message: "If an account exists for that address, a link to set a new password is on its way." };
    if (await deps.overLimit(`forgot:${deps.clientIp(req)}`, Math.max(1, deps.resetPerIpHourly()), 60 * 60 * 1000)) {
      return refuse(res, 429, "auth.tooMany", "Too many attempts. Try again in a few minutes.");
    }
    const email = String(req.body?.email ?? "").trim();
    if (!email) return refuse(res, 400, "auth.emailAddressRequired", "An email address is required");
    // Per-address bucket too: without it, one address can be mail-bombed
    // from a pool of IPs.
    if (await deps.overLimit(`forgot-acct:${email.toLowerCase()}`, 5, 60 * 60 * 1000)) {
      return res.json(sameAnswer);
    }
    const user = await deps.members.byEmail(email);
    const verdict = maySendSetPasswordLink(user);
    if (verdict.send) {
      // The token is bound to the member's tokenVersion, which setting a
      // password bumps, so it works once, for the claim case as much as the
      // reset. Nothing derived from the password rides in it.
      const claim = makeSetPasswordToken(deps.authSecret, user.id, user.tokenVersion ?? 0);
      const claimUrl = `${deps.origin()}/set-password?token=${encodeURIComponent(claim)}`;
      // Two letters, because the two states are different facts and a member
      // who never had a password should not be told somebody asked to change
      // it. Which one arrives is visible only inside the mailbox, so this
      // says nothing to an anonymous caller. In the member's own language.
      const letter = passwordLetter(verdict.kind === "reset" ? "reset" : "first_password", {
        escapeHtml: deps.escapeHtml,
        village: deps.projectName(),
        url: claimUrl,
        lang: languageOfMember(user),
      });
      // IN THE BACKGROUND, never awaited (R110). Awaiting the provider made a
      // real account's answer slower than an unknown address's by one email
      // round trip, which told a stranger which addresses are members. The
      // answer below now leaves at the same moment for every address.
      void recoveryAddress(deps, user, email).then((to) => sendRecoveryLetter(deps, { id: user.id, email: to }, verdict.kind, letter));
      deps.recordAudit(
        verdict.kind === "reset" ? "auth:password-reset-requested" : "auth:claim-link-requested",
        user.id,
      );
    }
    res.json(sameAnswer);
  });
}
