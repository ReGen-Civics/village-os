/**
 * THE SEED VAULT: what a village's backups say about themselves, read on the Host stone.
 *
 * A backup job that dies quietly is the failure that costs a village its story. Amora's offsite job
 * once died at its first line while its host still marked the run a success. So each backup job,
 * after every run, sends the village one small note (a heartbeat): which copy it is, whether the
 * run kept its seeds, whether the restore drill opened them, and a few counts. The note carries no
 * data, no file names and no secret. The village keeps the newest notes per copy and reads them on
 * the Host stone and on the backup drill's launch row.
 *
 * Two copies, named by where they live:
 *   github    the scheduled backup workflow, kept as Actions artifacts beside the code
 *   offsite   a second job that stores outside the code host, so a takedown leaves a copy
 *
 * Pure: no database, no clock of its own. `server/routes/seedVault.ts` stores and serves it, and
 * `server/lib/launch.ts` reads `drillPassedWithin` for the `backups-drilled` row.
 */
import { cycleBoundsFor } from "./lunar";

export const SEED_VAULT_COPIES = ["github", "offsite"] as const;
export type SeedVaultCopy = (typeof SEED_VAULT_COPIES)[number];

/** The `app_config` document the notes live in. */
export const SEED_VAULT_DOC_KEY = "seed-vault";

/** Notes kept per copy. Sixty covers two moons of nightly runs with room for a rerun. */
export const SEED_VAULT_KEEP = 60;

/** A drill this recent turns the backup drill's launch row green on its own. */
export const DRILL_FRESH_HOURS = 36;

/** A copy with no kept night this recent reads as missed. One missed night is enough to say so. */
export const MISSED_AFTER_HOURS = 30;

export interface SeedVaultCounts {
  mysqlTables?: number;
  postgresTables?: number;
  uploadsFiles?: number;
  repos?: number;
}

export interface SeedVaultNote {
  copy: SeedVaultCopy;
  ok: boolean;
  drillPassed: boolean;
  /** When the run finished, ISO-8601, as the job reports it. */
  at: string;
  /** The step that failed, only when ok is false. */
  step?: string;
  counts?: SeedVaultCounts;
  runUrl?: string;
}

export type SeedVaultDoc = { [K in SeedVaultCopy]?: SeedVaultNote[] };

const COUNT_KEYS = ["mysqlTables", "postgresTables", "uploadsFiles", "repos"] as const;
const BODY_KEYS = new Set(["copy", "ok", "drillPassed", "at", "step", "counts", "runUrl"]);

/**
 * The one reader for a note arriving from a backup job. Anything outside the contract is refused
 * whole, with the reason, so a job that drifts learns it on its next run.
 */
export function parseSeedVaultNote(body: unknown): { ok: true; note: SeedVaultNote } | { ok: false; reason: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, reason: "body must be a JSON object" };
  const b = body as Record<string, unknown>;
  for (const k of Object.keys(b)) if (!BODY_KEYS.has(k)) return { ok: false, reason: `unknown field ${k}` };
  if (!SEED_VAULT_COPIES.includes(b.copy as SeedVaultCopy)) return { ok: false, reason: "copy must be github or offsite" };
  if (typeof b.ok !== "boolean") return { ok: false, reason: "ok must be true or false" };
  if (typeof b.drillPassed !== "boolean") return { ok: false, reason: "drillPassed must be true or false" };
  if (typeof b.at !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(b.at) || Number.isNaN(Date.parse(b.at))) {
    return { ok: false, reason: "at must be an ISO-8601 time" };
  }
  const note: SeedVaultNote = { copy: b.copy as SeedVaultCopy, ok: b.ok, drillPassed: b.drillPassed, at: new Date(b.at).toISOString() };
  if (b.step !== undefined) {
    if (b.ok) return { ok: false, reason: "step is only sent when ok is false" };
    if (typeof b.step !== "string" || b.step.length === 0 || b.step.length > 80) return { ok: false, reason: "step must be 1 to 80 characters" };
    note.step = b.step;
  }
  if (b.counts !== undefined) {
    if (!b.counts || typeof b.counts !== "object" || Array.isArray(b.counts)) return { ok: false, reason: "counts must be an object" };
    const c = b.counts as Record<string, unknown>;
    const counts: SeedVaultCounts = {};
    for (const k of Object.keys(c)) {
      if (!(COUNT_KEYS as readonly string[]).includes(k)) return { ok: false, reason: `unknown count ${k}` };
      const v = c[k];
      if (typeof v !== "number" || !Number.isInteger(v) || v < 0) return { ok: false, reason: `${k} must be a whole number` };
      counts[k as (typeof COUNT_KEYS)[number]] = v;
    }
    note.counts = counts;
  }
  if (b.runUrl !== undefined) {
    if (typeof b.runUrl !== "string" || b.runUrl.length > 300 || !/^https:\/\/[^\s]+$/.test(b.runUrl)) {
      return { ok: false, reason: "runUrl must be an https address of at most 300 characters" };
    }
    note.runUrl = b.runUrl;
  }
  return { ok: true, note };
}

