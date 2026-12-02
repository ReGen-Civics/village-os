/**
 * Which of our roles a role id from Sera means (issue #2164).
 *
 * Sera names a role by its own page id. Our roles have their own ids, and the
 * two only coincide for a role this village made from a Sera proposal
 * (`seatIdFor` slugs the page id). A role made here first and answered against
 * Sera later is tied by a row in `saberra_links` instead, which a person wrote
 * when they took or kept the difference. So, in order:
 *
 *   1. the link a person made (`saberra_links`, keyed by `pageKey`);
 *   2. the id a Sera proposal would have given the role (`seatIdFor`);
 *   3. the id itself, for a row that already carries one of ours.
 *
 * Nothing matches: null, never a guess by name. Pure, so the board, the import
 * and a test all ask the same rule.
 */
import { pageKey } from "./seraWaiting";
import { seatIdFor } from "./structurePlan";

export function orgRoleForSera(
  seraRoleId: string | null | undefined,
  roleLinks: Readonly<Record<string, string>>,
  ourRoleIds: ReadonlySet<string>,
): string | null {
  const raw = String(seraRoleId ?? "").trim();
  if (!raw) return null;
  const linked = roleLinks[pageKey(raw)];
  if (linked && ourRoleIds.has(linked)) return linked;
  const seat = seatIdFor(raw, "");
  if (seat && ourRoleIds.has(seat)) return seat;
  return ourRoleIds.has(raw) ? raw : null;
}
