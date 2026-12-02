/**
 * A TICKED YES TO LETTERS, RECORDED ONCE THE ADDRESS IS CONFIRMED (the lead, 1 Dec 2026; shared/proposalLettersYes.ts).
 *
 * The role proposal form's tick is kept on the proposal when it is sent. It becomes a yes to letters for the address
 * only when the address answers its confirmation link, so nobody signs somebody else's address up by typing it into a
 * form. The yes is the post office's own answer (`comms_permissions`, kind letters, basis asked), which every letter's
 * count and stop link already read; its evidence is the words shown, the language, the proposal, and both moments.
 *
 * An answer already on file for the address is never overwritten: a person who stopped letters, or said no, stays as
 * they are. Unticked, nothing is written here at all.
 */
import { randomBytes } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { emailKeyOf } from "../../shared/comms/address";
import type { LettersYes } from "../../shared/proposalLettersYes";
import { contactByEmailKey, upsertContact } from "../repos/commsContacts";
import { permissionRow, upsertPermission } from "../repos/commsPermissions";

/** Where the yes was given, as the address book records it. */
export const LETTERS_YES_SOURCE = "role_proposal";

/**
 * Record a confirmed proposal's ticked yes. Answers what happened: `recorded`, `kept` (an answer was already on file),
 * or `none` (unticked, or no address).
 */
export async function recordLettersYes(
  pool: Pool,
  p: { id: string; name: string | null; email: string | null; body: { lettersYes?: LettersYes } },
  confirmedAt: Date,
): Promise<"recorded" | "kept" | "none"> {
  const yes = p.body.lettersYes;
  const key = emailKeyOf(String(p.email ?? ""));
  if (!yes || !key) return "none";
  const contact = await contactByEmailKey(pool, key);
  const contactId =
    contact?.id ??
    (await upsertContact(pool, { id: `ct_${randomBytes(12).toString("hex")}`, emailKey: key, email: String(p.email), name: p.name, userId: null, source: LETTERS_YES_SOURCE, timezone: null })).id;
  if (await permissionRow(pool, contactId, "letters")) return "kept";
  await upsertPermission(pool, {
    contactId,
    kind: "letters",
    state: "yes",
    basis: "asked",
    source: LETTERS_YES_SOURCE,
    evidence: { words: yes.words, locale: yes.locale, proposalId: p.id, tickedAt: yes.at, confirmedAt: confirmedAt.toISOString() },
  });
  return "recorded";
}