/** The document with one more note, newest first, capped per copy. */
export function addSeedVaultNote(doc: SeedVaultDoc, note: SeedVaultNote): SeedVaultDoc {
  const list = [note, ...(doc[note.copy] ?? [])]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, SEED_VAULT_KEEP);
  return { ...doc, [note.copy]: list };
}

const HOUR = 3_600_000;

/** True when any copy reported a drill that opened its seeds within `hours` of now. */
export function drillPassedWithin(doc: SeedVaultDoc, now: Date, hours: number = DRILL_FRESH_HOURS): SeedVaultNote | null {
  let best: SeedVaultNote | null = null;
  for (const copy of SEED_VAULT_COPIES) {
    for (const n of doc[copy] ?? []) {
      if (!n.ok || !n.drillPassed) continue;
      const age = now.getTime() - Date.parse(n.at);
      if (age < 0 || age > hours * HOUR) continue;
      if (!best || Date.parse(n.at) > Date.parse(best.at)) best = n;
    }
  }
  return best;
}

export interface SeedJar {
  copy: SeedVaultCopy;
  /** No note has ever arrived from this copy. */
  silent: boolean;
  /** The newest night this copy kept its seeds and the drill opened them. */
  lastKeptAt: string | null;
  counts: SeedVaultCounts | null;
  /** The newest note is a failure: its step, and when. */
  failedStep: string | null;
  failedAt: string | null;
  runUrl: string | null;
  /** No kept night within MISSED_AFTER_HOURS. */
  missed: boolean;
  /** Nights this moon on which this copy kept its seeds with a passing drill. */
  keptThisMoon: number;
}

export interface SeedVaultView {
  jars: SeedJar[];
  /** Nights of the current moon so far, today included. */
  nightsThisMoon: number;
  moonStartedAt: string;
}

/** What the Host stone draws. Every number is the village's own. */
export function seedVaultView(doc: SeedVaultDoc, now: Date): SeedVaultView {
  const moon = cycleBoundsFor(now);
  const start = moon.startsAt.getTime();
  const jars = SEED_VAULT_COPIES.map((copy): SeedJar => {
    const notes = doc[copy] ?? [];
    const kept = notes.filter((n) => n.ok && n.drillPassed);
    const newest = notes[0] ?? null;
    const lastKept = kept[0] ?? null;
    const nights = new Set(kept.filter((n) => Date.parse(n.at) >= start && Date.parse(n.at) <= now.getTime()).map((n) => n.at.slice(0, 10)));
    const failed = newest && !newest.ok ? newest : null;
    return {
      copy,
      silent: notes.length === 0,
      lastKeptAt: lastKept?.at ?? null,
      counts: lastKept?.counts ?? null,
      failedStep: failed ? (failed.step ?? null) : null,
      failedAt: failed?.at ?? null,
      runUrl: (failed ?? lastKept)?.runUrl ?? null,
      missed: !lastKept || now.getTime() - Date.parse(lastKept.at) > MISSED_AFTER_HOURS * HOUR,
      keptThisMoon: nights.size,
    };
  });
  const nightsThisMoon = Math.max(1, Math.ceil((now.getTime() - start) / (24 * HOUR)));
  return { jars, nightsThisMoon, moonStartedAt: moon.startsAt.toISOString() };
}

/**
 * The backup drill's launch row, read from the notes: a sentence when a drill opened the seeds
 * within DRILL_FRESH_HOURS, null otherwise. Null leaves the row to its manual confirm, which keeps
 * working for a village whose backup job sends no notes.
 */
export function backupDrillFromNotes(doc: SeedVaultDoc | null, now: Date): string | null {
  const n = doc ? drillPassedWithin(doc, now) : null;
  if (!n) return null;
  const where = n.copy === "github" ? "the GitHub copy" : "the offsite copy";
  return `The drill opened the seeds on ${where}, ${n.at.slice(0, 16).replace("T", " ")} UTC`;
}
