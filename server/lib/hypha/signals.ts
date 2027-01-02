/**
 * SIGNALS: a village telling its space on Hypha that something happened here.
 *
 * Hypha's Signals board takes short posts from a community's own app, with a key
 * that belongs to one space and can do nothing else. Each kind is its own dial,
 * and the whole part is off until a village switches it on.
 *
 * WHAT NEVER LEAVES. The board can be read by anybody, so:
 *   - no member's name. A title that holds one, in any spelling the village
 *     knows, is left out and the signal says only what kind of thing happened;
 *   - no amounts. A title with any figure in it is left out the same way;
 *   - no journal, and nothing that is about one person. Only decisions about the
 *     village's own rules are sent (`VILLAGE_DECISIONS`), never a seat, a badge, an
 *     application or a payment.
 *   - no title the village keeps to its members. A decision is named only while a
 *     visitor here could read it too, which is the village's own setting for governance.
 * A title is looked at twice: when it is written down, and again as it goes.
 *
 * NOTHING FROM BEFORE. Switching a kind on marks everything that already happened
 * as `before`, so a village's history does not arrive on the board in one evening.
 *
 * IT KEEPS TRYING, AND THEN SAYS SO. An item waits longer after each failure, for
 * about four days. Then it gives up, and the admins are told. Our own id goes with
 * every send and Hypha answers a repeat with the signal it already has, so trying
 * again never posts twice.
 *
 * THE KEY goes only to hypha.earth, whatever address the village typed, and as a
 * bearer key, which the guarded fetch drops if an answer sends it anywhere else.
 */
import { createHash } from "node:crypto";
import type { Pool } from "mysql2/promise";
import { SIGNAL_DIAL, SIGNAL_KINDS, type AdminSignals, type SignalKind, type SignalView } from "../../../shared/hyphaSignals";
import * as repo from "../../repos/hyphaSignals";
import { withNamedLock } from "../../repos/namedLock";
import { mentionedMembers, type NamedMember } from "../nameSwap";
import { boolVar, stringVar } from "../variables";
import { openToVisitors } from "../visitorDoors";

export interface SignalSpace {
  origin: string;
  slug: string;
}

export interface SignalDeps {
  pool: Pool;
  /** The module is open to members. A preview sends nothing to a public board. */
  moduleOn: boolean;
  key: () => string;
  /** Every name the village knows. A failure to read them sends nothing. */
  roster: () => Promise<NamedMember[]>;
  season: () => { id?: unknown; name?: unknown } | null;
  /** This village's own address, for the link in each signal. */
  origin: () => string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now?: () => number;
}

export interface SignalRun {
  sent: number;
  failed: number;
  /** Something a person has to look at: an item that gave up, or a key Hypha refused. */
  tell: boolean;
}

/** Decisions about how the village works. A subject that is not here is never sent, whatever it is called. */
export const VILLAGE_DECISIONS = ["mechanics", "mint_rule", "governance_mode", "agreement", "conflict_agreement", "org_draft", "gps_change", "advisory"] as const;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** How long an item waits after each failure. After the last one it gives up. */
const WAITS = [5 * MINUTE, 15 * MINUTE, HOUR, 4 * HOUR, 12 * HOUR, 24 * HOUR, 24 * HOUR, 24 * HOUR];
const PER_RUN = 20;
const TIMEOUT_MS = 15_000;
const TITLE_CAP = 50;

