/**
 * Share cards and crew access, proven over HTTP against the BUILT server.
 *
 * A typecheck proves nothing here. The whole point of a share card is the
 * bytes a crawler receives, and a crawler runs no JavaScript: whatever the
 * React app would have painted in later is invisible to it. So these cases
 * fetch like a scraper does and read the response.
 *
 * The failure this guards against is specific and quiet. client/index.html is
 * neutral by construction and carries `og:title` of "Village" for every page
 * of every deployment. If the per-request injection stops running, or appends
 * instead of replacing, every shared quest link silently goes back to
 * unfurling as a generic card, and nothing else in the suite notices.
 *
 * Skips loudly without TEST_DATABASE_URL, like every DB-backed suite here.
 */
import fs from "fs";
import os from "os";
import path from "path";
import mysql from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";
import { mayFetch } from "./testkit/robotsRules";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) {
  // eslint-disable-next-line no-console
  console.warn("[quest-share] TEST_DATABASE_URL not set — DB-backed tests SKIPPED.");
}

const DIST = path.resolve(process.cwd(), "dist/index.js");
// Its window is checked by scripts/check-e2e-ports.mjs, not claimed here: the
// hand-written claims this replaces had gone stale and were describing a tree
// that had moved on.
const PORT = 24302 + (process.pid % 900);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "quest-share-admin";
// A starter on every fresh village: the quests section of
// server/seeds/examples-seed.json (A8 / 19g). A starter is shared like any
// quest, labelled on its page, while a founder decides whether to keep it.
const QUEST_ID = "ex-quest-welcome";

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";

const countOf = (html: string, re: RegExp) => (html.match(re) ?? []).length;

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) {
    throw new Error(`${DIST} is missing. Run \`pnpm build\` before the quest share test.`);
  }
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-share-"));
  testDb = await provisionTestDb();

  // Refuse a port a stranger is already holding, and wait out the previous
  // suite's server if it has not let go yet. The boot poll below breaks on ANY
  // 200 on this port, so without this an orphan answers it and the whole
  // scenario runs against the wrong server. See waitForPortFree in ./db/testDb.
  await waitForPortFree(PORT);
  child = spawn(process.execPath, [DIST], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      // No background scheduler. It arms `setTimeout(tick, 15s)` at boot, and on
      // that first tick every job with no scheduled_jobs row is due, so 28 jobs run
      // in series against the scratch schema this suite is asserting on. Every e2e
      // file in the suite outlives 15 seconds of server uptime under load and none
      // under it alone, which is an unrecorded wall-clock deadline on 40 suites.
      // server/synthesisBatch.routes.e2e.test.ts leaves it armed, because the tick
      // is its subject.
      SCHEDULER_ENABLED: "0",
      DATA_DIR: dataDir,
      DATABASE_URL: testDb.url,
      ADMIN_PASSWORD: ADMIN,
      AUTH_TOKEN_SECRET: "quest-share-token-secret",
      RESEND_API_KEY: "",
      ANTHROPIC_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const logs: string[] = [];
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));

  // Reports the last /health answer and when the server logged that it was
  // listening, and stops at once if the child died. See ./db/e2eBoot.ts.
  await waitForHealth({ base: BASE, logs, child });
}, 300_000);

afterAll(async () => {
  child?.kill();
  await testDb?.drop();
  if (dataDir) fs.rmSync(dataDir, { recursive: true, force: true });
});

