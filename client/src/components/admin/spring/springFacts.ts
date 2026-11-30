/**
 * THE SPRING'S NOW, AS FACTS (design/SPRING.md 2.3): the reads that exist today in, one ordered line per fact out, each
 * with how it stands, what it holds and the one press that opens its fix. Pure: no React, no words, no fetch, so the
 * test can hand it every answer and every failure.
 *
 * THE RULES IT KEEPS
 * - A read that failed is a line of its own, "unknown", and counts as needing a look. It is never well and never zero.
 * - A read refused for a power (401, 403) is "refused": it names the power and is not a fault, but while any read is
 *   refused or unknown the verdict is never "The village is well." (`verdict`).
 * - "Well" is said only when every read behind the line answered and said so.
 * - Agents are the Macaw Nest's (the founder, 28 Nov): the Spring reads nothing of theirs and keeps one door there.
 *
 * The order is the design's: what stops members first (the database, then failures, then connections), then the
 * village's keys, then what members' browsers saw, then what waits on a person elsewhere, then the facts that are
 * always true. The worst line is the first line that is not well, and it is the one thing to do next.
 */
import { connectionRows, type ConnInput } from "@/components/admin/todayGlance";

export type Read<T> =
  | { phase: "loading" }
  | { phase: "ready"; body: T; at: number }
  | { phase: "failed"; status: number; at: number };

/** Where a fix opens: an old room (with the card to scroll to), one of the Spring's own views, or an address. */
export type Fix =
  | { kind: "tab"; tab: string; card?: string }
  | { kind: "view"; view: string; params?: Record<string, string> }
  | { kind: "address"; address: string };

export type Standing = "loading" | "well" | "notWell" | "unknown" | "refused" | "quiet";

export type FactKey =
  | "database"
  | "failures"
  | "connections"
  | "sealing"
  | "signing"
  | "crashes"
  | "agents"
  | "letters"
  | "answers"
  | "capacity"
  | "reports"
  | "release";

/** The read a line came from, by name, for "Read from ... at ...". */
export type ReadName = "health" | "failures" | "integrations" | "signing" | "crashes" | "letters" | "launch" | "capacity" | "inbox" | "platform" | "none";

/** What a line that is not well says, by kind, with the figures its words need. */
export type Detail =
  | { kind: "dbDown"; reason: string | null }
  | { kind: "failing"; count: number; oldestTitle: string; oldestSeconds: number }
  | { kind: "reportStale"; why: Freshness }
  | { kind: "connections"; rows: { id: string; name: string; state: "needs" | "broken"; keySaved: boolean }[] }
  | { kind: "sealing"; problem: string | null }
  | { kind: "signing"; why: "unreadable" | "absent" | "plaintext" | "cannotSign" }
  | { kind: "signingWaits"; by: string; since: string }
  | { kind: "crashes"; count: number; where: string | null; seen: number }
  | { kind: "letters"; count: number }
  | { kind: "answers"; items: { id: string; title: string; detail: string; fixAt: string }[] }
  | { kind: "capacity"; memoryPct: number | null; diskPct: number | null }
  | { kind: "reports"; count: number }
  | { kind: "release"; version: string | null; build: string | null }
  | { kind: "agentsDoor" }
  | { kind: "wellFailures"; checkedSecondsAgo: number; everyMinutes: number }
  | { kind: "wellCapacity"; memoryPct: number | null; diskPct: number | null };

export interface Fact {
  key: FactKey;
  standing: Standing;
  /** The read this line came from, and when its answer arrived (null while loading or for a line with no read). */
  read: ReadName;
  at: number | null;
  /** A failed read's status, for "could not be read" (0: no answer at all). */
  status?: number;
  /** The power a refused read needs (null: the village's admins). */
  power?: string | null;
  detail?: Detail;
  fix: Fix | null;
  /** Counted in the verdict when it is not well. A door or an always-true fact is never counted. */
  counts: boolean;
}

