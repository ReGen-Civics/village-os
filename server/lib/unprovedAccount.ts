/**
 * AN ACCOUNT THAT NEVER PROVED ITS ADDRESS, HANDED TO THE PERSON WHO DID.
 *
 * Promoting a portal visitor admits the account at the address the visitor proved
 * (server/routes/visitorProfile.ts). When that account neither proved the address nor is an accepted member
 * (`ownsItsAddress`, ./applicantAccount.ts), it passes to the visitor here first, the way an entrance code
 * and a Google sign-in already pass one on: in one locked write the password nobody proved ends, every
 * session with it, and the visitor's proof is recorded, with the agent reach ended around the write.
 *
 * WHAT IT WROTE ABOUT ITSELF GOES, because the visitor's own look moves in next
 * (./carryVisitorLook.ts) and fills only what is empty: the name, words, picture, paths, settings, wallet,
 * characters, portraits, Gene Keys, and the devices that receive its notices. What it did in the village
 * (thanks, posts, claims) stays on the account, as the record of what happened.
 *
 * Every step is safe to run twice.
 */
import fs from "node:fs";
import path from "node:path";
import type { Pool } from "mysql2/promise";
import { forgetPortraitsForMember, portraitFilesForMember } from "../repos/characterPortraits";
import { forgetCharactersForMember } from "../repos/playerCharacters";
import { ownsItsAddress } from "./applicantAccount";
import { proveAddress } from "./emailVerification";
import { forgetMemberGeneKeys } from "./geneKeys";
import { isUnclaimable } from "./oauthAccounts";

export interface HandOverDeps {
  update(id: string, mutate: (m: any) => void): Promise<any | null>;
  endReachAround?<T>(userId: string, change: () => Promise<T>): Promise<T>;
  recordAudit?(text: string, userId: string): void;
  uploadsDir?: string;
}

/** The account as the visitor's own, or null when it could not be handed over and nobody may be admitted on it. */
export async function handToProvedVisitor(pool: Pool, deps: HandOverDeps, account: any, visitor: { name: string; email: string; verifiedAt: Date }): Promise<any | null> {
  if (await ownsItsAddress(account, pool)) return account;
  if (!deps.endReachAround) return null;
  const id = String(account.id);
  let refused = false;
  const saved = await deps.endReachAround(id, () =>
    deps.update(id, (u: any) => {
      // Asked again under the lock: an account that proved the address meanwhile keeps everything.
      if ((refused = isUnclaimable(u) || !!u.emailVerifiedAt || !proveAddress(u, visitor.email, visitor.verifiedAt.toISOString()))) return;
      u.passwordHash = "";
      u.tokenVersion = (Number(u.tokenVersion) || 0) + 1;
      Object.assign(u, { name: visitor.name, bio: "", avatar: null, paths: [], journeys: {}, prefs: {}, contributions: [], walletAddress: null, walletVerifiedAt: null });
    }),
  );
  if (!saved || refused) return null;
  await pool.query("DELETE FROM push_subscriptions WHERE user_id = ?", [id]); // module-review-ok: the devices of whoever held the account before, one row set by user id, as the erasure ends them
  if (deps.uploadsDir) {
    for (const file of await portraitFilesForMember(pool, id)) fs.rmSync(path.join(deps.uploadsDir, path.basename(file)), { force: true });
  }
  await forgetPortraitsForMember(pool, id);
  await forgetCharactersForMember(pool, id);
  await forgetMemberGeneKeys(pool, id);
  deps.recordAudit?.("auth:unproved-account-handed-over", id);
  return saved;
}
