/**
 * THE GATE'S BOARD AS DATA (Rye, 29 Nov 2026: "Also show a total number of applicants and their progress (where'
 * they're at in the process) and an easy way to move applicants (a kanban board for all the applicants) into the gate.").
 *
 * Pure: it lays out what "Coming in" already reads (comingInModel.ts, from the desk, waiting-on-me and the members'
 * applications) as one column per step of the applicant process, in the process's own order (`TRACK`), one card per
 * application.
 *
 * THE ONE PLACE AN APPLICANT IS COUNTED. Until 29 Nov 2026 the garden counted no applicant anywhere (R78). Rye's ruling
 * above shows the total at the Gate, so this file, and only this file, makes a total and a number per column, and only
 * the Gate's board draws them (`APPLICANT_COUNT_HOME`). Everywhere else stays as it was: Coming in counts nobody
 * (comingInModel.test.ts), the lanterns are by name only (server/routes/reviewInbox.ts), Compare carries no count
 * (shared/proposalCompare.ts). boardModel.test.ts holds that no other client file makes an applicant total. Whether the
 * total also stands on the map's plaque or the Fire's pointer row is Rye's to say; until he does, it is the Gate's alone.
 *
 * What it never does: read a score, a level or a gut answer (the reads carry none), or mark anyone as first, top or
 * best. Its columns are in arrival order; the board then orders each one by PEOPLE'S votes, ties in arrival order (the
 * lead, 30 Nov 2026, layout B: "in vote order inside each column"), as its ranked list does.
 */
import { isMoveOnTarget } from "@shared/moveOn";
import { TRACK, type TrackStage } from "@shared/applicantOnboarding";
import { byArrival, comingInOf, type Chip, type ComingIn, type DeskApplication, type MemberChip } from "./comingInModel";
import { rankedByVotes, votesForRole, type GateCardsRead } from "@shared/gateCards";

/** The one view that may show a count of applicants (Rye, 29 Nov 2026). Named so a guard can find it. */
export const APPLICANT_COUNT_HOME = "gate.board" as const;

/**
 * THE KANBAN'S COLUMNS: every step but Received (23 Dec 2026). A proposal that has arrived already stands in our review
 * (`trackStates` sets Received to done for everybody), so that column could never hold a card, and it pushed Agreement, the
 * one a founder drags to, off the screen. A card an older answer calls received is read as in our review.
 */
export const COLUMNS = TRACK.filter((s) => s !== "received");
const columnOf = (stage: TrackStage): TrackStage => (stage === "received" ? "review" : stage);

export interface Board {
  /** One column per step from our review on, in the process's own order; each column's cards in the order they arrived. */
  columns: Array<{ stage: TrackStage; cards: Chip[] }>;
  /** Members' open applications for a seat: their path has no column of these six, so they stand in a row of their own. */
  members: MemberChip[];
  /** Every application on the board, of either kind: the total Rye asked for. */
  total: number;
  /** The roles anyone applied for, by name, in the order the first application to each arrived: the filter's choices. */
  roles: string[];
}

/** Every outside application once (an application for two roles stands in two bands), in arrival order. */
function outsideOnce(m: ComingIn): Chip[] {
  const seen = new Map<string, Chip>();
  for (const band of m.bands) for (const stage of TRACK) for (const c of band.byStage[stage]) if (!seen.has(c.id)) seen.set(c.id, c);
  for (const c of m.withoutRole) if (!seen.has(c.id)) seen.set(c.id, c);
  return Array.from(seen.values()).sort(byArrival);
}

function membersOnce(m: ComingIn): MemberChip[] {
  const seen = new Map<string, MemberChip>();
  for (const band of m.bands) for (const c of band.members) if (!seen.has(c.id)) seen.set(c.id, c);
  for (const c of m.membersWithoutRole) if (!seen.has(c.id)) seen.set(c.id, c);
  return Array.from(seen.values()).sort(byArrival);
}