/** The space a village's Hypha address names, or null when it is not one of Hypha's own. */
export function signalSpace(orgUrl: string): SignalSpace | null {
  try {
    const url = new URL(orgUrl.trim());
    const slug = /^\/(?:[a-z]{2}\/)?dho\/([a-z0-9][a-z0-9'-]{0,80})(?:\/|$)/i.exec(url.pathname)?.[1];
    const hyphas = url.hostname === "hypha.earth" || url.hostname.endsWith(".hypha.earth");
    return url.protocol === "https:" && hyphas && !url.port && !url.username && slug ? { origin: url.origin, slug } : null;
  } catch {
    return null;
  }
}

// A figure in any script, a currency sign, an address or a link. The constructor, because the typecheck refuses the `u` flag on a literal.
const TELLS = new RegExp(String.raw`[\p{N}\p{Sc}@<>]|://|www\.`, "u");

/** A title that says nothing about a person and holds no figure, or null. */
export function safeTitle(title: string | null, roster: readonly NamedMember[]): string | null {
  const text = (title ?? "").replace(/\s+/g, " ").trim();
  if (!text || text.length > 120) return null;
  if (TELLS.test(text)) return null;
  // As one person, so a name two members share is a hit too.
  const everyone: NamedMember = { id: "anyone", names: roster.flatMap((m) => m.names) };
  return mentionedMembers([text], [everyone]).size ? null : text;
}

/** The module whose visitors decide whether a title may be read outside. A season and a moon are on the village's own front page. */
const TITLE_FROM: Partial<Record<SignalKind, string>> = { decision: "governance", quest: "quests" };

/** What a signal may name, as the village stands now. */
function wordsFor(kind: SignalKind, title: string | null, roster: readonly NamedMember[]): string | null {
  const from = TITLE_FROM[kind];
  return from && !openToVisitors(from) ? null : safeTitle(title, roster);
}

const SAYS: Record<SignalKind, { title: string; plain: string; named: (t: string) => string; page: string; type: "Insight" | "Opportunity" }> = {
  decision: { title: "A decision passed", plain: "The village passed a decision.", named: (t) => `The village passed a decision: ${t}.`, page: "/decisions", type: "Insight" },
  season: { title: "A season opened", plain: "A new season opened in the village.", named: (t) => `A new season opened in the village: ${t}.`, page: "/", type: "Insight" },
  moon: { title: "A moon closed", plain: "The village closed another moon.", named: () => "The village closed another moon.", page: "/", type: "Insight" },
  quest: { title: "A quest opened", plain: "A quest is open in the village.", named: (t) => `A quest is open in the village: ${t}.`, page: "/quests", type: "Opportunity" },
};

/** One signal exactly as Hypha receives it. */
export function signalBody(kind: SignalKind, words: string | null, externalId: string, origin: string) {
  const says = SAYS[kind];
  const named = words ? `${says.title}: ${words}` : says.title;
  const site = /^https:\/\//.test(origin) ? ` ${origin.replace(/\/+$/, "")}${says.page}` : "";
  return {
    title: named.length <= TITLE_CAP ? named : says.title,
    description: `${words ? says.named(words) : says.plain}${site}`,
    type: says.type,
    priority: "low" as const,
    tags: ["Village"],
    externalId,
  };
}

// ── What is switched on ─────────────────────────────────────────────────────

export const signalsOn = (): boolean => stringVar("hypha.signals") === "on";
const kindOn = (kind: SignalKind) => boolVar(SIGNAL_DIAL[kind]);
const startKey = (kind: SignalKind) => `start:${kind}`;
const idOf = (sourceKey: string) => `sig-${createHash("sha256").update(sourceKey).digest("hex").slice(0, 32)}`;

/** What has happened of one kind. `settled` leaves out a decision the stewards may still stop. */
async function factsOf(deps: SignalDeps, kind: SignalKind, settled: boolean): Promise<repo.Fact[]> {
  if (kind === "decision") return repo.passedDecisions(deps.pool, VILLAGE_DECISIONS, settled);
  if (kind === "moon") return repo.closedMoons(deps.pool);
  if (kind === "quest") return repo.openQuests(deps.pool);
  const season = deps.season();
  return season?.id ? [{ ref: String(season.id), title: season.name == null ? null : String(season.name) }] : [];
}

/** Write down what is new, for each kind that is on. A kind seen for the first time writes down its past as `before`. */
async function collect(deps: SignalDeps, roster: readonly NamedMember[]): Promise<void> {
  for (const kind of SIGNAL_KINDS) {
    if (!kindOn(kind)) {
      await stop(deps.pool, kind);
      continue;
    }
    const known = await repo.knownKeys(deps.pool, kind);
    const started = known.has(startKey(kind));
    const fresh = (await factsOf(deps, kind, started)).filter((f) => !known.has(`${kind}:${f.ref}`));
    await repo.insertSignals(deps.pool, fresh.map((f) => {
      const sourceKey = `${kind}:${f.ref}`;
      return { id: idOf(sourceKey), sourceKey, kind, state: started ? "waiting" : "before", words: started ? wordsFor(kind, f.title, roster) : null };
    }));
    // Last, so a run that stops half way starts over and sends nothing old.
    if (!started) await repo.insertSignals(deps.pool, [{ id: idOf(startKey(kind)), sourceKey: startKey(kind), kind, state: "before", words: null }]);
  }
}

async function stop(pool: Pool, kind: SignalKind): Promise<void> {
  await repo.dropStart(pool, kind, startKey(kind));
  await repo.holdWaiting(pool, kind);
}

// ── Sending ─────────────────────────────────────────────────────────────────

type Sent =
  | { how: "landed"; url: string | null }
  /** Hypha will never take this one as it is. */
  | { how: "refused"; why: string }
  /** The key or the space is wrong, so nothing else will land either. */
  | { how: "locked"; why: string }
  /** Nobody answered, or not now. */
  | { how: "later"; why: string };

async function send(deps: SignalDeps, space: SignalSpace, key: string, body: object): Promise<Sent> {
  try {
    const res = await deps.fetch(`${space.origin}/api/v1/spaces/${encodeURIComponent(space.slug)}/signals`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if ([401, 403, 404].includes(res.status)) return { how: "locked", why: `status:${res.status}` };
    if ([400, 409, 413, 422].includes(res.status)) return { how: "refused", why: `status:${res.status}` };
    if (res.status !== 200 && res.status !== 201) return { how: "later", why: `status:${res.status}` };
    const said = (await res.json().catch(() => null)) as { id?: unknown; url?: unknown } | null;
    // A page that is not the answer we asked for is no proof that anything landed.
    if (said?.id == null) return { how: "later", why: "no-receipt" };
    const url = typeof said.url === "string" && said.url.startsWith(`${space.origin}/`) && said.url.length <= 300 ? said.url : null;
    return { how: "landed", url };
  } catch {
    return { how: "later", why: "no-answer" };
  }
}

async function drain(deps: SignalDeps, space: SignalSpace, key: string, roster: readonly NamedMember[]): Promise<SignalRun> {
  const now = deps.now ?? Date.now;
  const run: SignalRun = { sent: 0, failed: 0, tell: false };
  for (const row of await repo.dueSignals(deps.pool, now(), PER_RUN)) {
    const got = await send(deps, space, key, signalBody(row.kind, wordsFor(row.kind, row.words, roster), row.sourceKey, deps.origin()));
    if (got.how === "landed") {
      await repo.markSent(deps.pool, row.id, got.url);
      run.sent += 1;
      continue;
    }
    run.failed += 1;
    const wait = got.how === "refused" ? undefined : WAITS[row.attempts];
    await repo.markFailed(deps.pool, row.id, got.why, wait === undefined ? null : now() + wait);
    if (wait === undefined || got.how === "locked") run.tell = true;
    // The rest would meet the same answer.
    if (got.how !== "refused") break;
  }
  return run;
}

/** One pass: what is new is written down, and what is due is sent. Null when this part is off, not set up, or already running. */
export async function runSignals(deps: SignalDeps): Promise<SignalRun | null> {
  if (!deps.moduleOn || !signalsOn()) {
    for (const kind of SIGNAL_KINDS) await stop(deps.pool, kind);
    return null;
  }
  const space = signalSpace(stringVar("hypha.org_url"));
  const key = deps.key();
  // Not set up yet, or the key is being changed: what waits keeps waiting, and nothing starts.
  if (!space || !key) return null;
  const roster = await deps.roster();
  const ran = await withNamedLock(deps.pool, "hypha-signals", async () => {
    await collect(deps, roster);
    return drain(deps, space, key, roster);
  });
  return ran.ran ? ran.value : null;
}

/** What the signals panel reads. The key itself is never part of it. */
export async function adminSignals(pool: Pool, input: { moduleOn: boolean; hasKey: boolean }): Promise<AdminSignals> {
  return {
    on: signalsOn(),
    moduleOn: input.moduleOn,
    space: signalSpace(stringVar("hypha.org_url"))?.slug ?? null,
    hasKey: input.hasKey,
    kinds: { decision: kindOn("decision"), season: kindOn("season"), moon: kindOn("moon"), quest: kindOn("quest") },
    signals: (await repo.recentSignals(pool, 30)).map((s) => ({
      id: s.id,
      kind: s.kind,
      state: s.state as SignalView["state"],
      title: signalBody(s.kind, s.words, s.sourceKey, "").title,
      attempts: s.attempts,
      lastError: s.lastError,
      url: s.url,
      createdAt: s.createdAt,
    })),
  };
}

export const trySignalAgain = (pool: Pool, id: string): Promise<boolean> => repo.tryAgain(pool, id);
