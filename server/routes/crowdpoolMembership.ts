/**
 * THE CROWDPOOL PAGE'S MEMBERSHIP CALLS (lane ECON, for lane MEMBER's page; II.18: only members who signed earn Voice).
 *
 *   GET  /api/crowdpool/membership        { signed, agreement: { version, url } | null }
 *   POST /api/crowdpool/membership/sign   { version } -> the same answer, after signing
 *
 * `signed` is the Voice rule's own answer (`hasSignedMembership`): an in-force alignment with a membership letter.
 * `agreement` is the letter as the village's inputs render it now: its version, which the page sends back to sign,
 * and the page that shows it whole. Null when it cannot be rendered.
 *
 * The signing aligns the member with the letter directly (server/lib/crowdpoolMembership.ts), the same alignment
 * the letter page writes. It signs only the version on the page now: a version that has changed since the page was
 * drawn is refused with the letter as it stands, so nobody aligns with words they did not see.
 *
 * Both routes mount behind `requireModule("crowdpool")` and answer only a signed-in member.
 */
import type { Express, NextFunction, Request, Response } from "express";
import type { Pool } from "mysql2/promise";
import { LETTER_VERSION, type LetterSource, type ServedLetter } from "../../shared/membershipLetter";
import { LOVE_LETTER_PAGE } from "../../shared/pageContent/loveLetter";
import { requireModule } from "../lib/modules";
import { currentLetter } from "../lib/membershipLetter";
import { hasSignedMembership } from "../lib/membershipSigned";
import { signMembershipLetter } from "../lib/crowdpoolMembership";

export interface MembershipRead {
  signed: boolean;
  agreement: { version: string; url: string | null } | null;
}

export interface CrowdpoolMembershipRouteDeps {
  getPool(): Pool;
  authedUser(req: Request): Promise<any | null>;
  /** The village's inputs now: `letterSourceFrom(mergedConfig(), contentRepo.get())`. */
  letterSource(): LetterSource;
  now(): Date;
  /** Whether a member has signed (the Voice rule's own answer). A test's stand-in, or `hasSignedMembership`. */
  signed?(userId: string, now: Date): Promise<boolean>;
  /** Sign the letter as it stands for a member. A test's stand-in, or `signMembershipLetter`. */
  sign?(input: { userId: string; letter: ServedLetter; now: Date }): Promise<{ duplicate: boolean }>;
}

export function registerCrowdpoolMembershipRoutes(app: Express, deps: CrowdpoolMembershipRouteDeps): void {
  const gate = requireModule("crowdpool");
  const withModule = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) =>
    gate(req, res, () => {
      fn(req, res).catch(next);
    });
  const signed = deps.signed ?? ((userId: string, now: Date) => hasSignedMembership(deps.getPool(), userId, now));
  const sign = deps.sign ?? ((input: { userId: string; letter: ServedLetter; now: Date }) => signMembershipLetter(deps.getPool(), input));

  /** The letter as it stands, or null when the village's inputs cannot render one. */
  const letterNow = (): ServedLetter | null => {
    try {
      return currentLetter(deps.letterSource());
    } catch (err) {
      console.error("[crowdpool] the membership letter could not be rendered:", err);
      return null;
    }
  };
  const agreementOf = (letter: ServedLetter | null): MembershipRead["agreement"] => (letter ? { version: letter.version, url: LOVE_LETTER_PAGE.path } : null);
  const readFor = async (user: any): Promise<MembershipRead> => ({
    signed: await signed(String(user.id), deps.now()),
    agreement: agreementOf(letterNow()),
  });

  app.get(
    "/api/crowdpool/membership",
    withModule(async (req, res) => {
      const user = await deps.authedUser(req);
      if (!user) return res.status(401).json({ error: "auth_required" });
      return res.json(await readFor(user));
    }),
  );

  app.post(
    "/api/crowdpool/membership/sign",
    withModule(async (req, res) => {
      const user = await deps.authedUser(req);
      if (!user) return res.status(401).json({ error: "auth_required" });
      const version = typeof req.body?.version === "string" ? req.body.version.trim() : "";
      if (!LETTER_VERSION.test(version)) return res.status(400).json({ error: "invalid_version" });
      const letter = letterNow();
      if (!letter) return res.status(409).json({ error: "letter_changed", agreement: null });
      if (version !== letter.version) return res.status(409).json({ error: "letter_changed", agreement: agreementOf(letter) });
      const done = await sign({ userId: String(user.id), letter, now: deps.now() });
      return res.json({ ...(await readFor(user)), duplicate: done.duplicate });
    }),
  );
}