/** The failures report's own fields (server/lib/failedActions.ts, as FailuresTab reads them). */
export interface FailuresBody {
  open?: { title?: string; failingForSeconds?: number }[];
  job?: { everyMinutes?: number; schedulerEnabled?: boolean; lastRunSecondsAgo?: number | null; lastResult?: string | null };
}

export type Freshness =
  | { kind: "schedulerOffNever" }
  | { kind: "schedulerOffStopped" }
  | { kind: "lastRunFailed"; said: string }
  | { kind: "neverRan" }
  | { kind: "firstRunning" }
  | { kind: "outOfTime" }
  | { kind: "skipped" }
  | { kind: "late"; seconds: number; everyMinutes: number }
  | { kind: "fresh"; seconds: number; everyMinutes: number };

/** Whether the failures list is current, the worst true sentence first (FailuresTab.tsx `freshness`, the same order). */
export function freshnessOf(job: NonNullable<FailuresBody["job"]>): Freshness {
  const every = job.everyMinutes ?? 60;
  const result = job.lastResult ?? null;
  const failedRun = !!result && result.startsWith("FAILED:");
  if (!job.schedulerEnabled) return result == null ? { kind: "schedulerOffNever" } : { kind: "schedulerOffStopped" };
  if (failedRun) return { kind: "lastRunFailed", said: String(result).slice("FAILED:".length).trim() };
  if (result == null) return job.lastRunSecondsAgo == null ? { kind: "neverRan" } : { kind: "firstRunning" };
  if (/out of time/.test(result)) return { kind: "outOfTime" };
  if (/skipped: another run/.test(result)) return { kind: "skipped" };
  const since = job.lastRunSecondsAgo ?? 0;
  if (since > every * 60 * 2 + 5 * 60) return { kind: "late", seconds: since, everyMinutes: every };
  return { kind: "fresh", seconds: since, everyMinutes: every };
}

export interface HealthBody {
  status?: string;
  build?: string;
  database?: { ok?: boolean; reason?: string; error?: string };
}
export interface IntegrationsBody extends ConnInput {
  cards?: (NonNullable<ConnInput["cards"]>[number] & { health?: { verdict?: string; operation?: string }[] })[];
  villageSecretsKey?: { configured?: boolean; problem?: string | null };
}
export interface SigningBody {
  atRest?: "sealed" | "plaintext" | "unreadable" | "absent" | null;
  canSign?: boolean;
  pending?: { requestedByName?: string; requestedAt?: string } | null;
}
export interface CrashesBody {
  crashes?: { at?: string; route?: string | null }[];
  signatures?: { lastSeenAt?: string; seenCount?: number; routes?: string[] }[];
}
export interface LettersBody {
  letters?: unknown[];
}
export interface LaunchBody {
  items?: { id?: string; title?: string; detail?: string; state?: string; fixAt?: string }[];
}
export interface CapacityBody {
  memory?: { limitBytes?: number | null; hostTotalBytes?: number; rssBytes?: number };
  disk?: { freeBytes?: number | null; totalBytes?: number | null };
}
export interface PlatformBody {
  version?: string;
  build?: string;
}
/** The review list's split by kind (gardenMount/useLanterns.ts), the one count the Hall's lantern reads. */
export type InboxRead = { phase: "loading" } | { phase: "failed" } | { phase: "ready"; bySource: Partial<Record<string, number>> };

export interface NowReads {
  health: Read<HealthBody>;
  failures: Read<FailuresBody>;
  integrations: Read<IntegrationsBody>;
  signing: Read<SigningBody>;
  crashes: Read<CrashesBody>;
  letters: Read<LettersBody>;
  launch: Read<LaunchBody>;
  capacity: Read<CapacityBody>;
  platform: Read<PlatformBody>;
  inbox: InboxRead;
  /** Where the agents' door goes: the Macaw Nest when this tree has it, else the old room that holds agent accounts. */
  agentsDoor: Fix;
  /** Where "letters an agent drafted" opens: the Tower's record when this tree has it, else the old room that holds them. */
  lettersDoor: Fix;
}

