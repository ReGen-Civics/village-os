/**
 * THE SHAPE OF A POWER SNAPSHOT, AND THE DIFFERENCE BETWEEN TWO
 * (docs/POWER_SOURCES.md, "The proof tool").
 *
 * Pure and light on purpose. `server/lib/powerSnapshot.ts` reads a village and
 * builds a snapshot; this file only describes one and compares two, so the
 * command line's `diff` (scripts/power-snapshot.ts) loads nothing that talks
 * to a database, and a reviewer can read the whole comparison in one place.
 */
import type { Capability } from "../../shared/capabilities";
import type { HolderStanding } from "./holderDoor";

/** Bumped when the file's shape changes, so a diff refuses two shapes instead of misreading one. */
export const SNAPSHOT_VERSION = 1;

/** Where one grant of a power comes from. */
export type SourceKind = "role" | "seat" | "badge" | "title" | "direct";

export interface PowerSource {
  kind: SourceKind;
  /**
   * The power group's id (role, seat), the badge's id, the title's word (title: `admin` and `founder` from the
   * account role, `steward` from `person_titles`), or the grant's id (direct).
   */
  ref: string;
  /** For a seat: the org chart seat the group comes through. For a title's grant: the title's row. */
  via?: string;
  /** For a grant through a greater key (`carriedBy`): that key. */
  carriedBy?: string;
  /** When it began, where the row says. */
  since: string | null;
  /** When it ends on its own, where the row says. Null: until somebody takes it away. */
  until: string | null;
  /** Who gave it, where the row says: an account id, a ballot id, or null for the earned engine. */
  grantedBy?: string | null;
}

export interface PersonPower {
  capability: Capability;
  /** The gate's answer on the named planes (the stage plane excluded; see the header). */
  held: boolean;
  sources: PowerSource[];
  /** Warning badges that deny it, where a deny may land at all. */
  deniedBy: string[];
  /** Counted by `liveHoldersNow`, which every "who holds this" door reads. */
  counted: boolean;
  /** `holderStanding`: which door this person reaches the power through, or null. */
  standing: HolderStanding;
  needsAlignment?: true;
}

export interface PersonSnapshot {
  userId: string;
  account: string;
  agent: boolean;
  example: boolean;
  powers: PersonPower[];
}

export interface VillageHoldingRow {
  capability: string;
  holderRoleId: string;
  movedByBallotId: string | null;
  movedByUserId: string | null;
  movedAt: string;
  /** False for a row the gate ignores (a key that may never move). */
  counts: boolean;
}

export interface SnapshotContext {
  launched: boolean;
  gameStarted: boolean;
  badgesLive: boolean;
  currentSeasonId: string | null;
  cadence: string;
  dormantBadgeIds: string[];
  /** Who counts as a steward for the doors: a live holder of a role carrying the veto. */
  stewardSeatHolders: string[];
}

export interface PowerSnapshot {
  version: number;
  takenAt: string;
  context: SnapshotContext;
  roles: Array<{ id: string; name: string; capabilities: string[] }>;
  village: VillageHoldingRow[];
  /** The village's stage rung for each key a stage can open, or "none". */
  rungs: Record<string, string>;
  people: PersonSnapshot[];
  /**
   * Where the counter every door reads (`counted`) and the gate with the title left out (`held`) give different
   * answers for one person and one power (docs/POWER_SOURCES.md, section g).
   */
  disagreements: Array<{ userId: string; capability: string; held: boolean; counted: boolean }>;
  /** What this file cannot see, written into every snapshot so a reader never assumes it. */
  limits: string[];
}

/** One source as a stable string, the unit a diff compares. */
export function sourceKey(s: PowerSource): string {
  const via = s.via ? `@${s.via}` : "";
  const carried = s.carriedBy ? `~${s.carriedBy}` : "";
  return `${s.kind}:${s.ref}${via}${carried} until ${s.until ?? "taken away"}`;
}

// ── The one read's two questions (docs/POWER_SOURCES.md 2.2) ──────────────

/** Who holds this power, with every source each of them holds it through. One walk, indexed by power. */
export function holdersOf(s: PowerSnapshot, capability: string): Array<{ userId: string; sources: PowerSource[]; standing: HolderStanding }> {
  const out: Array<{ userId: string; sources: PowerSource[]; standing: HolderStanding }> = [];
  for (const p of s.people) {
    const pw = p.powers.find((x) => x.capability === capability);
    if (pw?.held) out.push({ userId: p.userId, sources: pw.sources, standing: pw.standing });
  }
  return out;
}

