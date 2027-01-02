/**
 * THE CROWDPOOL REHEARSAL VILLAGE: a throwaway local village built from a village's truth pack (its lots, its roles
 * and pay bands, its campaign settings), with the crowdpool module on, a steward who holds `crowdpool.manage` by a
 * role, a second key for cash, the campaign set up and opened, and one test account per journey. Every email it
 * sends is captured to a folder and never sent. The e2e walk (crowdpool-walk.mjs) runs against it.
 *
 *   pnpm build
 *   node --import tsx scripts/rehearsal/crowdpool-village.mjs --pack <pack dir> --snapshot <roles snapshot.json> --out <dir>
 *
 * Options:
 *   --pack <dir>        the truth pack: settings.json, lots.csv, roles.csv (crowdpool-pack.mjs reads it). Required.
 *   --snapshot <file>   the village's roles, as scripts/rehearsal/roles-snapshot.mjs writes them. Required: the roles
 *                       are copied in with the roles rehearsal's own seeding (roles-village.mjs `seedFromSnapshot`).
 *   --out <dir>         the village's data, outbox, server log and village.json (default .rehearsal/crowdpool)
 *   --legal off         the village with the legal switch OFF (R35): cash is recorded and its units wait, held.
 *                       Default: the pack's setting. Use a second schema and port for it (below).
 *   --closes-on <date>  the campaign's close date, YYYY-MM-DD (TEST DATA; default 120 days from today)
 *   --public-origin <https origin>  the village's public address as its documents and emails name it (FRONTEND_URL),
 *                       for journey F: the hub accepts only an https origin on a named host (share-contract.md; the hub's
 *                       server/lib/village-share-fetch.ts), so a loopback village signs its share document as, say,
 *                       https://village.example.test. Requests still go to the loopback base; the walk maps links back.
 *   --allow-missing     finish and keep the server up even when a crowdpool step had no route to call (phase 1,
 *                       before the lanes are composed). Without it a missing step exits 3.
 *   --scheduler on      run the village's own scheduler (SCHEDULER_ENABLED=1), so jobs such as crowdpool-lapse tick every
 *                       five minutes as they would live. Default off: nothing moves by itself.
 *   --no-keep           stop the server once set up (default: keep it up until Ctrl-C or its pid is stopped)
 *   --front <port>      THE WALKABLE VILLAGE (R46): a person walks it in their own browser. A front door
 *                       (crowdpool-front.mjs) stands on this fixed loopback port in front of the server and prints one
 *                       sign-in link per test account, the three journeys first; the letters' links come back through
 *                       it. Its own schema (_walk) and server port (5881), so it never clobbers the walk's village.
 *                       Use 5880. Not with --public-origin: the front door's address is the village's address.
 *
 * Environment:
 *   REHEARSAL_DB_SERVER   mysql://user:pass@127.0.0.1:3306, the server WITHOUT a schema. Default: the host and
 *                         credentials of TEST_DATABASE_URL in .env. Never DATABASE_URL: that may name production.
 *   CROWDPOOL_SCHEMA      default village_rehearsal_crowdpool (village_rehearsal_crowdpool_off with --legal off, and
 *                         _walk added with --front); it must start with village_rehearsal_crowdpool, and it is DROPPED first
 *   CROWDPOOL_PORT        default 5874 (5875 with --legal off, 5881 with --front); refused when something already listens there
 *
 * STOPPING IT. village.json names two pids: `pid` (the village server) and `standupPid` (this script, which holds the
 * captured mail, the AI stub and the front door). Stop both, by those pids; on Windows a stop does not reach the
 * child through this script's signal handlers.
 *
 * THE GUARDS. The base URL must be loopback; the database server must be on this machine; the schema must carry
 * this rehearsal's own prefix, so neither the roles rehearsal's schema nor an app schema can be dropped by a typo.
 * DATABASE_URL in the environment is ignored and overwritten for the child server.
 *
 * WHAT IS PROVEN, NOT ASSUMED. village.json's `conditions` are READ BACK from the running server after setting them:
 * the module's lifecycle, every dial, the visitor gate, the approvals, the lots confirmed. A journey that asserts
 * "the module is on" reads it there; a condition that could not be read is written as null, never as the value
 * the stand-up meant to set.
 */
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import mysql from "mysql2/promise";
import { assertLocalBase, assertScratchDb } from "./guard.mjs";
import { answersBeyondLoopback } from "./loopback.mjs";
import { saveModelOnScratch } from "./valuation-model.mjs";
import { bandedRoles, campaignSettings, CASH_VOICE_KEY, categoryDescriptions, describedAsPack, emailOf, lotCounts, lotCsv, lotMinimumsAsPack, PASSWORD, PEOPLE, readPack } from "./crowdpool-pack.mjs";

const ROOT = path.resolve(import.meta.dirname, "..", "..");

/** The schema prefix this rehearsal may drop. Narrower than the guard's own, so the roles rehearsal is safe from it. */
export const CROWDPOOL_SCHEMA_PREFIX = "village_rehearsal_crowdpool";

/** The two guards plus this rehearsal's own prefix. Throws with a sentence naming what is wrong. */
export function assertRehearsalTarget({ base, server, schema }) {
  assertLocalBase(base);
  assertScratchDb(server, schema);
  if (!new RegExp(`^${CROWDPOOL_SCHEMA_PREFIX}(_[a-z0-9]+)*$`).test(schema)) {
    throw new Error(`refusing: the crowdpool rehearsal's schema must start with ${CROWDPOOL_SCHEMA_PREFIX}, got ${schema}`);
  }
}

/** The database server (no schema) from REHEARSAL_DB_SERVER or .env's TEST_DATABASE_URL, never DATABASE_URL. */
export function dbServer(root = ROOT) {
  if (process.env.REHEARSAL_DB_SERVER) return process.env.REHEARSAL_DB_SERVER.replace(/\/+$/, "");
  const envFile = path.join(root, ".env");
  const env = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
  const m = env.match(/^TEST_DATABASE_URL=(.+)$/m);
  if (!m) throw new Error("set REHEARSAL_DB_SERVER or TEST_DATABASE_URL in .env");
  const u = new URL(m[1].trim());
  u.pathname = "";
  return u.toString().replace(/\/+$/, "");
}

/** Resolves true when nothing answers on 127.0.0.1:port. */
export function portIsFree(port) {
  return new Promise((resolve) => {
    const s = net.connect(port, "127.0.0.1");
    s.once("connect", () => {
      s.destroy();
      resolve(false);
    });
    s.once("error", () => resolve(true));
  });
}

