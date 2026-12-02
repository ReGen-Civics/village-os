#!/usr/bin/env node
/**
 * THE BROWSER SMOKE AGAINST THIS TREE'S OWN BUILD (CI's `browser-smoke` job,
 * and the same command on a laptop).
 *
 *   pnpm build
 *   npx tsx scripts/browser-smoke-local.mjs [browser-smoke options]
 *
 * It does what the e2e suites do: provisions a scratch schema from
 * TEST_DATABASE_URL (server/db/testDb.ts), points mail at a fake provider
 * (server/testkit/fakeResend.ts), and boots the BUILT dist/index.js with
 * SMOKE_TEST_TOKEN set. It then sets the village up the way the pilot runs,
 * just enough for the apply flow (a founder, a season, this moon's proposals,
 * one circle and one role with a card as full as a founding role's) and switches the garden's dial on
 * (`platform.admin_garden`, which ships off), runs scripts/browser-smoke.mjs against it with --require-apply and
 * --require-garden (the founder's sign-in is handed over, so the smoke can press every painting in the garden), and finally fails if the fake provider received a single
 * email while the smoke ran: a TEST application must never be mailed.
 *
 * Exit codes are browser-smoke.mjs's, plus 1 when mail went out and 2 when
 * the server could not be started.
 */
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { provisionTestDb, testDbConfigured, waitForPortFree, E2E_BOOT_DEADLINE_MS } from "../server/db/testDb.ts";
import { startFakeResend } from "../server/testkit/fakeResend.ts";
import { VOICE_SMOKE_SEAL_ENV, voiceSmokeSeal } from "../server/lib/voiceSmokeStub.ts";
import { main as smoke } from "./browser-smoke.mjs";
import { healthFailure } from "./lib/healthFailure.mjs";
import { createRequire } from "node:module";
import { applicantJourney } from "./applicant-journey.mjs";
import { beyondJourney } from "./beyond-journey.mjs";

const DIST = path.resolve("dist/index.js");
/*
 * 7400-7799, because no port in it is one fetch() refuses. The old 6500-6899 held eight
 * (6566, 6665-6669, 6679, 6697: the Fetch standard's blocked list, which undici enforces with
 * "fetch failed", cause "bad port", before opening a socket). A pid landing on one booted a
 * healthy server the /health poll could never reach: run 45580310597 drew 6667 and logged
 * "Server listening on 0.0.0.0:6667" beside "did not start within 120s". The run that #1627
 * below blames on ::1 drew 6566, which is on the same list.
 *
 * Every port from 1024 to 32767 already belongs to an e2e suite's window
 * (scripts/check-e2e-ports.mjs), so no window here can be disjoint from all of them. This one
 * shares ports only with server/agent.routes.e2e.test.ts's STUB_PORT, which matters for a
 * local run beside that suite and never in CI, where this job has its runner to itself.
 */
const PORT = 7400 + (process.pid % 400);
/*
 * 127.0.0.1, never "localhost" (#1627, 25 Nov 2026). The server binds IPv4 0.0.0.0 and waitForPortFree checks
 * 127.0.0.1, but "localhost" may resolve to ::1 first on a runner. Asked by name, the boot poll could reach whatever
 * holds the port on the IPv6 side, which the free-port check never looked at, while the server it started answered
 * nobody: run 45557117427 logged "listening on 0.0.0.0:6566" at +1.0s and then two minutes of "fetch failed". The
 * address the poll asks is now the one checked and the one bound.
 */
const SMOKE_HOST = "127.0.0.1";
const BASE = `http://${SMOKE_HOST}:${PORT}`;
const ADMIN = `browser-smoke-admin-${crypto.randomBytes(12).toString("hex")}`;
const PROVIDER_KEY = "re_test_browser_smoke";
const FOUNDER = { email: `smoke-founder-${PORT}@example.test`, name: "Smoke Founder", password: "SmokeFounder123!" };
const TOKEN = process.env.SMOKE_TEST_TOKEN || crypto.randomBytes(24).toString("hex");