/** The two questions only the village can answer (VillageAnswers.tsx ASKS). */
export const VILLAGE_ASKS = ["village-timezone", "village-currency"] as const;

const DAY_MS = 24 * 60 * 60 * 1000;
const FULL_PCT = 80;

const isRefusal = (status: number) => status === 401 || status === 403;

/** A line for a read that is still loading, failed or was refused; null when the read answered. */
function notAnswered(key: FactKey, read: ReadName, r: Read<unknown>, fix: Fix | null, power: string | null = null): Fact | null {
  if (r.phase === "loading") return { key, standing: "loading", read, at: null, fix: null, counts: false };
  if (r.phase === "failed") {
    if (isRefusal(r.status)) return { key, standing: "refused", read, at: r.at, status: r.status, power, fix: null, counts: false };
    return { key, standing: "unknown", read, at: r.at, status: r.status, fix, counts: true };
  }
  return null;
}

const pct = (part: number | null | undefined, whole: number | null | undefined): number | null =>
  typeof part === "number" && typeof whole === "number" && whole > 0 ? Math.round((part / whole) * 100) : null;

/** Every line of Now, in the design's order. `now` is the moment the lines are drawn, for "in the last day". */
export function springFacts(r: NowReads, now: number = Date.now()): Fact[] {
  const out: Fact[] = [];

  // N1. The database answers: /health's own probe (public; its 503 carries the fact).
  {
    const fix: Fix | null = null;
    const gap = notAnswered("database", "health", r.health, fix);
    if (gap) out.push(gap);
    else if (r.health.phase === "ready") {
      const db = r.health.body.database;
      if (db?.ok === true) out.push({ key: "database", standing: "well", read: "health", at: r.health.at, fix: null, counts: false });
      else if (db && db.ok === false) out.push({ key: "database", standing: "notWell", read: "health", at: r.health.at, detail: { kind: "dbDown", reason: db.reason ?? db.error ?? null }, fix: null, counts: true });
      else out.push({ key: "database", standing: "unknown", read: "health", at: r.health.at, status: 200, fix: null, counts: true });
    }
  }

  // N2. What is failing, and whether that list is current.
  {
    const fix: Fix = { kind: "tab", tab: "failures" };
    const gap = notAnswered("failures", "failures", r.failures, fix);
    if (gap) out.push(gap);
    else if (r.failures.phase === "ready") {
      const body = r.failures.body;
      const open = Array.isArray(body.open) ? body.open : null;
      if (!open || !body.job) out.push({ key: "failures", standing: "unknown", read: "failures", at: r.failures.at, status: 200, fix, counts: true });
      else if (open.length > 0) {
        const oldest = open.reduce((a, b) => ((b.failingForSeconds ?? 0) > (a.failingForSeconds ?? 0) ? b : a), open[0]);
        out.push({ key: "failures", standing: "notWell", read: "failures", at: r.failures.at, detail: { kind: "failing", count: open.length, oldestTitle: oldest.title ?? "", oldestSeconds: oldest.failingForSeconds ?? 0 }, fix, counts: true });
      } else {
        const f = freshnessOf(body.job);
        if (f.kind === "fresh") out.push({ key: "failures", standing: "well", read: "failures", at: r.failures.at, detail: { kind: "wellFailures", checkedSecondsAgo: f.seconds, everyMinutes: f.everyMinutes }, fix, counts: false });
        // An empty list the report has not checked is not "nothing is failing" (FailuresTab `checkedCleanly`).
        else out.push({ key: "failures", standing: "notWell", read: "failures", at: r.failures.at, detail: { kind: "reportStale", why: f }, fix, counts: true });
      }
    }
  }

  // N3. Connections: the four the admin strip reads (todayGlance `connectionRows`), plus any other card whose last real call failed.
  {
    const fix: Fix = { kind: "tab", tab: "integrations" };
    const gap = notAnswered("connections", "integrations", r.integrations, fix);
    if (gap) out.push(gap);
    else if (r.integrations.phase === "ready") {
      const body = r.integrations.body;
      if (!Array.isArray(body.cards)) out.push({ key: "connections", standing: "unknown", read: "integrations", at: r.integrations.at, status: 200, fix, counts: true });
      else {
        const rows = connectionRows(body);
        const keyed = (id: string) => (rows.find((x) => x.id === id)?.detail ?? "").startsWith("A key is saved");
        const bad: { id: string; name: string; state: "needs" | "broken"; keySaved: boolean }[] = rows
          .filter((x) => x.state !== "working")
          .map((x) => ({ id: x.id, name: x.name, state: x.state as "needs" | "broken", keySaved: keyed(x.id) }));
        const covered = new Set(["email", "payments", "events", "saberra"]);
        for (const c of body.cards) {
          const mod = c.module ?? "";
          const keyName = c.key ?? "";
          if (covered.has(mod) || keyName === "resend_api_key" || keyName === "stripe_secret_key") continue;
          if ((c.health ?? []).some((h) => h.verdict === "failing")) bad.push({ id: keyName || mod, name: c.title ?? (keyName || mod), state: "broken", keySaved: true });
        }
        out.push(
          bad.length === 0
            ? { key: "connections", standing: "well", read: "integrations", at: r.integrations.at, fix, counts: false }
            : {
                key: "connections",
                standing: "notWell",
                read: "integrations",
                at: r.integrations.at,
                detail: { kind: "connections", rows: bad.sort((a, b) => (a.state === b.state ? 0 : a.state === "broken" ? -1 : 1)) },
                fix: { kind: "tab", tab: bad[0].id === "calendar" ? "events-admin" : "integrations", card: bad[0].id },
                counts: true,
              },
        );
      }
    }
  }

  // N4. The sealing key, from the same read.
  {
    const fix: Fix = { kind: "tab", tab: "integrations" };
    const gap = notAnswered("sealing", "integrations", r.integrations, fix);
    if (gap) out.push(gap);
    else if (r.integrations.phase === "ready") {
      const s = r.integrations.body.villageSecretsKey;
      if (!s || typeof s.configured !== "boolean") out.push({ key: "sealing", standing: "unknown", read: "integrations", at: r.integrations.at, status: 200, fix, counts: true });
      else if (s.configured) out.push({ key: "sealing", standing: "well", read: "integrations", at: r.integrations.at, fix, counts: false });
      else out.push({ key: "sealing", standing: "notWell", read: "integrations", at: r.integrations.at, detail: { kind: "sealing", problem: s.problem ?? null }, fix, counts: true });
    }
  }

  // N5. The signing key, and a replacement waiting for a second admin.
  {
    const fix: Fix = { kind: "tab", tab: "integrations" };
    const gap = notAnswered("signing", "signing", r.signing, fix);
    if (gap) out.push(gap);
    else if (r.signing.phase === "ready") {
      const b = r.signing.body;
      const at = r.signing.at;
      if (typeof b.canSign !== "boolean") out.push({ key: "signing", standing: "unknown", read: "signing", at, status: 200, fix, counts: true });
      else if (b.atRest === "unreadable" || b.atRest === "absent" || b.atRest === "plaintext") out.push({ key: "signing", standing: "notWell", read: "signing", at, detail: { kind: "signing", why: b.atRest }, fix, counts: true });
      else if (!b.canSign) out.push({ key: "signing", standing: "notWell", read: "signing", at, detail: { kind: "signing", why: "cannotSign" }, fix, counts: true });
      else if (b.pending) out.push({ key: "signing", standing: "notWell", read: "signing", at, detail: { kind: "signingWaits", by: b.pending.requestedByName ?? "", since: b.pending.requestedAt ?? "" }, fix, counts: true });
      else out.push({ key: "signing", standing: "well", read: "signing", at, fix, counts: false });
    }
  }

  // N6. Crashes in members' browsers, in the last day.
  {
    const fix: Fix = { kind: "view", view: "crashes" };
    const gap = notAnswered("crashes", "crashes", r.crashes, fix);
    if (gap) out.push(gap);
    else if (r.crashes.phase === "ready") {
      const b = r.crashes.body;
      if (!Array.isArray(b.signatures) && !Array.isArray(b.crashes)) out.push({ key: "crashes", standing: "unknown", read: "crashes", at: r.crashes.at, status: 200, fix, counts: true });
      else {
        const recent = (iso?: string) => !!iso && now - Date.parse(iso) < DAY_MS;
        const sigs = (b.signatures ?? []).filter((s) => recent(s.lastSeenAt));
        const plain = (b.crashes ?? []).filter((c) => recent(c.at));
        const count = sigs.length > 0 ? sigs.length : plain.length;
        if (count === 0) out.push({ key: "crashes", standing: "well", read: "crashes", at: r.crashes.at, fix, counts: false });
        else {
          const most = sigs.reduce<(typeof sigs)[number] | null>((a, s) => (!a || (s.seenCount ?? 0) > (a.seenCount ?? 0) ? s : a), null);
          const where = most?.routes?.[0] ?? plain[0]?.route ?? null;
          out.push({ key: "crashes", standing: "notWell", read: "crashes", at: r.crashes.at, detail: { kind: "crashes", count, where, seen: most?.seenCount ?? plain.length }, fix, counts: true });
        }
      }
    }
  }

  // N7. Agents: the Macaw Nest's. One door, no read.
  out.push({ key: "agents", standing: "quiet", read: "none", at: null, detail: { kind: "agentsDoor" }, fix: r.agentsDoor, counts: false });

  // N8. Letters an agent drafted, waiting for a person to send or drop. The Spring draws no send button.
  {
    const gap = notAnswered("letters", "letters", r.letters, r.lettersDoor);
    if (gap) out.push(gap);
    else if (r.letters.phase === "ready") {
      const list = r.letters.body.letters;
      if (!Array.isArray(list)) out.push({ key: "letters", standing: "unknown", read: "letters", at: r.letters.at, status: 200, fix: r.lettersDoor, counts: true });
      else if (list.length === 0) out.push({ key: "letters", standing: "well", read: "letters", at: r.letters.at, fix: null, counts: false });
      else out.push({ key: "letters", standing: "notWell", read: "letters", at: r.letters.at, detail: { kind: "letters", count: list.length }, fix: r.lettersDoor, counts: true });
    }
  }

  // N9. The two questions only this village can answer: the server's own words, a door to each field.
  {
    const gap = notAnswered("answers", "launch", r.launch, null);
    if (gap) out.push(gap);
    else if (r.launch.phase === "ready") {
      const items = r.launch.body.items;
      if (!Array.isArray(items)) out.push({ key: "answers", standing: "unknown", read: "launch", at: r.launch.at, status: 200, fix: null, counts: true });
      else {
        const missing = items
          .filter((i) => (VILLAGE_ASKS as readonly string[]).includes(i.id ?? "") && i.state === "missing")
          .map((i) => ({ id: i.id ?? "", title: i.title ?? "", detail: i.detail ?? "", fixAt: i.fixAt ?? "" }));
        const safe = missing.filter((m) => m.fixAt.startsWith("/") && !m.fixAt.startsWith("//"));
        if (missing.length === 0) out.push({ key: "answers", standing: "well", read: "launch", at: r.launch.at, fix: null, counts: false });
        else out.push({ key: "answers", standing: "notWell", read: "launch", at: r.launch.at, detail: { kind: "answers", items: missing }, fix: safe[0] ? { kind: "address", address: safe[0].fixAt } : null, counts: true });
      }
    }
  }

  // N10. Room on the server, for whoever holds the power to recover the village.
  {
    const gap = notAnswered("capacity", "capacity", r.capacity, null, "operator.recover");
    if (gap) out.push(gap);
    else if (r.capacity.phase === "ready") {
      const b = r.capacity.body;
      const mem = b.memory ? pct(b.memory.rssBytes, b.memory.limitBytes ?? b.memory.hostTotalBytes) : null;
      const disk = b.disk && typeof b.disk.freeBytes === "number" && typeof b.disk.totalBytes === "number" && b.disk.totalBytes > 0 ? pct(b.disk.totalBytes - b.disk.freeBytes, b.disk.totalBytes) : null;
      if (mem == null && disk == null) out.push({ key: "capacity", standing: "unknown", read: "capacity", at: r.capacity.at, status: 200, fix: null, counts: true });
      else if ((mem ?? 0) >= FULL_PCT || (disk ?? 0) >= FULL_PCT) out.push({ key: "capacity", standing: "notWell", read: "capacity", at: r.capacity.at, detail: { kind: "capacity", memoryPct: mem, diskPct: disk }, fix: null, counts: true });
      else out.push({ key: "capacity", standing: "well", read: "capacity", at: r.capacity.at, detail: { kind: "wellCapacity", memoryPct: mem, diskPct: disk }, fix: null, counts: false });
    }
  }

  // N12. Notes and reports from members, the Hall's to answer.
  {
    const fix: Fix = { kind: "tab", tab: "feedback" };
    if (r.inbox.phase === "loading") out.push({ key: "reports", standing: "loading", read: "inbox", at: null, fix: null, counts: false });
    else if (r.inbox.phase === "failed") out.push({ key: "reports", standing: "unknown", read: "inbox", at: null, status: 0, fix, counts: true });
    else {
      const n = (r.inbox.bySource.feedback ?? 0) + (r.inbox.bySource.report ?? 0);
      out.push(n === 0 ? { key: "reports", standing: "well", read: "inbox", at: null, fix: null, counts: false } : { key: "reports", standing: "notWell", read: "inbox", at: null, detail: { kind: "reports", count: n }, fix, counts: true });
    }
  }

  // N11. The release: always drawn small, never a fault. Facts only; no "update available", since no read says so.
  {
    if (r.platform.phase === "ready") {
      const build = r.platform.body.build ?? (r.health.phase === "ready" ? r.health.body.build ?? null : null);
      out.push({ key: "release", standing: "quiet", read: "platform", at: r.platform.at, detail: { kind: "release", version: r.platform.body.version ?? null, build }, fix: null, counts: false });
    } else if (r.platform.phase === "failed") out.push({ key: "release", standing: "quiet", read: "platform", at: r.platform.at, status: r.platform.status, fix: null, counts: false });
  }

  return out;
}

export type Verdict =
  | { kind: "loading" }
  | { kind: "well" }
  /** Every read that answered is well, and some were refused: never "The village is well." */
  | { kind: "wellAsFarAsRead"; refused: number }
  | { kind: "needs"; count: number };

/** The first line of Now. "Well" only when every read behind it answered and every line is well. */
export function verdictOf(facts: readonly Fact[]): Verdict {
  const counted = facts.filter((f) => f.counts && (f.standing === "notWell" || f.standing === "unknown"));
  if (counted.length > 0) return { kind: "needs", count: counted.length };
  if (facts.some((f) => f.standing === "loading")) return { kind: "loading" };
  const refused = facts.filter((f) => f.standing === "refused").length;
  return refused > 0 ? { kind: "wellAsFarAsRead", refused } : { kind: "well" };
}

/** The one thing to do next: the first line, in order, that is not well and has a fix. */
export function nextThing(facts: readonly Fact[]): Fact | null {
  return facts.find((f) => f.counts && (f.standing === "notWell" || f.standing === "unknown") && f.fix) ?? null;
}
