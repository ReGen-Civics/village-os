/**
 * "COMING IN" AS DATA: the desk's applications laid out by role and by stage, in the order they arrived (GATE.md 2.3).
 * Pure: it reads what the two existing routes already send and invents nothing.
 *
 *   - The desk (`GET /api/admin/open-proposals`): every confirmed application from a person with no account, with the
 *     stage it stands at and whose move it is (`stage.who`, `stage.next`: the walkthrough's own words, never retyped).
 *   - What waits on this reader. On the board that is their own next steps, the ones due now (`GET
 *     /api/governance/applications/next-steps`, `waiting`), and "Your move" rests on it alone. A reader the desk refuses
 *     has `GET /api/governance/waiting-on-me` (`openProposals`): every proposal they may decide.
 *
 * What this file must never do, held by comingInModel.test.ts:
 *   - count applicants (no total, no per role, no per stage number, no "n waiting");
 *   - order applicants by anything but the day they arrived (the first reply's clock is a date, never a rank);
 *   - read a score card, a level or a gut answer. Nothing here can: the desk does not send them.
 */
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { PLACING_POWER_WORDS, PRIMARY_ACTIONS, TALK_TURNS, TRACK, WAITS_ON, type PrimaryAction, type TalkTurn, type TrackStage, type WaitsOn } from "@shared/applicantOnboarding";
import { OPEN_STATUSES } from "@shared/seatApplications";

/** The part of a desk row this page reads. */
export interface DeskApplication {
  id: string;
  /** `primary`, `waits` and `turn` (the lead, 11 Dec 2026): the track's next act, who it waits on and whose turn the open conversation is, for the card's status line. */
  stage?: { key: TrackStage; label?: string; who: string; next: string; primary?: PrimaryAction; waits?: WaitsOn; turn?: TalkTurn | null; talk?: string | null; callAt?: string | null; opens?: string | null; talks?: number; jumped?: boolean; jumpedFrom?: TrackStage | null } | null;
  name: string | null;
  roles?: Array<{ roleId: string; name: string | null; futureVenture?: boolean }> | null;
  kind?: "conversation" | null;
  confirmedAt: string | null;
}

/**
 * The part of a member's application this page reads (`GET /api/governance/role-applications`: every application a member
 * made for a seat, with its status in words). It carries no score, level or total, and this page reads none.
 */
export interface DeskMember {
  id: string;
  status: string;
  statusWords?: string | null;
  candidate?: { id?: string; name?: string | null } | null;
  seats?: Array<{ id: string; name?: string | null }> | null;
  createdAt?: string | null;
}

/** The part of `waiting-on-me` this page reads: the ids of the proposals and the member applications whose next act is the reader's. */
export interface WaitingOnMe {
  openProposals?: Array<{ id?: unknown }> | null;
  applications?: Array<{ id?: unknown }> | null;
}

/**
 * A row of waiting-on-me's `openProposals` (shared/waitingOnYou.ts): a proposal from somebody with no account that waits on
 * THIS reader, with the proposer's first name only. It is the one read of those proposals a reader who may not open the
 * desk (`intake.moderate`) still has, so it is how Coming in serves a steward who is not an admin.
 */
export interface WaitingRow {
  id?: unknown;
  roles?: unknown;
  proposer?: unknown;
  ask?: unknown;
  confirmedOn?: unknown;
}

/**
 * An application that waits on the reader, seen through waiting-on-me alone: no stage and no walkthrough (the desk would
 * say them), only what the row says. It is never drawn when the desk answered, which has it as a chip under its stone.
 */
export interface WaitingChip {
  kind: "waiting";
  /** The proposal's own id, which already starts `op-`. */
  ref: string;
  id: string;
  /** The proposer's first name only, as the server sends it. */
  name: string;
  firstName: string;
  roles: string[];
  arrived: string | null;
  who: string;
  whoShort: string;
  next: string;
  yours: true;
  /** What the row asks: `consent` (the reader's circle asks them) or `adopt` (they may adopt it or decline it). */
  ask: "consent" | "adopt";
}

