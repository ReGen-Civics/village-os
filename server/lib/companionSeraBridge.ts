/**
 * THE COMPANION BRIDGE: the poll, the outcome return and the chat, over
 * `SeraCompanionLink` (companionSera.ts).
 *
 * The village pulls, the service never pushes. One run:
 *
 *   1. Read the records changed since the stored cursor (`member_task_bridge`,
 *      setting `companion_poll_since`: no table of its own).
 *   2. A `Withdrawn` or `Superseded` record withdraws what it landed, if that is
 *      still undecided. A decided item keeps its decision.
 *   3. An `Open` record is checked by `recordToLandInput` (no source, a fraction,
 *      a contact, an unknown kind: refused whole), placed on a role through
 *      `orgRoleForSera`, and landed through `landItem` on each ACTIVE role
 *      companion of that role whose engine is "saberra". A village guide's
 *      companion never receives the service's items. A record that already
 *      landed is not landed twice, whoever holds the role now.
 *   4. Items the members decided in the last two days are told to the service.
 *      Its upsert keeps the latest outcome per item, so a resend is harmless and
 *      a failed send is retried by the next run with no marker table. A process
 *      remembers what it sent so a quiet village does not resend every run.
 *
 * Refused for good (no source, a bad kind): the cursor moves past it. Held for
 * a retry (the role is not tied yet, or no companion on it speaks through the
 * service): the cursor stays at that record for up to a week, then moves on.
 */
import type { Pool } from "mysql2/promise";
import { effectiveLifecycle } from "./modules";
import { syncPreflight } from "./saberraTokens";
import { landItem, type CompanionsEnv, type LandResult } from "./companions";
import { NOT_CONNECTED, outcomeFor, recordToLandInput, seraLink, type SeraCompanionLink } from "./companionSera";
import { activeScopeCompanionsOutside, decideItem, itemsByExternalRef, recentlyDecidedItems, updateCompanion, type CompanionRow, type ItemRow } from "../repos/companions";
import { companionPollCursor, setCompanionPollCursor } from "../repos/memberTaskFeedback";
import { ourRoleIds, roleLinks, roleNames, seraRoleIdFor } from "../repos/companionSeraStore";
import { orgRoleForSera } from "../../shared/seraRoleLink";

/** The link for this village now: real when the Saberra module is on and connected, else `NOT_CONNECTED`. */
export function connectSeraLink(): SeraCompanionLink {
  if (effectiveLifecycle("saberra") === "off") return NOT_CONNECTED;
  const pre = syncPreflight();
  return pre.ok ? seraLink(pre.client) : NOT_CONNECTED;
}

/** What one poll did, for the job log. */
export interface PollReport {
  status: string;
  read: number;
  landed: number;
  already: number;
  withdrawn: number;
  refused: number;
  held: number;
  outcomes: number;
}

const EMPTY: PollReport = { status: "ok", read: 0, landed: 0, already: 0, withdrawn: 0, refused: 0, held: 0, outcomes: 0 };
/** How long a record that cannot land yet may hold the cursor back. */
const HOLD_DAYS = 7;
/** How far back decided items are re-offered to the service. */
const OUTCOME_DAYS = 2;
const OUTCOME_BATCH = 100;

/** Item ids (with their status) this process already told the service about. */
const told = new Set<string>();
export function forgetToldForTest(): void {
  told.clear();
}

export interface PollDeps {
  env: CompanionsEnv;
  link: SeraCompanionLink;
  /** Test seam; defaults to `landItem`. */
  land?: typeof landItem;
  now?: () => Date;
}

const validTime = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
const notAfter = (a: string, b: string) => Date.parse(a) <= Date.parse(b);

export async function runCompanionPoll(deps: PollDeps): Promise<PollReport> {
  const { env, link } = deps;
  const pool = env.pool;
  const land = deps.land ?? landItem;
  const now = (deps.now ?? (() => new Date()))();
  if (!link.connected) return { ...EMPTY, status: "not connected" };
  const report: PollReport = { ...EMPTY };

  const since = await companionPollCursor(pool).catch(() => null);
  const records = await link.listItems(since);
  report.read = records.length;
  const links = await roleLinks(pool);
  const ours = await ourRoleIds(pool);
  const roleOf = (pageId: string) => orgRoleForSera(pageId, links, ours);

  let newest: string | null = since;
  let holdAt: string | null = null;
  for (const rec of records) {
    if (validTime(rec.updated_at) && (!newest || notAfter(newest, rec.updated_at))) newest = rec.updated_at;
    const hold = () => {
      report.held += 1;
      if (validTime(rec.updated_at) && (!holdAt || notAfter(rec.updated_at, holdAt))) holdAt = rec.updated_at;
    };
    const landed = await itemsByExternalRef(pool, "sera", String(rec.id));

    if (rec.status === "Withdrawn" || rec.status === "Superseded") {
      for (const it of landed) if (await decideItem(pool, it.id, ["open", "held"], "withdrawn")) report.withdrawn += 1;
      continue;
    }
    if (rec.status !== "Open") continue;
    if (landed.length) {
      report.already += 1;
      continue;
    }

    // Placed by a link a person made or a proposal's id first; failing that, by the Hub card's
    // External Ref when it is one of our role ids (the outside service sends it beside the page id).
    const placeFor = (pageId: string) => {
      const viaLink = roleOf(pageId);
      if (viaLink) return viaLink;
      const ext = pageId === rec.scope_ref ? rec.scope_external_ref : pageId === rec.to_role_ref ? rec.to_role_external_ref : null;
      return ext && ours.has(ext) ? ext : null;
    };
    const mapped = recordToLandInput(rec, placeFor);
    if (!mapped.ok) {
      // A record naming a role the village cannot place yet may be placed after a person ties it.
      if (/does not know/.test(mapped.error)) hold();
      else report.refused += 1;
      continue;
    }
    const role = rec.scope === "Role" ? placeFor(String(rec.scope_ref ?? "")) : null;
    if (!role) {
      hold();
      continue;
    }
    const targets = (await activeScopeCompanionsOutside(pool, "role", role, [])).filter((c) => c.provider === "saberra" && c.status === "active");
    if (!targets.length) {
      hold();
      continue;
    }
    for (const c of targets) {
      const out: LandResult = await land(env, c, { ...mapped.input, dedupeKey: `sera:${rec.id}:${c.id}`.slice(0, 191) });
      if (!out.ok) report.refused += 1;
      else if (out.outcome === "stored") report.landed += 1;
      else report.already += 1;
    }
  }

  // The cursor moves to the newest record read, or stays at the oldest one held back for a retry (for at most a week).
  const holdFresh = holdAt && now.getTime() - Date.parse(holdAt) < HOLD_DAYS * 86_400_000 ? holdAt : null;
  const next = holdFresh ?? newest;
  if (next && next !== since && records.length) await setCompanionPollCursor(pool, next).catch(() => undefined);

  report.outcomes = await sendOutcomes(pool, link);
  return report;
}