/** The board, narrowed to one role's applicants when `role` names one. PURE. */
export function boardOf(m: ComingIn, role: string | null = null): Board {
  const allOutside = outsideOnce(m);
  const allMembers = membersOnce(m);
  const roles: string[] = [];
  for (const c of [...allOutside, ...allMembers].sort(byArrival)) for (const r of c.roles) if (!roles.includes(r)) roles.push(r);
  const keep = <T extends { roles: string[] }>(c: T) => role === null || c.roles.includes(role);
  const outside = allOutside.filter(keep);
  const members = allMembers.filter(keep);
  return {
    columns: COLUMNS.map((stage) => ({ stage, cards: outside.filter((c) => columnOf(c.stage) === stage) })),
    members,
    total: outside.length + members.length,
    roles,
  };
}

/** One role's section of the Roles tab (the lead, 30 Nov 2026, layout C): its cards, how many, and how many wait on the reader. */
export interface RoleSection<T> {
  /** The role's name, or null for the proposals that name no role (a conversation, or a role since removed). */
  role: string | null;
  cards: T[];
  count: number;
  waitsOnYou: number;
}

/**
 * The Roles tab's sections: one per role, in the order given (the board's `roles`), then one for the proposals naming
 * no role. A proposal for two roles stands in both sections, as it does on Coming in; the board's total still counts it
 * once. The cards keep the order they are handed in (the board hands them in people's vote order). PURE.
 */
export function roleSectionsOf<T extends { roles: readonly string[]; yours: boolean }>(cards: readonly T[], roles: readonly string[]): RoleSection<T>[] {
  const section = (role: string | null, mine: T[]): RoleSection<T> => ({ role, cards: mine, count: mine.length, waitsOnYou: mine.filter((c) => c.yours).length });
  const out = roles.map((r) => section(r, cards.filter((c) => c.roles.includes(r))));
  const none = cards.filter((c) => c.roles.length === 0);
  return [...out, ...(none.length ? [section(null, none)] : [])].filter((s) => s.count > 0);
}

/** The board's tabs that read the desk (the lead, 30 Nov 2026): proposals for a role, and pitches for a future venture. */
export const DESK_TABS = ["roles", "ventures"] as const;
export type DeskTab = (typeof DESK_TABS)[number];

/**
 * One tab's board: Roles keeps every card that is not a venture pitch, members' proposals among them; Ventures keeps
 * the pitches only. The total and the role choices are that tab's own. PURE.
 */
export function tabOf(b: Board, tab: DeskTab): Board {
  const venture = tab === "ventures";
  const columns = b.columns.map((col) => ({ stage: col.stage, cards: col.cards.filter((c) => (c.venture === true) === venture) }));
  const members = venture ? [] : b.members;
  const kept = new Set<string>([...columns.flatMap((c) => c.cards.flatMap((x) => x.roles)), ...members.flatMap((m) => m.roles)]);
  return { columns, members, total: columns.reduce((n, c) => n + c.cards.length, 0) + members.length, roles: b.roles.filter((r) => kept.has(r)) };
}

/** The step after this one, or null at the last. */
export function nextStage(from: TrackStage): TrackStage | null {
  const stage = columnOf(from);
  const i = TRACK.indexOf(stage);
  return i >= 0 && i < TRACK.length - 1 ? TRACK[i + 1] : null;
}

/**
 * Whether a card may be dropped on a column: only an application from outside, only on the very next step, and never
 * on the last step. Start is not a drag (Rye's process: before the hand-off the onboarding role decides; once the
 * village holds the placing power the ballot decides), so that move opens the application's own page. PURE.
 */
export function mayDropOn(card: Pick<Chip, "kind" | "stage">, stage: TrackStage): boolean {
  if (card.kind !== "outside") return false;
  const next = nextStage(card.stage);
  return next !== null && next === stage && stage !== "start";
}

