/**
 * PROPOSED CHANGES, end to end, against the BUILT server (dist/index.js) and a scratch schema.
 *
 * The one thing the route suite's stand-in target cannot prove is that an accepted change runs through the
 * village's REAL routes (the role editor, Pages, the variables) as the person accepting, with every gate between.
 *
 *   1. An agent token proposes a batch of three through the connector: a page, a role card and a variable.
 *      Nothing live moves. The connector cannot accept.
 *   2. The person reads the page: each change beside what is live.
 *   3. The person edits one field (the role's aim), saves it as a draft, and makes the page's headline too long for its layout.
 *   4. Bulk accept: the role card and the variable land through their own routes; the page fails on its field
 *      and the other two stay landed.
 *   5. The person fixes the headline and accepts it again: it lands.
 *   6. The lessons read shows the edit, by kind and field.
 *   7. "Get to know us" (15 Nov 2026): a gathering proposed with no status is on the PUBLIC calendar once accepted,
 *      and a link dial saved by another process on the same database (the previous release, mid-deploy) shows
 *      here without a restart.
 *
 * Order-dependent: run the whole file, never a -t slice.
 */
import fs from "fs";
import os from "os";
import path from "path";
import mysql from "mysql2/promise";
import { spawn, type ChildProcess } from "child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPool, provisionTestDb, testDbConfigured, type TestDb, waitForPortFree } from "./db/testDb";
import { waitForHealth } from "./db/e2eBoot";

const DB_CONFIGURED = testDbConfigured();
if (!DB_CONFIGURED) {
  // eslint-disable-next-line no-console
  console.warn("[proposedChanges.routes] TEST_DATABASE_URL not set: DB-backed tests SKIPPED.");
}

const DIST = path.resolve(process.cwd(), "dist/index.js");
/** A window no other suite takes (32752-32767, the last below the ephemeral range; checked by scripts/check-e2e-ports.mjs). */
const PORT = 32752 + (process.pid % 16);
const BASE = `http://localhost:${PORT}`;
const ADMIN = "proposed-changes-admin";

let child: ChildProcess | undefined;
let testDb: TestDb | undefined;
let dataDir = "";
let pool: mysql.Pool;
const logs: string[] = [];

let founderToken = "";
let adminVat = "";
let roleId = "";
let ids: string[] = [];

async function call(method: string, route: string, body?: unknown, token = founderToken): Promise<{ status: number; json: any; text: string }> {
  const res = await fetch(BASE + route, { // module-review-ok: the test client dialling the built server on localhost, as every e2e suite does
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text };
}

let rpcId = 0;
const tool = (token: string, name: string, args: Record<string, unknown> = {}) =>
  call("POST", "/api/agent/v1/mcp", { jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name, arguments: args } }, token);

beforeAll(async () => {
  if (!DB_CONFIGURED) return;
  if (!fs.existsSync(DIST)) throw new Error(`${DIST} is missing. Run \`pnpm build\` before this test.`);
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "village-proposals-"));
  testDb = await provisionTestDb();
  pool = testPool(testDb, { connectionLimit: 4 }); // module-review-ok: the e2e harness against the scratch schema, as every e2e suite holds
  await waitForPortFree(PORT);
  child = spawn(process.execPath, [DIST], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      PORT: String(PORT),
      SCHEDULER_ENABLED: "0",
      VARIABLES_REFRESH_SECONDS: "1",
      DATA_DIR: dataDir,
      DATABASE_URL: testDb.url,
      ADMIN_PASSWORD: ADMIN,
      AUTH_TOKEN_SECRET: "proposed-changes-token-secret", // module-review-ok: a fixture signing secret for a throwaway server on a scratch schema, same as every e2e suite
      RESEND_API_KEY: "",
      ANTHROPIC_API_KEY: "",
      PLATFORM_ASSISTANT_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout?.on("data", (d) => logs.push(String(d)));
  child.stderr?.on("data", (d) => logs.push(String(d)));
  await waitForHealth({ base: BASE, logs, child });

  const boot = await call("POST", "/api/admin/bootstrap", { password: ADMIN, email: `founder-${PORT}@example.test`, name: "Rosa Founder" }, "");
  const claim = decodeURIComponent(String(boot.json?.claimUrl ?? "").match(/token=([^&]+)/)?.[1] ?? "");
  expect(claim, "bootstrap must return a claim link").toBeTruthy();
  const setPw = await call("POST", "/api/auth/set-password", { token: claim, password: "ProposalTest123!" }, "");
  founderToken = String(setPw.json?.token ?? "");
  expect(founderToken).toBeTruthy();

  const role = await call("POST", "/api/admin/org/roles", { id: "pc-finance-steward", name: "Lead Finance Steward", aim: "Keep the books." });
  expect(role.status, role.text).toBe(200);
  roleId = String(role.json.id);

  const minted = await call("POST", "/api/agent/tokens", { name: "proposals", scopes: ["admin"] });
  expect(minted.status, minted.text).toBe(200);
  adminVat = String(minted.json.token);
}, 180_000);