/** One application from a person with no account, as a chip under a stone. */
export interface Chip {
  kind: "outside";
  /** The Gate's own reference for it: the proposal's own id, which already starts `op-` for an application from a person with no account. */
  ref: string;
  id: string;
  name: string;
  firstName: string;
  /** The names of the roles it applies for, as the application named them (empty for a conversation). */
  roles: string[];
  /** The same roles' ids, in the same order: a vote is for one role application (shared/gateCards.ts). */
  roleIds: string[];
  /** The day it arrived, as the server sent it (an ISO day), or null. */
  arrived: string | null;
  stage: TrackStage;
  /** Whose move it is, in the walkthrough's own words ("Ops Steward", "the holders of the power to place people in roles"). The path says it whole. */
  who: string;
  /** The same, short enough for a chip: nothing wraps to three lines (see `shortWho`). */
  whoShort: string;
  /** The walkthrough's next sentence. */
  next: string;
  /** The track's next act, when the desk said it (the card's status line), else null. */
  primary: PrimaryAction | null;
  /** Who the next act waits on (`Track.waits`): the team when the desk did not say. */
  waits: WaitsOn;
  /** Whose turn the conversation in play is, who on our side acts on it, and the time said for its call; null while none is. */
  turn: TalkTurn | null;
  talk: string | null;
  callAt: string | null;
  /** When its role's review opens, or opened (ISO). */
  opens: string | null;
  /** How many conversations it has, or null when the desk did not say: with none, our review's yes sends it to the circle. */
  talks: number | null;
  /** Moved to Agreement because the steps before were done offline (the lead, 11 Dec 2026): it may be moved back. */
  jumped: boolean;
  /** Where it stood before that move: the one column a drag back may land on. */
  jumpedFrom: TrackStage | null;
  /** Whether something is due from this reader now. */
  yours: boolean;
  /** "Start a conversation": a person proposing a talk rather than a role (GATE.md D3). */
  conversation: boolean;
  /** A pitch for a future venture: it stands in the board's Ventures tab, not Roles. */
  venture?: true;
}

/**
 * A member's application as a chip. A member's path has no stage of this page's six (it has four, and the call cards are
 * step 5's later half), so it says what the server says of it in words (`statusWords`) and invents no stage.
 */
export interface MemberChip {
  kind: "member";
  /** The Gate's own reference for it: the application's own id, which starts `sa-`. */
  ref: string;
  id: string;
  name: string;
  firstName: string;
  roles: string[];
  /** The seats' ids, in the same order as `roles`. */
  roleIds: string[];
  arrived: string | null;
  /** Whose move it is, in few words: a role holder, or the village's vote. */
  who: string;
  whoShort: string;
  /** What the server says of it ("Waiting for a role holder"). */
  next: string;
  yours: boolean;
  statusWords: string;
}

/** Any kind, for the card and its door. */
export type AnyChip = Chip | MemberChip | WaitingChip;

export interface Band {
  roleId: string;
  /** The role's name as the application named it. */
  role: string;
  /** Each stage's chips, in the order they arrived. Every stage has an entry, possibly empty. */
  byStage: Record<TrackStage, Chip[]>;
  /** Members' applications for this role that are still open, in the order they arrived. */
  members: MemberChip[];
}

export interface ComingIn {
  /** One band per role anyone applied for, in the order the first application to each arrived. */
  bands: Band[];
  /** Applications that name no role (a conversation, or a role since removed), in the order they arrived. */
  withoutRole: Chip[];
  /** Members' open applications that name no seat this page knows, in the order they arrived. */
  membersWithoutRole: MemberChip[];
  /** Applications that wait on the reader which the desk did not carry (all of them, for a reader the desk refuses), in the order they arrived. */
  waiting: WaitingChip[];
  /** The oldest application, of either kind, whose next act is the reader's, or null. The card's one answer. */
  yourTurn: AnyChip | null;
}

/** Read when a chip is made, never at load, so it follows the reader's language. */
const noName = () => i18n._(msg({ message: "Someone", context: "coming in desk, name on a card when the person gave none" }));

/**
 * A chip's "Waiting on": the role's own short name, never "the placing power's holders" (the lead, 30 Nov 2026). The
 * walkthrough's phrase for a power no role carries is a whole sentence, and a sentence that ends in "Nobody. The decision is
 * made." is no name at all.
 */
export function shortWho(who: string): string {
  const first = whoOnCard(who);
  return first.length > 32 ? `${first.slice(0, 30).trimEnd()}…` : first;
}

/**
 * Whose move it is, as a card's own line says it: the same first clause as `shortWho`, never cut, so it wraps on a
 * phone in place of "Waiting on Founders Circle or Steward Cir…" (admin phone pass, 7 Dec 2026).
 */
