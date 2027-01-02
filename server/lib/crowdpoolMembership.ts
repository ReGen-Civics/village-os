/**
 * THE CROWDPOOL'S MEMBERSHIP SIGNING (lane ECON; constitution II.18: Voice is earned ONLY by people who signed the
 * membership agreement). The crowdpool's own page signs the village's membership letter for a signed-in member with
 * the same alignment the letter page's signing writes (`alignSigning`, server/lib/membershipLetter.ts), which is what
 * `hasSignedMembership` reads before any Voice mint. No submission is written: the alignment is the signing, and the
 * inbox stays for what a person must read.
 *
 * A member who already holds an in-force alignment with the letter AS IT STANDS NOW is not signed again. A member
 * whose in-force letter is an older version aligns again, and the new letter supersedes theirs, as a second signing
 * on the letter page does.
 *
 * Never holds a connection while it asks the pool for another: the reads run on the pool before the transaction,
 * the alignment on its own connection, and the seal on the pool after that connection is released.
 */
import { randomUUID } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { MEMBERSHIP, readMembershipRef, type ServedLetter } from "../../shared/membershipLetter";
import { civilDateKey } from "../../shared/lunar";
import { textsForParty } from "../repos/alignments";
import { viewTexts } from "./alignmentSubjects";
import { alignSigning, sealLetter } from "./membershipLetter";

/** The letter version of the member's in-force membership alignment, or null when they hold none. */
export async function signedLetterVersion(pool: Pool, userId: string, now: Date = new Date()): Promise<string | null> {
  const id = String(userId ?? "").trim();
  if (id === "") return null;
  const texts = (await textsForParty(pool, id)).filter((t) => t.subjectType === MEMBERSHIP);
  if (texts.length === 0) return null;
  const views = await viewTexts(pool, texts, civilDateKey(now, "UTC"), "UTC", now);
  const held = views.find((v) => v.derived.state === "in-force" && v.alignments.some((a) => a.userId === id));
  return held ? readMembershipRef(held.text.subjectRef)?.letterVersion ?? null : null;
}

/** Sign the letter as it stands for a signed-in member, once. `duplicate` when they already hold this version. */
export async function signMembershipLetter(
  pool: Pool,
  input: { userId: string; letter: ServedLetter; now: Date },
): Promise<{ duplicate: boolean; textId: string | null }> {
  const userId = String(input.userId ?? "").trim();
  if (userId === "") throw Object.assign(new Error("a signing names its member"), { code: "CP_NO_MEMBER" });
  if ((await signedLetterVersion(pool, userId, input.now)) === input.letter.version) return { duplicate: true, textId: null };
  const conn = await pool.getConnection();
  let textId: string;
  try {
    await conn.beginTransaction();
    // `cp-` and a UUID: the letter's reference (version, a colon, this id) stays within its 64 characters.
    const aligned = await alignSigning(conn, { letter: input.letter, signingId: `cp-${randomUUID()}`, userId, now: input.now });
    textId = aligned.textId;
    await conn.commit();
  } catch (e) {
    try { await conn.rollback(); } catch { /* already rolled back */ }
    throw e;
  } finally {
    conn.release();
  }
  // Sealed now when the village can sign; the hourly sweep seals it otherwise.
  await sealLetter(pool, textId, input.now).catch((err) => console.error(`[crowdpool] membership letter ${textId} is not sealed yet:`, err));
  return { duplicate: false, textId };
}