afterAll(async () => {
  child?.kill();
  await pool?.end();
  if (dataDir && fs.existsSync(dataDir)) fs.rmSync(dataDir, { recursive: true, force: true });
  await testDb?.drop();
});

describe.skipIf(!DB_CONFIGURED)("proposed changes, end to end", () => {
  it("the connector refuses a never-proposable item and files nothing", async () => {
    const r = await tool(adminVat, "propose_changes", {
      batch: "Keys",
      items: [{ kind: "setting", target: { method: "PUT", path: "/api/admin/integrations/resend" }, body: { key: "x" }, summary: "Set the mail key." }],
    });
    expect(r.json.result.isError).toBe(true);
    expect(JSON.stringify(r.json.result.structuredContent)).toContain("never");
  });

  it("an agent token proposes a batch of three through the connector, and nothing live moves", async () => {
    const r = await tool(adminVat, "propose_changes", {
      batch: "Phase A content",
      items: [
        { kind: "page_content", target: { section: "page-home" }, body: { hero: { headline: "A home on the land" } }, summary: "Reword the homepage headline." },
        { kind: "role_card", target: { roleId }, body: { words: { aim: "Hold the village's money." } }, summary: "Give the Lead Finance Steward card a clearer aim." },
        { kind: "variable", target: { key: "org.applicant_reply_days" }, body: { value: "10" }, summary: "Promise a reply to applicants within ten days." },
      ],
    });
    expect(r.json.result.isError, r.text).toBe(false);
    const out = r.json.result.structuredContent;
    expect(out).toMatchObject({ proposed: true, applied: false });
    ids = out.ids;
    expect(ids).toHaveLength(3);
    const live = await call("GET", `/api/org/role-edit/${roleId}`);
    expect(live.json.state.words.aim).toBe("Keep the books.");
  });

  it("the connector cannot accept, through any tool", async () => {
    const r = await tool(adminVat, "admin_request", { method: "POST", path: "/api/admin/proposals/accept", body: { items: [{ id: ids[0] }] }, summary: "Accept it." });
    expect(r.json.result.isError).toBe(true);
    expect(r.json.result.structuredContent.code ?? JSON.stringify(r.json.result.structuredContent)).toContain("always_a_person");
    const [rows] = await pool.query<any[]>("SELECT status FROM proposed_changes WHERE id = ?", [ids[0]]); // module-review-ok: the e2e reading back its own scratch schema
    expect(rows[0].status).toBe("proposed");
  });

  it("the review page shows each change beside what is live", async () => {
    const page = await call("GET", "/api/admin/proposals");
    expect(page.status).toBe(200);
    expect(page.json.batches.map((b: any) => b.title)).toEqual(["Phase A content"]);
    const role = page.json.changes.find((c: any) => c.kind === "role_card");
    expect(role.targetLabel).toBe("Lead Finance Steward card");
    expect(role.live).toEqual({ words: { aim: "Keep the books." } });
    expect(role.labels["words.aim"]).toBeTruthy();
    expect((await call("GET", "/api/admin/proposals/count")).json.open).toBe(3);
  });

  it("an edit saves as a draft; a bulk accept lands two and leaves the one that failed", async () => {
    const edited = { words: { aim: "Hold the village's money with care, and show the books every moon." } };
    expect((await call("PUT", `/api/admin/proposals/${ids[1]}/draft`, { body: edited })).status).toBe(200);
    const acc = await call("POST", "/api/admin/proposals/accept", {
      items: [{ id: ids[0], body: { hero: { headline: "A home on the land, held together by the families who live and work there" } } }, { id: ids[1] }, { id: ids[2] }],
    });
    expect(acc.status, acc.text).toBe(200);
    expect(acc.json.results.map((x: any) => x.ok)).toEqual([false, true, true]);
    expect(acc.json.results[0].error).toMatch(/48|long|characters/i);
    // The role card and the variable landed through their own routes, the card exactly as edited.
    const role = await call("GET", `/api/org/role-edit/${roleId}`);
    expect(role.json.state.words.aim).toBe(edited.words.aim);
    const vars = await call("GET", "/api/admin/variables");
    const list = (vars.json.categories as any[]).flatMap((c) => c.variables);
    expect(list.find((v: any) => v.key === "org.applicant_reply_days").value).toBe("10");
    const left = await call("GET", "/api/admin/proposals");
    expect(left.json.changes.map((c: any) => [c.id, c.status])).toEqual([[ids[0], "failed"]]);
  });

  it("the failed one is fixed and accepted again", async () => {
    const acc = await call("POST", "/api/admin/proposals/accept", { items: [{ id: ids[0], body: { hero: { headline: "A home on the land, held together" } } }] });
    expect(acc.json.results, acc.text).toEqual([{ id: ids[0], ok: true }]);
    const content = await call("GET", "/api/admin/content");
    expect(content.json["page-home"].hero.headline).toBe("A home on the land, held together");
    expect((await call("GET", "/api/admin/proposals/count")).json.open).toBe(0);
    const [ev] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM health_events WHERE kind = 'proposed_change' AND text LIKE '%accepted by Rosa%'"); // module-review-ok: the e2e reading back its own scratch schema
    expect(Number(ev[0].n)).toBe(3);
  });

  it("the lessons read shows the edits, by kind and field", async () => {
    const r = await tool(adminVat, "read_proposal_lessons", {});
    expect(r.json.result.isError, r.text).toBe(false);
    const groups = r.json.result.structuredContent.groups as any[];
    const role = groups.find((g) => g.kind === "role_card");
    expect(role.fields[0]).toMatchObject({ field: "words.aim", changes: [expect.objectContaining({ proposed: "Hold the village's money.", accepted: "Hold the village's money with care, and show the books every moon." })] });
    const page = groups.find((g) => g.kind === "page_content");
    expect(page.fields[0].changes[0]).toMatchObject({ proposed: "A home on the land", accepted: "A home on the land, held together" });
  });

  it("a gathering proposed with no status is on the public calendar once it is accepted", async () => {
    expect((await call("PUT", "/api/admin/modules/events/lifecycle", { lifecycle: "public" })).status).toBe(200);
    const startsAt = new Date(Date.now() + 6 * 86_400_000).toISOString();
    const r = await tool(adminVat, "propose_changes", {
      batch: "Get to know us: events on the village calendar",
      items: [{ kind: "setting", target: { method: "POST", path: "/api/admin/events" }, body: { title: "Potluck at the rancho", startsAt }, summary: "Put the potluck on the village calendar." }],
    });
    expect(r.json.result.isError, r.text).toBe(false);
    const [id] = r.json.result.structuredContent.ids as string[];
    const acc = await call("POST", "/api/admin/proposals/accept", { items: [{ id }] });
    expect(acc.json.results, acc.text).toEqual([{ id, ok: true }]);
    // Signed out, the way a visitor and step 1 of the application read it.
    const pub = await call("GET", "/api/events", undefined, "");
    expect(pub.status, pub.text).toBe(200);
    expect((pub.json.events as any[]).filter((e) => e.title === "Potluck at the rancho").map((e) => e.status)).toEqual(["scheduled"]);
  });

  it("a link dial saved by another process on the same database shows here without a restart", async () => {
    const key = "org.founding_tour_link";
    const read = async () => ((await call("GET", "/api/game/mechanics", undefined, "")).json.variables as any[]).find((v) => v.key === key)?.value;
    expect(await read()).toBe("");
    // The previous release, still serving during a deploy, saves the dial: its own cache and the table, never ours.
    await pool.query("INSERT INTO game_variables (config_key, value, value_type) VALUES (?, ?, 'text')", [key, "https://example.test/tour"]); // module-review-ok: the e2e standing in for a second server on its own scratch schema
    let seen: unknown = "";
    for (let i = 0; i < 40 && seen !== "https://example.test/tour"; i++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      seen = await read();
    }
    expect(seen).toBe("https://example.test/tour");
  });

  it("COMING SOON (Rye, 16 Nov 2026): a role_card proposal marks a role coming soon and moves it to a circle, landing only on a person's accept; an unknown circle is refused at filing", async () => {
    expect((await call("POST", "/api/admin/circles", { id: "pc-land", name: "Regenerative Land & Building" })).status).toBe(200);
    const refused = await tool(adminVat, "propose_changes", {
      batch: "A move nowhere",
      items: [{ kind: "role_card", target: { roleId }, body: { circleId: "pc-nowhere" }, summary: "Move it nowhere." }],
    });
    expect(JSON.stringify(refused.json.result.structuredContent)).toMatch(/no circle by that id/);
    const r = await tool(adminVat, "propose_changes", {
      batch: "Coming soon roles",
      items: [{ kind: "role_card", target: { roleId }, body: { parameters: { comingSoon: true }, circleId: "pc-land" }, summary: "Show the Lead Finance Steward as coming soon under Land & Building." }],
    });
    expect(r.json.result.isError, r.text).toBe(false);
    const [id] = r.json.result.structuredContent.ids;
    // Nothing live moves until a person accepts.
    expect((await call("GET", `/api/org/role-edit/${roleId}`)).json.state.parameters.comingSoon).toBe(false);
    const acc = await call("POST", "/api/admin/proposals/accept", { items: [{ id }] });
    expect(acc.json.results, acc.text).toEqual([{ id, ok: true }]);
    const state = (await call("GET", `/api/org/role-edit/${roleId}`)).json.state;
    expect(state.parameters.comingSoon).toBe(true);
    expect(state.circleId).toBe("pc-land");
  });

  it("THE MEETING'S AGENDA (17 Nov 2026): an agent reads a circle's meetings, proposes items for one of them, and they wait for that meeting only once a person accepts", async () => {
    expect((await call("PUT", "/api/admin/modules/sessions/lifecycle", { lifecycle: "members" })).status).toBe(200);
    expect((await call("POST", "/api/admin/circles", { id: "pc-anchor", name: "Anchor" })).status).toBe(200);
    // Two rhythms, set by the founder (an admin keeps any circle's rhythm): Thursdays first, then a named Monday one.
    const thu = await call("PUT", "/api/sessions/circles/pc-anchor/rhythm", { kind: "weekly", weekday: 4, everyWeeks: 1, time: "13:00", durationMin: 120, name: "Thursday steward sync" });
    expect(thu.status, thu.text).toBe(200);
    const mon = await call("POST", "/api/sessions/circles/pc-anchor/rhythms", { kind: "weekly", weekday: 1, everyWeeks: 1, time: "12:00", durationMin: 90, name: "Monday all-staff" });
    expect(mon.status, mon.text).toBe(200);

    // The agent reads the meetings through admin_request, though the village's own list does not name the path.
    const read = await tool(adminVat, "admin_request", { method: "GET", path: "/api/sessions" });
    expect(read.json.result.isError, read.text).toBe(false);
    const rows = read.json.result.structuredContent?.comingUp?.rows;
    expect(Array.isArray(rows), read.text.slice(0, 600)).toBe(true);
    const row = (rows as any[]).find((r) => r.circleId === "pc-anchor");
    const thursday = (row.rhythms as any[]).find((l) => l.name === "Thursday steward sync");
    expect(thursday.key).toBe("main");
    const summary = await tool(adminVat, "admin_request", { method: "GET", path: "/api/sessions/circles/pc-anchor/summary" });
    expect(summary.json.result.isError, summary.text).toBe(false);
    // An agent write to the same door stays refused: items reach a meeting through a proposal only.
    const write = await tool(adminVat, "admin_request", { method: "POST", path: "/api/sessions/library", body: { title: "Payroll", circleId: "pc-anchor" }, summary: "Add payroll to the Thursday agenda." });
    expect(write.json.result.isError).toBe(true);
    expect((await call("GET", "/api/sessions")).json.library.items).toEqual([]);

    // Filing checks the shape and the meeting.
    const bad = await tool(adminVat, "propose_changes", {
      batch: "Thursday, wrong",
      items: [{ kind: "session_agenda", target: { circleId: "pc-anchor", rhythmKey: "rnothere" }, body: { items: [{ title: "Payroll", kind: "decision" }] }, summary: "Payroll for Thursday." }],
    });
    expect(JSON.stringify(bad.json.result.structuredContent)).toMatch(/no meeting rhythm with that key/);
    const badKind = await tool(adminVat, "propose_changes", {
      batch: "Thursday, wrong kind",
      items: [{ kind: "session_agenda", target: { circleId: "pc-anchor" }, body: { items: [{ title: "Payroll", kind: "vote" }] }, summary: "Payroll for Thursday." }],
    });
    expect(JSON.stringify(badKind.json.result.structuredContent)).toMatch(/kind is one of consent, decision, discussion/);

    const r = await tool(adminVat, "propose_changes", {
      batch: "Thursday steward sync",
      items: [
        {
          kind: "session_agenda",
          target: { circleId: "pc-anchor", rhythmKey: thursday.key },
          body: {
            items: [
              { title: "Adopt the water agreement", kind: "consent", detail: "Draft is in the shared folder.", ownerRole: "Water Steward" },
              { title: "Guest house opening", kind: "discussion" },
            ],
          },
          summary: "Put two items on Thursday's steward sync.",
        },
      ],
    });
    expect(r.json.result.isError, r.text).toBe(false);
    const [id] = r.json.result.structuredContent.ids;
    // Nothing waits until a person accepts; the review page names the meeting.
    expect((await call("GET", "/api/sessions")).json.library.items).toEqual([]);
    const page = await call("GET", "/api/admin/proposals");
    const change = page.json.changes.find((c: any) => c.id === id);
    expect(change.targetLabel).toBe("2 agenda items for the Anchor circle's Thursday steward sync");
    expect(change.where).toEqual({ label: "Sessions, agenda items", href: "/sessions" });
    const acc = await call("POST", "/api/admin/proposals/accept", { items: [{ id }] });
    expect(acc.json.results, acc.text).toEqual([{ id, ok: true }]);
    const items = (await call("GET", "/api/sessions")).json.library.items as any[];
    // The list reads newest first (the lead, 7 Dec 2026: "whenever showing agenda items show latest first"), so the
    // proposal's second item, added a moment after its first, is at the top.
    expect(items.map((i) => [i.title, i.aim, i.circleId, i.rhythmKey, i.rhythmName, i.mine])).toEqual([
      ["Guest house opening", "explore", "pc-anchor", "main", "Thursday steward sync", true],
      ["Adopt the water agreement", "decide", "pc-anchor", "main", "Thursday steward sync", true],
    ]);
    expect(items.find((i) => i.title === "Adopt the water agreement").note).toBe("For consent.\n\nOwner role: Water Steward.\n\nDraft is in the shared folder.");
    // They wait for Thursday, never Monday.
    const lines = ((await call("GET", "/api/sessions")).json.comingUp.rows as any[]).find((x) => x.circleId === "pc-anchor").rhythms as any[];
    expect(Object.fromEntries(lines.map((l) => [l.name, l.waiting]))).toEqual({ "Thursday steward sync": 2, "Monday all-staff": 0 });
  });

  it("OPEN AGENDA ITEMS (the lead, 17 Nov 2026): items proposed for a circle with no rhythm at all wait as its open agenda, and the connector reads them", async () => {
    expect((await call("POST", "/api/admin/circles", { id: "pc-quiet", name: "Quiet" })).status).toBe(200);
    const r = await tool(adminVat, "propose_changes", {
      batch: "Quiet circle agenda",
      items: [{ kind: "session_agenda", target: { circleId: "pc-quiet" }, body: { items: [{ title: "Name a facilitator", kind: "decision" }] }, summary: "Add one open item for the Quiet circle." }],
    });
    expect(r.json.result.isError, r.text).toBe(false);
    const [id] = r.json.result.structuredContent.ids;
    const change = (await call("GET", "/api/admin/proposals")).json.changes.find((c: any) => c.id === id);
    expect(change.targetLabel).toBe("1 agenda item for the Quiet circle's open agenda");
    expect((await call("POST", "/api/admin/proposals/accept", { items: [{ id }] })).json.results).toEqual([{ id, ok: true }]);
    const list = (await call("GET", "/api/sessions")).json;
    // The circle keeps no rhythm, so it has no row under Coming up; its open item waits all the same.
    expect((list.comingUp.rows as any[]).some((x) => x.circleId === "pc-quiet")).toBe(false);
    expect((list.library.items as any[]).filter((i) => i.circleId === "pc-quiet").map((i) => [i.title, i.status, i.rhythmKey])).toEqual([["Name a facilitator", "waiting", null]]);
    // The connector reads it, through the list and through the circle's own summary.
    const read = await tool(adminVat, "admin_request", { method: "GET", path: "/api/sessions" });
    expect((read.json.result.structuredContent.library.items as any[]).some((i) => i.circleId === "pc-quiet" && i.title === "Name a facilitator")).toBe(true);
    const summary = await tool(adminVat, "admin_request", { method: "GET", path: "/api/sessions/circles/pc-quiet/summary" });
    expect(summary.json.result.structuredContent).toMatchObject({ circleId: "pc-quiet", rhythm: null, next: null, waiting: 1 });
  });

  it("AGENT POWERS (the lead, 19 Nov 2026): the vocabulary and a role's terms wording are proposed through the connector, and land through the real routes on a person's accept", async () => {
    const r = await tool(adminVat, "propose_changes", {
      batch: "Words and terms",
      items: [
        { kind: "vocabulary", target: {}, body: { contributionToken: { one: "village token", many: "village tokens" } }, summary: "Call the contribution token the village token." },
        { kind: "seat_terms", target: { roleId }, body: { words: { bonus: "A share of the moon when its goals are met." } }, summary: "Word the Lead Finance Steward's bonus." },
      ],
    });
    expect(r.json.result.isError, r.text).toBe(false);
    const filed: string[] = r.json.result.structuredContent.ids;
    // The agent reads its items waiting, and cannot accept them.
    const queue = await tool(adminVat, "read_proposal_queue", {});
    const mine = (queue.json.result.structuredContent.batches as any[]).flatMap((b) => b.items).filter((i) => filed.includes(i.id));
    expect(mine.map((i) => [i.state, i.yours])).toEqual([["waiting", true], ["waiting", true]]);
    expect([401, 403]).toContain((await call("POST", "/api/admin/proposals/accept", { items: filed.map((id) => ({ id })) }, adminVat)).status);
    // A person accepts: the content route takes the words, and the org draft path publishes the terms.
    const acc = await call("POST", "/api/admin/proposals/accept", { items: filed.map((id) => ({ id })) });
    expect(acc.json.results, acc.text).toEqual(filed.map((id) => ({ id, ok: true })));
    expect((await call("GET", "/api/game/config")).json.vocabulary.contributionToken).toMatchObject({ one: "village token", many: "village tokens" });
    const terms = await tool(adminVat, "read_seat_terms", { roleId });
    expect(terms.json.result.isError, terms.text).toBe(false);
    expect(terms.json.result.structuredContent.roles[0].words.bonus).toBe("A share of the moon when its goals are met.");
    // A superseded draft: filed, then put aside by the agent itself, in two calls.
    const again = await tool(adminVat, "propose_changes", { batch: "Draft", items: [{ kind: "vocabulary", target: {}, body: { circle: { one: "crew" } }, summary: "Call a circle a crew." }] });
    const [draft] = again.json.result.structuredContent.ids;
    const ask = await tool(adminVat, "discard_my_proposals", { ids: [draft] });
    expect(ask.json.result.structuredContent.confirmRequired, ask.text).toBe(true);
    const done = await tool(adminVat, "discard_my_proposals", { ids: [draft], confirmToken: ask.json.result.structuredContent.confirmToken });
    expect(done.json.result.isError, done.text).toBe(false);
    expect(done.json.result.structuredContent.discarded).toBe(1);
    const [row] = (await pool.query<any[]>("SELECT status FROM proposed_changes WHERE id = ?", [draft]))[0] as any[]; // module-review-ok: the e2e reading its own scratch schema
    expect(row.status).toBe("discarded");
  });
});