export function whoOnCard(who: string): string {
  const w = who.trim();
  if (!w) return "";
  // The server names the roles now (`placingRolesWords`); this phrase arrives only where no role carries the power.
  if (w === PLACING_POWER_WORDS) return "no role named yet";
  if (w.toLowerCase().startsWith("nobody")) return "nobody";
  return w.split(/[.;]/)[0].trim();
}

export const emptyStages = (): Record<TrackStage, Chip[]> =>
  Object.fromEntries(TRACK.map((s) => [s, [] as Chip[]])) as unknown as Record<TrackStage, Chip[]>;

const firstNameOf = (name: string): string => name.trim().split(/\s+/)[0] || name;

/** The ids of the outside proposals whose next act is this reader's. A body that is not the expected shape names none. */
export function yoursOf(body: unknown): Set<string> {
  const rows = (body as WaitingOnMe | null)?.openProposals;
  const ids = new Set<string>();
  if (Array.isArray(rows)) for (const r of rows) if (typeof r?.id === "string" && r.id) ids.add(r.id);
  return ids;
}

/** The rows of waiting-on-me's `openProposals`, as chips; a body that is not the expected shape names none. */
export function waitingChipsOf(body: unknown, skip: ReadonlySet<string> = new Set()): WaitingChip[] {
  const rows = (body as { openProposals?: WaitingRow[] | null } | null)?.openProposals;
  const out: WaitingChip[] = [];
  if (!Array.isArray(rows)) return out;
  for (const r of rows) {
    const id = typeof r?.id === "string" ? r.id : "";
    if (!id || skip.has(id)) continue;
    const name = (typeof r.proposer === "string" ? r.proposer : "").trim() || noName();
    out.push({
      kind: "waiting",
      ref: id,
      id,
      name,
      firstName: firstNameOf(name),
      roles: Array.isArray(r.roles) ? r.roles.filter((x): x is string => typeof x === "string" && !!x.trim()) : [],
      arrived: typeof r.confirmedOn === "string" && r.confirmedOn ? r.confirmedOn : null,
      who: "you",
      whoShort: "you",
      next: "",
      yours: true,
      ask: r.ask === "consent" ? "consent" : "adopt",
    });
  }
  return out.sort(byArrival);
}

/** The ids of the member applications whose next act is this reader's. */
export function memberYoursOf(body: unknown): Set<string> {
  const rows = (body as WaitingOnMe | null)?.applications;
  const ids = new Set<string>();
  if (Array.isArray(rows)) for (const r of rows) if (typeof r?.id === "string" && r.id) ids.add(r.id);
  return ids;
}

/** Whose move it is while a member's application is open, in few words (the statuses OPEN_STATUSES names). */
const MEMBER_WHO: Record<string, string> = { "awaiting-holder": "a role holder", voting: "the village's vote" };