/** The outcome the service hears for one decided item, or null when it is not one the service wrote. */
export function outcomeOf(it: ItemRow) {
  if (it.origin !== "sera" || !it.externalRef) return null;
  const kind = it.outcomeRef ? it.outcomeRef.split(":")[0].slice(0, 64) : null;
  const o = outcomeFor(it.status, it.editedFields, it.answer, kind);
  return o ? { companion_item_id: it.externalRef, ...o } : null;
}

/** Tell the service what members decided lately. Returns how many it took. */
export async function sendOutcomes(pool: Pool, link: SeraCompanionLink): Promise<number> {
  if (!link.connected) return 0;
  let sent = 0;
  for (const it of await recentlyDecidedItems(pool, "sera", OUTCOME_DAYS, OUTCOME_BATCH)) {
    const key = `${it.id}:${it.status}`;
    if (told.has(key)) continue;
    const o = outcomeOf(it);
    if (!o) continue;
    if ((await link.upsertOutcome(o)).ok) {
      told.add(key);
      sent += 1;
    }
  }
  return sent;
}

/**
 * A role companion's chat through the service. Null when it cannot answer for
 * any reason (not an engine "saberra" role companion, role not tied, the
 * service silent): the caller then answers through the village guide.
 */
export async function chatViaSera(
  pool: Pool,
  link: SeraCompanionLink,
  companion: Pick<CompanionRow, "scope" | "scopeId" | "provider">,
  message: string,
  history: { speaker: "member" | "companion"; text: string }[],
): Promise<string | null> {
  if (!link.connected || companion.scope !== "role" || companion.provider !== "saberra") return null;
  // A role with no page id on record is named by our own id: the outside service resolves it
  // through the Hub card's External Ref, and answers null when no card carries it.
  const ref = (await seraRoleIdFor(pool, companion.scopeId).catch(() => null)) ?? companion.scopeId;
  if (!ref) return null;
  const reply = await link.chat({ scope: "Role", scope_ref: ref, message, history });
  return reply ? reply.reply_text.trim().slice(0, 2000) || null : null;
}

/**
 * Names a role companion after its role card's companion (Agent Name, kept on
 * the outside service), the 2026-11-27 decision: "the role companion's name
 * changes to ours once a seat goes live on the bridge; the current holder can
 * override it." So only a companion whose engine is "saberra" is named, and only
 * while it still carries its role's own name: a name a member chose is never
 * touched. Answers how many companions were named.
 */
export async function syncCompanionNames(pool: Pool, link: SeraCompanionLink): Promise<number> {
  if (!link.connected || !link.roleIdentities) return 0;
  const identities = await link.roleIdentities().catch(() => [] as Awaited<ReturnType<NonNullable<SeraCompanionLink["roleIdentities"]>>>);
  if (!identities.length) return 0;
  const links = await roleLinks(pool);
  const ours = await ourRoleIds(pool);
  const names = await roleNames(pool);
  let named = 0;
  for (const idn of identities) {
    const agent = idn.agentName?.trim();
    if (!agent || /^draft$/i.test(agent)) continue;
    const role = orgRoleForSera(idn.id, links, ours) ?? (idn.externalRef && ours.has(idn.externalRef) ? idn.externalRef : null);
    if (!role) continue;
    const roleName = (names.get(role) ?? "").slice(0, 60);
    const companions = await activeScopeCompanionsOutside(pool, "role", role, []);
    for (const c of companions) {
      if (c.provider !== "saberra" || c.status !== "active") continue;
      if (c.name === agent.slice(0, 60) || c.name !== roleName) continue;
      await updateCompanion(pool, c.id, { name: agent.slice(0, 60) });
      named += 1;
    }
  }
  return named;
}

/** The scheduled job: silent unless the Saberra module is connected. */
export async function companionPollJob(env: CompanionsEnv): Promise<string> {
  const link = connectSeraLink();
  if (!link.connected) return "not connected; nothing to do";
  const r = await runCompanionPoll({ env, link });
  const named = await syncCompanionNames(env.pool, link).catch(() => 0);
  return `${r.status}: read ${r.read}, landed ${r.landed}, already ${r.already}, withdrawn ${r.withdrawn}, refused ${r.refused}, held back ${r.held}, outcomes told ${r.outcomes}, named ${named}`;
}
