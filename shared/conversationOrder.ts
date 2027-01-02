/**
 * THE ORDER OF ONE APPLICANT'S CONVERSATIONS (the lead, 11 Dec 2026: "sometimes I want to have other members do the
 * first interview like the CRM member to do this first so I should be able to select which one to send them to do
 * the interview first").
 *
 * The role card's list (`org_roles.conversations`, shared/interviewerRoles.ts) is the default. Whoever invites an
 * applicant may put that applicant's conversations in another order before the invitation goes. The order is kept
 * where the application's conversations already live: the `position` of its `application_interviews` rows, which the
 * invitation letter, the status page, the booking step, the reviewers' views and the timeline all read. No new
 * column.
 *
 * The final conversation (the role that gives the final approval) stays last and is not moved: it opens only by the
 * team's own move after the others (`insertInterviews`, `addFinalConversation`), so putting it first would open
 * nothing. An order may name it at the end, and is read the same without it.
 *
 * Pure: shared by the decide route (strict read of what was sent) and the decide panel (the moves).
 */

export interface OrderedConversation {
  roleId: string;
  final?: boolean;
}

export type OrderRead = { ok: true; order: string[] | null } | { ok: false; problem: string };

export const ORDER_WORDS = {
  notAList: "The order of the conversations is a list of the roles that hold them.",
  notTheSame: "The order names each of this application's conversations once, and no other.",
};

/** The conversations that may move: every one but the final, in their present order. */
export function movableRoles(list: readonly OrderedConversation[]): string[] {
  return list.filter((c) => !c.final).map((c) => c.roleId);
}

/**
 * STRICT, for the invitation: what was sent, read against the application's own conversations. Absent or null keeps
 * the present order (`order: null`), and so does an order equal to it. Anything else must be a permutation of the
 * conversations that may move, optionally followed by the final one.
 */
export function readConversationOrder(asked: unknown, list: readonly OrderedConversation[]): OrderRead {
  if (asked === undefined || asked === null) return { ok: true, order: null };
  if (!Array.isArray(asked) || asked.some((x) => typeof x !== "string")) return { ok: false, problem: ORDER_WORDS.notAList };
  const finalRole = list.find((c) => c.final)?.roleId ?? null;
  const names = (asked as string[]).map((s) => s.trim());
  if (finalRole && names.length && names[names.length - 1] === finalRole) names.pop();
  const movable = movableRoles(list);
  const same = names.length === movable.length && new Set(names).size === names.length && names.every((r) => movable.includes(r));
  if (!same) return { ok: false, problem: ORDER_WORDS.notTheSame };
  return { ok: true, order: names.every((r, i) => r === movable[i]) ? null : names };
}

/** The list with one movable conversation moved by `by` places (−1 up, +1 down). The final one, and a move past either end, change nothing. */
export function moveConversation<T extends OrderedConversation>(list: readonly T[], index: number, by: -1 | 1): T[] {
  const out = [...list];
  const to = index + by;
  if (!out[index] || !out[to] || out[index].final || out[to].final) return out;
  [out[index], out[to]] = [out[to], out[index]];
  return out;
}

/** The list with one movable conversation put first, the others keeping their order. */
export function makeFirst<T extends OrderedConversation>(list: readonly T[], index: number): T[] {
  const c = list[index];
  if (!c || c.final || index === 0) return [...list];
  return [c, ...list.slice(0, index), ...list.slice(index + 1)];
}

/** Whether a shown list differs from the role card's order. */
export function orderChanged(list: readonly OrderedConversation[], cardOrder: readonly string[]): boolean {
  const now = movableRoles(list);
  return now.length !== cardOrder.length || now.some((r, i) => r !== cardOrder[i]);
}
