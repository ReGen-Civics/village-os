/**
 * ONE APPLICATION'S DETAILS, ERASED: the one path every erasure of an open role proposal takes, so a member's whole
 * erasure (server/lib/erasure.ts, step `open-proposals-after-tombstone`) and an applicant erasing one proposal from
 * their own page (the lead, 30 Nov 2026: "Erase my details", server/routes/applicationReview.ts) remove exactly the
 * same things.
 *
 * A proposal still waiting is closed as withdrawn; it is anonymised with the one list every anonymising path uses
 * (`ANONYMISE_REMOVES`: name, address, links, files, references, the check, voice, and the rest); its private folder of
 * files and recordings goes now; and the review's words and files go with it (`clearReviewOf`, the list the tidy
 * uses). What stays is the application's substance, naming nobody.
 */
import type { Pool } from "mysql2/promise";
import { anonymiseOpenProposal, withdrawForErasure } from "../repos/openProposals";
import { clearReviewOf } from "../repos/applicationReview";
import { removeProposalFiles } from "./proposalFiles";

export async function eraseOpenProposal(pool: Pool, id: string, at: Date, proposalFileDir?: string): Promise<boolean> {
  await withdrawForErasure(pool, id, at);
  const anonymised = await anonymiseOpenProposal(pool, id, at);
  if (proposalFileDir) await removeProposalFiles(proposalFileDir, id);
  await clearReviewOf(pool, [id], at);
  return anonymised;
}