/** What a drop of a card on a column does (the lead, 11 Dec 2026: "I should be able to move them to any spot by dragging"). */
export type Drop =
  /** The same column: nothing. Order inside a column is people's votes, so a card is never placed by hand. */
  | "same"
  /** The very next step: the path's own act, as the Move to menu runs it (it may send that step's letter, and asks first). */
  | "next"
  /** Straight to the decision, the steps before done offline: nothing is sent (shared/applicantOnboarding.ts OFFLINE_TARGETS). */
  | "offline"
  /** A later step past the next, the steps before done offline, and that step's email goes (shared/moveOn.ts, 14 Dec 2026). */
  | "jump"
  /** Back to where it stood: the undo of an offline move, the only way backwards. */
  | "back"
  /** Refused, each with its reason said on the board. */
  | "no-power"
  | "no-middle"
  | "no-back"
  | "no-start";

/** Where an offline move goes: straight to the decision. */
const DECISION: TrackStage = "agreement";

/**
 * WHAT A DROP DOES. Forward: the next step runs its own act; Agreement is the offline move; a step between is refused
 * (its doors refuse an application that skipped the steps before). Backward: only onto the column it was moved from
 * offline, which undoes that move. Start is never a drop: accepting is its own press. Only whoever may decide moves a
 * card by dragging. PURE.
 */
export function dropOf(card: Pick<Chip, "kind" | "stage" | "jumped" | "jumpedFrom">, to: TrackStage, mayDecide: boolean): Drop {
  if (columnOf(card.stage) === to) return "same";
  if (to === "start") return "no-start";
  if (!mayDecide || card.kind !== "outside") return "no-power";
  const from = TRACK.indexOf(card.stage);
  const at = TRACK.indexOf(to);
  if (at > from) {
    if (nextStage(card.stage) === to && mayDropOn(card, to)) return "next";
    if (to === DECISION) return "offline";
    if (isMoveOnTarget(to)) return "jump";
    return "no-middle";
  }
  return card.jumped && card.jumpedFrom === to ? "back" : "no-back";
}

/** Whether a card can be dragged at all: for whoever may decide, while it can still go somewhere. PURE. */
export function draggableCard(card: Pick<Chip, "kind" | "stage" | "jumped">, mayDecide: boolean): boolean {
  return mayDecide && card.kind === "outside" && (TRACK.indexOf(card.stage) < TRACK.indexOf(DECISION) || card.jumped);
}

/**
 * The desk's "No pay ceiling set yet" (the lead, 1 Dec 2026): each open paid role whose card sets no ceiling, by the
 * name the desk gives it ("Name (Circle)", the Roles tab's section name), to its role id. The desk sends the list to an
 * ADMIN only (server/routes/openProposals.ts); for anyone else it is absent and this is empty. PURE.
 */
export function noCeilingOf(body: unknown): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  const v = (body as { noCeiling?: unknown } | null)?.noCeiling;
  if (!Array.isArray(v)) return out;
  for (const r of v as Array<{ roleId?: unknown; name?: unknown }>) {
    if (r && typeof r.roleId === "string" && r.roleId && typeof r.name === "string" && r.name.trim()) out.set(r.name.trim(), r.roleId);
  }
  return out;
}

/**
 * Each circle the desk's roles stand in, by the name the board's Circle filter uses, to its id (the lead, 2 Dec 2026:
 * Role progress folds into the board; its address names a circle by id, the filter by name). PURE.
 */
export function circleIdsOf(rows: readonly unknown[]): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  for (const r of rows) {
    const roles = (r as { roles?: unknown } | null)?.roles;
    if (!Array.isArray(roles)) continue;
    for (const x of roles as Array<{ circle?: unknown; circleId?: unknown }>) {
      if (x && typeof x.circle === "string" && x.circle && typeof x.circleId === "string" && x.circleId) out.set(x.circle, x.circleId);
    }
  }
  return out;
}

/** A role a vote is for: its id ('' for a card that names none) and its name. */
export type VoteRole = { id: string; name: string };

/**
 * WHICH ROLE APPLICATIONS A CARD'S VOTES ARE FOR (the lead, 8 Dec 2026: a vote counts per role application). In a role's
 * section, that role alone; anywhere else, each role the card names, one vote row each; a card naming none, the card
 * itself (undefined: CardVotes' default). PURE.
 */
