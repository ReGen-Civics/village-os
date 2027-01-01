/**
 * EVERY ADDRESS THAT IS AN ACCOUNT'S OWN, as the keys its rows are filed under: the main one once it counts as theirs
 * (`ownsItsAddress`, ./applicantAccount.ts), and each extra one they proved (0430), which is in the table only once its
 * code came back. An address somebody only typed is never here. A download of a member's data and the closing of an account
 * both read by these (./erasure.ts), so neither covers an address the other forgets.
 */
import type { Pool } from "mysql2/promise";
import { addressProofWords } from "../../shared/addressProofWords";
import { emailKeyOf } from "../../shared/comms/address";
import { recordsAtAddresses } from "../repos/addressRecords";
import { extrasFor } from "../repos/memberEmails";
import { ownsItsAddress, provedItsAddress } from "./applicantAccount";
import { languageOfMember } from "./mailLanguage";
import { isTheirSubmission } from "./submissionWords";

/** The extra addresses alone, whatever the main one is. */
export async function extraAddressesOf(pool: Pool, userId: string): Promise<string[]> {
  return (await extrasFor(pool, userId)).map((x) => emailKeyOf(x.email)).filter(Boolean);
}

/** Every address the account proved, the main one first. */
export async function provedAddressesOf(pool: Pool, user: { id: unknown; email?: unknown }): Promise<string[]> {
  const main = user.email && (await ownsItsAddress(user, pool)) ? emailKeyOf(String(user.email)) : "";
  return Array.from(new Set([main, ...(await extraAddressesOf(pool, String(user.id)))])).filter(Boolean);
}

/**
 * What was sent to the village from any of those addresses, for the member's own download: the forms sent signed out too.
 * The main address is read here once it is confirmed, for an admitted member as well: these are words and visits from
 * before anybody signed in. Until then it is left out, and `addressNote` says so and how to confirm it.
 */
export async function sentFromAddressesOf(pool: Pool, user: { id: unknown; email?: unknown; emailVerifiedAt?: string | null; passwordHash?: string | null; prefs?: unknown }, submissions: readonly any[]): Promise<Record<string, unknown>> {
  const confirmed = provedItsAddress(user);
  const emailKeys = confirmed ? await provedAddressesOf(pool, user) : await extraAddressesOf(pool, String(user.id));
  const forms = submissions.filter((s) => !s?.userId && isTheirSubmission(s, { userId: String(user.id), emailKeys }));
  const addressNote = confirmed || !user.email ? {} : { addressNote: addressProofWords(languageOfMember(user)).exported };
  return { ...addressNote, forms, ...(await recordsAtAddresses(pool, emailKeys)) };
}