function civil(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

async function call(method, route, body, token) {
  const res = await fetch(BASE + route, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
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
}

function must(r, what) {
  if (r.status >= 300) throw new Error(`${what}: HTTP ${r.status} ${r.text.slice(0, 300)}`);
  return r;
}

/** Just enough village for the apply flow, the same steps server/roleJourney.e2e.test.ts takes. */
async function seed() {
  const boot = must(await call("POST", "/api/admin/bootstrap", { password: ADMIN, email: FOUNDER.email, name: FOUNDER.name }), "bootstrap");
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  const claimed = must(await call("POST", "/api/auth/set-password", { token: claim, password: FOUNDER.password }), "claim");
  const F = String(claimed.json?.token ?? "");
  must(await call("PUT", "/api/admin/modules/governance/lifecycle", { lifecycle: "public" }, F), "governance on");
  const cfg = must(await call("GET", "/api/admin/seasons", undefined, F), "seasons").json;
  const now = Date.now();
  const DAY = 86_400_000;
  const seasons = [
    { id: "s-now", name: "Season of Seeds", startsOn: civil(now - 30 * DAY), endsOn: civil(now + 150 * DAY), goals: [{ id: "g-pages", text: "Every page loads for every visitor", done: false }] },
    { id: "s-next", name: "", startsOn: civil(now + 151 * DAY), endsOn: civil(now + 240 * DAY), goals: [] },
  ];
  must(await call("PUT", "/api/admin/seasons", { ...cfg, seasons }, F), "season");
  must(await call("PUT", "/api/admin/open-proposals/settings", { term: "moon", publicLink: true }, F), "open proposals");
  must(await call("POST", "/api/admin/circles", { id: "anchor", name: "Anchor Circle" }, F), "circle");
  const role = must(await call("POST", "/api/admin/org/roles", { name: "Gate Keeper", circleId: "anchor", seats: 1 }, F), "role");
  must(
    await call("PUT", `/api/admin/org/roles/${role.json.id}`, { name: "Gate Keeper", circleId: "anchor", seats: 1, aim: "The gate opens at dawn.", accountabilities: ["Open the gate", "Close it at dusk"] }, F),
    "role words",
  );
  // A card as full as a real founding role's (the lead, after 1.3.42): a goal line, three dated deliverables, the
  // commitment, where and a paid line, featured on the founding team. On the thin card above the phone's Apply sat
  // well clear of the tab bar whatever the layout, so the role page check could not tell 1.3.42's hidden Apply apart.
  const day = (n) => civil(now + n * DAY);
  must(
    await call(
      "POST",
      `/api/org/role-edit/${role.json.id}`,
      {
        words: { aim: "The gate opens at dawn.", whyItMatters: "Goal: every neighbour finds the gate open at dawn and closed at dusk, every day of the season", accountabilities: ["Open the gate", "Close it at dusk"] },
        parameters: { commitmentPct: 60 },
        sections: {
          paid: true,
          where: "On the land, with some work from home",
          deliverables: [
            { title: "The gate's hours agreed with the circle", start: day(5), end: day(30) },
            { title: "A new latch fitted and tested", start: day(31), end: day(31), milestone: true },
            { title: "A season of gate logs shared", start: day(32), end: day(90) },
          ],
        },
      },
      F,
    ),
    "role card",
  );
  must(await call("PUT", "/api/admin/variables/org.founding_team", { value: true }, F), "founding team on");
  must(await call("PUT", "/api/admin/variables/org.founding_team_roles", { value: role.json.id }, F), "founding team role");
  // The portal entrance on, as the pilot runs it: every page check draws it in front of /roles and
  // /propose-a-role, and every apply check passes it the way a visitor does (enterPortal).
  must(await call("PUT", "/api/admin/variables/entrance.required", { value: true }, F), "portal entrance on");
  // A video behind the entrance, so the first screen of video and its Come in are drawn and measured on the phone.
  // The file need not exist: the first screen is laid out from the setting, and a missing video only leaves it dark.
  must(await call("PUT", "/api/admin/variables/entrance.background_video", { value: "/smoke-entrance-video.mp4" }, F), "entrance video");
  // The garden's dial ON, so /admin draws the grounds for the founder and the smoke can press every painting
  // ("every painting opens its place"). The variable ships off (ADMIN_GARDEN_DEFAULT in shared/gameVariables.ts).
  must(await call("PUT", "/api/admin/variables/platform.admin_garden", { value: true }, F), "garden dial on");
  return { roleId: String(role.json.id), founderToken: F };
}

async function run() {
  if (!testDbConfigured()) {
    console.error("browser-smoke-local: TEST_DATABASE_URL is not set, so there is no database to boot the server on.");
    return 2;
  }
  if (!fs.existsSync(DIST)) {
    console.error(`browser-smoke-local: ${DIST} is missing. Run pnpm build first.`);
    return 2;
  }
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-browser-smoke-"));
  const db = await provisionTestDb();
  const fake = await startFakeResend({ apiKey: PROVIDER_KEY });
  await waitForPortFree(PORT);
  const logs = [];
  const child = spawn(process.execPath, [DIST], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      SCHEDULER_ENABLED: "0",
      DATA_DIR: dataDir,
      DATABASE_URL: db.url,
      ADMIN_PASSWORD: ADMIN,
      AUTH_TOKEN_SECRET: crypto.randomBytes(24).toString("hex"),
      FRONTEND_URL: BASE,
      RESEND_API_BASE: fake.url,
      RESEND_API_KEY: PROVIDER_KEY,
      EMAIL_FROM: "Test Village <hello@village.example.test>",
      ANTHROPIC_API_KEY: "",
      SMOKE_TEST_TOKEN: TOKEN,
      // The smoke's own boot (server/lib/voiceSmokeStub.ts): with the token, the seal arms the stand-in transcription
      // the dictation check reads, for the smoke's own requests only. No village's server is started with it.
      [VOICE_SMOKE_SEAL_ENV]: voiceSmokeSeal(TOKEN),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  // Each line stamped with the time since spawn: the boot that gave up on #1592 (run 45489920721) printed every line
  // at the same instant, so nobody could tell a two-minute boot from a server that was up and answering 503.
  const spawned = Date.now();
  const stamp = (d) => String(d).split("\n").filter((l) => l.length).map((l) => `[+${((Date.now() - spawned) / 1000).toFixed(1)}s] ${l}\n`).join("");
  child.stdout.on("data", (d) => logs.push(stamp(d)));
  child.stderr.on("data", (d) => logs.push(stamp(d)));
  try {
    const deadline = Date.now() + E2E_BOOT_DEADLINE_MS;
    let lastHealth = "no answer yet";
    for (;;) {
      if (Date.now() > deadline || child.exitCode !== null) {
        console.error(`browser-smoke-local: the server did not start within ${E2E_BOOT_DEADLINE_MS / 1000}s${child.exitCode !== null ? ` (it exited with ${child.exitCode})` : ""}.`);
        console.error(`browser-smoke-local: the last /health answer, at +${((Date.now() - spawned) / 1000).toFixed(1)}s: ${lastHealth}`);
        console.error(`browser-smoke-local: what the database was doing:\n${await databaseNow(db.url)}`);
        console.error(`browser-smoke-local: the server's last lines:\n${logs.join("").slice(-4000)}`);
        return 2;
      }
      try {
        // A bounded ask: a request the server accepts and never answers would otherwise hold the loop past its deadline.
        const res = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(5000) });
        if (res.ok) break;
        lastHealth = `HTTP ${res.status} ${(await res.text().catch(() => "")).slice(0, 400)}`;
      } catch (e) {
        lastHealth = `no answer (${healthFailure(e)})`;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    const seeded = await seed();
    const mailBefore = fake.emails().length;
    // APPLICANT_JOURNEY_ONLY=firefox (engines, comma-separated) runs the applicant's journey alone in those engines and
    // skips the page smoke: the way to chase one engine's journey failure on a laptop. CI never sets it.
    const only = process.env.APPLICANT_JOURNEY_ONLY ? process.env.APPLICANT_JOURNEY_ONLY.split(",").map((e) => e.trim()).filter(Boolean) : null;
    const code = only ? 0 : await smoke([...process.argv.slice(2), "--base-url", BASE, "--require-apply", "--require-garden", "--require-dictation"], {
      ...process.env,
      SMOKE_TEST_TOKEN: TOKEN,
      SMOKE_GARDEN_EMAIL: FOUNDER.email,
      SMOKE_GARDEN_PASSWORD: FOUNDER.password,
    });
    const mailed = fake.emails().slice(mailBefore);
    if (mailed.length) {
      console.error(`browser-smoke-local: FAIL, ${mailed.length} email(s) went out during the smoke, and a TEST application must never be mailed: ${mailed.map((m) => JSON.stringify(m.body.to)).join(", ")}`);
      return 1;
    }
    console.log("browser-smoke-local: no email went out during the smoke.");
    // The applicant's whole side after the smoke (scripts/applicant-journey.mjs): real TEST applications, so their
    // letters go to the fake provider, which is why it runs only once the smoke's no-mail window above has closed.
    // APPLICANT_JOURNEY=0 skips it.
    if (process.env.APPLICANT_JOURNEY === "0") return code;
    const req = createRequire(process.env.PLAYWRIGHT_MODULE ? path.join(process.env.PLAYWRIGHT_MODULE, "package.json") : import.meta.url);
    const pw = req(process.env.PLAYWRIGHT_MODULE ?? "playwright");
    // The story pages (/work-with-us, /resident, /investor) ship off; the journey's doors need them on. After the
    // smoke, so the smoke's village is unchanged.
    must(await call("PUT", "/api/admin/brochure-pages", { enabled: true }, seeded.founderToken), "story pages on");
    const started = Date.now();
    const results = await applicantJourney({ pw, baseUrl: BASE, mail: () => fake.emails(), token: TOKEN, roleId: seeded.roleId, adminToken: seeded.founderToken, only });
    // Beyond the role, end to end (the lead, 1 Dec 2026): both member forms, filled and empty, to the reviewers' read.
    const beyondStarted = Date.now();
    const beyond = only ? [] : await beyondJourney({ pw, baseUrl: BASE, adminToken: seeded.founderToken });
    console.log(`browser-smoke-local: Beyond the role's walk took ${((Date.now() - beyondStarted) / 1000).toFixed(0)}s: ${beyond.filter((r) => r.status === "passed").length} passed, ${beyond.filter((r) => r.status === "failed").length} failed.`);
    results.push(...beyond);
    const failed = results.filter((r) => r.status === "failed");
    console.log(`browser-smoke-local: the applicant's journey took ${((Date.now() - started) / 1000).toFixed(0)}s: ${results.filter((r) => r.status === "passed").length} passed, ${failed.length} failed, ${results.filter((r) => r.status === "known").length} known.`);
    return failed.length ? 1 : code;
  } finally {
    child.kill();
    await fake.close();
    await db.drop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

run().then(
  (code) => process.exit(code),
  (e) => {
    console.error("browser-smoke-local: crashed", e);
    process.exit(2);
  },
);

/**
 * What the database is busy with when a boot gives up: every connection that is not idle, how long it has been
 * on its statement, and what it waits for, so a boot stuck behind a lock names the lock. Best effort: a database
 * that cannot be asked says so in one line and never hides the rest of the report.
 */
async function databaseNow(url) {
  try {
    const mysql = (await import("mysql2/promise")).default;
    const conn = await mysql.createConnection({ uri: url, connectTimeout: 5000 });
    try {
      const [rows] = await conn.query("SELECT ID, USER, DB, COMMAND, TIME, STATE, LEFT(INFO, 200) AS INFO FROM information_schema.PROCESSLIST WHERE COMMAND NOT IN ('Sleep', 'Daemon') AND ID <> CONNECTION_ID() ORDER BY TIME DESC LIMIT 20");
      if (!rows.length) return "  (no connection is busy)";
      return rows.map((r) => `  #${r.ID} ${r.USER}@${r.DB ?? "-"} ${r.COMMAND} ${r.TIME}s ${r.STATE ?? ""} ${r.INFO ?? ""}`.trimEnd()).join("\n");
    } finally {
      await conn.end().catch(() => {});
    }
  } catch (e) {
    return `  (could not ask the database: ${String(e?.message ?? e).slice(0, 200)})`;
  }
}
