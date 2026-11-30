/**
 * THE MONEY VILLAGE: a whole local village with real money states in it, made from an EMPTY schema through the
 * server's REAL routes, as real people, so the money tasks can be walked and counted on it.
 *
 *   node --import tsx scripts/qa/store-village.mjs --base http://127.0.0.1:<port> --out <creds.json> [--admin-password <the server's ADMIN_PASSWORD>]
 *
 * The server must be a freshly booted built server (`dist/index.js`) on an EMPTY local schema. The script refuses a
 * server that is not on this machine, and a village that is already set up (bootstrap answers 409): to run it again,
 * boot again on a new empty schema.
 *
 * WHAT IT MAKES, in order, and why in that order:
 *   1. Before launch: the first founder claims the village; eight more people arrive on invitation links and sign the
 *      membership letter (the first founder does not: a founder made at claim never signs, as on a real village);
 *      two of them are made founders (three founders is the launch vote's floor); a Steward Circle seat (the Moon's
 *      work approval), a Treasury seat that is NOT an admin (cash pay, role pay, redemptions, the mint from launch);
 *      every module on; the journey to launch cleared the way the launch suites clear it
 *      (server/db/launchGovernanceFixture.ts, the same steps, imported); the money dials set while a founder may.
 *   2. The launch: the first founder asks the village to start its Game and names herself steward; the three
 *      founders vote yes; the vote carries. This is the road scripts/rehearse-launch.mjs walks (`--first`), and it is
 *      what lets tokens be issued at all. No row is written to the database by hand.
 *   3. After launch, the money: a paid seat and two Moon recaps with their invoices (one approved by the work
 *      approver and the Treasurer, which writes its cash owed; one left waiting on its work approval), a hand mint
 *      under the co-sign line, a grant over the line waiting for a second signer who is a different person, a
 *      member's redemption, a role account's redemption, a departure, a circle budget, a cash budget line for this
 *      moon, and a purchase waiting to be paid by hand.
 *
 * Every value is a fixture. No payment provider (commerce keys unset: a purchase is paid by hand), no chain, no real
 * mail (the boot leaves the mail key blank, so mail is recorded as skipped). Where a real route will not let a state
 * be reached honestly, the state is NOT SEEDED and the table says why. The table printed at the end lists every state,
 * whether it was reached, and the route that made it; the same table is in the out file.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith("--") ? [...a, [x.slice(2), arr[i + 1]]] : a), []));
const BASE = String(args.base || "").replace(/\/$/, "");
if (!BASE) throw new Error("--base is required (a local server you booted on an empty schema)");
if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(BASE).hostname)) throw new Error(`refusing ${BASE}: this script only seeds a server on this machine`);
const OUT = path.resolve(args.out || "store-village-creds.json");
// The bootstrap password is the server's ADMIN_PASSWORD, a fixture the boot script sets.
const ADMIN_PASSWORD = args["admin-password"] || process.env.QA_ADMIN_PASSWORD || "garden-qa-admin-fixture-0001";

// The repo this runs against: the script's own repo, or STORE_WT when this file is a copy kept outside it.
const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const ROOT = process.env.STORE_WT
  ? path.resolve(process.env.STORE_WT.replace(/^\/([a-z])\//, "$1:/"))
  : path.resolve(HERE, "..", "..");
const fixture = await import(pathToFileURL(path.join(ROOT, "server", "db", "launchGovernanceFixture.ts")).href).catch((e) => {
  throw new Error(`could not import the launch fixture from ${ROOT} (run with node --import tsx, and set STORE_WT when this is a copy): ${e.message}`);
});

// ── Talking to the server ───────────────────────────────────────────────────────────────────────────────────────

/*
 * Public forms allow a few submissions per address per window, and a strict local server reads X-Forwarded-For from
 * a loopback peer. Each person sends their own documentation-range address, as people on different networks would.
 */
