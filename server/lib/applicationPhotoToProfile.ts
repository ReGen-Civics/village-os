/**
 * AN ACCEPTED APPLICANT'S PHOTO BECOMES THEIR PROFILE PICTURE (the lead, 14 Dec 2026, answering Technical Operations'
 * note 103 on #2410: "no, this can move to their profile - if they didn't become a member then clear").
 *
 * When a person whose application was accepted is a member, the photo they gave the application becomes the portrait
 * of their lead character, which is the picture their profile draws (client/src/components/ProfileHero.tsx). Exactly
 * as a promoted visitor's photo does (server/lib/carryVisitorLook.ts):
 *
 * - ONLY IF THEY HAVE NONE: the lead character's class holds no portrait of theirs. One they chose is never replaced.
 * - PRIVATE UNTIL THEY PUBLISH IT, as every uploaded portrait starts; the member decides who else sees it.
 * - ONCE: the application records that its photo was offered (`photoToProfile`), so a portrait the member later removes
 *   is never put back, and two arrivals at the same moment carry it once.
 * - ASKS NOTHING of them, and never fails a join: it runs after the account is theirs and swallows its own errors.
 * - A COPY: the photo is re-encoded through the portrait path (metadata stripped, the portrait's own name and folder).
 *   The Gate's copy stays with the application and goes when the application goes. An applicant who never became a
 *   member is cleared as before (90 days); nothing here touches that.
 *
 * WHEN IT IS ASKED: when an accepted applicant's invitation brings them in, when an application is placed on an
 * existing member's account, and when a member adds a character (a person who arrived with no character yet gets the
 * photo on their first one). Each asks the one function below.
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
import { portraitFor, upsertPortrait } from "../repos/characterPortraits";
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
 * Offer this member's accepted application photo to their profile, once. `proposals` narrows the search to the ones a
 * caller already holds (an arrival knows its own); absent, every accepted application at the member's address.
 */
export async function carryApplicationPhoto(deps: PhotoToProfileDeps, memberId: string, proposals?: readonly StoredOpenProposal[]): Promise<PhotoToProfile> {
  try {
    if (!deps.proposalFileDir || !deps.uploadsDir) return "none";
    const pool = deps.getPool();
    if (await isAgentAccount(pool, memberId)) return "none";
    const member = await deps.members.byId(memberId);
    const email = String(member?.email ?? "").trim();
    if (!email) return "none";
    const candidates = (proposals ?? (await adoptedForAddress(pool, emailKeyOf(email))))
      .filter((p) => p.status === "adopted" && !p.body.agent && !!p.body.photo && !p.body.photoToProfile)
      // The newest decision first: the photo they gave most recently.
      .sort((a, b) => String(b.decidedAt ?? "").localeCompare(String(a.decidedAt ?? "")));
    for (const p of candidates) {
      // Theirs: the account the application trusts is this member's.
      if ((await trustedAccountFor(deps.members, p, pool)) !== memberId) continue;
      const lead = (await partyFor(pool, villageId(), memberId, memberId)).find((c) => c.isPrimary);
      // No character yet: it waits, unmarked, for their first one.
      if (!lead) return "waits-for-a-character";
      const at = (deps.now ?? (() => new Date()))();
      // A portrait they already have for that class is theirs: never replaced, and the offer is spent.
      if (await portraitFor(pool, villageId(), memberId, lead.archetypeKey)) {
        await markOpenProposalPhotoToProfile(pool, p.id, at);
        return "kept-theirs";
      }
      // The mark first, as the claim: only one caller ever carries it.
      if (!(await markOpenProposalPhotoToProfile(pool, p.id, at))) return "none";
      const bytes = await readApplicantPhoto(deps.proposalFileDir, p.id, p.body.photo!);
      if (!bytes) return "none";
      const written = await writePortrait(bytes, deps.uploadsDir);
      await upsertPortrait(pool, {
        id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        villageId: villageId(),
        userId: memberId,
        archetypeKey: lead.archetypeKey,
        fileName: written.fileName,
        source: "uploaded",
        width: written.width,
        height: written.height,
        bytes: written.bytes,
      });
      return "carried";
    }
    return "none";
  } catch (e) {
    console.error("[open-proposals] an accepted applicant's photo did not reach their profile", e);
    return "none";
  }
}