/** Oldest first; an application with no arrival day goes last; ties break on the id so the order never changes between reads. */
export const byArrival = (a: AnyChip, b: AnyChip): number => {
  if (a.arrived && b.arrived && a.arrived !== b.arrived) return a.arrived < b.arrived ? -1 : 1;
  if (!!a.arrived !== !!b.arrived) return a.arrived ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

export function comingInOf(
  desk: readonly DeskApplication[],
  yours: ReadonlySet<string> = new Set(),
  members: readonly DeskMember[] = [],
  memberYours: ReadonlySet<string> = new Set(),
  /** waiting-on-me's body: what waits on the reader that the desk did not carry. */
  waitingBody: unknown = null,
): ComingIn {
  const chipOf = (p: DeskApplication): Chip | null => {
    const stage = p.stage?.key;
    if (!p.id || !stage || !TRACK.includes(stage)) return null;
    const name = (p.name ?? "").trim() || noName();
    return {
      kind: "outside",
      ref: p.id,
      id: p.id,
      name,
      firstName: firstNameOf(name),
      roles: (p.roles ?? []).filter((r) => r?.roleId).map((r) => (r.name ?? "").trim() || r.roleId),
      roleIds: (p.roles ?? []).filter((r) => r?.roleId).map((r) => r.roleId),
      arrived: p.confirmedAt ?? null,
      stage,
      who: p.stage?.who ?? "",
      whoShort: shortWho(p.stage?.who ?? ""),
      next: p.stage?.next ?? "",
      primary: (PRIMARY_ACTIONS as readonly string[]).includes(p.stage?.primary ?? "") ? (p.stage!.primary as PrimaryAction) : null,
      waits: (WAITS_ON as readonly string[]).includes(p.stage?.waits ?? "") ? (p.stage!.waits as WaitsOn) : "team",
      turn: (TALK_TURNS as readonly string[]).includes(p.stage?.turn ?? "") ? (p.stage!.turn as TalkTurn) : null,
      talk: p.stage?.talk?.trim() || null,
      callAt: p.stage?.callAt ?? null,
      opens: p.stage?.opens ?? null,
      talks: typeof p.stage?.talks === "number" ? p.stage.talks : null,
      jumped: p.stage?.jumped === true,
      jumpedFrom: p.stage?.jumped === true && TRACK.includes(p.stage?.jumpedFrom as TrackStage) ? (p.stage!.jumpedFrom as TrackStage) : null,
      yours: yours.has(p.id),
      conversation: p.kind === "conversation",
      // A pitch for a future venture (any role it names is one): the board's Ventures tab (the lead, 30 Nov 2026).
      ...((p.roles ?? []).some((r) => r?.futureVenture === true) ? { venture: true as const } : {}),
    };
  };

  const all: Array<{ chip: Chip; roles: Array<{ roleId: string; name: string }> }> = [];
  for (const p of desk) {
    const chip = chipOf(p);
    if (!chip) continue;
    const roles = (p.roles ?? []).filter((r) => r?.roleId).map((r) => ({ roleId: r.roleId, name: (r.name ?? "").trim() || r.roleId }));
    all.push({ chip, roles });
  }
  all.sort((a, b) => byArrival(a.chip, b.chip));

  const memberAll: Array<{ chip: MemberChip; seats: Array<{ roleId: string; name: string }> }> = [];
  for (const m of members) {
    if (!m?.id || !(OPEN_STATUSES as readonly string[]).includes(m.status)) continue;
    const name = (m.candidate?.name ?? "").trim() || noName();
    const seats = (m.seats ?? []).filter((x) => x?.id).map((x) => ({ roleId: x.id, name: (x.name ?? "").trim() || x.id }));
    const who = MEMBER_WHO[m.status] ?? "";
    memberAll.push({
      seats,
      chip: {
        kind: "member",
        // A member application's id already starts `sa-`; the Gate's address carries it once.
        ref: m.id.startsWith("sa-") ? m.id : `sa-${m.id}`,
        id: m.id,
        name,
        firstName: firstNameOf(name),
        roles: seats.map((x) => x.name),
        roleIds: seats.map((x) => x.roleId),
        arrived: m.createdAt ?? null,
        who,
        whoShort: who,
        next: (m.statusWords ?? "").trim(),
        yours: memberYours.has(m.id),
        statusWords: (m.statusWords ?? "").trim(),
      },
    });
  }
  memberAll.sort((a, b) => byArrival(a.chip, b.chip));

  const bands = new Map<string, Band>();
  const bandOf = (roleId: string, role: string): Band => {
    let band = bands.get(roleId);
    if (!band) bands.set(roleId, (band = { roleId, role, byStage: emptyStages(), members: [] }));
    return band;
  };
  const withoutRole: Chip[] = [];
  for (const { chip, roles } of all) {
    if (roles.length === 0) {
      withoutRole.push(chip);
      continue;
    }
    for (const r of roles) bandOf(r.roleId, r.name).byStage[chip.stage].push(chip);
  }
  const membersWithoutRole: MemberChip[] = [];
  for (const { chip, seats } of memberAll) {
    if (seats.length === 0) {
      membersWithoutRole.push(chip);
      continue;
    }
    for (const x of seats) bandOf(x.roleId, x.name).members.push(chip);
  }

  const waiting = waitingChipsOf(waitingBody, new Set(all.map((a) => a.chip.id)));
  const chips: AnyChip[] = [...all.map((a) => a.chip), ...memberAll.map((a) => a.chip), ...waiting].sort(byArrival);
  return {
    bands: Array.from(bands.values()),
    withoutRole,
    membersWithoutRole,
    waiting,
    yourTurn: chips.find((c) => c.yours) ?? null,
  };
}

/** The first name of an application, for the words around its chip. */
export const nameForWords = (chip: Pick<AnyChip, "firstName">): string => chip.firstName;

/** "20 Nov": the day an application arrived, in the reader's locale, or "" when the server sent none. */
export function arrivedOn(iso: string | null, locale?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(d);
}