/** Why this person holds what they hold: the same walk, indexed by person. */
export function powersOf(s: PowerSnapshot, userId: string): PersonPower[] {
  return (s.people.find((p) => p.userId === userId)?.powers ?? []).filter((pw) => pw.held);
}

// ── The difference between two snapshots ─────────────────────────────────

export interface PowerChange {
  userId: string;
  capability: string;
}

export interface SnapshotDiff {
  gained: PowerChange[];
  lost: PowerChange[];
  sources: Array<PowerChange & { added: string[]; removed: string[] }>;
  counted: Array<PowerChange & { before: boolean; after: boolean }>;
  standing: Array<PowerChange & { before: HolderStanding; after: HolderStanding }>;
  accounts: Array<{ userId: string; before: string | null; after: string | null }>;
  roles: Array<{ roleId: string; added: string[]; removed: string[] }>;
  village: Array<{ capability: string; before: string | null; after: string | null }>;
  rungs: Array<{ capability: string; before: string | null; after: string | null }>;
  /** Context that moved between the two: a difference that may be the clock's and not the change's. */
  context: string[];
}

type PowerIndex = Map<string, PersonPower>;

function indexPowers(s: PowerSnapshot): PowerIndex {
  const out: PowerIndex = new Map();
  for (const p of s.people) for (const pw of p.powers) out.set(`${p.userId}\u0000${pw.capability}`, pw);
  return out;
}

const split = (k: string): PowerChange => {
  const [userId, capability] = k.split("\u0000");
  return { userId, capability };
};

/** Every difference between two snapshots of one village, in a fixed order. */
export function diffSnapshots(before: PowerSnapshot, after: PowerSnapshot): SnapshotDiff {
  if (before.version !== after.version) {
    throw new Error(`These snapshots have different shapes (version ${before.version} and ${after.version}). Take both with the same tool.`);
  }
  const a = indexPowers(before);
  const b = indexPowers(after);
  const keys = Array.from(new Set([...Array.from(a.keys()), ...Array.from(b.keys())])).sort();
  const diff: SnapshotDiff = { gained: [], lost: [], sources: [], counted: [], standing: [], accounts: [], roles: [], village: [], rungs: [], context: [] };
  for (const k of keys) {
    const x = a.get(k);
    const y = b.get(k);
    const wasHeld = x?.held ?? false;
    const isHeld = y?.held ?? false;
    if (!wasHeld && isHeld) diff.gained.push(split(k));
    if (wasHeld && !isHeld) diff.lost.push(split(k));
    const xs = new Set((x?.sources ?? []).map(sourceKey));
    const ys = new Set((y?.sources ?? []).map(sourceKey));
    const added = Array.from(ys).filter((s) => !xs.has(s)).sort();
    const removed = Array.from(xs).filter((s) => !ys.has(s)).sort();
    if (added.length || removed.length) diff.sources.push({ ...split(k), added, removed });
    if ((x?.counted ?? false) !== (y?.counted ?? false)) diff.counted.push({ ...split(k), before: x?.counted ?? false, after: y?.counted ?? false });
    if ((x?.standing ?? null) !== (y?.standing ?? null)) diff.standing.push({ ...split(k), before: x?.standing ?? null, after: y?.standing ?? null });
  }
  const acct = (s: PowerSnapshot) => new Map(s.people.map((p) => [p.userId, `${p.account}${p.agent ? " (agent)" : ""}`]));
  const aa = acct(before);
  const ab = acct(after);
  for (const id of Array.from(new Set([...Array.from(aa.keys()), ...Array.from(ab.keys())])).sort()) {
    const x = aa.get(id) ?? null;
    const y = ab.get(id) ?? null;
    if (x !== null && y !== null && x !== y) diff.accounts.push({ userId: id, before: x, after: y });
  }
  const ra = new Map(before.roles.map((r) => [r.id, r.capabilities]));
  const rb = new Map(after.roles.map((r) => [r.id, r.capabilities]));
  for (const id of Array.from(new Set([...Array.from(ra.keys()), ...Array.from(rb.keys())])).sort()) {
    const x = new Set(ra.get(id) ?? []);
    const y = new Set(rb.get(id) ?? []);
    const added = Array.from(y).filter((c) => !x.has(c)).sort();
    const removed = Array.from(x).filter((c) => !y.has(c)).sort();
    if (added.length || removed.length || ra.has(id) !== rb.has(id)) diff.roles.push({ roleId: id, added, removed });
  }
  const va = new Map(before.village.map((v) => [v.capability, v.holderRoleId]));
  const vb = new Map(after.village.map((v) => [v.capability, v.holderRoleId]));
  for (const c of Array.from(new Set([...Array.from(va.keys()), ...Array.from(vb.keys())])).sort()) {
    if ((va.get(c) ?? null) !== (vb.get(c) ?? null)) diff.village.push({ capability: c, before: va.get(c) ?? null, after: vb.get(c) ?? null });
  }
  for (const c of Array.from(new Set([...Object.keys(before.rungs), ...Object.keys(after.rungs)])).sort()) {
    if ((before.rungs[c] ?? null) !== (after.rungs[c] ?? null)) diff.rungs.push({ capability: c, before: before.rungs[c] ?? null, after: after.rungs[c] ?? null });
  }
  const ca = before.context;
  const cb = after.context;
  if (ca.launched !== cb.launched) diff.context.push(`launch vote carried: ${ca.launched} then ${cb.launched}`);
  if (ca.gameStarted !== cb.gameStarted) diff.context.push(`Game started: ${ca.gameStarted} then ${cb.gameStarted}`);
  if (ca.badgesLive !== cb.badgesLive) diff.context.push(`badges module on: ${ca.badgesLive} then ${cb.badgesLive}`);
  if (ca.currentSeasonId !== cb.currentSeasonId) diff.context.push(`season: ${ca.currentSeasonId ?? "none"} then ${cb.currentSeasonId ?? "none"}`);
  if (ca.cadence !== cb.cadence) diff.context.push(`reassignment cadence: ${ca.cadence} then ${cb.cadence}`);
  if (ca.dormantBadgeIds.join(",") !== cb.dormantBadgeIds.join(",")) diff.context.push("the sleeping seasonal badges changed");
  return diff;
}