export function voteRolesOf(c: { roles: readonly string[]; roleIds: readonly string[] }, inRole: string | null): VoteRole[] | undefined {
  const all = c.roleIds.map((id, i) => ({ id, name: c.roles[i] ?? id })).filter((r) => r.id);
  if (!all.length) return undefined;
  if (inRole) {
    const here = all.find((r) => r.name === inRole);
    if (here) return [here];
  }
  return all;
}

/**
 * The role a card is ranked by where it stands once (one list, a kanban column): its best role application, the one with
 * the highest rank; null for a card naming no role, which ranks by the card itself. PURE.
 */
export function bestRoleOf(c: { ref: string; roleIds: readonly string[] }, read: Pick<GateCardsRead, "cards"> | null): string | null {
  let best: string | null = null;
  let top = -Infinity;
  for (const id of c.roleIds) {
    if (!id) continue;
    const r = votesForRole(read?.cards[c.ref], id)?.rank ?? 0;
    if (r > top) {
      top = r;
      best = id;
    }
  }
  return best;
}

/** The role id a card stands for in a role's section (named by the role's name), or null. PURE. */
export function roleIdIn(c: { roles: readonly string[]; roleIds: readonly string[] }, roleName: string | null): string | null {
  if (!roleName) return null;
  const i = c.roles.indexOf(roleName);
  return i >= 0 ? (c.roleIds[i] ?? null) : null;
}

/**
 * THE PROPOSALS BEFORE AND AFTER THIS ONE (the lead, 11 Dec 2026: "add 'before and next' buttons on the role cards to
 * easily move to the next [proposals] at the top and bottom of them ... and another button to go back to all the
 * proposals in the role").
 *
 * The order is the board's own, made by the board's own functions from the board's own reads: the desk
 * (`GET /api/admin/open-proposals`) laid out by `comingInOf` and `boardOf`, then one role's cards ordered by PEOPLE'S
 * votes for that role, ties in the order they arrived (`rankedByVotes`, as Board.tsx orders a role's section). Nothing
 * here ranks anyone. So Next is the card below this one in the role's section of the board.
 *
 * Only proposals: a member's application for a seat stands in the board's section too, and has no proposal page here,
 * so it is passed over. Pure. It lives in this file because "3 of 12" is a count of one role's applicants, and this
 * file is where the Gate counts them (APPLICANT_COUNT_HOME): the application view it serves is the Gate's own.
 */
export interface Neighbours {
  /** The role whose section this is: the one the reader came from when it names this proposal's role, else its first. Null: proposals naming no role. */
  roleId: string | null;
  /** The role's name as the board says it (its section's name, the board's `rolecard` address). */
  roleName: string | null;
  /** The section's proposals, in the board's order. */
  refs: string[];
  /** Where this proposal stands among them, from 0. */
  index: number;
  prev: string | null;
  next: string | null;
}

/** This proposal's place in its role's section of the board, or null when the board does not show it. */
export function neighboursOf(desk: readonly DeskApplication[], votes: Pick<GateCardsRead, "cards"> | null, ref: string, cameFrom: string | null = null): Neighbours | null {
  const board = boardOf(comingInOf(desk));
  const chips: Chip[] = board.columns.flatMap((c) => c.cards);
  const me = chips.find((c) => c.ref === ref);
  if (!me) return null;
  const roleId = cameFrom && me.roleIds.includes(cameFrom) ? cameFrom : (me.roleIds[0] ?? null);
  const roleName = roleId ? (me.roles[me.roleIds.indexOf(roleId)] ?? null) : null;
  const mine = roleId ? chips.filter((c) => c.roleIds.includes(roleId)) : chips.filter((c) => c.roleIds.length === 0);
  const ranked = rankedByVotes(mine, votes, byArrival, roleId ? () => roleId : undefined);
  const refs = ranked.map((c) => c.ref);
  const index = refs.indexOf(ref);
  return { roleId, roleName, refs, index, prev: index > 0 ? refs[index - 1] : null, next: index < refs.length - 1 ? refs[index + 1] : null };
}
