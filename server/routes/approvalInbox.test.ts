/**
 * THE APPROVAL INBOX, over real HTTP and the scratch schema (role journey L13, part A).
 *
 *   - a proposal waits and changes nothing; money, secrets, erasure, invites and power are refused at filing
 *   - Approve runs the stored call through the thing's OWN route as the APPROVER: the route sees the approver's
 *     authorization, never the proposer's, and its refusal leaves the proposal waiting
 *   - decisions are recorded (who, when, what); an approved one reverts where its route allows
 *   - a proposal lapses after seven days
 *   - a batch runs each one through its own route, and one refusal does not stop the rest
 *   - only an admin or a holder of one of the inbox's powers opens it
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NEVER_PROPOSE } from "../../shared/approvalInbox";
import { provisionTestDb, testDbConfigured, type TestDb, testPool } from "../db/testDb";
import { createOrgRole } from "../lib/orgChart";
import { addProposal, proposalById } from "../repos/agentProposals";
import { addChange, createDraft, listDrafts } from "../lib/orgDrafts";
import { usersRepo } from "../repos/users";
import { register as registerAgentProposals } from "./agentProposals";
import { register } from "./approvalInbox";

const configured = testDbConfigured();
if (!configured) console.warn("[approvalInbox] TEST_DATABASE_URL not set - DB cases SKIPPED. A skip is not a pass.");

const ADMIN = { id: "u-admin", name: "Fern Oak", email: "fern@example.test" };
const ANA = { id: "u-ana", name: "Ana Reed", email: "ana@example.test" };
const BEN = { id: "u-ben", name: "Ben Moss", email: "ben@example.test" };
const CAL = { id: "u-cal", name: "Cal Wren", email: "cal@example.test" };
const SECTION = { headline: "Welcome home" };

describe.skipIf(!configured)("the approval inbox, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let target: http.Server;
  let base = "";
  let targetPort = 0;
  let role = "";
  const state = { viewer: null as string | null, holders: [] as string[], byPower: {} as Record<string, string[]>, day: "2026-12-01", answer: 200, live: SECTION as Record<string, string> };
  const hits: Array<{ method: string; path: string; auth: string; body: any; was: string | undefined }> = [];

  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 8 });
    const users = usersRepo(pool);
    for (const p of [ADMIN, ANA, BEN, CAL]) await users.add({ id: p.id, name: p.name, email: p.email, passwordHash: "x", paths: [] } as any);
    await q("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-care', 'Care Circle', '[]', 0)");
    role = await createOrgRole(pool, { id: "ib-role-gardener", name: "Gardener", seats: 2, circleId: "c-care", aim: "Tend the beds." });

    // A stand-in for the admin routes an approval runs. It records who the call came from.
    const fake = express();
    fake.use(express.json());
    fake.use((req, res) => {
      hits.push({ method: req.method, path: req.path, auth: String(req.headers.authorization ?? ""), body: req.body, was: req.get("x-content-was") });
      res.status(state.answer).json(state.answer < 300 ? { success: true } : { error: "That needs a power you do not hold." });
    });
    target = http.createServer(fake);
    await new Promise<void>((resolve) => target.listen(0, "127.0.0.1", resolve));
    targetPort = (target.address() as { port: number }).port;

    const authedUser = async (req: any) => {
      const who = state.viewer ?? String(req.headers.authorization ?? "").replace("Bearer ", "");
      return who ? await usersRepo(pool).byId(who) : null;
    };
    const app = express();
    app.use(express.json());
    const shared = {
      authedUser,
      getPool: () => pool,
      isAdmin: async (req: any) => (await authedUser(req))?.id === ADMIN.id,
      overLimit: async () => false,
      members: usersRepo(pool),
      liveHoldersOf: async (cap: string) => state.byPower[cap] ?? state.holders,
    };
    registerAgentProposals(app, shared as any);
    register(app, {
      ...shared,
      port: () => targetPort,
      clientIp: () => "203.0.113.9",
      today: () => state.day,
      filing: () => ({
        variable: (key: string) => (key === "org.start_after_open" ? { key, label: "Start after open", value: "7" } : key === "payments.cap" ? { key, label: "Payment cap", value: "10" } : null),
        module: (id: string) => (id === "gathering" ? { id, name: "Gatherings", core: false, lifecycle: "off", sellsToken: false } : id === "stays" ? { id, name: "Stays", core: false, lifecycle: "off", sellsToken: true } : null),
        openTerm: async () => "season",
        content: (section: string) => (section === "home" ? state.live : undefined),
        // The block as filed reads "v1"; once the live words move, the version moves with them.
        contentVersion: (v: unknown) => (JSON.stringify(v) === JSON.stringify(SECTION) ? "v1" : `v-${JSON.stringify(v)}`),
        pageProblem: (_s: string, body: any) => (body?.headline === "" ? "A headline is needed." : null),
      }),
    } as any);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    await new Promise<void>((resolve) => target?.close(() => resolve()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    state.viewer = null;
    state.holders = [];
    state.byPower = {};
    state.answer = 200;
    state.day = "2026-12-01";
    state.live = SECTION;
    hits.length = 0;
    await q("DELETE FROM agent_proposals");
    await q("DELETE FROM org_draft_changes");
    await q("DELETE FROM org_drafts");
  });

  const call = async (method: string, path: string, body?: unknown, as: string | null = null, extra: Record<string, string> = {}) => {
    const res = await fetch(`${base}${path}`, { // module-review-ok: a test calling its own local server, never an outside host
      method,
      headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(as ? { authorization: `Bearer ${as}` } : {}), ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as any };
  };

  const fileSetting = async () => (await call("POST", "/api/agent-proposals/setting", { target: "variable", key: "org.start_after_open", value: "14" }, ANA.id)).body.id as string;

  it("files each kind as a waiting proposal and changes nothing", async () => {
    const setting = await call("POST", "/api/agent-proposals/setting", { target: "variable", key: "org.start_after_open", value: "14" }, ANA.id);
    const mod = await call("POST", "/api/agent-proposals/setting", { target: "module", id: "gathering", lifecycle: "members" }, ANA.id);
    const term = await call("POST", "/api/agent-proposals/setting", { target: "open_proposals_term", term: "moon" }, ANA.id);
    const page = await call("POST", "/api/agent-proposals/page-copy", { section: "home", content: { headline: "Welcome back" } }, ANA.id);
    for (const r of [setting, mod, term, page]) {
      expect(r.status).toBe(200);
      expect(r.body.applied).toBe(false);
    }
    expect(hits).toEqual([]);
    const rows = await q("SELECT kind, status, body FROM agent_proposals ORDER BY created_at");
    expect(rows.map((r) => `${r.kind}:${r.status}`)).toEqual(["setting:waiting", "setting:waiting", "setting:waiting", "page_copy:waiting"]);
    const stored = JSON.parse(rows[3].body);
    expect(stored.words).toMatchObject({ before: expect.stringContaining("Welcome home"), after: expect.stringContaining("Welcome back") });
    expect(stored.call.headers).toEqual({ "x-content-was": "v1" });
  });

  it("refuses money, secrets, erasure, invites and power changes at filing, and files nothing", async () => {
    const attempts: Array<[string, any]> = [
      ["/api/agent-proposals/setting", { target: "variable", key: "payments.cap", value: "999" }],
      ["/api/agent-proposals/setting", { target: "module", id: "stays", lifecycle: "public" }],
      ["/api/agent-proposals/page-copy", { section: "api-keys", content: { a: 1 } }],
      ["/api/agent-proposals/page-copy", { section: "erase-members", content: { a: 1 } }],
      ["/api/agent-proposals/page-copy", { section: "invites", content: { a: 1 } }],
      ["/api/agent-proposals/page-copy", { section: "capabilities", content: { a: 1 } }],
    ];
    for (const [path, body] of attempts) {
      const r = await call("POST", path, body, ANA.id);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(r.body.message.length).toBeGreaterThan(10);
    }
    expect((await q("SELECT COUNT(*) AS n FROM agent_proposals"))[0].n).toBe(0);
  });

  it("names every never-proposable category", () => {
    expect(NEVER_PROPOSE.map((r) => r.key).sort()).toEqual(["erasure", "invites", "money", "powers", "secrets"]);
  });

  it("refuses a page the page's own rules refuse, and an unknown block", async () => {
    expect((await call("POST", "/api/agent-proposals/page-copy", { section: "home", content: { headline: "" } }, ANA.id)).status).toBe(400);
    expect((await call("POST", "/api/agent-proposals/page-copy", { section: "nowhere", content: { headline: "x" } }, ANA.id)).status).toBe(400);
  });

  it("listing: files when the village has listing, and says so plainly when it does not", async () => {
    let listing = true;
    try {
      await q("SELECT listed FROM org_roles LIMIT 1");
    } catch {
      listing = false;
    }
    const r = await call("POST", "/api/agent-proposals/listing", { roleId: role, listed: false }, ANA.id);
    if (listing) {
      expect(r.status).toBe(200);
      expect(hits).toEqual([]);
    } else {
      expect(r.status).toBe(400);
      expect(r.body.message).toMatch(/not available in this village yet/);
    }
  });

  it("a map publish with no draft of the proposer's is refused", async () => {
    const r = await call("POST", "/api/agent-proposals/map-publish", {}, ANA.id);
    expect(r.status).toBe(400);
    expect(r.body.message).toMatch(/no map draft/);
  });

  it("only an admin or a holder of an inbox power opens it", async () => {
    await fileSetting();
    expect((await call("GET", "/api/approval-inbox", undefined, BEN.id)).status).toBe(401);
    expect((await call("GET", "/api/approval-inbox")).status).toBe(401);
    state.holders = [BEN.id];
    expect((await call("GET", "/api/approval-inbox", undefined, BEN.id)).status).toBe(200);
    const admin = await call("GET", "/api/approval-inbox", undefined, ADMIN.id);
    expect(admin.body.waiting).toHaveLength(1);
    expect(admin.body.waiting[0]).toMatchObject({ kind: "setting", by: "Ana", words: { what: "Start after open", before: "7", after: "14" } });
    expect(Date.parse(admin.body.waiting[0].expiresAt)).toBeGreaterThan(Date.parse(admin.body.waiting[0].at));
  });

  it("Approve runs the thing's own route AS THE APPROVER, and records who, when and what", async () => {
    const id = await fileSetting();
    const r = await call("POST", `/api/approval-inbox/${id}/approve`, {}, ADMIN.id);
    expect(r.status).toBe(200);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ method: "PUT", path: "/api/admin/variables/org.start_after_open", auth: `Bearer ${ADMIN.id}`, body: { value: "14" } });
    expect(hits[0].auth).not.toContain(ANA.id);
    const row = await proposalById(pool, id);
    expect(row?.status).toBe("approved");
    expect(row?.resolvedBy).toBe(ADMIN.id);
    expect(JSON.parse(row!.body!).decision).toMatchObject({ state: "approved", by: ADMIN.id });
    const inbox = await call("GET", "/api/approval-inbox", undefined, ADMIN.id);
    expect(inbox.body.waiting).toEqual([]);
    expect(inbox.body.decided[0]).toMatchObject({ state: "approved", canRevert: true });
    expect((await call("POST", `/api/approval-inbox/${id}/approve`, {}, ADMIN.id)).status).toBe(409);
    expect(hits).toHaveLength(1);
  });

  it("a route's refusal leaves the proposal waiting and says why", async () => {
    const id = await fileSetting();
    state.answer = 403;
    state.holders = [BEN.id];
    const r = await call("POST", `/api/approval-inbox/${id}/approve`, {}, BEN.id);
    expect(r.status).toBe(409);
    expect(r.body.message).toMatch(/power you do not hold/);
    expect((await proposalById(pool, id))?.status).toBe("waiting");
  });

  it("reverts an approved proposal through the route's own put-back", async () => {
    const id = await fileSetting();
    await call("POST", `/api/approval-inbox/${id}/approve`, {}, ADMIN.id);
    hits.length = 0;
    const r = await call("POST", `/api/approval-inbox/${id}/revert`, {}, ADMIN.id);
    expect(r.status).toBe(200);
    expect(hits[0]).toMatchObject({ method: "PUT", path: "/api/admin/variables/org.start_after_open", body: { value: "7" } });
    expect((await proposalById(pool, id))?.status).toBe("reverted");
    expect((await call("POST", `/api/approval-inbox/${id}/revert`, {}, ADMIN.id)).status).toBe(409);
  });

  it("a map publish cannot be reverted from here", async () => {
    const id = await addProposal(pool, { kind: "map_publish", proposedBy: ANA.id, title: "Publish the map draft", body: JSON.stringify({ words: { what: "x", before: "", after: "" }, call: { method: "POST", path: "/api/x" }, revert: null }) });
    await q("UPDATE agent_proposals SET status = 'approved' WHERE id = ?", [id]);
    const r = await call("POST", `/api/approval-inbox/${id}/revert`, {}, ADMIN.id);
    expect(r.status).toBe(409);
    expect(r.body.message).toMatch(/cannot be undone/);
  });

  it("Decline records who and runs nothing", async () => {
    const id = await fileSetting();
    const r = await call("POST", `/api/approval-inbox/${id}/decline`, {}, ADMIN.id);
    expect(r.status).toBe(200);
    expect(hits).toEqual([]);
    const row = await proposalById(pool, id);
    expect(row).toMatchObject({ status: "declined", resolvedBy: ADMIN.id });
  });

  it("a proposal lapses after seven days and can no longer be approved", async () => {
    const id = await fileSetting();
    await q("UPDATE agent_proposals SET created_at = DATE_SUB(NOW(), INTERVAL 8 DAY) WHERE id = ?", [id]);
    const r = await call("POST", `/api/approval-inbox/${id}/approve`, {}, ADMIN.id);
    expect(r.status).toBe(410);
    expect(hits).toEqual([]);
    const inbox = await call("GET", "/api/approval-inbox", undefined, ADMIN.id);
    expect(inbox.body.waiting).toEqual([]);
    expect((await proposalById(pool, id))?.status).toBe("expired");
  });

  it("a batch runs each one through its own route, and one refusal does not stop the rest", async () => {
    const a = await fileSetting();
    const b = (await call("POST", "/api/agent-proposals/page-copy", { section: "home", content: { headline: "Welcome back" } }, ANA.id)).body.id as string;
    const c = (await call("POST", "/api/agent-proposals/setting", { target: "open_proposals_term", term: "moon" }, ANA.id)).body.id as string;
    const r = await call("POST", "/api/approval-inbox/approve-batch", { ids: [a, b, c, "prop_nope"] }, ADMIN.id);
    expect(r.status).toBe(200);
    expect(r.body.results.map((x: any) => x.ok)).toEqual([true, true, true, false]);
    expect(hits.map((h) => h.path)).toEqual(["/api/admin/variables/org.start_after_open", "/api/admin/content/home", "/api/admin/open-proposals/settings"]);
    expect(hits[1].was).toBe("v1");
    for (const h of hits) expect(h.auth).toBe(`Bearer ${ADMIN.id}`);
  });

  it("a seating dated for later waits for that day, then seats through the holders route as the approver", async () => {
    const filed = await call("POST", "/api/agent-proposals/seating", { roleId: role, memberId: CAL.id, from: "2026-12-10", why: "Cal asked" }, ANA.id);
    expect(filed.status).toBe(200);
    state.holders = [BEN.id];
    const early = await call("POST", `/api/approval-inbox/${filed.body.id}/approve`, {}, ADMIN.id);
    expect(early.status).toBe(409);
    expect(early.body.message).toMatch(/2026-12-10/);
    expect(hits).toEqual([]);
    state.day = "2026-12-10";
    const ok = await call("POST", `/api/approval-inbox/${filed.body.id}/approve`, {}, ADMIN.id);
    expect(ok.status).toBe(200);
    expect(hits[0]).toMatchObject({ method: "POST", path: `/api/admin/org/roles/${role}/holders`, auth: `Bearer ${ADMIN.id}`, body: { userId: CAL.id } });
    expect((await proposalById(pool, filed.body.id))?.status).toBe("approved");
  });

  it("a role change is an agent draft in the same inbox, published through the draft's own route", async () => {
    state.holders = [ADMIN.id];
    const filed = await call("POST", "/api/agent-proposals/role-change", { roleId: role, fields: { aim: "Tend the beds and the seed store." }, why: "The aim leaves the seed store out" }, ANA.id);
    expect(filed.status).toBe(200);
    const inbox = await call("GET", "/api/approval-inbox", undefined, ADMIN.id);
    const item = inbox.body.waiting.find((w: any) => w.kind === "role_change");
    expect(item.id).toBe(`draft:${filed.body.draftId}`);
    const r = await call("POST", `/api/approval-inbox/${item.id}/approve`, {}, ADMIN.id);
    expect(r.status).toBe(200);
    expect(hits[0]).toMatchObject({ method: "POST", path: `/api/org/drafts/${filed.body.draftId}/publish-by-power`, auth: `Bearer ${ADMIN.id}` });
    expect(hits[0].body.expectedChanges).toEqual([filed.body.changeId]);
    const after = await call("GET", "/api/approval-inbox", undefined, ADMIN.id);
    expect(after.body.decided[0]).toMatchObject({ kind: "role_change", state: "approved", canRevert: true });
  });

  it("approving an agent's draft is a person's press: through the connector, or as an agent account, it runs no route", async () => {
    const filed = await call("POST", "/api/agent-proposals/role-change", { roleId: role, fields: { aim: "Tend the beds and the seed store." }, why: "The aim leaves the seed store out" }, ANA.id);
    const id = `draft:${filed.body.draftId}`;
    state.holders = [ADMIN.id];
    const viaConnector = await call("POST", `/api/approval-inbox/${id}/approve`, {}, ADMIN.id, { "x-village-connector": "1" });
    expect(viaConnector.status).toBe(403);
    expect(viaConnector.body.error).toBe("person_only");
    await q("UPDATE users SET is_agent = 1 WHERE id = ?", [ADMIN.id]);
    try {
      const asAgent = await call("POST", `/api/approval-inbox/${id}/approve`, {}, ADMIN.id);
      expect(asAgent.status).toBe(403);
      expect(asAgent.body.error).toBe("agent_account");
    } finally {
      await q("UPDATE users SET is_agent = NULL WHERE id = ?", [ADMIN.id]);
    }
    expect(hits).toEqual([]);
    expect((await call("GET", "/api/approval-inbox", undefined, ADMIN.id)).body.waiting.map((w: any) => w.id)).toContain(id);
    // Control: the person's own press runs the draft's route.
    expect((await call("POST", `/api/approval-inbox/${id}/approve`, {}, ADMIN.id)).status).toBe(200);
    expect(hits.map((h) => h.path)).toEqual([`/api/org/drafts/${filed.body.draftId}/publish-by-power`]);
  });

  // ── 7 Dec 2026: three filed role changes the lead could not approve ──────────

  it("never files a role change that publishing would refuse, says why, and leaves no draft", async () => {
    const filed = await call("POST", "/api/agent-proposals/role-change", { roleId: role, fields: { accountabilities: ["Tend the beds."] }, why: "The card names one thing only" }, ANA.id);
    expect(filed.status).toBe(400);
    expect(filed.body.error).toBe("cannot_publish");
    expect(filed.body.message).toMatch(/A role answers for 3 to 6 things/);
    expect(filed.body.message).toMatch(/Nothing was filed/);
    expect((await listDrafts(pool, { status: "open" })).map((d) => d.title)).toEqual([]);
    // Control: the same ask with three lines files.
    const ok = await call("POST", "/api/agent-proposals/role-change", { roleId: role, fields: { accountabilities: ["Tend the beds.", "Keep the seed store.", "Teach the new hands."] }, why: "The card names one thing only" }, ANA.id);
    expect(ok.status).toBe(200);
  });

  it("a role change's card reads the live words and the proposed ones, field by field, with the day it was filed", async () => {
    await call("POST", "/api/agent-proposals/role-change", { roleId: role, fields: { aim: "Tend the beds and the seed store." }, why: "The aim leaves the seed store out" }, ANA.id);
    const item = (await call("GET", "/api/approval-inbox", undefined, ADMIN.id)).body.waiting.find((w: any) => w.kind === "role_change");
    expect(item.words.before).not.toBe("The role as it is");
    expect(item.words.before).toContain("Tend the beds.");
    expect(item.words.after).toContain("Tend the beds and the seed store.");
    expect(item.words.after).toContain("The aim leaves the seed store out");
    expect(item.blocked).toBeNull();
    expect(typeof item.at).toBe("string");
  });

  it("a role change publishing would refuse says why on its card, before anybody presses Approve", async () => {
    // Filed before the filing check: one accountability, which the role card's rule refuses.
    const made = await createDraft(pool, { title: "Proposed change to Gardener", rationale: "Older filing", createdBy: ANA.id, sourceKind: "agent", openCap: null });
    if (!made.ok) throw new Error(made.error);
    await addChange(pool, made.id, { op: "update_seat", orgRoleId: role, payload: { accountabilities: ["Tend the beds."] } });
    const item = (await call("GET", "/api/approval-inbox", undefined, ADMIN.id)).body.waiting.find((w: any) => w.id === `draft:${made.id}`);
    expect(item.blocked).toMatch(/^This cannot be published as it is: A role answers for 3 to 6 things/);
    expect(item.blocked).toMatch(/Open the draft/);
  });

  it("an admin who holds no power to decide approves through the admin panel's door before a launch vote, as the draft page does", async () => {
    const filed = await call("POST", "/api/agent-proposals/role-change", { roleId: role, fields: { aim: "Tend the beds and the seed store." }, why: "The aim leaves the seed store out" }, ANA.id);
    state.holders = [];
    const r = await call("POST", `/api/approval-inbox/draft:${filed.body.draftId}/approve`, {}, ADMIN.id);
    expect(r.status).toBe(200);
    expect(hits[0]).toMatchObject({ method: "POST", path: `/api/admin/org/drafts/${filed.body.draftId}/publish`, auth: `Bearer ${ADMIN.id}` });
    expect(hits[0].body.expectedChanges).toEqual([filed.body.changeId]);
  });

  it("the record lists a draft published through another door, and a draft approved here only once (7 Dec 2026 audit)", async () => {
    // Published from its own page, the role editor or the map: no inbox row was ever written for it.
    const elsewhere = await createDraft(pool, { title: "Gardener card from the role editor", rationale: null, createdBy: BEN.id, sourceKind: "human", openCap: null });
    if (!elsewhere.ok) throw new Error(elsewhere.error);
    await q("UPDATE org_drafts SET status = 'published', published_at = NOW(), published_by = ? WHERE id = ?", [BEN.id, elsewhere.id]);
    // Approved here: it has its own row, and must not appear a second time once it is published.
    const filed = await call("POST", "/api/agent-proposals/role-change", { roleId: role, fields: { aim: "Tend the beds and the seed store." }, why: "The aim leaves the seed store out" }, ANA.id);
    expect((await call("POST", `/api/approval-inbox/draft:${filed.body.draftId}/approve`, {}, ADMIN.id)).status).toBe(200);
    await q("UPDATE org_drafts SET status = 'published', published_at = NOW(), published_by = ? WHERE id = ?", [ADMIN.id, filed.body.draftId]);
    // An old one, past the record's thirty days, is left out.
    const old = await createDraft(pool, { title: "An old arrangement", rationale: null, createdBy: BEN.id, sourceKind: "human", openCap: null });
    if (!old.ok) throw new Error(old.error);
    await q("UPDATE org_drafts SET status = 'published', published_at = DATE_SUB(NOW(), INTERVAL 40 DAY) WHERE id = ?", [old.id]);

    const decided = (await call("GET", "/api/approval-inbox", undefined, ADMIN.id)).body.decided as any[];
    expect(decided.find((d) => d.id === `draft:${elsewhere.id}`)).toMatchObject({ title: "Gardener card from the role editor", state: "published", by: "Ben", canRevert: false });
    expect(decided.filter((d) => d.title === "Proposed change to Gardener")).toHaveLength(1);
    expect(decided.filter((d) => d.title === "Proposed change to Gardener")[0].state).toBe("approved");
    expect(decided.some((d) => d.title === "An old arrangement")).toBe(false);
  });

  it("a draft approved here and then put back on its own page reads Put back in the record, once, and offers no Put it back (Night QA 2)", async () => {
    const filed = await call("POST", "/api/agent-proposals/role-change", { roleId: role, fields: { aim: "Tend the beds and the seed store." }, why: "The aim leaves the seed store out" }, ANA.id);
    expect((await call("POST", `/api/approval-inbox/draft:${filed.body.draftId}/approve`, {}, ADMIN.id)).status).toBe(200);
    // Published by the approve, then put back on the draft page, which writes nothing to the inbox's own row.
    await q("UPDATE org_drafts SET status = 'reverted', published_at = DATE_SUB(NOW(), INTERVAL 1 HOUR), published_by = ?, reverted_at = NOW() WHERE id = ?", [ADMIN.id, filed.body.draftId]);
    const rows = ((await call("GET", "/api/approval-inbox", undefined, ADMIN.id)).body.decided as any[]).filter((d) => d.title === "Proposed change to Gardener");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ state: "reverted", canRevert: false });
    expect(rows[0].decision.state).toBe("reverted");
  });

  // The lead, 8 Dec 2026 ("Go with your suggestions", QA finding 40): the record's drafts are structure work, so their
  // titles go only to the people who decide structure and admins, never to every reader of the inbox.
  it("shows the record's drafts only to admins and the holders of the power to decide structure", async () => {
    const elsewhere = await createDraft(pool, { title: "Kitchen card from the role editor", rationale: null, createdBy: BEN.id, sourceKind: "human", openCap: null });
    if (!elsewhere.ok) throw new Error(elsewhere.error);
    await q("UPDATE org_drafts SET status = 'published', published_at = NOW(), published_by = ? WHERE id = ?", [BEN.id, elsewhere.id]);
    const filed = await call("POST", "/api/agent-proposals/role-change", { roleId: role, fields: { aim: "Tend the beds and the herb spiral." }, why: "The herbs need a keeper" }, ANA.id);
    expect((await call("POST", `/api/approval-inbox/draft:${filed.body.draftId}/approve`, {}, ADMIN.id)).status).toBe(200);
    const settingId = (await call("POST", "/api/agent-proposals/setting", { target: "variable", key: "org.start_after_open", value: "21" }, ANA.id)).body.id as string;
    expect((await call("POST", `/api/approval-inbox/${settingId}/approve`, {}, ADMIN.id)).status).toBe(200);
    const record = async (who: string) => (await call("GET", "/api/approval-inbox", undefined, who)).body.decided as any[];
    const drafts = (rows: any[]) => rows.filter((d) => d.kind === "role_change" || String(d.id).startsWith("draft:")).map((d) => d.title);

    // Cal holds the power over the village's page words only: the inbox opens, its record holds no structure draft.
    state.byPower = { "story.tell": [CAL.id], "org.decide": [BEN.id] };
    const cal = await record(CAL.id);
    expect(drafts(cal)).toEqual([]);
    expect(JSON.stringify(cal)).not.toContain("Kitchen card from the role editor");
    expect(JSON.stringify(cal)).not.toContain("herb spiral");
    // The rest of the record is unchanged for them.
    expect(cal.some((d) => d.id === settingId)).toBe(true);
    // Ben decides structure, and the admin: both read every draft in the record.
    for (const who of [BEN.id, ADMIN.id]) {
      const titles = drafts(await record(who));
      expect(titles).toContain("Kitchen card from the role editor");
      expect(titles).toContain("Proposed change to Gardener");
    }
  });

  // The lead, 8 Dec 2026 ("Go with all suggestions", QA finding 58): the waiting role-change cards follow the record
  // (finding 40), so a draft waiting to be approved shows only to admins and the holders of the power to decide structure.
  it("shows a waiting role change only to admins and the holders of the power to decide structure", async () => {
    const filed = await call("POST", "/api/agent-proposals/role-change", { roleId: role, fields: { aim: "Tend the beds and the orchard." }, why: "The orchard needs a keeper" }, ANA.id);
    expect(filed.status).toBe(200);
    const settingId = (await call("POST", "/api/agent-proposals/setting", { target: "variable", key: "org.start_after_open", value: "28" }, ANA.id)).body.id as string;
    const waiting = async (who: string) => (await call("GET", "/api/approval-inbox", undefined, who)).body.waiting as any[];
    state.byPower = { "story.tell": [CAL.id], "org.decide": [BEN.id] };
    const cal = await waiting(CAL.id);
    expect(cal.filter((c) => c.kind === "role_change")).toEqual([]);
    expect(JSON.stringify(cal)).not.toContain("orchard");
    // The rest of what waits is unchanged for them.
    expect(cal.some((c) => c.id === settingId)).toBe(true);
    for (const who of [BEN.id, ADMIN.id]) expect((await waiting(who)).some((c) => c.id === `draft:${filed.body.draftId}`)).toBe(true);
  });

  // ── 6B item 9: plain words, and filing again on today's words ────────────────

  it("a page-words card says what changes field by field, and never carries the stored block as its words", async () => {
    state.live = { headline: "Welcome home", lede: "A village by the sea" };
    const id = (await call("POST", "/api/agent-proposals/page-copy", { section: "home", content: { headline: "Welcome back", lede: "A village by the sea" } }, ANA.id)).body.id as string;
    state.holders = [BEN.id];
    const card = (await call("GET", "/api/approval-inbox", undefined, BEN.id)).body.waiting.find((c: any) => c.id === id);
    // Only the headline changed, so only the headline is said; the unchanged lede is left out.
    expect(card.plain).toEqual({ changes: [{ kind: "field", where: "", field: "headline", from: "Welcome home", to: "Welcome back" }], more: 0 });
    expect(card.moved).toBe(false);
    expect(card.today).toBeNull();
  });

  it("when the live words moved, Approve says so plainly and runs no route, and the card shows what filing again would change", async () => {
    const id = (await call("POST", "/api/agent-proposals/page-copy", { section: "home", content: { headline: "Welcome back" } }, ANA.id)).body.id as string;
    // Somebody edits the page in the meantime: a new line under the headline.
    state.live = { headline: "Welcome home", lede: "Now with a garden" };
    const r = await call("POST", `/api/approval-inbox/${id}/approve`, {}, ADMIN.id);
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("moved");
    expect(r.body.message).toMatch(/File it again on today's words/);
    expect(hits).toHaveLength(0);
    expect((await proposalById(pool, id))?.status).toBe("waiting");
    const card = (await call("GET", "/api/approval-inbox", undefined, ADMIN.id)).body.waiting.find((c: any) => c.id === id);
    expect(card.moved).toBe(true);
    // Today's lede stays; only the proposal's own edit is carried over.
    expect(card.today.changes).toEqual([{ kind: "field", where: "", field: "headline", from: "Welcome home", to: "Welcome back" }]);
  });

  it("files again on today's words: a new waiting proposal with the same edits on today's block, the old one closed, nothing applied", async () => {
    const id = (await call("POST", "/api/agent-proposals/page-copy", { section: "home", content: { headline: "Welcome back" } }, ANA.id)).body.id as string;
    state.live = { headline: "Welcome home", lede: "Now with a garden" };
    const r = await call("POST", `/api/approval-inbox/${id}/refile`, {}, ANA.id);
    expect(r.status).toBe(200);
    expect(r.body.applied).toBe(false);
    expect(hits).toHaveLength(0);
    const old = await proposalById(pool, id);
    expect(old?.status).toBe("dismissed");
    expect(JSON.parse(old!.body!).facts.refiledAs).toBe(r.body.id);
    const fresh = await proposalById(pool, r.body.id);
    expect(fresh).toMatchObject({ status: "waiting", kind: "page_copy", proposedBy: ANA.id });
    const body = JSON.parse(fresh!.body!);
    expect(body.call.body).toEqual({ headline: "Welcome back", lede: "Now with a garden" });
    expect(body.facts).toMatchObject({ refiledFrom: id, refiledBy: ANA.id });
    // The new one is filed against today's words, so it approves through the page's own route.
    const ok = await call("POST", `/api/approval-inbox/${r.body.id}/approve`, {}, ADMIN.id);
    expect(ok.status).toBe(200);
    expect(hits[0]).toMatchObject({ method: "PUT", path: "/api/admin/content/home", body: { headline: "Welcome back", lede: "Now with a garden" } });
    expect(hits[0].was).toBe(`v-${JSON.stringify(state.live)}`);
    const decided = (await call("GET", "/api/approval-inbox", undefined, ADMIN.id)).body.decided.find((c: any) => c.id === id);
    expect(decided.refiledAs).toBe(r.body.id);
  });

  it("only the filer or a person who decides here may file again, only page words, and not when today already says it", async () => {
    const id = (await call("POST", "/api/agent-proposals/page-copy", { section: "home", content: { headline: "Welcome back" } }, ANA.id)).body.id as string;
    state.live = { headline: "Welcome home", lede: "Now with a garden" };
    expect((await call("POST", `/api/approval-inbox/${id}/refile`, {}, CAL.id)).status).toBe(403);
    expect((await call("POST", `/api/approval-inbox/${id}/refile`, {}, null)).status).toBe(401);
    expect((await call("POST", `/api/approval-inbox/${await fileSetting()}/refile`, {}, ANA.id)).status).toBe(400);
    state.live = { headline: "Welcome back", lede: "Now with a garden" };
    const same = await call("POST", `/api/approval-inbox/${id}/refile`, {}, ADMIN.id);
    expect(same.status).toBe(400);
    expect(same.body.message).toMatch(/already say/);
    expect((await proposalById(pool, id))?.status).toBe("waiting");
  });

  it("a setting that holds role ids reads with the roles' names, a card filed with ids included (the lead, 8 Dec 2026)", async () => {
    const path = "/api/admin/variables/org.role_proposal_consent_roles";
    const id = await addProposal(pool, {
      kind: "setting",
      proposedBy: ANA.id,
      // As a card was filed before names were shown: the ids in its title and its words.
      title: `Set The roles that consent to a member's role proposal to ${role},r-nobody`,
      body: JSON.stringify({ words: { what: "The roles that consent", before: "", after: `${role},r-nobody` }, call: { method: "PUT", path, body: { value: `${role},r-nobody` } }, revert: { method: "PUT", path, body: { value: "" } } }),
    });
    const r = await call("GET", "/api/approval-inbox", undefined, ADMIN.id);
    expect(r.status).toBe(200);
    const c = r.body.waiting.find((w: any) => w.id === id);
    expect(c.title).toBe("Set the roles that consent to a member's role proposal to the Gardener and 1 more");
    expect(c.words).toMatchObject({ before: "No role named", after: "Gardener, unknown role" });
    expect(c.roles.after.roles).toEqual([{ id: role, name: "Gardener" }, { id: "r-nobody", name: null }]);
    expect(JSON.stringify(c.words)).not.toContain(role);
    // Approve still runs the stored call, ids and all: only the reading changed.
    await call("POST", `/api/approval-inbox/${id}/approve`, {}, ADMIN.id);
    expect(hits.at(-1)).toMatchObject({ method: "PUT", path, body: { value: `${role},r-nobody` } });
  });
});
