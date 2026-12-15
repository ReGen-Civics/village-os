/**
 * AN ACCEPTED APPLICANT'S PHOTO BECOMES THEIR PROFILE PICTURE (the lead, 14 Dec 2026, answering Technical Operations'
 * note 103 on #2410: "no, this can move to their profile - if they didn't become a member then clear"; and on 15 Dec,
 * answers 112 and 113, both "No": it does not start private, and it is not only the main character's).
 *
 * When a person whose application was accepted is a member, the photo they gave the application becomes the portrait
 * of each of their characters that has none, which is the picture their profile draws
 * (client/src/components/ProfileHero.tsx). As a promoted visitor's photo does (server/lib/carryVisitorLook.ts):
 *
 * - ONLY WHERE THEY HAVE NONE: a class that already holds a portrait of theirs keeps it. One they chose is never
 *   replaced.
 * - SHOWN LIKE ANY PROFILE PICTURE: each portrait it fills is published as it is written. The member can still change
 *   it or hide it, as they can any portrait.
 * - ONCE PER PICTURE: the application records that its photo was offered (`photoToProfile`). The first offer fills
 *   every empty portrait and is the claim, so two arrivals at the same moment carry it once. After that only a
 *   character added later is filled, so a portrait the member removes is never put back.
 * - ASKS NOTHING of them, and never fails a join: it runs after the account is theirs and swallows its own errors.
 * - A COPY PER PORTRAIT: the photo is re-encoded through the portrait path (metadata stripped, the portrait's own name
 *   and folder), one file for each, because hiding a portrait renames its file. The Gate's copy stays with the
 *   application and goes when the application goes. An applicant who never became a member is cleared as before
 *   (90 days); nothing here touches that.
 *
 * WHEN IT IS ASKED: when an accepted applicant's invitation brings them in, when an application is placed on an
 * existing member's account, and when a member adds a character (that character's class is passed). Each asks the one
 * function below.
 *
 * NEVER for an agent: an agent's proposal (`body.agent`) carries no photo of a person, and an agent account is skipped.
 */
import type { Pool } from "mysql2/promise";
import { emailKeyOf } from "../../shared/comms/address";
import { trustedAccountFor } from "./applicantAccount";
import { partyFor } from "./characters";
import { writePortrait } from "./characterPortraits";
import { villageId } from "./economy";
import { readApplicantPhoto } from "./proposalFiles";
import { isAgentAccount } from "../repos/agentAccounts";
import { portraitFor, setPublished, upsertPortrait } from "../repos/characterPortraits";
import { adoptedForAddress, markOpenProposalPhotoToProfile, type StoredOpenProposal } from "../repos/openProposals";

export interface PhotoToProfileDeps {
  getPool(): Pool;
  /** The private folder the application's photo is kept in. Absent: nothing to carry. */
  proposalFileDir?: string;
  /** The uploads volume, where a member's portrait is written. Absent: nothing to carry. */
  uploadsDir?: string;
  members: { byId(id: string): Promise<any | null> } & Parameters<typeof trustedAccountFor>[0];
  now?: () => Date;
}

export type PhotoToProfile = "carried" | "kept-theirs" | "waits-for-a-character" | "none";

/**
 * Offer this member's accepted application photo to their profile. `proposals` narrows the search to the ones a caller
 * already holds (an arrival knows its own); absent, every accepted application at the member's address. `newClass` is
 * the class of a character just added: once the photo has been offered, only that one is filled.
 */
export async function carryApplicationPhoto(
  deps: PhotoToProfileDeps,
  memberId: string,
  proposals?: readonly StoredOpenProposal[],
  newClass?: string,
): Promise<PhotoToProfile> {
  try {
    if (!deps.proposalFileDir || !deps.uploadsDir) return "none";
    const pool = deps.getPool();
    if (await isAgentAccount(pool, memberId)) return "none";
    const member = await deps.members.byId(memberId);
    const email = String(member?.email ?? "").trim();
    if (!email) return "none";
    const candidates = (proposals ?? (await adoptedForAddress(pool, emailKeyOf(email))))
      .filter((p) => p.status === "adopted" && !p.body.agent && !!p.body.photo)
      // The newest decision first: the photo they gave most recently.
      .sort((a, b) => String(b.decidedAt ?? "").localeCompare(String(a.decidedAt ?? "")));
    for (const p of candidates) {
      // Theirs: the account the application trusts is this member's.
      if ((await trustedAccountFor(deps.members, p, pool)) !== memberId) continue;
      const offered = !!p.body.photoToProfile;
      // Already offered and no new character: nothing more, so a portrait they removed stays removed.
      if (offered && !newClass) return "none";
      const party = await partyFor(pool, villageId(), memberId, memberId);
      // No character yet: it waits, unmarked, for their first one.
      if (!party.length) return "waits-for-a-character";
      const classes = offered ? party.filter((c) => c.archetypeKey === newClass).map((c) => c.archetypeKey) : party.map((c) => c.archetypeKey);
      const empty: string[] = [];
      for (const key of Array.from(new Set(classes))) if (!(await portraitFor(pool, villageId(), memberId, key))) empty.push(key);
      if (!offered) {
        // The mark first, as the claim: only one caller ever makes the first offer.
        if (!(await markOpenProposalPhotoToProfile(pool, p.id, (deps.now ?? (() => new Date()))()))) return "none";
      }
      // Every portrait already theirs: kept, and the offer is spent.
      if (!empty.length) return "kept-theirs";
      const bytes = await readApplicantPhoto(deps.proposalFileDir, p.id, p.body.photo!);
      if (!bytes) return "none";
      for (const key of empty) {
        const written = await writePortrait(bytes, deps.uploadsDir);
        await upsertPortrait(pool, {
          id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          villageId: villageId(),
          userId: memberId,
          archetypeKey: key,
          fileName: written.fileName,
          source: "uploaded",
          width: written.width,
          height: written.height,
          bytes: written.bytes,
        });
        await setPublished(pool, villageId(), memberId, key, true);
      }
      return "carried";
    }
    return "none";
  } catch (e) {
    console.error("[open-proposals] an accepted applicant's photo did not reach their profile", e);
    return "none";
  }
}