const ipOf = new Map();
const ip = (who) => {
  if (!ipOf.has(who)) ipOf.set(who, `198.51.100.${20 + ipOf.size}`);
  return ipOf.get(who);
};
const P = {};
async function call(who, method, route, body) {
  const token = who ? P[who]?.token : null;
  const res = await fetch(BASE + route, {
    method,
    headers: { "Content-Type": "application/json", "X-Forwarded-For": ip(who || "anon"), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text: text.slice(0, 500) };
}

/** The first object in an answer that matches, wherever this build keeps it. */
function findIn(obj, pred, seen = new Set()) {
  if (!obj || typeof obj !== "object" || seen.has(obj)) return null;
  seen.add(obj);
  if (pred(obj)) return obj;
  for (const v of Object.values(obj)) { const f = findIn(v, pred, seen); if (f) return f; }
  return null;
}

/** Every call is kept, in order, so a later reader can see the whole road. */
const calls = [];
const problems = [];
async function step(label, who, method, route, body, ok = [200, 201]) {
  const r = await call(who, method, route, body);
  const good = ok.includes(r.status);
  calls.push({ label, who, method, route, status: r.status, ok: good, ...(good ? {} : { answer: r.text }) });
  if (!good) {
    problems.push(`${label}: ${method} ${route} -> ${r.status} ${r.text}`);
    console.log(`  FAILED ${label}: ${r.status} ${r.text.slice(0, 240)}`);
  }
  return { ...r, good };
}
/** The fixture's helpers take (method, route, {body, token}) and act as the signed-in founder. */
const asFounder = (method, route, opts = {}) => call("ada", method, route, opts.body);

/** The table of states: one row per state of STORE.md 5.4. */
const states = [];
function state(name, reached, route, detail = "") {
  states.push({ name, reached, route, detail });
  console.log(`  ${reached === true ? "REACHED " : reached === false ? "NOT SEEDED" : "PARTLY  "} ${name}${detail ? `  (${detail})` : ""}`);
}

// ── The people ──────────────────────────────────────────────────────────────────────────────────────────────────

const PEOPLE = {
  ada: { name: "Ada Founder", email: "store-ada@example.test", password: "StoreVillage-Ada-Fixture-2026!", is: "first founder (claimed the village), named steward at launch" },
  bea: { name: "Bea Founder", email: "store-bea@example.test", password: "StoreVillage-Bea-Fixture-2026!", is: "second founder, not a steward" },
  cal: { name: "Cal Founder", email: "store-cal@example.test", password: "StoreVillage-Cal-Fixture-2026!", is: "third founder (the launch vote's floor is three), not a steward" },
  dee: { name: "Dee Steward", email: "store-dee@example.test", password: "StoreVillage-Dee-Fixture-2026!", is: "Steward Circle seat (the Moon's work approval), not a founder" },
  eli: { name: "Eli Keeper", email: "store-eli@example.test", password: "StoreVillage-Eli-Fixture-2026!", is: "paid seat; a recap and invoice left waiting on the work approval" },
  fay: { name: "Fay Treasurer", email: "store-fay@example.test", password: "StoreVillage-Fay-Fixture-2026!", is: "Treasury seat (cash pay, role pay, redemptions, the mint from launch), NOT an admin" },
  gus: { name: "Gus Keeper", email: "store-gus@example.test", password: "StoreVillage-Gus-Fixture-2026!", is: "paid seat; recap and invoice approved (cash owed); holds Credits; a redemption waiting" },
  hal: { name: "Hal Member", email: "store-hal@example.test", password: "StoreVillage-Hal-Fixture-2026!", is: "member; a purchase waiting to be paid by hand; the grant over the line is to him" },
  ivy: { name: "Ivy Leaver", email: "store-ivy@example.test", password: "StoreVillage-Ivy-Fixture-2026!", is: "member who asked to leave (a departure)" },
};
for (const [k, v] of Object.entries(PEOPLE)) P[k] = { ...v };

const health = await call(null, "GET", "/health");
if (health.status !== 200) throw new Error(`the server at ${BASE} does not answer /health (${health.status})`);
console.log(`server ${BASE}, build ${health.json?.build}`);

// ════════ 1. BEFORE LAUNCH ═════════════════════════════════════════════════════════════════════════════════════
console.log("\n1. Before launch");
{
  const boot = await step("Ada claims the village", null, "POST", "/api/admin/bootstrap", { password: ADMIN_PASSWORD, email: P.ada.email, name: P.ada.name });
  if (!boot.good) throw new Error("bootstrap refused: this script needs a freshly booted server on an EMPTY schema");
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  const pw = await step("Ada sets her password", null, "POST", "/api/auth/set-password", { token: claim, password: P.ada.password });
  P.ada.token = pw.json?.token; P.ada.id = pw.json?.user?.id;
  if (!P.ada.token) throw new Error("no founder session");
}
async function arrive(key) {
  const p = P[key];
  const inv = await step(`invitation for ${p.name}`, "ada", "POST", "/api/invites", { email: p.email, name: p.name });
  const invite = inv.json?.token ?? new URL(String(inv.json?.path ?? "/"), BASE).searchParams.get("invite") ?? "";
  const reg = await step(`${p.name} registers on the invitation`, null, "POST", "/api/auth/register", { name: p.name, email: p.email, password: p.password, paths: ["resident"], invite });
  p.token = reg.json?.token; p.id = reg.json?.user?.id ?? reg.json?.id;
  const drawn = await call(key, "GET", "/api/membership-letter");
  const letter = await step(`${p.name} signs the membership letter`, key, "POST", "/api/forms/submit", { type: "membership-508", data: { name: p.name, signed: true, letterVersion: String(drawn.json?.version ?? "") } });
  if (letter.json?.id) await step(`Ada accepts ${p.name}'s letter`, "ada", "PUT", `/api/admin/submissions/${letter.json.id}/status`, { status: "accepted" });
}
for (const k of ["bea", "cal", "dee", "eli", "fay", "gus", "hal", "ivy"]) await arrive(k);
for (const k of Object.keys(PEOPLE)) await step(`${P[k].name} at the member stage`, "ada", "PUT", `/api/admin/players/${P[k].id}/stage`, { stageId: "member" });
for (const k of ["bea", "cal"]) await step(`${P[k].name} made a founder`, "ada", "PUT", `/api/admin/users/${P[k].id}/role`, { role: "founder", addressUnprovedOk: true });
await step("Dee seated in the Steward Circle", "ada", "POST", "/api/admin/roles/steward-circle/holders", { userId: P.dee.id, action: "add" });
await step("Fay seated in the Treasury", "ada", "POST", "/api/admin/roles/treasury/holders", { userId: P.fay.id, action: "add" });

// Every module on, by the repo's own script, as the fork runbook says.
{
  const { spawnSync } = await import("node:child_process");
  const en = spawnSync(process.execPath, [path.join(ROOT, "scripts", "enable-all-modules.mjs"), "--base", BASE, "--token", P.ada.token], { encoding: "utf8", timeout: 600_000 });
  calls.push({ label: "every module on (scripts/enable-all-modules.mjs)", who: "ada", method: "script", route: "PUT /api/admin/modules/:id/lifecycle", status: en.status, ok: en.status === 0 });
  if (en.status !== 0) problems.push(`enable-all-modules exited ${en.status}: ${(en.stderr || en.stdout || "").slice(-400)}`);
  console.log(`  every module on: exit ${en.status}`);
}

// The Moon review is held back by the all-modules script (its security review); this village needs it, so a founder
// opens it by hand, as a founder would.
await step("module moon-review on to members", "ada", "PUT", "/api/admin/modules/moon-review/lifecycle", { lifecycle: "members" });
/*
 * THE THREE CARD-PAYMENT MODULES WAIT UNTIL AFTER THE VOTE. With stays, exchange or commerce on, the journey asks for a
 * Stripe webhook before the launch vote may open (shared/launchRequirements.ts, stripe-webhook). This village calls no
 * payment provider, so it opens the vote with those three off and the steward turns them back on once the Game has
 * started, the order a village without card payments would take.
 */
const CARD_MODULES = ["stays", "exchange", "commerce"];
for (const id of CARD_MODULES) await step(`module ${id} off until the vote has carried`, "ada", "PUT", `/api/admin/modules/${id}/lifecycle`, { lifecycle: "off" });

// The journey to launch, cleared the way the launch suites clear it (one place keeps those steps).
try {
  await fixture.clearTheJourney(asFounder, { name: "Fenmere" });
  calls.push({ label: "the journey to launch cleared (server/db/launchGovernanceFixture.ts clearTheJourney)", who: "ada", method: "fixture", route: "several", status: 200, ok: true });
} catch (e) {
  problems.push(`clearing the journey: ${e.message}`);
  console.log(`  FAILED clearing the journey: ${e.message}`);
}

// The village's currency, as the setup wizard writes it (the purses and the budget figure need it).
await step("the village's currency, USD (Ada, the brand document)", "ada", "PUT", "/api/admin/brand", { project: { fiatCurrency: "USD" } });

// The money dials, while a founder may still set them alone.
await step("dial org.pay_shape = Cash 90, Credits 10 (a pay line carries a token share)", "ada", "PUT", "/api/admin/variables/org.pay_shape", { value: "Cash 90, Credits 10" });
await step("dial ledger.admin_mint_cosign_over = 100 (a grant over 100 waits for a second signer)", "ada", "PUT", "/api/admin/variables/ledger.admin_mint_cosign_over", { value: "100" });
await step("dial ledger.org_accounts_open = true (a member may pay a role account)", "ada", "PUT", "/api/admin/variables/ledger.org_accounts_open", { value: "true" });
await step("dial ledger.org_redemption_open = true (a role account may redeem)", "ada", "PUT", "/api/admin/variables/ledger.org_redemption_open", { value: "true" });
await step("dial ledger.org_redemption_moon_cap = 1000 (whole credits a moon, every role account together)", "ada", "PUT", "/api/admin/variables/ledger.org_redemption_moon_cap", { value: "1000" });

{
  const roles = (await call("ada", "GET", "/api/roles")).json ?? [];
  const holds = (id) => (roles.find((r) => r.id === id)?.holders ?? roles.find((r) => r.id === id)?.holderIds ?? []).length;
  const ok = calls.filter((c) => /made a founder|seated in|registers on|member stage/.test(c.label)).every((c) => c.ok);
  state("the people: three founders, a work approver, a Treasurer who is not an admin, five members", ok, "POST /api/admin/bootstrap; POST /api/invites + /api/auth/register; PUT /api/admin/users/:id/role; POST /api/admin/roles/:role/holders", `steward-circle holders ${holds("steward-circle")}, treasury holders ${holds("treasury")}`);
}

// A quest with a value, left open, for the quest-price task (and a claim on it waiting for a witness).
const quest2 = await step("a quest, Sweep the commons, left open (Ada)", "ada", "POST", "/api/admin/quests", { title: "Sweep the commons", valueMinor: 50000 });

// ════════ 2. THE LAUNCH ════════════════════════════════════════════════════════════════════════════════════════
console.log("\n2. The launch vote");
let launched = false;
{
  const facts = (await call("ada", "GET", "/api/admin/launch")).json;
  const open = (facts?.items ?? []).filter((i) => i.severity === "blocking" && i.state !== "ok" && i.carriedByVote !== true).map((i) => i.title);
  if (open.length) console.log(`  still blocking: ${open.join("; ")}`);
  const asked = await step("Ada asks the village to start its Game, naming herself steward", "ada", "POST", "/api/admin/launch/propose", { slate: [P.ada.id] });
  const ballotId = asked.json?.ballot?.id ?? asked.json?.ballotId ?? asked.json?.id ?? null;
  if (ballotId) {
    await step("Ada votes yes and stands for steward", "ada", "POST", `/api/governance/ballots/${ballotId}/vote`, { choice: "yes", standsForSteward: true });
    await step("Bea votes yes", "bea", "POST", `/api/governance/ballots/${ballotId}/vote`, { choice: "yes" });
    const last = await step("Cal votes yes (the third yes carries it)", "cal", "POST", `/api/governance/ballots/${ballotId}/vote`, { choice: "yes" });
    // The carry finishes its errands in the same request; read the record back.
    for (let i = 0; i < 20; i++) {
      const f = (await call("ada", "GET", "/api/admin/launch")).json;
      if (f?.gameStart?.started) { launched = true; break; }
      await new Promise((r) => setTimeout(r, 500));
    }
    state("the Game started (launch vote carried)", launched, "POST /api/admin/launch/propose, then POST /api/governance/ballots/:id/vote x3 (Ada, Bea, Cal)", launched ? `ballot ${ballotId}` : `carried: ${last.json?.carried}`);
  } else {
    state("the Game started (launch vote carried)", false, "POST /api/admin/launch/propose", `the vote did not open: ${asked.text.slice(0, 200)}`);
  }
}
const AFTER = launched ? "" : " (the Game did not start, so this was not tried)";
if (launched) for (const id of CARD_MODULES) await step(`module ${id} back on (Ada, now steward)`, "ada", "PUT", `/api/admin/modules/${id}/lifecycle`, { lifecycle: "members" });

// ════════ 3. THE MONEY ═════════════════════════════════════════════════════════════════════════════════════════
console.log("\n3. The money");

// ── The Moon: a paid seat, two recaps with invoices ────────────────────────────────────────────────────────────
const ROLE_ID = "store-water-keeper";
await step("a payer (Fay, cash pay)", "fay", "PUT", "/api/moon-review/payers", { document: { payers: [{ key: "holding", legalName: "Example Holding Company", address: "1 Example Road", taxId: null, country: "US", currencies: ["USD"], invoiceTo: "invoices@example.test", invoiceCc: [], invoicing: true, routes: ["abroad", "nomad", "local_contractor"], authority: { kind: "none", date: null, routes: [], monthlyCeilingMinor: null, ceilingCurrency: null, filedWhere: null }, queueNote: null }] } });
await step("host country and pilot acknowledgement (Fay)", "fay", "PUT", "/api/moon-review/settings", { document: { hostCountry: { code: "XX", name: "Hostland" }, pilotAck: { text: "This is a pilot.", version: "v1" }, taxForms: [], taxFormRoutes: [], holds: [] } });
await step("a circle, Community Life Council (Ada)", "ada", "POST", "/api/admin/circles", { id: "community-life-council", name: "Community Life Council", purpose: "Welcome, gatherings and care." });
await step("a paid role with six seats, Water Keeper (Ada)", "ada", "POST", "/api/admin/org/roles", { id: ROLE_ID, name: "Water Keeper", circleId: "community-life-council", seats: 6, aim: "Keep the water clean.", accountabilities: ["Keep the water clean"], recruiting: true });

async function seatAndFile(who, invoiceNumber) {
  await step(`${P[who].name} confirms who they are`, who, "POST", "/api/profile/alignments/confirm", { password: P[who].password });
  const a = await step(`${P[who].name} applies on paid terms (USD 6,500.00 a moon)`, who, "POST", "/api/governance/role-applications", { seatIds: [ROLE_ID], seatSettings: { v: 1, pay: { kind: "fixed", currency: "USD", amountMinor: 650000, per: "moon" } }, note: "I keep the water clean." });
  await step("Dee confirms who she is", "dee", "POST", "/api/profile/alignments/confirm", { password: P.dee.password });
  if (a.json?.id) await step(`Dee adopts ${P[who].name} into the seat`, "dee", "POST", `/api/governance/role-applications/${a.json.id}/adopt`, {});
  await step(`${P[who].name} gives a pay route`, who, "PUT", "/api/me/pay-route", { route: "abroad", payerKey: "holding", legalName: P[who].name, address: "2 Example Lane" });
  await step(`Fay confirms ${P[who].name}'s pay route`, "fay", "PUT", `/api/moon-review/pay-routes/${P[who].id}/confirm`);
  await step(`${P[who].name} writes a moon item`, who, "POST", "/api/me/moon/open/items", { text: "Tested the water at the spring", roleId: ROLE_ID, accountabilityWords: "Keep the water clean", state: "kept" });
  const recap = await step(`${P[who].name} sends the recap`, who, "POST", "/api/me/moon/open/send-recap", {});
  const inv = await step(`${P[who].name} sends invoice ${invoiceNumber}`, who, "POST", "/api/me/moon/open/send-invoice", { attestation: { workCountries: ["US"], daysInHostCountry: 0, statusUnchanged: true, servedAbroad: null, visitorEntryWork: false }, pilotAckVersion: "v1", memberNumber: invoiceNumber });
  return { recapId: recap.json?.recap?.id ?? null, invoiceId: inv.json?.invoice?.id ?? null, invoiceNumber };
}
const gus = await seatAndFile("gus", "GUS-0001");
const eli = await seatAndFile("eli", "ELI-0001");
const queueFor = async (who) => (await call(who, "GET", "/api/moon-review/queue")).json ?? {};
if (gus.recapId) {
  const row = ((await queueFor("dee")).rows ?? []).find((r) => r.recapId === gus.recapId);
  const items = (row?.items ?? []).map((i) => ({ id: i.id, review: "approved" }));
  const work = await step("Dee approves Gus's work", "dee", "POST", `/api/moon-review/${gus.recapId}/work`, { hash: row?.hash ?? "", items });
  const row2 = ((await queueFor("fay")).rows ?? []).find((r) => r.recapId === gus.recapId);
  const inv = row2?.invoice?.id === gus.invoiceId ? row2.invoice : findIn(row2, (o) => o.id === gus.invoiceId && "hash" in o);
  const ap = await step("Fay approves Gus's invoice (its cash becomes cash owed)", "fay", "POST", "/api/moon-review/invoices/approve", { invoices: [{ id: gus.invoiceId, hash: inv?.hash ?? "", expectedOn: new Date().toISOString().slice(0, 10) }] });
  const owed = (await call("fay", "GET", "/api/cash-owed/queue")).json ?? {};
  const gusLines = (owed.unpaid ?? []).filter((l) => l.userId === P.gus.id);
  state("a Moon recap with its invoice, approved (a seated, paid member sending it)", work.good && (ap.json?.approved ?? []).includes(gus.invoiceId), "POST /api/me/moon/open/send-recap + send-invoice (Gus); POST /api/moon-review/:recap/work (Dee); POST /api/moon-review/invoices/approve (Fay)", `invoice ${gus.invoiceNumber}; approve answer ${JSON.stringify(ap.json).slice(0, 160)}`);
  state("cash owed lines", gusLines.length > 0, "written by the invoice approval (oweApprovedRoleCash)", `${gusLines.length} unpaid line(s) for Gus: ${gusLines.map((l) => `${l.amountMinor} ${l.currency}`).join(", ")}`);
} else {
  state("a Moon recap with its invoice, approved", false, "POST /api/me/moon/open/send-recap", `the recap was not sent${AFTER}`);
}
{
  const lines = ((await call("gus", "GET", "/api/me/moon/rewards")).json?.lines ?? []);
  state("token lines on the pay board, waiting (from the pay shape's Credits share)", lines.length > 0, "written by the invoice approval; read GET /api/me/moon/rewards (Gus)", lines.map((l) => `${l.units} ${l.token} ${l.review}`).join(", "));
}
state("a Moon recap with its invoice, waiting on its work approval (task c's start)", !!(eli.recapId && eli.invoiceId), "POST /api/me/moon/open/send-recap + send-invoice (Eli)", `invoice ${eli.invoiceNumber}`);

// ── Tokens: a mint under the line, a grant over it waiting for a second signer ─────────────────────────────────
{
  const toks = await call("ada", "GET", "/api/admin/tokens");
  const list = Array.isArray(toks.json) ? toks.json : toks.json?.tokens ?? [];
  const credits = list.find((t) => t.slug === "credits") ?? list.find((t) => t.governance === "platform" && !t.isExample && t.slug !== "gratitude");
  if (!credits) {
    state("a hand mint", false, "POST /api/admin/tokens/:slug/mint", `no platform token to mint (have ${list.map((t) => t.slug).join(", ")})`);
  } else {
    const m = await step(`Fay mints 60 ${credits.slug} to Gus (under the co-sign line)`, "fay", "POST", `/api/admin/tokens/${credits.slug}/mint`, { toUserId: P.gus.id, amount: 60, reason: "Fixture: work-exchange credit for the water team", contribution: "other" });
    state("a hand mint (Credits held by a member)", m.status === 200, `POST /api/admin/tokens/${credits.slug}/mint (Fay, token.mint from launch)`, m.good ? "60 to Gus" : m.text.slice(0, 160));
    const g = await step(`Fay grants 500 ${credits.slug} to Hal (over the line: waits for a second signer)`, "fay", "POST", `/api/admin/tokens/${credits.slug}/mint`, { toUserId: P.hal.id, amount: 500, reason: "Fixture: a larger grant for the seed library build", contribution: "other" }, [202]);
    state("a mint grant over the threshold waiting for a second signature", g.status === 202 && g.json?.pending === true, `POST /api/admin/tokens/${credits.slug}/mint (Fay); the second signer is Ada, a different person who holds token.mint as steward`, g.good ? `request ${g.json.requestId}` : g.text.slice(0, 160));
    const r = await step(`Gus asks to redeem 20 ${credits.slug}`, "gus", "POST", "/api/redemptions", { token: credits.slug, amount: 20, askedFor: "Fixture: paid out to my bank" });
    state("a member's redemption waiting", r.status === 201, "POST /api/redemptions (Gus)", r.good ? `redemption ${r.json?.redemption?.id}` : r.text.slice(0, 200));

    // A role account's redemption: the role account must hold tokens, and an operator seated on it asks.
    const acct = await step("a role account for Water Keeper (Ada)", "ada", "POST", "/api/admin/org-accounts", { orgRoleId: ROLE_ID });
    // Its own operators may not fill it (server/lib/orgAccounts.ts): a member who does not run it pays it.
    await step(`Fay mints 30 ${credits.slug} to Hal (under the line)`, "fay", "POST", `/api/admin/tokens/${credits.slug}/mint`, { toUserId: P.hal.id, amount: 30, reason: "Fixture: credit for helping at the gate", contribution: "other" });
    const sent = await step(`Hal pays 10 ${credits.slug} into the Water Keeper account`, "hal", "POST", "/api/wallet/send", { toOrg: ROLE_ID, tokenType: credits.slug, amount: 10 * 10 ** Number(credits.decimals ?? 2), /* the send takes minor units */ note: "Fixture: the team's share", clientNonce: `store-${Date.now()}` });
    const or = await step(`Gus asks to redeem 10 ${credits.slug} from the Water Keeper account`, "gus", "POST", "/api/org-redemptions", { orgRoleId: ROLE_ID, token: credits.slug, amount: 10, currency: "USD", payTo: "Water team account", payRef: "FIXTURE-REF-1" });
    state("a role account's redemption waiting", or.status === 201, "POST /api/admin/org-accounts (Ada); POST /api/admin/tokens/credits/mint (Fay, 30 to Hal); POST /api/wallet/send (Hal, into the account); POST /api/org-redemptions (Gus, seated on the role)", or.good ? `redemption ${or.json?.redemption?.id}` : `account ${acct.status}, send ${sent.status}: ${or.text.slice(0, 200)}`);
  }
}

// ── A posting owed, and an open quest ──────────────────────────────────────────────────────────────────────────
{
  const owed = (await call("ada", "GET", "/api/admin/quest-claims/owed")).json;
  const rows = (Array.isArray(owed) ? owed : owed?.rows ?? owed?.owed ?? []).filter((r) => r.state === "owed");
  state("a posting owed that did not go through (task j, Pay what is owed)", rows.length > 0, "GET /api/admin/quest-claims/owed", rows.length ? `${rows.length} owed` : "NOT SEEDED: a posting is owed only when the payment after a consent fails (the process stopped between the two, or the ledger refused). Before launch the consent itself is refused (409, \"no token can be issued\"), after launch it pays at once, and nothing honest makes the ledger fail");
  state("an open quest to price", !!quest2.json?.id, "POST /api/admin/quests (Ada)", quest2.json?.id ?? quest2.text.slice(0, 120));
}

// ── A departure ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  // She holds a few Credits, so her departure has a balance to settle.
  await step("Fay mints 15 credits to Ivy (under the line)", "fay", "POST", "/api/admin/tokens/credits/mint", { toUserId: P.ivy.id, amount: 15, reason: "Fixture: credit for the autumn harvest", contribution: "other" });
  const d = await step("Ivy asks to leave", "ivy", "POST", "/api/profile/request-exit", { password: P.ivy.password, note: "Moving to the coast." });
  state("a departure, with a balance to settle", d.good, "POST /api/admin/tokens/credits/mint (Fay, 15 to Ivy); POST /api/profile/request-exit (Ivy)", d.good ? "" : d.text.slice(0, 160));
}

// ── Budgets: a circle budget, and a cash budget line for this moon ─────────────────────────────────────────────
{
  const b = await step("a circle budget for Community Life Council (Ada)", "ada", "POST", "/api/admin/resources/budgets", { circleId: "community-life-council", name: "Community Life Council budget", unit: "USD", amountMinor: 200000 });
  state("a circle budget", b.good, "POST /api/admin/resources/budgets (Ada)", b.good ? JSON.stringify(b.json).slice(0, 120) : b.text.slice(0, 200));
  // The desk's own two presses: a preview (dryRun is the default), then the write carrying the preview's revision.
  // The period is this moon by its id, as the moon review names it (a bare day is no period here).
  const moonId = (await call("fay", "GET", "/api/budgets")).json?.moon?.id ?? "";
  const line = { label: "Tools for the water team", planned: "1200", period: moonId, category: "quest_pay", currency: "USD" };
  const pre = await step("a cash budget line for this moon, previewed (Fay, role pay)", "fay", "POST", "/api/admin/budgets/lines", { dryRun: true, line });
  const l = await step("the same line, written", "fay", "POST", "/api/admin/budgets/lines", { dryRun: false, revision: pre.json?.revision ?? "", line });
  const read = (await call("fay", "GET", "/api/budgets")).json;
  const ours = (read?.lines ?? []).filter((x) => x.label === line.label);
  state("a budget line for this moon", ours.length > 0, "POST /api/admin/budgets/lines, preview then write (Fay, role pay); read back GET /api/budgets", ours.length ? `${ours[0].plannedMinor} ${ours[0].currency}; Left this moon ${JSON.stringify(read?.figure ?? null).slice(0, 120)}` : l.text.slice(0, 200));
}

// ── A purchase paid by hand ─────────────────────────────────────────────────────────────────────────────────────
{
  const made = await step("a product, a day pass (Ada)", "ada", "POST", "/api/admin/products", { name: "Day pass", kind: "fee", amountMinor: 2500, provider: "manual", manualInstructions: "Pay at the gate, in cash, and the steward marks it paid.", audience: "members", active: true });
  const pid = made.json?.id ?? made.json?.product?.id;
  const buy = pid ? await step("Hal buys it, to be paid by hand", "hal", "POST", `/api/products/${pid}/checkout`, { email: P.hal.email }) : { good: false, text: "no product" };
  state("a purchase waiting on a payment by hand", buy.good, "POST /api/admin/products (Ada); POST /api/products/:id/checkout (Hal)", buy.good ? JSON.stringify(buy.json).slice(0, 160) : String(buy.text).slice(0, 200));
}

// ── A gratitude cycle waiting ───────────────────────────────────────────────────────────────────────────────────
{
  const pending = (await call("ada", "GET", "/api/admin/cycles/pending")).json;
  const due = pending?.due ?? [];
  state("a gratitude cycle waiting to close", due.length > 0, "GET /api/admin/cycles/pending", due.length ? `${due.length} due` : "NOT SEEDED: a cycle is due only once its lunation has ENDED with activity in it (server/lib/gratitude-cycles.ts dueCycles). A fresh village's activity is all in the open lunation; no route moves time, and nothing honest makes a past lunation hold activity");
}

// ════════ The record ═══════════════════════════════════════════════════════════════════════════════════════════
fs.writeFileSync(OUT, JSON.stringify({ base: BASE, build: health.json?.build, seededAt: new Date().toISOString(), people: P, ids: { roleId: ROLE_ID, gus, eli, quest2Id: quest2.json?.id ?? null }, states, calls, problems }, null, 2));
console.log("\n| state | reached | route that made it | detail |\n|---|---|---|---|");
for (const s of states) console.log(`| ${s.name} | ${s.reached ? "yes" : "NO"} | ${s.route} | ${String(s.detail).replace(/\|/g, "/")} |`);
console.log(`\n${calls.filter((c) => c.ok).length} of ${calls.length} calls answered as expected; ${problems.length} did not. Written: ${OUT}`);
process.exit(0);