/** Calls the village as `token`, from its own made-up address so the walk never shares a rate limit with it. */
export function caller(base, ipBlock = 202) {
  let n = 0;
  return async function call(method, route, body, token, headers = {}) {
    const res = await fetch(base + route, {
      method,
      headers: {
        "x-forwarded-for": `10.${ipBlock}.${Math.floor(n / 250) % 250}.${(n++ % 250) + 1}`,
        ...(body === undefined ? {} : { "content-type": typeof body === "string" ? "text/csv" : "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: res.status, json, text };
  };
}

/**
 * Every set-up step goes through here: it records what was asked, the route, and the answer, and never throws, so
 * one missing route leaves the rest of the village standing and the report names every gap at once.
 */
export function recorder(say) {
  const steps = [];
  const attempt = async (what, route, p, { okWhen = (r) => r.status < 300 } = {}) => {
    let r;
    try {
      r = await p;
    } catch (e) {
      r = { status: 0, json: null, text: String(e?.message ?? e) };
    }
    const ok = okWhen(r);
    steps.push({ what, route, ok, status: r.status, answer: ok ? undefined : r.text.slice(0, 400) });
    if (!ok) say(`  ! ${what} (${route}): ${r.status} ${r.text.slice(0, 160)}`);
    return r;
  };
  return { steps, attempt };
}

const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);
const log = (...m) => console.log("[crowdpool-village]", ...m);

/** A test person's account: invited by the admin, registered, the membership letter signed and accepted. */
async function makePerson({ call, attempt, admin, person }) {
  const who = { key: person.key, name: person.name, email: emailOf(person), password: PASSWORD, journey: person.journey, holds: person.holds };
  const inv = await attempt(`invite ${who.name}`, "POST /api/invites", call("POST", "/api/invites", { email: who.email, name: who.name }, admin.token));
  const invite = inv.json?.token ?? new URLSearchParams(String(inv.json?.path ?? "").split("?")[1] ?? "").get("invite");
  const reg = await attempt(`register ${who.name}`, "POST /api/auth/register", call("POST", "/api/auth/register", { name: who.name, email: who.email, password: who.password, paths: ["resident"], invite }));
  who.token = reg.json?.token ?? null;
  who.id = reg.json?.user?.id ?? null;
  return who;
}

/**
 * The membership letter signed (II.18: only a signed member earns Voice) and accepted by the admin. The letter is
 * read as the member reads it (with their token). A 409 `letter_changed` carries the letter as it stands now, and
 * the signing is tried once more with that version; the first refusal is kept in the steps, since a letter that
 * "changed" between a read and a sign with nothing changed between them is worth knowing (smoke on main, 12 Dec).
 */
async function signLetter({ call, attempt, admin, who }) {
  const letter = (await call("GET", "/api/membership-letter", undefined, who.token)).json;
  const body = (version) => ({ type: "membership-508", data: { name: who.name, email: who.email, phone: "", paths: ["resident"], why: "Rehearsal.", monthlyContribution: "", acknowledgedGoodNeighbor: true, acknowledgedCommitments: true, signedAt: new Date().toISOString(), letterVersion: String(version ?? "") } });
  let signed = await call("POST", "/api/forms/submit", body(letter?.version), who.token);
  if (signed.status === 409 && signed.json?.letter?.version) {
    who.letterRetried = { firstVersion: letter?.version ?? null, servedVersion: signed.json.letter.version };
    signed = await call("POST", "/api/forms/submit", body(signed.json.letter.version), who.token);
  }
  await attempt(`${who.name} signs the membership letter`, "POST /api/forms/submit", Promise.resolve(signed));
  if (signed.json?.id) await attempt(`${who.name}'s letter accepted`, "PUT /api/admin/submissions/:id/status", call("PUT", `/api/admin/submissions/${signed.json.id}/status`, { status: "accepted" }, admin.token));
}

/**
 * A power group carrying one power, held by one person: the way a power reaches anyone who is not an admin
 * (server/routes/powerGroupCreate.ts, then the group's capabilities and holders).
 */
async function powerRole({ call, attempt, admin, name, purpose, capability, holder }) {
  const role = await attempt(`power group ${name}`, "POST /api/admin/roles", call("POST", "/api/admin/roles", { name, purpose }, admin.token));
  const id = role.json?.role?.id ?? role.json?.id;
  if (!id) return null;
  await attempt(`${name} carries ${capability}`, "PUT /api/admin/roles/:id/capabilities", call("PUT", `/api/admin/roles/${encodeURIComponent(id)}/capabilities`, { capabilities: [capability], grantedEscalations: [capability] }, admin.token));
  if (holder?.id) await attempt(`${holder.name} holds ${name}`, "POST /api/admin/roles/:id/holders", call("POST", `/api/admin/roles/${encodeURIComponent(id)}/holders`, { userId: holder.id, action: "add" }, admin.token));
  return id;
}

/** Every game variable the server knows, key to value, from the one list route; an unknown key is absent. */
export async function readVariables(call, token) {
  const r = await call("GET", "/api/admin/variables", undefined, token);
  const out = new Map();
  for (const c of r.json?.categories ?? []) for (const v of c.variables ?? []) out.set(v.key, v.value ?? v.current ?? v.default ?? null);
  return out;
}

/** One variable's value as the server holds it, or null when the server does not know the key. */
async function readVariable(call, token, key) {
  const all = await readVariables(call, token);
  return all.has(key) ? all.get(key) : null;
}

/**
 * The campaign's body as ENGINE's route reads it (server/routes/crowdpoolAdmin.ts `readCampaignBody`: flat fields,
 * `slug`, `title` and `mode` required), from the contract-shaped settings the pack gives.
 */
export function campaignBody(settings, { slug, title, summary }) {
  return {
    slug,
    title,
    summary,
    mode: settings.mode,
    currency: settings.currency,
    valuePerSeatMinor: settings.valuePerSeatMinor,
    minCashPerPlaceMinor: settings.minCashPerPlaceMinor,
    maxYears: settings.maxYears,
    minRoleYears: settings.minRoleYears,
    targets: settings.targets,
    acceptFloors: settings.acceptFloors,
    confirmWindowDays: settings.confirmWindowDays,
    publicFloor: settings.publicFloor,
    behindAfterDays: settings.behindAfterDays,
    commentWindowDays: settings.commentWindowDays,
    closesOn: settings.closesOn,
    extendedTo: settings.extendedTo,
    tokensPerUnit: settings.tokensPerUnit,
    cashVoicePct: settings.cashVoicePct, // R36 (contract ValueTable.cashVoicePct); a route that does not read it drops it
    tokenDecimals: 0, // II.28: the equity token is whole units (FLOW's correction, PROGRAM.md changelog)
    publicBasis: settings.publicBasis,
    publicTallies: settings.publicTallies,
    lotAssignment: settings.lotAssignment,
    assignmentCriteria: settings.assignmentCriteria,
  };
}

/**
 * Which banded roles the steward marks for the crowdpool's library, and which one stays unmarked for the walk's R3
 * check. Sets `offerable` (not a future venture, not coming soon: the only roles an offer may name) and `marked` on
 * each banded entry, in place. The unmarked role is a listed, offerable role the pack gives no band, when there is
 * one; else the offerable banded role with the LOWEST ceiling, kept back only when two others remain, because the walk
 * offers the two highest (bandedRole 0 and 1). Returns `{ unmarked }`, null when no role can be spared.
 */
export function libraryPlan(banded, seededRoles = []) {
  for (const b of banded) {
    b.offerable = !b.futureVenture && !b.comingSoon;
    b.marked = true;
  }
  const bandedIds = new Set(banded.map((b) => b.roleId));
  const spare = seededRoles.find((r) => !bandedIds.has(r.id) && r.listed !== false && r.active !== false && !r.comingSoon && !r.futureVenture && !r.isExample);
  if (spare) return { unmarked: { roleId: spare.id, name: spare.name } };
  const offerable = banded.filter((b) => b.offerable).sort((x, y) => x.ceiling.amount - y.ceiling.amount);
  if (offerable.length < 3) return { unmarked: null };
  offerable[0].marked = false;
  return { unmarked: { roleId: offerable[0].roleId, name: offerable[0].name } };
}

/**
 * The launch vote's one row (`recordGameStart`'s `app_config` game-start), written straight onto a rehearsal's
 * scratch schema and read back. The guards have already held the schema to this rehearsal's prefix on this machine.
 */
export async function startGameOnScratch(schemaUrl) {
  const db = await mysql.createConnection(schemaUrl);
  try {
    const doc = { startedAt: new Date().toISOString(), ballotId: "rehearsal-scratch", startedBy: "rehearsal", note: "Rehearsal: the Game is started on the scratch schema, as the village it copies has started its own (TEST DATA). No ballot carried." };
    await db.query("INSERT IGNORE INTO app_config (config_key, value) VALUES (?, ?)", ["game-start", JSON.stringify(doc)]);
    const [rows] = await db.query("SELECT value FROM app_config WHERE config_key = ?", ["game-start"]);
    const v = rows[0]?.value;
    const back = typeof v === "string" ? JSON.parse(v) : v;
    return { started: !!back?.startedAt, startedAt: back?.startedAt ?? null, ballotId: back?.ballotId ?? null };
  } finally {
    await db.end();
  }
}

/** A campaign's lots, drafts included: ENGINE's early `allLots`, else `settings.lots` (each with its `confirmed` flag). */
export function lotsOf(campaign) {
  if (Array.isArray(campaign?.allLots)) return campaign.allLots;
  if (Array.isArray(campaign?.settings?.lots)) return campaign.settings.lots;
  return [];
}

/** How many lots the campaign holds, or null when its answer carries no lot list at all. */
export function lotsHeld(campaign) {
  return Array.isArray(campaign?.allLots) || Array.isArray(campaign?.settings?.lots) ? lotsOf(campaign).length : null;
}

/**
 * How many lots a steward has CONFIRMED (R23), or null when that cannot be read. A lot whose answer carries no
 * `confirmed` flag makes the count unreadable: counting every lot held would report drafts as confirmed.
 */
export function lotsConfirmedOf(campaign) {
  const held = lotsHeld(campaign);
  if (held === null) return null;
  const lots = lotsOf(campaign);
  if (lots.some((l) => typeof l?.confirmed !== "boolean")) return null;
  return lots.filter((l) => l.confirmed === true).length;
}

/** The lots as hand lots for `PUT .../lots`, the fallback while the CSV import route is not built. */
export function handLots(pack) {
  const described = categoryDescriptions(pack);
  const categories = (pack.settings?.campaign?.categories ?? []).map((c) => ({ id: c.id, label: c.label, minimumMinor: c.minimumMinor, ...(described.has(c.id) ? { description: described.get(c.id) } : {}) }));
  const lots = pack.lots.map((l) => ({ id: l.lot_id, label: l.lot_label, categoryId: l.category_id, minimumMinor: l.lot_minimum_usd ? Number(l.lot_minimum_usd) * 100 : null, placeRef: l.place_ref || null }));
  return { categories, lots };
}

/**
 * The crowdpool's own set-up, through the steward's routes (ENGINE's server/routes/crowdpoolAdmin.ts and the planned
 * routes of plan.md section 4). The steward, not the admin, makes the campaign: that proves the power reaches them.
 * Where a planned route is not built yet the step is recorded as failed and the nearest built route is used, so the
 * village still stands and the report names the gap (the lot import falls back to hand lots, for one).
 */
export async function setUpCampaign({ call, attempt, steward, pack, settings, slug, title }) {
  const out = { id: null, slug, lotsBy: null, lotsConfirmed: 0, approvalsBy: null, opened: false, agreement: null };
  const created = await attempt(
    "the steward creates the campaign",
    "POST /api/admin/crowdpool/campaigns",
    call("POST", "/api/admin/crowdpool/campaigns", campaignBody(settings, { slug, title, summary: "A rehearsal campaign built from the village's truth pack. TEST DATA: no offer here is real." }), steward.token),
  );
  out.id = created.json?.campaign?.id ?? created.json?.id ?? null;
  out.problemsAtCreate = created.json?.problems ?? null;
  if (!out.id) return out;
  const id = encodeURIComponent(out.id);

  // R23: lots arrive as drafts through the CSV import (a dry run first), and a steward confirms them.
  const csv = lotCsv(pack.lots);
  const dry = await attempt("the lot import's dry run (R23)", "POST /api/admin/crowdpool/campaigns/:id/lots/import?dryRun=1", call("POST", `/api/admin/crowdpool/campaigns/${id}/lots/import?dryRun=1`, { csv }, steward.token));
  if (dry.status < 300) {
    out.dryRun = { lots: dry.json?.lots?.length ?? null, categories: dry.json?.categories?.length ?? null, problems: dry.json?.problems ?? null };
    const imported = await attempt("the lot import (R23)", "POST /api/admin/crowdpool/campaigns/:id/lots/import", call("POST", `/api/admin/crowdpool/campaigns/${id}/lots/import`, { csv }, steward.token));
    // Every imported lot is a draft until a steward confirms it (R23): confirm exactly the drafts.
    const lotIds = lotsOf(imported.json?.campaign).filter((l) => l.confirmed === false).map((l) => l.id);
    if (lotIds.length) {
      const confirmed = await attempt("the steward confirms the imported lots", "POST /api/admin/crowdpool/lots/confirm", call("POST", "/api/admin/crowdpool/lots/confirm", { campaignId: out.id, lotIds }, steward.token));
      out.lotsConfirmed = confirmed.json?.confirmed ?? 0;
      out.lotsBy = "csv-import";
    }
  }
  if (!out.lotsBy) {
    const hand = await attempt("lots entered by hand (fallback: the CSV import is not built)", "PUT /api/admin/crowdpool/campaigns/:id/lots", call("PUT", `/api/admin/crowdpool/campaigns/${id}/lots`, handLots(pack), steward.token));
    out.lotsBy = hand.status < 300 ? "hand (fallback)" : null;
    out.lotsConfirmed = (hand.json?.campaign?.settings?.lots ?? []).length;
  }

  // Read back what the import kept, so a pass is about the pack the walk was given: each category's description word for
  // word (K34, v1.2.13; the import refuses a row whose words fail the contract's rule, so a refusal shows here), and each
  // lot's own minimum where the pack gave one (R9; the ridge's sizes, R48).
  const wantWords = categoryDescriptions(pack);
  const read = await call("GET", `/api/admin/crowdpool/campaigns/${id}`, undefined, steward.token).catch((e) => ({ status: 0, json: null, text: String(e?.message ?? e) }));
  const kept = read.json?.campaign ?? read.json ?? null;
  out.descriptions = wantWords.size ? describedAsPack(kept?.settings?.categories, wantWords) : null;
  const mins = lotMinimumsAsPack(lotsOf(kept), pack);
  out.lotMinimums = { ok: mins.ok, own: mins.own, wrong: mins.wrong.slice(0, 5) };
  await attempt(
    wantWords.size ? `every category keeps the pack's own description, word for word (K34, ${wantWords.size} categories), and every lot its own minimum (R9, ${mins.own} lots with their own)` : `every lot keeps the pack's own minimum (R9, ${mins.own} lots with their own)`,
    "GET /api/admin/crowdpool/campaigns/:id",
    Promise.resolve({ status: read.status, json: null, text: read.status === 200 ? JSON.stringify({ descriptions: out.descriptions, lotMinimums: out.lotMinimums }) : String(read.text ?? "") }),
    { okWhen: (r) => r.status === 200 && (out.descriptions?.ok ?? true) && mins.ok },
  );

  // R33: no offers until the approvals are recorded. Recorded by the steward, with a note.
  const appr = await attempt(
    "the steward records the campaign's approvals (R33)",
    "POST /api/admin/crowdpool/campaigns/:id/approvals",
    call("POST", `/api/admin/crowdpool/campaigns/${id}/approvals`, { approved: true, note: "Rehearsal: the village's approvals are recorded as in place (TEST DATA)." }, steward.token),
  );
  out.approvalsBy = appr.status < 300 ? "route" : null;
  const agreement = await attempt(
    "the co-founder agreement (TEST DATA words)",
    "POST /api/admin/crowdpool/campaigns/:id/agreement",
    call("POST", `/api/admin/crowdpool/campaigns/${id}/agreement`, { title: "Rehearsal co-founder agreement", body: "TEST DATA. No village has adopted these words. A co-founder brings a role and the parts of their offer, and the village records each part as it is delivered." }, steward.token),
  );
  out.agreement = agreement.json?.agreement ? { id: agreement.json.agreement.id, version: agreement.json.agreement.version } : null;
  const opened = await attempt("the campaign opens for offers", "POST /api/admin/crowdpool/campaigns/:id/status", call("POST", `/api/admin/crowdpool/campaigns/${id}/status`, { to: "open" }, steward.token));
  out.opened = opened.status < 300;
  if (!out.opened) out.openRefusal = opened.json ?? opened.text.slice(0, 300);
  return out;
}

/** Everything the walk needs to know was true, read back from the server rather than remembered. */
export async function readConditions({ call, admin, campaign, dialKeys }) {
  const modules = await call("GET", "/api/admin/modules", undefined, admin.token);
  const list = modules.json?.modules ?? modules.json ?? [];
  const cp = Array.isArray(list) ? list.find((m) => m.id === "crowdpool") : null;
  const dials = {};
  for (const k of dialKeys) dials[k] = await readVariable(call, admin.token, k);
  const camp = campaign.id ? await call("GET", `/api/admin/crowdpool/campaigns/${encodeURIComponent(campaign.id)}`, undefined, admin.token) : null;
  const c = camp?.json?.campaign ?? camp?.json ?? null;
  return {
    readAt: new Date().toISOString(),
    crowdpoolModule: cp ? { lifecycle: cp.lifecycle ?? cp.state ?? null } : null,
    entranceRequired: await readVariable(call, admin.token, "entrance.required"),
    dials,
    campaign: c
      ? {
          id: campaign.id,
          status: c.status ?? null,
          approvals: c.settings?.approvals ?? c.approvals ?? null,
          lots: lotsHeld(c),
          lotsConfirmed: lotsConfirmedOf(c),
          publicTalliesOnRecord: c.publicTallies ?? null,
          lotAssignment: c.lotAssignment ?? null,
          maxYears: c.settings?.maxYears ?? null,
          confirmWindowDays: c.settings?.confirmWindowDays ?? null,
          publicTallies: c.settings?.publicTallies ?? null,
          tokensPerUnit: c.table?.tokensPerUnit ?? c.settings?.tokensPerUnit ?? null,
        }
      : null,
  };
}

async function waitForHealth(child, base) {
  const until = Date.now() + 240_000;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`the server exited with ${child.exitCode}; read server.log`);
    try {
      const r = await fetch(`${base}/health`);
      if (r.ok) return r.json().catch(() => ({}));
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("the server did not answer /health within four minutes; read server.log");
}

/** The dial keys the walk reads. ECON names the cash Voice dial; the candidates are read back and the hit kept. */
export const DIAL_KEYS = ["crowdpool.cash_tokens_on", "crowdpool.role_required", "crowdpool.preferred_lots_max"];
// R36's dial, by its one real key (ECON, village-os #2500). No fallback: a server without it fails the set-up step.
export { CASH_VOICE_KEY } from "./crowdpool-pack.mjs";

async function main() {
  const packDir = opt("pack");
  const snapFile = opt("snapshot");
  if (!packDir) throw new Error("give --pack <dir> (settings.json, lots.csv, roles.csv)");
  if (!snapFile || !fs.existsSync(snapFile)) throw new Error("give --snapshot <file> (scripts/rehearsal/roles-snapshot.mjs writes one)");
  const legalArg = opt("legal");
  const off = legalArg === "off";
  const frontArg = opt("front");
  const FRONT = frontArg === null ? null : Number(frontArg);
  if (FRONT !== null && !(Number.isInteger(FRONT) && FRONT > 1024 && FRONT < 49152)) throw new Error(`--front wants a port between 1025 and 49151, got ${frontArg}`);
  if (FRONT !== null && opt("public-origin")) throw new Error("--front and --public-origin together: the front door's address is the village's address");
  const PORT = Number(process.env.CROWDPOOL_PORT || (FRONT !== null ? 5881 : off ? 5875 : 5874));
  if (FRONT === PORT) throw new Error(`--front ${FRONT} is the server's own port; give CROWDPOOL_PORT another`);
  const BASE = `http://127.0.0.1:${PORT}`;
  const SCHEMA = process.env.CROWDPOOL_SCHEMA || `${CROWDPOOL_SCHEMA_PREFIX}${off ? "_off" : ""}${FRONT !== null ? "_walk" : ""}`;
  const OUT = path.resolve(opt("out", path.join(ROOT, ".rehearsal", `crowdpool${off ? "-off" : ""}${FRONT !== null ? "-walk" : ""}`)));
  const server = dbServer();
  assertRehearsalTarget({ base: BASE, server, schema: SCHEMA });
  const FRONT_ORIGIN = FRONT === null ? null : `http://127.0.0.1:${FRONT}`;
  const PUBLIC_ORIGIN = FRONT_ORIGIN ?? opt("public-origin", BASE);
  if (PUBLIC_ORIGIN !== BASE && PUBLIC_ORIGIN !== FRONT_ORIGIN && !/^https:\/\/[a-z0-9.-]+\.test$/.test(PUBLIC_ORIGIN)) throw new Error(`refusing --public-origin ${PUBLIC_ORIGIN}: use an https address on the reserved .test domain, so no link can reach a real site`);

  const pack = readPack(packDir);
  if (pack.problems.length) throw new Error(`the pack has problems:\n  ${pack.problems.join("\n  ")}`);
  const dist = path.join(ROOT, "dist", "index.js");
  if (!fs.existsSync(dist)) throw new Error("no dist/index.js: run pnpm build first");
  if (!(await portIsFree(PORT))) throw new Error(`something already listens on 127.0.0.1:${PORT}; set CROWDPOOL_PORT to a free port`);
  if (FRONT !== null && !(await portIsFree(FRONT))) throw new Error(`something already listens on 127.0.0.1:${FRONT}; is a walkable village already up? Its village.json names its pids`);

  const closesOn = opt("closes-on", new Date(Date.now() + 120 * 86_400_000).toISOString().slice(0, 10));
  const { settings, dials, village, clock, valuationModel, provisional } = campaignSettings(pack, { closesOn, legalSwitchOn: off ? false : undefined });
  if (legalArg) provisional.push({ field: "cashTokensOn", value: dials.cashTokensOn, why: `--legal ${legalArg}: this run's own village, not the pack's setting` });

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, "data"), { recursive: true });
  const root = await mysql.createConnection(`${server}/mysql`);
  await root.query(`DROP DATABASE IF EXISTS \`${SCHEMA}\``);
  await root.query(`CREATE DATABASE \`${SCHEMA}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await root.end();

  // The stubs and the roles seeding import TypeScript, so they load here, under tsx, and never in the self-test.
  const { startMail, MAIL_KEY, startAiStub } = await import("./stubs.mjs");
  const { writeOutbox } = await import("./outbox.mjs");
  const { seedFromSnapshot } = await import("./roles-village.mjs");
  const { normalizeSnapshot } = await import("./spanishMatch.mjs");

  const mail = await startMail();
  const ai = await startAiStub(0);
  const pool = mysql.createPool({ uri: `${server}/${SCHEMA}`, connectionLimit: 2 });
  // The origin names the letter; the key it was sent under carries a value letter's act id (K39 b).
  const lookup = async (id) => {
    const [rows] = await pool.query("SELECT origin, idempotency_key AS letterKey FROM comms_messages WHERE id = ? LIMIT 1", [id]).catch(() => [[]]);
    return rows[0] ? { origin: rows[0].origin ?? null, key: rows[0].letterKey ?? null } : null;
  };
  const outbox = writeOutbox(path.join(OUT, "outbox"), mail, { lookup });
  const serverLog = fs.createWriteStream(path.join(OUT, "server.log"));
  const ADMIN_PASSWORD = "rehearsal-admin-not-real"; // module-review-ok: a throwaway password for the rehearsal's own scratch schema, never a real credential
  const env = { ...process.env };
  delete env.DATABASE_URL; // never inherited: the child gets the scratch schema below and nothing else
  // The app listens on every interface (server/index.ts), and a rehearsal's test accounts share one password and sign
  // in with one click: the preload keeps the child on 127.0.0.1, and the check after boot proves it held.
  const child = spawn(process.execPath, ["--import", pathToFileURL(path.join(import.meta.dirname, "loopback-only.mjs")).href, dist], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...env,
      NODE_ENV: "production",
      PORT: String(PORT),
      SCHEDULER_ENABLED: opt("scheduler") === "on" ? "1" : "0", // on: the village's own jobs tick, as they would live
      DATA_DIR: path.join(OUT, "data"),
      DATABASE_URL: `${server}/${SCHEMA}`,
      ADMIN_PASSWORD,
      AUTH_TOKEN_SECRET: "rehearsal-token-secret-not-a-real-secret", // module-review-ok: signs tokens for the scratch server only
      // A fresh key each run, never the caller's: without one the village mints no signing key, and every signed
      // document (/.well-known/village.json, the crowdpool share document of journey F) answers 503.
      VILLAGE_SECRETS_KEY: randomBytes(32).toString("hex"),
      FRONTEND_URL: PUBLIC_ORIGIN,
      TRUSTED_PROXY_HOPS: "1",
      RESEND_API_BASE: mail.url,
      RESEND_API_KEY: MAIL_KEY,
      EMAIL_FROM: "Rehearsal Village <hello@village.example.test>",
      ANTHROPIC_API_KEY: "sk-rehearsal-stub",
      ANTHROPIC_BASE_URL: ai.url,
      FOUNDER_EMAILS: "",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      STRIPE_SECRET_KEY: "",
      FEEDBACK_HUB_URL: "",
      ERROR_WEBHOOK_URL: "",
      CONTENT_MACHINE_DRAFTS: "",
    },
  });
  child.stdout.pipe(serverLog);
  child.stderr.pipe(serverLog);
  fs.writeFileSync(path.join(OUT, "server.pid"), String(child.pid));
  let front = null;
  const stop = async () => {
    await front?.close().catch(() => {});
    await outbox.stop();
    await pool.end().catch(() => {});
    if (child.exitCode === null) child.kill();
    await mail.close().catch(() => {});
    await ai.close().catch(() => {});
  };
  process.on("SIGINT", () => void stop().then(() => process.exit(130)));
  process.on("SIGTERM", () => void stop().then(() => process.exit(143)));

  try {
    const health = await waitForHealth(child, BASE);
    log(`server up at ${BASE} (pid ${child.pid}), build ${health?.build ?? health?.marker ?? "?"}`);
    const reach = await answersBeyondLoopback(PORT);
    if (reach.answered.length) throw new Error(`refusing: the rehearsal server answers beyond loopback, on ${reach.answered.join(", ")} port ${PORT}`);
    log(`the server answers on loopback only (tried ${reach.tried.length ? reach.tried.join(", ") : "no other address on this machine"})`);
    const call = caller(BASE);
    const { steps, attempt } = recorder(log);

    // 1. The village's roles, copied as the roles rehearsal copies them (admin, circles, holders, words).
    const snap = normalizeSnapshot(JSON.parse(fs.readFileSync(snapFile, "utf8")));
    const seeded = await seedFromSnapshot({ base: BASE, dbUrl: `${server}/${SCHEMA}`, snap, log: (...m) => log("[roles]", ...m) });
    const admin = seeded.people.admin;
    for (const p of seeded.problems) steps.push({ what: `roles seeding: ${p.what}`, route: "seedFromSnapshot", ok: false, status: p.status, answer: p.answer });

    // 2. The village's own settings: its token's name, its zone, the visitor gate kept (R29 item 6, R32).
    if (village.tokenName) await attempt(`the equity token renamed ${village.tokenName}`, "PUT /api/admin/tokens/:slug", call("PUT", "/api/admin/tokens/earned-equity", { name: village.tokenName }, admin.token));
    if (village.timezone) await attempt("the village's zone", "PUT /api/admin/variables/org.all_hands_timezone", call("PUT", "/api/admin/variables/org.all_hands_timezone", { value: village.timezone }, admin.token));
    // The village's clock (the pack's season.timezone): every crowdpool date reads villageTimezone(), the season
    // document's zone, and the platform's is UTC until a village answers it. "This is right" is confirmTimezone.
    if (clock) {
      await attempt(`the village's clock ${clock} (the season document)`, "PUT /api/admin/seasons", call("PUT", "/api/admin/seasons", { cadence: "solstice-equinox", timezone: clock, seasons: [], confirmTimezone: true }, admin.token));
      const read = await call("GET", "/api/admin/seasons", undefined, admin.token);
      const ok = read.status === 200 && read.json?.timezone === clock && !!read.json?.timezoneAnswer;
      steps.push({ what: `the village's clock reads ${clock}, answered`, route: "GET /api/admin/seasons", ok, status: read.status, answer: ok ? undefined : JSON.stringify({ timezone: read.json?.timezone ?? null, timezoneAnswer: read.json?.timezoneAnswer ?? null }).slice(0, 200) });
    }
    await attempt("the visitor gate on", "PUT /api/admin/variables/entrance.required", call("PUT", "/api/admin/variables/entrance.required", { value: true }, admin.token));

    // 3. The recorded pay bands on their roles (the pack's roles.csv); every other role stays unbanded.
    const banded = [];
    for (const b of bandedRoles(pack.roles)) {
      const role = seeded.roles.find((r) => r.id === b.id) ?? seeded.roles.find((r) => r.name === b.name);
      if (!role) {
        steps.push({ what: `band for ${b.name}`, route: "seeded roles", ok: false, status: 0, answer: "the role is not in the seeded village" });
        continue;
      }
      await attempt(
        `pay band on ${b.name}`,
        "POST /api/org/role-edit/:id",
        call("POST", `/api/org/role-edit/${encodeURIComponent(role.id)}`, { sections: { paid: true, payCeiling: b.ceiling }, ...(b.commitmentMin ? { parameters: { commitmentMin: b.commitmentMin } } : {}) }, admin.token),
        { okWhen: (r) => r.status < 300 || /Nothing changed/.test(r.text) },
      );
      banded.push({ roleId: role.id, name: role.name, ceiling: b.ceiling, commitmentMin: b.commitmentMin, source: b.source, comingSoon: !!role.comingSoon, futureVenture: !!role.futureVenture });
    }

    // 4. The module on, and the money dials (R35 the legal switch; R36 cash Voice).
    await attempt("the crowdpool module on", "PUT /api/admin/modules/crowdpool/lifecycle", call("PUT", "/api/admin/modules/crowdpool/lifecycle", { lifecycle: "public" }, admin.token));
    await attempt(`the legal switch ${dials.cashTokensOn ? "on" : "off"}`, "PUT /api/admin/variables/crowdpool.cash_tokens_on", call("PUT", "/api/admin/variables/crowdpool.cash_tokens_on", { value: dials.cashTokensOn }, admin.token));
    // The dial by its one real key; a server that does not know it fails this step loudly (and the stand-up exits 3).
    const known = await readVariables(call, admin.token);
    const cashVoiceKey = CASH_VOICE_KEY;
    if (known.has(cashVoiceKey)) await attempt(`cash Voice at ${dials.cashVoicePct}%`, `PUT /api/admin/variables/${cashVoiceKey}`, call("PUT", `/api/admin/variables/${cashVoiceKey}`, { value: dials.cashVoicePct }, admin.token));
    else steps.push({ what: `cash Voice dial ${cashVoiceKey} (R36)`, route: `PUT /api/admin/variables/${cashVoiceKey}`, ok: false, status: 404, answer: `the server has no variable ${cashVoiceKey}` });

    // 5. The people: one per journey, each a signed member; the steward and the second key hold their powers by role.
    const people = { admin };
    for (const person of PEOPLE) {
      const who = await makePerson({ call, attempt, admin, person });
      if (who.token) await signLetter({ call, attempt, admin, who });
      people[who.key] = who;
    }
    const stewardRole = await powerRole({ call, attempt, admin, name: "Crowdpool Stewards", purpose: "Run the village's crowdpool campaign from the Store's Crowdpool room (rehearsal test group).", capability: "crowdpool.manage", holder: people.steward });
    const signerRole = await powerRole({ call, attempt, admin, name: "Cash Key Holders", purpose: "Give the second key on cash the village receives (rehearsal test group).", capability: "cash.pay", holder: people.signer });

    // 5b. The crowdpool's role library (R3, ROLES-3): the steward marks the banded roles, the roles the pack offers,
    // through lane ROLES' mark route; the library is empty without it, and the member pages then offer no role at all.
    // One offerable role is left unmarked for the walk's R3 check (libraryPlan); a future venture or a coming-soon role
    // is marked like the rest but never shown (crowdpoolRoleLibrary), so the walk offers only the `offerable` ones.
    const { unmarked } = libraryPlan(banded, seeded.roles);
    for (const b of banded) {
      if (!b.marked) continue;
      await attempt(`${b.name} marked for the crowdpool's role library`, "PUT /api/admin/crowdpool/roles/:roleId", call("PUT", `/api/admin/crowdpool/roles/${encodeURIComponent(b.roleId)}`, { listed: true }, people.steward.token));
    }

    // 5b2. The currency the village counts in, as its founder sets it in Make This Yours (the brand document's
    // project.fiatCurrency): money_in refuses every cash record until a village has said it (K25, `currency_unset`).
    await attempt(
      `the village counts in ${settings.currency} (Make This Yours)`,
      "PUT /api/admin/brand",
      call("PUT", "/api/admin/brand", { project: { fiatCurrency: settings.currency } }, admin.token),
    );

    // 5b3. The village's valuation model (the pack's valuationModel), saved before any cash is recorded: cash Voice is
    // priced at the saved model's Voice per unit and waits at `none` while a village has none (K25). No route saves a
    // model, so the app's own saveModelVersion writes it on the scratch schema (valuation-model.mjs), and the server
    // must then read it back as every member does.
    let valuation = null;
    if (valuationModel) {
      const saved = await saveModelOnScratch({ server, schema: SCHEMA, model: valuationModel, actorId: admin.id, note: "rehearsal (TEST DATA voicePerUnit)" }).catch((e) => ({ ok: false, problems: [String(e?.message ?? e)] }));
      steps.push({ what: `the valuation model saved as version ${valuationModel.version ?? 1}, ${valuationModel.currency} at ${valuationModel.voicePerUnit} Voice per unit`, route: "saveModelVersion (server/lib/valuationStore.ts) on the scratch schema", ok: saved.ok === true && saved.version === (valuationModel.version ?? 1), status: saved.ok ? 200 : 0, answer: saved.ok ? undefined : JSON.stringify(saved.problems ?? saved).slice(0, 300) });
      const read = await call("GET", "/api/valuation/model", undefined, admin.token);
      const m = read.json?.model ?? null;
      const readOk = read.status === 200 && Number(m?.version) === saved.version && m?.voicePerUnit === valuationModel.voicePerUnit && m?.currency === valuationModel.currency;
      steps.push({ what: "the server prices with the saved model", route: "GET /api/valuation/model", ok: readOk, status: read.status, answer: readOk ? undefined : JSON.stringify({ version: m?.version ?? null, voicePerUnit: m?.voicePerUnit ?? null, currency: m?.currency ?? null }) });
      valuation = { saved: saved.ok ? saved.stored : null, served: m ? { version: Number(m.version), currency: m.currency ?? null, voicePerUnit: m.voicePerUnit ?? null } : null };
    }

    // 5c. The village's Game has started, as Amora's has. No token issues before a village's launch vote carries
    // (server/lib/gameStart.ts, R67), and that vote takes three founders, which a rehearsal does not have. So the one
    // row the vote would write is written straight onto the scratch schema, named for what it is, and read back.
    const gameStart = await startGameOnScratch(`${server}/${SCHEMA}`);
    steps.push({ what: "the village's Game started (written on the scratch schema, not by a ballot)", route: "app_config game-start", ok: gameStart.started === true, status: gameStart.started ? 200 : 0, answer: gameStart.started ? undefined : JSON.stringify(gameStart).slice(0, 200) });

    // 6. The village's token already held by the mixed account (R25), so it can count toward their minimum.
    // Under the per-cycle mint cap (10,000 on a fresh village, measured on main 12 Dec), so one press issues it.
    const heldUnits = 9_000;
    const mint = await attempt(
      `${people.mixed.name} already holds ${heldUnits} units (R25)`,
      "POST /api/admin/tokens/earned-equity/mint",
      call("POST", "/api/admin/tokens/earned-equity/mint", { toUserId: people.mixed.id, amount: heldUnits, reason: "Rehearsal: units held before the campaign (TEST DATA)", contribution: "other" }, admin.token),
    );
    // Over the village's co-sign line (ledger.admin_mint_cosign_over, 100 on a fresh village) a hand mint waits for a
    // second holder of token.mint. The second key, Tess, holds it by a power group and signs, as a village would;
    // until she does the units are not held, and journey B's R25 line has nothing to show.
    let held = mint.json ?? null;
    if (mint.status < 300 && mint.json?.pending === true && mint.json?.requestId) {
      await powerRole({ call, attempt, admin, name: "Mint Co-signers", purpose: "Sign a hand mint over the village's co-sign line as the second key (rehearsal test group).", capability: "token.mint", holder: people.signer });
      const signed = await attempt(
        `${people.signer.name} co-signs the ${heldUnits} units as the second key`,
        "POST /api/admin/mint-requests/:id/approve",
        call("POST", `/api/admin/mint-requests/${encodeURIComponent(mint.json.requestId)}/approve`, {}, people.signer.token),
        { okWhen: (r) => r.status < 300 && r.json?.success === true },
      );
      held = signed.status < 300 ? { requestId: mint.json.requestId, approved: true, toBalance: signed.json?.toBalance ?? null } : null;
    }

    // 7. The campaign, made and opened by the steward.
    const slug = "rehearsal-campaign";
    const campaign = await setUpCampaign({ call, attempt, steward: people.steward, pack, settings, slug, title: "Rehearsal crowdpool (TEST DATA)" });

    const conditions = await readConditions({ call, admin, campaign, dialKeys: [...DIAL_KEYS, ...(cashVoiceKey ? [cashVoiceKey] : [])] });
    // The library as a co-founder reads it, read back: every banded role in it, the unmarked one not.
    const lib = await call("GET", `/api/crowdpool/village/${encodeURIComponent(slug)}/roles`, undefined, people.rolesOnly?.token);
    const libIds = new Set((lib.json?.roles ?? []).map((r) => r.roleId ?? r.id));
    conditions.serverBind = { loopbackOnly: reach.answered.length === 0, tried: reach.tried };
    conditions.roleLibrary = lib.status === 200
      ? {
          size: libIds.size,
          missingBanded: banded.filter((b) => b.offerable && b.marked && !libIds.has(b.roleId)).map((b) => b.name),
          // W5 (round 3, withCrowdpoolBands): only a role an offer may name is listed, so neither a future venture nor a
          // coming-soon role shows at all. Before W5 a coming-soon role showed flagged; now any showing is wrong.
          notOfferableShown: banded.filter((b) => !b.offerable && libIds.has(b.roleId)).map((b) => b.name),
          comingSoonShown: banded.filter((b) => b.comingSoon && libIds.has(b.roleId)).length,
          notOfferableMarked: banded.filter((b) => !b.offerable && b.marked).length,
          unmarkedListed: unmarked ? libIds.has(unmarked.roleId) : null,
          bandsHidden: (lib.json?.roles ?? []).filter((r) => r.bandHidden).length,
        }
      : { status: lib.status, answer: lib.text.slice(0, 200) };
    const libraryWrong = lib.status !== 200 || conditions.roleLibrary.missingBanded.length || conditions.roleLibrary.notOfferableShown.length || conditions.roleLibrary.unmarkedListed === true;
    if (libraryWrong) steps.push({ what: "the role library holds every offerable marked role, and no future venture or coming-soon role (W5, read back)", route: "GET /api/crowdpool/village/:slug/roles", ok: false, status: lib.status, answer: JSON.stringify(conditions.roleLibrary).slice(0, 400) });
    const failed = steps.filter((s) => !s.ok);
    const villageFile = {
      base: BASE,
      publicOrigin: PUBLIC_ORIGIN,
      port: PORT,
      pid: child.pid,
      standupPid: process.pid,
      schema: SCHEMA,
      outbox: path.join(OUT, "outbox"),
      serverLog: path.join(OUT, "server.log"),
      build: health?.build ?? health?.marker ?? null,
      legal: dials.cashTokensOn ? "on" : "off",
      scheduler: opt("scheduler") === "on" ? "on" : "off",
      // descriptions: the words the stand-up read from the pack's own files (K34), so the walk holds the pages to them.
      pack: { dir: path.resolve(packDir), lots: pack.lots.length, lotsByCategory: lotCounts(pack), descriptions: Object.fromEntries(categoryDescriptions(pack)), banded, unmarked, tokenName: village.tokenName ?? null },
      settings,
      provisional,
      campaign,
      roles: { steward: stewardRole, signer: signerRole },
      heldBeforeOffer: { key: "mixed", units: heldUnits, minted: mint.status < 300 ? held ?? true : null },
      gameStart,
      clock,
      valuation,
      cashVoiceKey,
      conditions,
      people,
      steps,
    };
    fs.writeFileSync(path.join(OUT, "village.json"), JSON.stringify(villageFile, null, 1));
    log(`village.json written: ${path.join(OUT, "village.json")}`);
    log(`${steps.length} set-up steps, ${failed.length} failed${failed.length ? ":" : ""}`);
    for (const f of failed) log(`  - ${f.what} (${f.route}): ${f.status}`);
    log(`conditions read back: module ${JSON.stringify(conditions.crowdpoolModule)}, gate ${conditions.entranceRequired}, dials ${JSON.stringify(conditions.dials)}, campaign ${JSON.stringify(conditions.campaign)}`);
    if (failed.length && !flag("allow-missing")) {
      log("stopping: a set-up step failed and --allow-missing was not given");
      return 3;
    }
    if (flag("no-keep")) return 0;
    if (FRONT !== null) {
      const { startFront } = await import("./crowdpool-front.mjs");
      const accounts = Object.fromEntries(Object.entries(people).map(([k, p]) => [k, { name: p.name, email: p.email, password: p.password, token: p.token }]));
      front = await startFront({
        port: FRONT,
        target: BASE,
        accounts,
        slug,
        outboxDir: villageFile.outbox,
        facts: { campaign: slug, status: conditions.campaign?.status ?? null, "legal switch": villageFile.legal, build: villageFile.build, schema: SCHEMA, "set-up steps failed": failed.length },
        log,
      });
      villageFile.front = { url: `${front.url}/__rehearsal/`, links: front.links };
      fs.writeFileSync(path.join(OUT, "village.json"), JSON.stringify(villageFile, null, 1));
      log("");
      log(`WALK IT at ${front.url}/__rehearsal/  (TEST DATA; letters captured at ${front.url}/__rehearsal/outbox/)`);
      for (const l of front.links) log(`  ${l.journey.padEnd(44)} ${String(l.name).padEnd(14)} ${l.signIn}`);
      log(`stop it: the server pid ${child.pid} and this stand-up's pid ${process.pid}`);
    }
    log(`the village is up at ${FRONT_ORIGIN ?? BASE}, pid ${child.pid}. Ctrl-C to stop.`);
    await new Promise(() => {});
  } finally {
    await stop();
  }
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) {
  main().then(
    (code) => process.exit(code),
    (e) => {
      console.error("[crowdpool-village] could not run:", e?.stack ?? e);
      process.exit(2);
    },
  );
}
