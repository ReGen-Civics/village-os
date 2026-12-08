/**
 * A PROMOTED VISITOR KEEPS WHAT THEY FILLED OUT (the lead, 7 Dec 2026). When a steward admits a visitor
 * (POST /api/admin/visitors/invitations/promote, server/routes/visitorProfile.ts), the look they kept on their
 * address (shared/visitorLook.ts) moves into the member's own records, and the visitor's copy goes:
 *
 * - their roots become their characters, the lead first, so it fronts their sheet when they had none;
 * - their bio becomes the member's bio, when the member's is empty (an existing account keeps its own words);
 * - their photo becomes the lead character's own portrait, PRIVATE until they publish it, when they had no
 *   portrait for that class yet. Otherwise the visitor's photo file goes with the look;
 * - their Gene Keys become the member's, HIDDEN, when the member had none: a visitor's lines were never shown to
 *   anyone, and showing them is the new member's own choice on their own profile.
 *
 * Never throws: a promotion has already admitted the member when this runs, and a look that did not carry is
 * a profile they fill out again, never a failed join.
 */
import type { Pool } from "mysql2/promise";
import { addCharacter } from "./characters";
import { villageId } from "./economy";
import { portraitFor, upsertPortrait } from "../repos/characterPortraits";
import { ownGeneKeys, parseSave, saveGeneKeys } from "./geneKeys";
import { lookAt, releasePhoto } from "../repos/visitorLooks";
import { forgetLookAt } from "../routes/visitorLook";

export interface LookCarried {
  roots: number;
  bio: boolean;
  photo: boolean;
  geneKeys: boolean;
}

export async function carryLookToMember(
  pool: Pool,
  emailKey: string,
  memberId: string,
  accounts: { update(id: string, mutate: (m: any) => void): Promise<any | null> },
): Promise<LookCarried> {
  const out: LookCarried = { roots: 0, bio: false, photo: false, geneKeys: false };
  try {
    const look = await lookAt(pool, emailKey);
    if (!look) return out;
    for (const r of look.roots) {
      const added = await addCharacter(pool, villageId(), memberId, { archetypeKey: r.archetypeKey, presentation: r.presentation, tone: r.tone });
      if (added.ok) out.roots += 1;
    }
    if (look.bio) {
      await accounts.update(memberId, (m: any) => {
        if (!String(m.bio ?? "").trim()) {
          m.bio = look.bio;
          out.bio = true;
        }
      });
    }
    const lead = look.roots[0];
    if (look.photo && lead && !(await portraitFor(pool, villageId(), memberId, lead.archetypeKey))) {
      await upsertPortrait(pool, {
        id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        villageId: villageId(),
        userId: memberId,
        archetypeKey: lead.archetypeKey,
        fileName: look.photo,
        source: "uploaded",
        width: null,
        height: null,
        bytes: null,
      });
      out.photo = true;
    }
    if (look.gk && !(await ownGeneKeys(pool, memberId))) {
      // The member's own check, and then hidden: the visitor never chose to show them to anyone.
      const save = parseSave({ chart: look.gk.chart, source: look.gk.source, visibility: "hide", maia: false, signs: { sun: look.gk.sun, moon: look.gk.moon, rising: look.gk.rising } });
      if (save.ok) out.geneKeys = !!(await saveGeneKeys(pool, memberId, save));
    }
    // The look now lives on the member. The file goes with it only when nothing took it over.
    if (out.photo) await releasePhoto(pool, emailKey);
    await forgetLookAt(pool, emailKey);
  } catch (e) {
    console.error("[visitor] a promoted visitor's profile did not carry over", e);
  }
  return out;
}