describe.skipIf(!DB_CONFIGURED)("a shared quest link", () => {
  it("carries the quest's own title, not the neutral shell's", async () => {
    const html = await (await fetch(`${BASE}/quests/${QUEST_ID}`)).text();
    expect(html).toContain('property="og:title"');
    expect(html).toMatch(/og:title" content="Welcome someone new at /);
    // The neutral value must be GONE, not merely outnumbered.
    expect(html).not.toMatch(/og:title" content="Village"/);
  });

  it("carries exactly one of each tag a crawler reads", async () => {
    const html = await (await fetch(`${BASE}/quests/${QUEST_ID}`)).text();
    expect(countOf(html, /property="og:title"/g)).toBe(1);
    expect(countOf(html, /property="og:description"/g)).toBe(1);
    expect(countOf(html, /<title>/g)).toBe(1);
    expect(countOf(html, /name="description"/g)).toBe(1);
  });

  it("points at its own share image, and at itself", async () => {
    const html = await (await fetch(`${BASE}/quests/${QUEST_ID}`)).text();
    expect(html).toMatch(new RegExp(`og:image" content="[^"]*/api/og/quest/${QUEST_ID}"`));
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toMatch(new RegExp(`rel="canonical" href="[^"]*/quests/${QUEST_ID}"`));
  });

  it("still serves the app, so the page works for a person too", async () => {
    const res = await fetch(`${BASE}/quests/${QUEST_ID}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/html/);
    const html = await res.text();
    expect(html).toContain('<div id="root">');
    // A stale shell is a white screen, so this one is never cached hard.
    expect(res.headers.get("cache-control")).toContain("no-cache");
  });

  it("describes the board itself at /quests", async () => {
    const html = await (await fetch(`${BASE}/quests`)).text();
    expect(html).toMatch(/og:title" content="Quests at /);
  });

  it("falls through to the app for a quest that is not there", async () => {
    const res = await fetch(`${BASE}/quests/q-was-retired-long-ago`);
    expect(res.status).toBe(200);
    const html = await res.text();
    // No invented card for a quest that does not exist: the app says it.
    expect(html).not.toMatch(/og:title" content="q-was-retired/);
  });
});

describe.skipIf(!DB_CONFIGURED)("the share image", () => {
  it("is a real JPEG at the size unfurlers crop to", async () => {
    const res = await fetch(`${BASE}/api/og/quest/${QUEST_ID}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/jpeg");
    const bytes = Buffer.from(await res.arrayBuffer());
    // JPEG SOI marker, then the real dimensions read back out of the bytes.
    expect(bytes.subarray(0, 3).toString("hex")).toBe("ffd8ff");
    const meta = await sharp(bytes).metadata();
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);
  });

  it("stays under the per-image budget the rest of the platform keeps", async () => {
    // The same card is 1278 KB as a PNG. CI caps any single shipped image at
    // 400 KB, and a generated one has no excuse to be the exception.
    const res = await fetch(`${BASE}/api/og/quest/${QUEST_ID}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.length).toBeLessThan(400 * 1024);
  });

  it("serves a cached card with the right type on the second ask", async () => {
    // The cache branch returns early, so it sets its own content type and can
    // drift from the one the renderer sets.
    await fetch(`${BASE}/api/og/quest/${QUEST_ID}`);
    const res = await fetch(`${BASE}/api/og/quest/${QUEST_ID}`);
    expect(res.headers.get("content-type")).toContain("image/jpeg");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 3).toString("hex")).toBe("ffd8ff");
  });

  it("renders for a quest with no poster of its own", async () => {
    // No starter carries a poster, so this is the paint-a-scene path.
    const res = await fetch(`${BASE}/api/og/quest/ex-quest-meeting-notes`); // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    expect(res.status).toBe(200);
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 3).toString("hex")).toBe("ffd8ff");
    expect(bytes.length).toBeGreaterThan(1000);
  });

  it("refuses a quest that does not exist", async () => {
    const res = await fetch(`${BASE}/api/og/quest/q-nope`);
    expect(res.status).toBe(404);
  });
});

describe.skipIf(!DB_CONFIGURED)("crew privacy", () => {
  it("never tells a signed-out reader who is walking with whom", async () => {
    const res = await fetch(`${BASE}/api/quests/${QUEST_ID}/crews`);
    expect(res.status).toBe(401);
  });

  it("refuses to open a crew without a member behind it", async () => {
    const res = await fetch(`${BASE}/api/quests/${QUEST_ID}/crews`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Uninvited" }),
    });
    expect(res.status).toBe(401);
  });

  it("refuses an invite nobody minted", async () => {
    const res = await fetch(`${BASE}/api/crews/join/not-a-real-code`, { method: "POST" });
    expect(res.status).toBe(401);
  });
});

describe.skipIf(!DB_CONFIGURED)("a crew gets its room when the village has rooms", () => {
  // The repo layer proves attachConversation stores a conversation id. What it
  // cannot prove is that the ROUTE calls it, that it uses the agreed contract,
  // or that joining and leaving reach the thread. Those are three separate
  // wires and all three are best-effort, which is exactly the shape of thing
  // that silently stops working.
  let pool: mysql.Pool;
  let founder = "";
  let mate = "";
  let questId = QUEST_ID;

  const call = async (method: string, route: string, body?: unknown, token = founder) => {
    const res = await fetch(BASE + route, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: await res.json().catch(() => null) };
  };

  beforeAll(async () => {
    pool = testPool(testDb!, { connectionLimit: 4 });
    const boot = await call("POST", "/api/admin/bootstrap", {
      password: ADMIN,
      email: `crew-founder-${PORT}@example.test`,
      name: "Crew Founder",
    }, "");
    const claim = decodeURIComponent(
      String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "",
    );
    const pw = await call("POST", "/api/auth/set-password",
      { token: claim, password: "CrewTest123!" }, "");
    founder = String(pw.json?.token ?? "");
    expect(founder, "the founder must hold a session").toBeTruthy();
    // A starter is inert until a founder keeps it (A8 / 19g), so a crew forms
    // on one only once it is a real quest, which is what a village would do.
    const kept = await call("POST", `/api/admin/quests/${QUEST_ID}/keep`, { valueMinor: 1000000 });
    expect(kept.status, `the starter must be kept: ${JSON.stringify(kept.json)}`).toBe(200);
    // Messaging ships OFF. A crew only gains a room once a village turns it on.
    const on = await call("PUT", "/api/admin/modules/messaging/lifecycle", { lifecycle: "members" });
    expect(on.status, "messaging must switch on").toBe(200);
    const reg = await call("POST", "/api/auth/register",
      { email: `crew-mate-${PORT}@example.test`, password: "CrewTest123!", name: "Crew Mate", paths: ["resident"] }, "");
    mate = String(reg.json?.token ?? "");
    expect(mate, "the second member must hold a session").toBeTruthy();
  }, 120_000);

  afterAll(async () => { await pool?.end(); });

  it("opens a conversation on the agreed contract when a crew forms", async () => {
    const made = await call("POST", `/api/quests/${questId}/crews`, { name: "The Thursday Crew" });
    expect(made.status).toBe(200);
    const crewId = String(made.json?.id ?? "");
    expect(crewId).toBeTruthy();
    const [rows] = await pool.query<any[]>(
      "SELECT c.id, c.kind, c.context_type, c.context_id, c.name FROM conversations c " +
        "JOIN quest_crews q ON q.conversation_id = c.id WHERE q.id = ?",
      [crewId],
    );
    expect(rows, "the crew must carry a conversation").toHaveLength(1);
    expect(rows[0].kind).toBe("crew");
    expect(rows[0].context_type).toBe("quest");
    expect(rows[0].context_id).toBe(questId);
    expect(rows[0].name).toBe("The Thursday Crew");
  });

  it("takes a joiner into the room, and takes them back out when they leave", async () => {
    const made = await call("POST", `/api/quests/${questId}/crews`, { name: "The Second Crew" });
    const crewId = String(made.json?.id ?? "");
    const invite = String(made.json?.inviteCode ?? "");
    expect(invite).toBeTruthy();

    const joined = await call("POST", `/api/crews/join/${encodeURIComponent(invite)}`, undefined, mate);
    expect(joined.status).toBe(200);

    const membersIn = async () => {
      const [r] = await pool.query<any[]>(
        "SELECT COUNT(*) AS n FROM conversation_members m " +
          "JOIN quest_crews q ON q.conversation_id = m.conversation_id " +
          "WHERE q.id = ? AND m.left_at IS NULL",
        [crewId],
      );
      return Number(r[0]?.n ?? 0);
    };
    expect(await membersIn(), "founder and joiner are both in the room").toBe(2);

    const left = await call("POST", `/api/crews/${crewId}/leave`, undefined, mate);
    expect(left.status).toBe(200);
    // A room somebody can still read after walking out is a privacy bug.
    expect(await membersIn(), "the leaver is out of the room too").toBe(1);
  });

  it("gives a page its own share card from Admin, Pages, and every other page the Whole site card", async () => {
    // Two uploads on the volume, the way the upload door leaves them: red for the whole site, blue for /roles.
    const uploads = path.join(dataDir, "uploads");
    fs.mkdirSync(uploads, { recursive: true });
    const paint = (name: string, background: { r: number; g: number; b: number }) =>
      sharp({ create: { width: 1200, height: 800, channels: 3, background } }).webp().toFile(path.join(uploads, name));
    await paint("site-card-e2e.webp", { r: 200, g: 30, b: 30 });
    await paint("roles-card-e2e.webp", { r: 20, g: 30, b: 220 });

    // The save route takes uploaded pictures for both (until 1 Dec 2026 it refused any upload as "the investor vault").
    const saved = await call("PUT", "/api/admin/content/page-site", {
      share: {
        description: "A valley that remembers.",
        image: "/api/uploads/site-card-e2e.webp",
        pages: [{ path: "/roles", title: "Find your role in the village", image: "/api/uploads/roles-card-e2e.webp", description: "Real work on the land. Make a proposal." }],
      },
    });
    expect(saved.status, JSON.stringify(saved.json)).toBe(200);

    const card = async (page: string) => {
      const html = await (await fetch(`${BASE}${page}`)).text(); // module-review-ok: the test's own server on localhost, no outbound call
      const image = (html.match(/property="og:image" content="([^"]+)"/)?.[1] ?? "").replace(/&amp;/g, "&");
      const description = html.match(/property="og:description" content="([^"]+)"/)?.[1] ?? "";
      const title = html.match(/property="og:title" content="([^"]+)"/)?.[1] ?? "";
      const res = await fetch(new URL(new URL(image).pathname + new URL(image).search, BASE)); // module-review-ok: the card from the test's own server, no outbound call
      expect(res.status, image).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/jpeg");
      const { data, info } = await sharp(Buffer.from(await res.arrayBuffer())).raw().toBuffer({ resolveWithObject: true });
      const at = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels;
      return { image, title, description, size: [info.width, info.height], red: data[at], blue: data[at + 2] };
    };

    const roles = await card("/roles");
    expect(roles.title).toBe("Find your role in the village");
    expect(roles.description).toBe("Real work on the land. Make a proposal.");
    expect(roles.image).toMatch(/\/api\/share-card\.jpg\?v=[0-9a-f]{12}&page=%2Froles$/);
    expect(roles.size).toEqual([1200, 630]);
    expect(roles.blue, "the /roles card is made from the /roles picture").toBeGreaterThan(150);
    expect(roles.red).toBeLessThan(80);

    const home = await card("/");
    expect(home.title).not.toBe("Find your role in the village");
    expect(home.description).toBe("A valley that remembers.");
    expect(home.image).not.toContain("page=");
    expect(home.red, "every other page keeps the Whole site picture").toBeGreaterThan(150);
    expect(home.blue).toBeLessThan(80);
  });

  it("names pictures a crawler may fetch under the village's own robots.txt, which opens nothing else under /api/", async () => {
    // A village with a name of its own, so the file read below is the one it gives every crawler.
    const named = await call("PUT", "/api/admin/brand", { project: { name: "Larksfield" } });
    expect(named.status, JSON.stringify(named.json)).toBe(200);
    const robots = await (await fetch(`${BASE}/robots.txt`)).text(); // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    // The three pictures a page's head names from under /api/: the Whole site card, a page's own card (both set
    // in the case above) and a quest's poster. Each address is read off the page the built server sends.
    for (const page of ["/", "/roles", `/quests/${QUEST_ID}`]) {
      const html = await (await fetch(`${BASE}${page}`)).text(); // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
      const image = (html.match(/property="og:image" content="([^"]+)"/)?.[1] ?? "").replace(/&amp;/g, "&");
      expect(image, `${page} names a picture under /api/`).toMatch(/^http:\/\/localhost:\d+\/api\//);
      const address = new URL(image).pathname + new URL(image).search;
      expect(mayFetch(robots, address, "*", "longest"), `${address}, by the longest rule`).toBe(true);
      expect(mayFetch(robots, address, "*", "first"), `${address}, by the first rule`).toBe(true);
      // The touch icon the shell names on every page is read off the same page.
      const icon = html.match(/rel="apple-touch-icon" href="([^"]+)"/)?.[1] ?? "";
      expect(icon, `${page} names a touch icon under /api/`).toMatch(/^\/api\//);
      expect(mayFetch(robots, icon, "*", "longest"), `${icon}, by the longest rule`).toBe(true);
      expect(mayFetch(robots, icon, "*", "first"), `${icon}, by the first rule`).toBe(true);
    }
    for (const address of ["/api/made-up/thing", `/api/quests/${QUEST_ID}/crews`, "/api/uploads/site-card-e2e.webp"]) {
      expect(mayFetch(robots, address, "*", "longest"), `${address}, by the longest rule`).toBe(false);
      expect(mayFetch(robots, address, "*", "first"), `${address}, by the first rule`).toBe(false);
    }
  });
});
