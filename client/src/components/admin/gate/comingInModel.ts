/**
 * "COMING IN" AS DATA: the desk's applications laid out by role and by stage, in the order they arrived (GATE.md 2.3).
 * Pure: it reads what the two existing routes already send and invents nothing.
 *
 *   - The desk (`GET /api/admin/open-proposals`): every confirmed application from a person with no account, with the
 *     stage it stands at and whose move it is (`stage.who`, `stage.next`: the walkthrough's own words, never retyped).
 *   - What waits on this reader (`GET /api/governance/waiting-on-me`, `openProposals`): the applications whose next act
 *     is theirs. That is the one fact "Your move" rests on.
 *
 * What this file must never do, held by comingInModel.test.ts:
 *   - count applicants (no total, no per role, no per stage number, no "n waiting");
 *   - order applicants by anything but the day they arrived (the first reply's clock is a date, never a rank);
 *   - read a score card, a level or a gut answer. Nothing here can: the desk does not send them.
 */
import { PLACING_POWER_WORDS, TRACK, type TrackStage } from "@shared/applicantOnboarding";

/** The part of a desk row this page reads. */
export interface DeskApplication {
  id: string;
  stage?: { key: TrackStage; label?: string; who: string; next: string } | null;
  name: string | null;
  roles?: Array<{ roleId: string; name: string | null }> | null;
  kind?: "conversation" | null;
  confirmedAt: string | null;
}

/** The part of `waiting-on-me` this page reads: the ids of the outside proposals whose next act is the reader's. */
export interface WaitingOnMe {
  openProposals?: Array<{ id?: unknown }> | null;
}

/** One application as a chip under a stone. */
export interface Chip {
  /** The Gate's own reference for it: the proposal's own id, which already starts `op-` for an application from a person with no account. */
  ref: string;
  id: string;
  name: string;
  firstName: string;
  /** The names of the roles it applies for, as the application named them (empty for a conversation). */
  roles: string[];
  /** The day it arrived, as the server sent it (an ISO day), or null. */
  arrived: string | null;
  stage: TrackStage;
  /** Whose move it is, in the walkthrough's own words ("Ops Steward", "the holders of the power to place people in roles"). The path says it whole. */
  who: string;
  /** The same, short enough for a chip: nothing wraps to three lines (see `shortWho`). */
  whoShort: string;
  /** The walkthrough's next sentence. */
  next: string;
  /** Whether the next act is this reader's. */
  yours: boolean;
  /** "Start a conversation": a person proposing a talk rather than a role (GATE.md D3). */
  conversation: boolean;
}

export interface Band {
  roleId: string;
  /** The role's name as the application named it. */
  role: string;
  /** Each stage's chips, in the order they arrived. Every stage has an entry, possibly empty. */
  byStage: Record<TrackStage, Chip[]>;
}

export interface ComingIn {
  /** One band per role anyone applied for, in the order the first application to each arrived. */
  bands: Band[];
  /** Applications that name no role (a conversation, or a role since removed), in the order they arrived. */
  withoutRole: Chip[];
  /** The oldest application whose next act is the reader's, or null. The card's one answer. */
  yourTurn: Chip | null;
  /** The oldest application of all, for the card's line when nothing is the reader's. */
  oldest: Chip | null;
}

const NO_NAME = "Someone";

/**
 * A chip's "Waiting on": the role's own short name, or the power's holders in a few words. The walkthrough's phrase for the
 * placing power is a whole sentence, and a sentence that ends in "Nobody. The decision is made." is no name at all.
 */
export function shortWho(who: string): string {
  const w = who.trim();
  if (!w) return "";
  if (w === PLACING_POWER_WORDS) return "the placing power's holders";
  if (w.toLowerCase().startsWith("nobody")) return "nobody";
  const first = w.split(/[.;]/)[0].trim();
  return first.length > 32 ? `${first.slice(0, 30).trimEnd()}…` : first;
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

/** Oldest first; an application with no arrival day goes last; ties break on the id so the order never changes between reads. */
const byArrival = (a: Chip, b: Chip): number => {
  if (a.arrived && b.arrived && a.arrived !== b.arrived) return a.arrived < b.arrived ? -1 : 1;
  if (!!a.arrived !== !!b.arrived) return a.arrived ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

export function comingInOf(desk: readonly DeskApplication[], yours: ReadonlySet<string> = new Set()): ComingIn {
  const chipOf = (p: DeskApplication): Chip | null => {
    const stage = p.stage?.key;
    if (!p.id || !stage || !TRACK.includes(stage)) return null;
    const name = (p.name ?? "").trim() || NO_NAME;
    return {
      ref: p.id,
      id: p.id,
      name,
      firstName: firstNameOf(name),
      roles: (p.roles ?? []).filter((r) => r?.roleId).map((r) => (r.name ?? "").trim() || r.roleId),
      arrived: p.confirmedAt ?? null,
      stage,
      who: p.stage?.who ?? "",
      whoShort: shortWho(p.stage?.who ?? ""),
      next: p.stage?.next ?? "",
      yours: yours.has(p.id),
      conversation: p.kind === "conversation",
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

  const bands = new Map<string, Band>();
  const withoutRole: Chip[] = [];
  for (const { chip, roles } of all) {
    if (roles.length === 0) {
      withoutRole.push(chip);
      continue;
    }
    for (const r of roles) {
      let band = bands.get(r.roleId);
      if (!band) bands.set(r.roleId, (band = { roleId: r.roleId, role: r.name, byStage: emptyStages() }));
      band.byStage[chip.stage].push(chip);
    }
  }

  const chips = all.map((a) => a.chip);
  return {
    bands: Array.from(bands.values()),
    withoutRole,
    yourTurn: chips.find((c) => c.yours) ?? null,
    oldest: chips[0] ?? null,
  };
}

/** The first name of an application, for the words around its chip. */
export const nameForWords = (chip: Pick<Chip, "firstName">): string => chip.firstName;

/** "20 Nov": the day an application arrived, in the reader's locale, or "" when the server sent none. */
export function arrivedOn(iso: string | null, locale?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(d);
}
