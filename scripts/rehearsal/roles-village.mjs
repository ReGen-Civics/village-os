/**
 * THE ROLES REHEARSAL VILLAGE: a throwaway local village holding a copy of a real village's open roles, its
 * interviewers seated by test people, and every email it sends captured to a folder instead of sent. It exists so
 * the whole hiring journey (apply, review, vote, first reply, booking, interviews, the circle's consent, the decision
 * letter, terms, onboarding) can be walked from both sides without writing to a live village or emailing anybody:
 * on a live village an address may send three applications a day, a test application shows to real reviewers, and
 * every letter after the first goes to a real inbox.
 *
 *   pnpm build
 *   node scripts/rehearsal/roles-snapshot.mjs --source https://<village> --out roles-snapshot.json   (GET only)
 *   REHEARSAL_DEPS=../rehearsal-deps node --import tsx scripts/rehearsal/roles-village.mjs --snapshot roles-snapshot.json
 *
 * Options:
 *   --snapshot <file>   the roles to copy (roles-snapshot.mjs writes it). Required.
 *   --out <dir>         where the village keeps its data, outbox and people (default .rehearsal/roles-village)
 *   --letters           after seeding, run scripts/rehearsal/letters.mjs against the village and stop
 *   --no-keep           stop the server once seeded (default: keep it up until Ctrl-C, to walk it)
 *
 * Environment:
 *   REHEARSAL_DB_SERVER   mysql://user:pass@127.0.0.1:3306, the server WITHOUT a schema. Default: the host and
 *                         credentials of TEST_DATABASE_URL in .env.
 *   REHEARSAL_SCHEMA      default village_rehearsal_roles; must start with village_rehearsal (it is dropped first)
 *   REHEARSAL_PORT        default 5872
 *
 * THE OUTBOX. Mail goes to the repository's fake provider (server/testkit/fakeResend.ts), never a real one. Every
 * email it takes is written at once to <out>/outbox/NNNN-<lang>-<origin>.json and .html, and listed in
 * <out>/outbox/index.html, newest first, with its language (es or en, read from the words) and its recipient.
 *
 * THE PEOPLE. <out>/people.json names every test person, their address on example.test, their password and the
 * roles they hold. Founder/admin: holds the steward circle and the source role. One person each holds the
 * onboarding lead, the hiring coordination role and the source role named in a role's conversations, and the
 * Anchor Circle's roles are held by test people too, so its consent has voters.
 *
 * Guards (scripts/rehearsal/guard.mjs): the base URL must be loopback and the schema a loopback scratch schema named
 * village_rehearsal*. Nothing here reads the source village: the snapshot file is the only input.
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import mysql from "mysql2/promise";
import { assertLocalBase, assertScratchDb } from "./guard.mjs";
import { startMail, MAIL_KEY, startAiStub } from "./stubs.mjs";
import { writeOutbox } from "./outbox.mjs";
import { normalizeSnapshot, spanishOf } from "./spanishMatch.mjs";

const ROOT = path.resolve(import.meta.dirname, "..", "..");
const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(`--${name}`);

const PORT = Number(process.env.REHEARSAL_PORT || 5872);
const BASE = `http://127.0.0.1:${PORT}`;
const SCHEMA = process.env.REHEARSAL_SCHEMA || "village_rehearsal_roles";
const OUT = path.resolve(opt("out", path.join(ROOT, ".rehearsal", "roles-village")));
const ADMIN_PASSWORD = "rehearsal-admin-not-real"; // module-review-ok: a throwaway password for the rehearsal's own scratch schema, never a real credential
const PASSWORD = "RehearsalPerson123!"; // module-review-ok: every test person's password on the throwaway village

function dbServer() {
  if (process.env.REHEARSAL_DB_SERVER) return process.env.REHEARSAL_DB_SERVER.replace(/\/+$/, "");
  const env = fs.existsSync(path.join(ROOT, ".env")) ? fs.readFileSync(path.join(ROOT, ".env"), "utf8") : "";
  const m = env.match(/^TEST_DATABASE_URL=(.+)$/m);
  if (!m) throw new Error("set REHEARSAL_DB_SERVER or TEST_DATABASE_URL in .env");
  const u = new URL(m[1].trim());
  u.pathname = "";
  return u.toString().replace(/\/+$/, "");
}

const log = (...m) => console.log("[roles-village]", ...m);

/** Calls the village as `token`, from its own made-up address so no rate limit is shared with a walk. */
export function caller(base) {
  let n = 0;
  return async function call(method, route, body, token, headers = {}) {
    const res = await fetch(base + route, {
      method,
      headers: {
        "x-forwarded-for": `10.201.${Math.floor(n / 250) % 250}.${(n++ % 250) + 1}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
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

// ── Seeding ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The role fields the editor saves as words: every string or list of strings on the role the list serves. */
const NOT_WORDS = new Set(["id", "name", "circleId", "state", "criticality", "card", "holders", "holderCount", "isExample", "seats", "recruiting", "parentRoleId", "sortOrder", "order", "listed", "active", "archetypes", "faces", "fill", "terms", "termsOffer", "health", "handles", "heldTerms"]);

function wordsOf(role) {
  const out = {};
  for (const [k, v] of Object.entries(role)) {
    if (NOT_WORDS.has(k) || v === null || v === undefined) continue;
    if (typeof v === "string" && v.trim()) out[k] = v;
    else if (Array.isArray(v) && v.length && v.every((x) => typeof x === "string")) out[k] = v;
  }
  return out;
}

/** The card's parameters as the editor saves them, from the projection the list serves. */
function parametersOf(role) {
  const c = role.card ?? {};
  const p = {};
  const copy = ["comingSoon", "futureVenture", "alwaysChecked", "commitmentPct", "commitmentRequired", "commitmentMin", "commitmentTarget", "track", "whereWorked", "languages", "villageGoals", "reviewAfterDays", "selectionCriteria", "conversationMode", "bookingUrl"];
  // The list serves some of these on the role itself (comingSoon, futureVenture) and the rest inside its card.
  for (const k of copy) {
    const v = role[k] ?? c[k];
    if (v !== undefined && v !== null) p[k] = v;
  }
  if (Array.isArray(c.conversations)) p.conversations = c.conversations.map(({ roleName, ...rest }) => rest);
  if (role.recruiting !== undefined) p.recruiting = !!role.recruiting;
  return p;
}

function shareSetting(shape) {
  return (shape ?? []).map((s) => `${s.label} ${s.pct}`).join(", ");
}

export async function seedFromSnapshot({ base, dbUrl, snap, log: say = log }) {
  const call = caller(base);
  const problems = [];
  const must = async (what, p) => {
    const r = await p;
    // Saving a card part that already reads the same is answered 400 "Nothing changed": the copy is already right.
    if (r.status >= 300 && !/Nothing changed/.test(r.text)) {
      problems.push({ what, status: r.status, answer: r.text.slice(0, 300) });
      say(`  ! ${what}: ${r.status} ${r.text.slice(0, 160)}`);
    }
    return r;
  };
  const people = {};

  // The admin and founder.
  const admin = { key: "admin", email: "admin@example.test", name: "Ada Admin", password: PASSWORD, holds: [] };
  const boot = await must("bootstrap", call("POST", "/api/admin/bootstrap", { password: ADMIN_PASSWORD, email: admin.email, name: admin.name }));
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  const claimed = await must("claim", call("POST", "/api/auth/set-password", { token: claim, password: admin.password }));
  const F = claimed.json.token;
  admin.id = claimed.json.user.id;
  admin.token = F;
  people.admin = admin;

  const sign = async (who, token) => {
    const letter = (await call("GET", "/api/membership-letter")).json;
    const signed = await must(`${who.name} signs the letter`, call("POST", "/api/forms/submit", { type: "membership-508", data: { name: who.name, email: who.email, phone: "", paths: ["resident"], why: "Rehearsal.", monthlyContribution: "", acknowledgedGoodNeighbor: true, acknowledgedCommitments: true, signedAt: new Date().toISOString(), letterVersion: String(letter?.version ?? "") } }, token));
    if (signed.json?.id) await must(`${who.name} accepted`, call("PUT", `/api/admin/submissions/${signed.json.id}/status`, { status: "accepted" }, F));
  };
  await sign(admin, F);
  await must("admin on the steward circle", call("POST", "/api/admin/roles/steward-circle/holders", { userId: admin.id, action: "add" }, F));

  // Identity, modules, season, the open proposal door.
  const villageName = "Rehearsal Village";
  await must("brand", call("PUT", "/api/admin/brand", { project: { name: villageName, tagline: "A rehearsal of the roles and hiring journey" } }, F));
  for (const m of ["governance"]) await must(`module ${m}`, call("PUT", `/api/admin/modules/${m}/lifecycle`, { lifecycle: "public" }, F));
  await must("brochure pages", call("PUT", "/api/admin/brochure-pages", { enabled: true }, F));
  const DAY = 86_400_000;
  const civil = (ms) => new Date(ms).toISOString().slice(0, 10);
  const cfg = (await call("GET", "/api/admin/seasons", undefined, F)).json ?? {};
  const goals = (snap.form?.en?.goals ?? []).map((g) => (typeof g === "string" ? g : g?.text)).filter(Boolean);
  await must(
    "season",
    call("PUT", "/api/admin/seasons", { ...cfg, seasons: [
      { id: "season-now", name: "This season", startsOn: civil(Date.now() - 30 * DAY), endsOn: civil(Date.now() + 120 * DAY), goals: (goals.length ? goals : ["A thriving community"]).map((text) => ({ text, done: false })) },
      { id: "season-next", name: "", startsOn: civil(Date.now() + 121 * DAY), endsOn: civil(Date.now() + 210 * DAY), goals: [] },
    ] }, F),
  );
  await must("open proposals", call("PUT", "/api/admin/open-proposals/settings", { term: "moon", publicLink: true }, F));

  // Circles, parents first.
  const circles = snap.org?.en?.circles ?? [];
  const made = new Set();
  const order = [];
  const visit = (c, depth = 0) => {
    if (made.has(c.id) || depth > 20) return;
    const parent = c.parentCircleId ?? c.parentId ?? null;
    const p = parent && circles.find((x) => x.id === parent);
    if (p) visit(p, depth + 1);
    made.add(c.id);
    order.push(c);
  };
  circles.forEach((c) => visit(c));
  for (const c of order) {
    const parent = c.parentCircleId ?? c.parentId ?? null;
    // A circle's purpose changes only by consent once it exists (server/routes/circles.ts, purpose_by_consent), so it
    // is laid at creation; the PUT below then sends the same purpose back, which is no change.
    const purpose = typeof c.purpose === "string" && c.purpose ? { purpose: c.purpose } : {};
    await must(`circle ${c.name}`, call("POST", "/api/admin/circles", { id: c.id, name: c.name, ...purpose, ...(parent ? { parentCircleId: parent } : {}) }, F));
    const extra = {};
    for (const k of ["purpose", "domain", "description", "aim"]) if (typeof c[k] === "string" && c[k]) extra[k] = c[k];
    if (Object.keys(extra).length) await must(`circle words ${c.name}`, call("PUT", `/api/admin/circles/${encodeURIComponent(c.id)}`, { name: c.name, ...extra }, F));
  }

  // Roles: made bare, then saved through the card editor with their words, parameters and sections.
  const roles = (snap.org?.en?.roles ?? []).filter((r) => !r.isExample);
  for (const r of roles) {
    await must(`role ${r.name}`, call("POST", "/api/admin/org/roles", { id: r.id, name: r.name, circleId: r.circleId ?? null, seats: Math.max(1, Number(r.seats ?? 1)), aim: r.aim ?? null, domain: r.domain ?? null, accountabilities: r.accountabilities ?? [] }, F));
  }
  // A second pass, once every role exists, because a card's conversations name other roles.
  for (const r of roles) {
    const card = snap.cards?.[r.id]?.en ?? {};
    const body = { words: wordsOf(r), parameters: parametersOf(r) };
    if (card.sections) body.sections = card.sections;
    let saved = await call("POST", `/api/org/role-edit/${encodeURIComponent(r.id)}`, body, F);
    if (saved.status >= 300) {
      // Say what was refused, then save the parts one at a time so one bad field does not lose the card.
      problems.push({ what: `card ${r.name} (whole)`, status: saved.status, answer: saved.text.slice(0, 300) });
      for (const part of ["words", "parameters", "sections"]) if (body[part]) await must(`card ${r.name} ${part}`, call("POST", `/api/org/role-edit/${encodeURIComponent(r.id)}`, { [part]: body[part] }, F));
    }
  }

  // The village's words every card and the form share.
  const anyCard = Object.values(snap.cards ?? {}).map((c) => c.en).find((c) => c && !c.error) ?? {};
  const anyRole = roles.find((r) => r.card?.nationality || r.card?.firstReview);
  const ft = snap.foundingTeam?.en ?? {};
  const pay = ft.villagePay ?? anyCard.villagePay ?? {};
  const settings = [
    ["org.founding_team", !!ft.on],
    ["org.founding_team_roles", (ft.roleIds ?? []).join(", ")],
    ["org.show_pay_ranges", !!(ft.showPayRanges ?? anyCard.showPayRanges)],
    ["org.pay_shape", shareSetting(pay.shape)],
    ["org.pay_shape_at_risk", pay.atRisk ?? ""],
    ["org.pay_shape_note", pay.note ?? ""],
    ["org.pay_split_amounts", pay.splitAmounts === true],
    ["org.role_card_shared", (anyCard.shared?.lines ?? []).join("\n")],
    ["org.role_card_rhythm", (anyCard.shared?.rhythm ?? []).join("\n")],
    ["org.role_card_onboarding", (anyCard.shared?.onboarding ?? []).join("\n")],
    ["org.role_card_nationality", anyRole?.card?.nationality ?? ""],
    ["org.role_card_first_review", anyRole?.card?.firstReview ?? ""],
    ["org.tours_resumed", !!ft.toursResumed],
    ["org.review_before_conversations", true],
  ];
  for (const [k, v] of settings) if (v !== "" && v !== null && v !== undefined) await must(`setting ${k}`, call("PUT", `/api/admin/variables/${k}`, { value: v }, F));

  // People: whoever holds the roles a card's conversations name, and the Anchor Circle.
  const interviewers = new Map();
  for (const r of roles) for (const c of r.card?.conversations ?? []) if (c.roleId) interviewers.set(c.roleId, c.roleName ?? c.roleId);
  const anchor = circles.find((c) => /anchor/i.test(c.name) || /anchor/i.test(c.id));
  const anchorRoles = anchor ? roles.filter((r) => r.circleId === anchor.id && !r.recruiting) : [];
  const seatList = [...interviewers.entries()].map(([id, name]) => ({ id, name }));
  for (const r of anchorRoles.slice(0, 4)) if (!interviewers.has(r.id)) seatList.push({ id: r.id, name: r.name });
  let i = 0;
  for (const seat of seatList) {
    if (!roles.some((r) => r.id === seat.id)) {
      problems.push({ what: `seat ${seat.name}`, status: 0, answer: "the role is not in the snapshot" });
      continue;
    }
    i++;
    const key = `p${i}`;
    const who = { key, email: `holder.${i}@example.test`, name: `${["Bea", "Cy", "Dee", "Eli", "Fen", "Gus", "Hal", "Ivy"][(i - 1) % 8]} Holder`, password: PASSWORD, holds: [seat.name] };
    const inv = await must(`invite ${who.name}`, call("POST", "/api/invites", { email: who.email, name: who.name }, F));
    const invite = inv.json?.token ?? new URLSearchParams(String(inv.json?.path ?? "").split("?")[1] ?? "").get("invite");
    const reg = await must(`register ${who.name}`, call("POST", "/api/auth/register", { name: who.name, email: who.email, password: who.password, paths: ["resident"], invite }));
    who.token = reg.json?.token;
    who.id = reg.json?.user?.id;
    if (who.token) await sign(who, who.token);
    if (who.id) await must(`seat ${who.name} as ${seat.name}`, call("POST", `/api/admin/org/roles/${encodeURIComponent(seat.id)}/holders`, { userId: who.id, action: "add" }, F));
    people[key] = who;
  }
  // The roles that run the process, named where the village names them.
  const byName = (re) => roles.find((r) => re.test(r.name));
  const onboarding = byName(/human operations|onboarding lead/i);
  const finalCall = byName(/^source steward/i);
  const hiring = byName(/crm|hiring coordination/i);
  for (const [k, r] of [["org.onboarding_role", onboarding], ["org.final_call_role", finalCall], ["org.first_conversation_role", onboarding], ["org.reference_followup_role", hiring]]) {
    if (r) await must(`setting ${k}`, call("PUT", `/api/admin/variables/${k}`, { value: r.id }, F));
  }
  if (anchor) await must("setting org.paid_consent_circle", call("PUT", "/api/admin/variables/org.paid_consent_circle", { value: anchor.id }, F));

  // The village's approved Spanish, laid over the copy by matching English (what the village says) to Spanish.
  const es = spanishOf(snap);
  let laid = 0;
  let missing = 0;
  const lay = async (kind, ref) => {
    const got = await call("GET", `/api/admin/content-translations?kind=${kind}&ref=${encodeURIComponent(ref)}&locale=es`, undefined, F);
    for (const f of got.json?.fields ?? []) {
      const text = es.get(String(f.english ?? "").trim());
      if (!text) {
        if (f.english) missing++;
        continue;
      }
      const w = await call("PUT", "/api/admin/content-translations", { kind, ref, field: f.field, locale: "es", text }, F);
      if (w.status < 300) laid++;
      else problems.push({ what: `Spanish ${kind}:${ref}:${f.field}`, status: w.status, answer: w.text.slice(0, 200) });
    }
  };
  for (const r of roles) {
    await lay("role_card", r.id);
    await lay("role_card_sections", r.id);
  }
  // The village's own documents: the card words, the glossary, circle names and purposes, and the season's goals.
  for (const ref of ["role-cards", "glossary", "circles", "season"]) await lay("village_doc", ref);
  say(`Spanish: ${laid} fields laid from the snapshot, ${missing} with no Spanish in it (the source had none, or the English differs)`);

  // A database read of what the snapshot could not say through a route: nothing for now, kept for the report.
  const db = await mysql.createConnection(dbUrl);
  try {
    const [[{ n }]] = await db.query("SELECT COUNT(*) AS n FROM org_roles");
    say(`seeded ${n} roles, ${circles.length} circles, ${Object.keys(people).length} people`);
  } finally {
    await db.end();
  }
  return { people, problems, roles: roles.map((r) => ({ id: r.id, name: r.name, circleId: r.circleId, recruiting: !!r.recruiting, comingSoon: !!(r.comingSoon ?? r.card?.comingSoon), futureVenture: !!(r.futureVenture ?? r.card?.futureVenture) })), villageName };
}

// ── Boot ───────────────────────────────────────────────────────────────────────────────────────────────────────────

async function waitForHealth(child) {
  const until = Date.now() + 240_000;
  while (Date.now() < until) {
    if (child.exitCode !== null) throw new Error(`the server exited with ${child.exitCode}; read server.log`);
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return r.json().catch(() => ({}));
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("the server did not answer /health within four minutes; read server.log");
}

async function main() {
  const snapFile = opt("snapshot");
  if (!snapFile || !fs.existsSync(snapFile)) throw new Error("give --snapshot <file> (scripts/rehearsal/roles-snapshot.mjs writes one)");
  const snap = normalizeSnapshot(JSON.parse(fs.readFileSync(snapFile, "utf8")));
  const server = dbServer();
  assertLocalBase(BASE);
  assertScratchDb(server, SCHEMA);
  const dist = path.join(ROOT, "dist", "index.js");
  if (!fs.existsSync(dist)) throw new Error("no dist/index.js: run pnpm build first");

  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, "data"), { recursive: true });
  const admin = await mysql.createConnection(`${server}/mysql`);
  await admin.query(`DROP DATABASE IF EXISTS \`${SCHEMA}\``);
  await admin.query(`CREATE DATABASE \`${SCHEMA}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.end();

  const mail = await startMail();
  const ai = await startAiStub(0);
  const pool = mysql.createPool({ uri: `${server}/${SCHEMA}`, connectionLimit: 2 });
  const lookup = async (id) => {
    const [rows] = await pool.query("SELECT origin FROM comms_messages WHERE id = ? LIMIT 1", [id]);
    return rows[0]?.origin ?? null;
  };
  const outbox = writeOutbox(path.join(OUT, "outbox"), mail, { lookup });
  const serverLog = fs.createWriteStream(path.join(OUT, "server.log"));
  const child = spawn(process.execPath, [dist], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      SCHEDULER_ENABLED: "0",
      DATA_DIR: path.join(OUT, "data"),
      DATABASE_URL: `${server}/${SCHEMA}`,
      ADMIN_PASSWORD,
      AUTH_TOKEN_SECRET: "rehearsal-token-secret-not-a-real-secret", // module-review-ok: signs tokens for the scratch server only
      FRONTEND_URL: BASE,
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
  const stop = async () => {
    await outbox.stop();
    await pool.end().catch(() => {});
    if (child.exitCode === null) child.kill();
    await mail.close().catch(() => {});
    await ai.close().catch(() => {});
  };
  process.on("SIGINT", () => void stop().then(() => process.exit(130)));
  try {
    const health = await waitForHealth(child);
    log(`server up at ${BASE}, build ${health?.build ?? health?.marker ?? "?"}`);
    const seeded = await seedFromSnapshot({ base: BASE, dbUrl: `${server}/${SCHEMA}`, snap });
    const village = { base: BASE, schema: SCHEMA, source: snap.source, snapshotAt: snap.fetchedAt, outbox: path.join(OUT, "outbox"), ...seeded };
    fs.writeFileSync(path.join(OUT, "village.json"), JSON.stringify(village, null, 1));
    log(`people and tokens in ${path.join(OUT, "village.json")}; ${seeded.problems.length} seeding problems listed there`);
    if (flag("letters")) {
      const { writeLetters } = await import("./letters.mjs");
      await writeLetters({ base: BASE, village, outbox, out: path.join(OUT, "letters") });
      return 0;
    }
    if (flag("no-keep")) return 0;
    log(`the village is up at ${BASE}. Ctrl-C to stop.`);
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
      console.error("[roles-village] could not run:", e?.stack ?? e);
      process.exit(2);
    },
  );
}