/*
 * A NEW ROLE THROUGH THE REVIEW PAGE (17 Nov 2026). Accepting a setting proposal that made a role showed
 * "Internal server error" on the card. The body below is the one production carried, field for field.
 */
describe.skipIf(!DB_CONFIGURED)("a new role proposed as a setting", () => {
  const ROLE_BODY = {
    id: "pc-investor-relations-steward",
    name: "Investor Relations Steward",
    circleId: "pc-rcb",
    aim: "Keep the village's investors informed and in good faith.",
    domain: "Investor updates and the questions investors bring.",
    accountabilities: ["Send the quarterly update", "Answer investor questions", "Keep the investor list", "Prepare the annual meeting", "Hand questions on to the right circle"],
    seats: 1,
    recruiting: false,
    listed: false,
  };
  const propose = (body: Record<string, unknown>, summary: string) =>
    tool(adminVat, "propose_changes", { batch: summary, items: [{ kind: "setting", target: { method: "POST", path: "/api/admin/org/roles" }, body, summary }] });
  const logTail = () => logs.join("").split("\n").slice(-40).join("\n");
  let changeId = "";

  it("the route refuses an unknown circle with a sentence, never a 500", async () => {
    const r = await call("POST", "/api/admin/org/roles", { ...ROLE_BODY, id: "pc-nowhere-role", circleId: "pc-nowhere" });
    expect(r.status, r.text).toBe(400);
    expect(r.json.error).toBe("There is no live circle 'pc-nowhere'. Create the circle first, or choose one that exists.");
  });

  it("the route refuses an id already taken, live or retired, with a sentence", async () => {
    const r = await call("POST", "/api/admin/org/roles", { id: roleId, name: "Another Finance Steward" });
    expect(r.status, r.text).toBe(409);
    expect(r.json.error).toBe(`A role with the id '${roleId}' already exists. Choose another id.`);
    await pool.query("UPDATE org_roles SET active = 0 WHERE id = ?", [roleId]); // module-review-ok: retiring the scratch schema's role to prove a retired id is still taken
    const retired = await call("POST", "/api/admin/org/roles", { id: roleId, name: "Another Finance Steward" });
    await pool.query("UPDATE org_roles SET active = 1 WHERE id = ?", [roleId]); // module-review-ok: putting it back for the tests after
    expect(retired.status, retired.text).toBe(409);
  });

  it("the route refuses values its columns cannot take, each with a sentence", async () => {
    const tries: Array<[Record<string, unknown>, string]> = [
      [{ name: "x".repeat(161) }, "A role's name holds 160 characters at most."],
      [{ name: "Seats Test", seats: "two" }, "How many people a role holds is a whole number, 1 or more."],
      [{ name: "Order Test", order: 1.5 }, "A role's order is a whole number."],
      [{ name: "Criticality Test", criticality: "urgent" }, "A role's criticality is normal or high."],
      [{ name: "Aim Test", aim: { text: "an object" } }, "A role's aim is text."],
      [{ name: "Colour Test", color: "a colour name far longer than thirty two" }, "A role's colour holds 32 characters at most."],
    ];
    for (const [body, words] of tries) {
      const r = await call("POST", "/api/admin/org/roles", body);
      expect(r.status, `${JSON.stringify(body)} ${r.text}`).toBe(400);
      expect(r.json.error).toBe(words);
    }
  });

  it("proposing a role in an unknown circle, or under a taken id, is refused when it is filed", async () => {
    const nowhere = await propose({ ...ROLE_BODY, circleId: "pc-nowhere" }, "A role in no circle.");
    expect(JSON.stringify(nowhere.json.result.structuredContent)).toContain("There is no live circle 'pc-nowhere'.");
    const taken = await propose({ ...ROLE_BODY, id: roleId, circleId: undefined }, "A role under a taken id.");
    expect(JSON.stringify(taken.json.result.structuredContent)).toContain(`A role with the id '${roleId}' already exists.`);
  });

  it("production's body, accepted from the review page, lands as one success and keeps the role unlisted", async () => {
    expect((await call("POST", "/api/admin/circles", { id: "pc-rcb", name: "Regenerative Community Building" })).status).toBe(200);
    const r = await propose(ROLE_BODY, "Add the Investor Relations Steward.");
    expect(r.json.result.isError, r.text).toBe(false);
    [changeId] = r.json.result.structuredContent.ids as string[];
    const acc = await call("POST", "/api/admin/proposals/accept", { items: [{ id: changeId }] });
    expect(acc.json.results, `${acc.text}\n${logTail()}`).toEqual([{ id: changeId, ok: true }]);
    const [rows] = await pool.query<any[]>("SELECT listed, circle_id, recruiting FROM org_roles WHERE id = ?", [ROLE_BODY.id]); // module-review-ok: reading back the scratch schema this suite provisioned
    expect(rows).toEqual([{ listed: 0, circle_id: "pc-rcb", recruiting: 0 }]);
    // Signed out, an unlisted role is not on the public chart.
    const pub = await call("GET", "/api/org", undefined, "");
    expect(JSON.stringify(pub.json)).not.toContain(ROLE_BODY.id);
  });

  it("a retried accept whose earlier try already made the role lands as a success, and makes nothing twice", async () => {
    const r = await propose({ ...ROLE_BODY, id: "pc-retry-steward", name: "Retry Steward" }, "Add the Retry Steward.");
    expect(r.json.result.isError, r.text).toBe(false);
    const [id] = r.json.result.structuredContent.ids as string[];
    // The earlier try: the role was made, and the answer was lost on its way back, so the change waits on a check.
    expect((await call("POST", "/api/admin/org/roles", { ...ROLE_BODY, id: "pc-retry-steward", name: "Retry Steward" })).status).toBe(200);
    await pool.query("UPDATE proposed_changes SET status = 'unknown' WHERE id = ?", [id]); // module-review-ok: standing in for a loopback whose answer was lost
    const acc = await call("POST", "/api/admin/proposals/accept", { items: [{ id, checked: true }] });
    expect(acc.json.results, `${acc.text}\n${logTail()}`).toEqual([{ id, ok: true, note: "This role was already made by an earlier try of this change. Nothing was made twice." }]);
    const [rows] = await pool.query<any[]>("SELECT COUNT(*) AS n FROM org_roles WHERE id = ?", ["pc-retry-steward"]); // module-review-ok: reading back the scratch schema this suite provisioned
    expect(Number(rows[0].n)).toBe(1);
  });

  it("a yes-or-no field sent as words is refused, so listed: \"false\" never lists a role", async () => {
    const r = await call("POST", "/api/admin/org/roles", { id: "pc-words-listed", name: "Words Listed", listed: "false" });
    expect(r.status, r.text).toBe(400);
    expect(r.json.error).toBe("Whether a role is listed is true or false.");
  });

  it("a role made with no listed value stays listed, the default", async () => {
    const r = await call("POST", "/api/admin/org/roles", { id: "pc-listed-default", name: "Listed By Default" });
    expect(r.status, r.text).toBe(200);
    const [rows] = await pool.query<any[]>("SELECT listed FROM org_roles WHERE id = ?", ["pc-listed-default"]); // module-review-ok: reading back the scratch schema this suite provisioned
    expect(rows[0].listed === null || rows[0].listed === 1).toBe(true);
  });

  it("a role that stands when what follows the INSERT fails answers success with a notice, never a 500", async () => {
    await pool.query("ALTER TABLE org_roles RENAME COLUMN value_minor TO value_minor_away"); // module-review-ok: breaking the value write on the scratch schema, put back below
    try {
      const r = await call("POST", "/api/admin/org/roles", { id: "pc-valued-role", name: "Valued Role", valueMinor: 500000 });
      expect(r.status, `${r.text}\n${logTail()}`).toBe(200);
      expect(r.json).toEqual({ success: true, id: "pc-valued-role", notice: "The role was created, but saving what it is worth failed: set it again on the role's card." });
    } finally {
      await pool.query("ALTER TABLE org_roles RENAME COLUMN value_minor_away TO value_minor"); // module-review-ok: putting the scratch schema back
    }
  });
});