/** True when two snapshots agree on everything this tool records. The way-back proof asks this. */
export function diffIsEmpty(d: SnapshotDiff): boolean {
  return Object.values(d).every((v) => Array.isArray(v) && v.length === 0);
}

/** The changes a migration names: who gains and who loses which power. */
export interface ExpectedChanges {
  gained?: PowerChange[];
  lost?: PowerChange[];
}

export interface ExpectedVerdict {
  ok: boolean;
  /** Changes the diff shows and the migration did not name. */
  unexpected: Array<PowerChange & { change: "gained" | "lost" }>;
  /** Changes the migration named and the diff does not show. */
  missing: Array<PowerChange & { change: "gained" | "lost" }>;
}

/** Hold a diff to the named changes: nobody gains or loses a power the change did not name, and every named one happened. */
export function checkExpected(d: SnapshotDiff, expected: ExpectedChanges): ExpectedVerdict {
  const key = (c: PowerChange) => `${c.userId}\u0000${c.capability}`;
  const verdict: ExpectedVerdict = { ok: true, unexpected: [], missing: [] };
  for (const change of ["gained", "lost"] as const) {
    const got = new Set(d[change].map(key));
    const want = new Set((expected[change] ?? []).map(key));
    for (const k of Array.from(got).sort()) if (!want.has(k)) verdict.unexpected.push({ ...split(k), change });
    for (const k of Array.from(want).sort()) if (!got.has(k)) verdict.missing.push({ ...split(k), change });
  }
  verdict.ok = verdict.unexpected.length === 0 && verdict.missing.length === 0;
  return verdict;
}

/** The diff as lines a person reads. */
export function diffLines(d: SnapshotDiff): string[] {
  const out: string[] = [];
  for (const c of d.context) out.push(`context moved: ${c}`);
  for (const c of d.gained) out.push(`GAINED  ${c.userId}  ${c.capability}`);
  for (const c of d.lost) out.push(`LOST    ${c.userId}  ${c.capability}`);
  for (const s of d.sources) {
    for (const x of s.added) out.push(`source added    ${s.userId}  ${s.capability}  ${x}`);
    for (const x of s.removed) out.push(`source removed  ${s.userId}  ${s.capability}  ${x}`);
  }
  for (const c of d.counted) out.push(`counted as a holder  ${c.userId}  ${c.capability}  ${c.before} then ${c.after}`);
  for (const c of d.standing) out.push(`door standing  ${c.userId}  ${c.capability}  ${c.before ?? "none"} then ${c.after ?? "none"}`);
  for (const c of d.accounts) out.push(`account  ${c.userId}  ${c.before} then ${c.after}`);
  for (const r of d.roles) out.push(`role ${r.roleId}  added [${r.added.join(", ")}]  removed [${r.removed.join(", ")}]`);
  for (const v of d.village) out.push(`village holds ${v.capability}  ${v.before ?? "nobody"} then ${v.after ?? "nobody"}`);
  for (const r of d.rungs) out.push(`stage rung ${r.capability}  ${r.before ?? "none"} then ${r.after ?? "none"}`);
  return out;
}
