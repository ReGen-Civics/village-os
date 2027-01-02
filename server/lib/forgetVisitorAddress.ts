/**
 * WHAT ELSE GOES WITH A VISITOR'S ADDRESS (7 Dec 2026). Both deletes keyed on a visitor's address call this: the
 * visitor's own "delete my data" (DELETE /api/visitor/me, server/routes/visitorProfile.ts) and the admin's "forget
 * this address" (DELETE /api/admin/entrance/entries, server/routes/entrance.ts). Each route still clears the
 * entrance's own rows itself (entries, codes, the visitor profile); this takes the rest the address left:
 *
 * - every saved, unsent application at the address, with its files (server/routes/applicationDrafts.ts);
 * - the look they filled out (character, photo, bio, Gene Keys) and the photo's file (server/routes/visitorLook.ts);
 * - the visitor's key to the investor page (server/repos/investorAccess.ts);
 * - the name they left at a door that was not open yet (server/repos/rites.ts);
 * - their place on a camp's guest list, with every answer they gave (server/lib/camp.ts);
 * - the address book and everything comms keeps under the address (forgetCommsPerson, the same step member
 *   erasure runs), but only while no account is at the address. An account's own records go with that account's
 *   own erasure (server/lib/erasure.ts), never with a visitor's.
 */
import type { Pool } from "mysql2/promise";
import { emailKeyOf } from "../../shared/comms/address";
import { forgetCampPerson } from "./camp";
import { contactsForPerson, forgetCommsPerson, type CommsForgetCounts } from "../repos/commsPeople";
import { revokeAccess } from "../repos/investorAccess";
import { hasAccountAt } from "../repos/portalEntries";
import { forgetInterestAt } from "../repos/rites";
import { forgetDraftsAt } from "../routes/applicationDrafts";
import { forgetLookAt } from "../routes/visitorLook";

export interface VisitorAddressForgotten {
  /** Saved applications deleted, with their files. */
  drafts: number;
  /** Whether the look they filled out went, with its photo. */
  look: boolean;
  /** Whether a visitor's key to the investor page was closed. */
  investorKey: boolean;
  /** What comms forgot, or null when an account is at the address and its own erasure keeps that step. */
  comms: CommsForgetCounts | null;
}

export async function forgetVisitorAddress(pool: Pool, address: string, opts: { fileDir?: string; uploadsDir?: string } = {}): Promise<VisitorAddressForgotten> {
  const key = emailKeyOf(address);
  if (!key) return { drafts: 0, look: false, investorKey: false, comms: null };
  const drafts = "fileDir" in opts ? await forgetDraftsAt(pool, key, opts.fileDir) : await forgetDraftsAt(pool, key);
  const look = "uploadsDir" in opts ? await forgetLookAt(pool, key, opts.uploadsDir) : await forgetLookAt(pool, key);
  const investorKey = await revokeAccess(pool, { kind: "visitor", emailKey: key });
  await forgetInterestAt(pool, key);
  await forgetCampPerson(pool, { emailKey: key });
  const accountHere = (await hasAccountAt(pool, key)) || (await contactsForPerson(pool, { emailKeys: [key] })).some((c) => c.userId);
  const comms = accountHere ? null : await forgetCommsPerson(pool, { emailKeys: [key] });
  return { drafts, look, investorKey, comms };
}
