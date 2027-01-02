/**
 * HAS THIS MEMBER SIGNED THE MEMBERSHIP AGREEMENT? The one answer every Voice
 * mint asks first (constitution II.18, amended 2026-11-09; voice-from-money
 * spec US10.1).
 *
 * Rye, 2026-11-09: "Voice can be earned ONLY by people who have signed the
 * membership agreement." True when the member holds a CURRENT, unended
 * alignment on a membership subject text: a membership letter they aligned
 * with by their own click (PR9's signing, `alignSigning` in
 * server/lib/membershipLetter.ts), in force and not superseded or ended.
 *
 * What is NOT a signing, on purpose (clarify C13): `membershipGranted`, the
 * admin's grant on accepting an application, and a legacy signing that wrote no
 * text. Each of those is somebody else's act or no text at all; neither is the
 * member's own alignment with the words.
 *
 * Imports no route module, so any mint path may call it.
 */
import type { Pool } from "mysql2/promise";
import { MEMBERSHIP } from "../../shared/membershipLetter";
import { civilDateKey } from "../../shared/lunar";
import { textsForParty } from "../repos/alignments";
import { viewTexts } from "./alignmentSubjects";

export async function hasSignedMembership(pool: Pool, userId: string, now: Date = new Date()): Promise<boolean> {
  const id = String(userId ?? "").trim();
  if (id === "") return false;
  const texts = (await textsForParty(pool, id)).filter((t) => t.subjectType === MEMBERSHIP);
  if (texts.length === 0) return false;
  const views = await viewTexts(pool, texts, civilDateKey(now, "UTC"), "UTC", now);
  return views.some((v) => v.derived.state === "in-force" && v.alignments.some((a) => a.userId === id));
}
