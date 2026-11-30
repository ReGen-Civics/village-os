/**
 * "EDIT THIS ROLE" over real HTTP against a real database (role journey, PR-B).
 *
 * The gate is the REAL `capabilityDecision` (as in orgDraftDecide.test.ts) fed a
 * context this file controls, so what is under test is the editor's reading of
 * the publish door, never a stub that agrees with it by construction.
 *
 * The four things the brief names, each with its control:
 *   1. a holder of `org.decide` who is NOT an admin edits and publishes in one save;
 *   2. a member without the power sees no editor, and every route refuses (the
 *      same request from the holder succeeds);
 *   3. "Use Sera's range" never writes: reading it leaves the terms as they were,
 *      and only a save carrying the group puts it on offer;
 *   4. the history shows the change, and one click puts it back.
 */
import http from "node:http";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { capabilityDecision, type Capability, type CapabilityCtx } from "../../shared/capabilities";
import type { SubjectCloser } from "../lib/applyDue";
import { addChange, createDraft, publishDraft } from "../lib/orgDrafts";
import { register } from "./orgDraftDecide";
import { listOrgRoles, seatHolder } from "../lib/orgChart";
import { loadVariables } from "../lib/variables";
import { liveParameterKeys } from "../lib/roleParameterColumns";

const configured = testDbConfigured();

let db: TestDb;
let pool: mysql.Pool;
let server: http.Server;
let base = "";

const USERS: Record<string, { id: string; name: string; role: string }> = {
  "holder-1": { id: "holder-1", name: "Holder One", role: "member" },
  "member-1": { id: "member-1", name: "Member One", role: "member" },
  "admin-1": { id: "admin-1", name: "Admin One", role: "admin" },
};
let holders = new Set<string>();
const closers: Record<string, SubjectCloser> = {};
const SEASON = { current: { id: "s1" }, seasons: [{ id: "s1", startsOn: "2026-01-01", endsOn: "2030-01-01" }], timezone: "UTC" };

const userOf = async (req: any) => USERS[String(req.headers["x-user"] ?? "")] ?? null;
const ctxOf = async (user: any): Promise<CapabilityCtx> => ({
  stageIndex: 0,
  stageIndexOf: () => 0,
  roleCapabilities: holders.has(String(user.id)) ? ["org.decide"] : [],
  isAdmin: user.role === "admin",
  villageHeld: [],
});
async function guard(req: any, res: any, cap: Capability, refusal?: { status: number; body: Record<string, unknown> }) {
  const user = await userOf(req);
  if (!user) {
    res.status(401).json({ error: "auth_required" });
    return false;
  }
  const d = capabilityDecision(cap, await ctxOf(user));
  if (d.allowed) return true;
  res.status(refusal?.status ?? 401).json(refusal?.body ?? { error: "auth_required" });
  return false;
}

async function call(method: string, route: string, user: string | null, body?: unknown) {
  const r = await fetch(base + route, { // module-review-ok: the test client dialling its own server on localhost
    method,
    headers: { "Content-Type": "application/json", ...(user ? { "x-user": user } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const type = r.headers.get("content-type") ?? "";
  return { status: r.status, json: type.includes("json") ? ((await r.json().catch(() => null)) as any) : null, text: type.includes("json") ? "" : await r.text() };
}

let seq = 0;
/** A circle and a role in it, through the same drafts a village's chart is made with. */
async function seedRole(extra: Record<string, unknown> = {}): Promise<{ id: string; circle: string }> {
  seq += 1;
  const circle = `rt-circle-${seq}`;
  const id = `rt-role-${seq}`;
  const made = await createDraft(pool, { title: `Seed ${seq}`, createdBy: "admin-1", sourceKind: "human", openCap: null });
  if (!made.ok) throw new Error(made.error);
  const add = async (op: any, orgRoleId: string, payload: any) => {
    const r = await addChange(pool, made.id, { op, orgRoleId, payload });
    if (!r.ok) throw new Error(r.error);
  };
  await add("create_circle", `circle:${circle}`, { name: `Reading Circle ${seq}` });
  await add("create_seat", id, { name: `Reader ${seq}`, circleId: circle, aim: "Old aim", domain: "Old domain", ...extra });
  const pub = await publishDraft(pool, made.id, "admin-1", null);
  if (!pub.ok) throw new Error(pub.error);
  return { id, circle };
}

const row = async (id: string) => {
  const [rows]: any = await pool.query("SELECT aim, domain, recruiting, listed, coming_soon, terms_offer, terms_offer_by FROM org_roles WHERE id = ?", [id]); // module-review-ok: a test reading the table it asserts on
  return rows[0];
};

describe.skipIf(!configured)("Edit this role", () => {
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
    const app = express();
    app.use(express.json());
    register(app, {
      authedUser: userOf,
      isAdmin: async (req: any) => (await userOf(req))?.role === "admin",
      guardCapability: guard,
      capabilityCtx: ctxOf,
      getPool: () => pool,
      notify: async () => ({}) as any,
      seasonState: () => SEASON,
      circlesRepo: { load: async () => {}, all: () => [] },
      liveHoldersOf: async () => Array.from(holders),
      overLimit: async () => false,
      ballotSetup: async () => ({}) as any,
      notifyRoll: async () => 0,
      governanceOn: () => true,
      closers,
    } as any);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("the test server did not report a port");
    base = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
    await pool?.end();
    await db?.drop();
  });

  beforeEach(() => {
    holders = new Set();
  });

  describe("who may edit", () => {
    it("a holder of org.decide who is not an admin edits and publishes in one save", async () => {
      const { id } = await seedRole();
      holders = new Set(["holder-1"]);
      expect((await call("GET", "/api/org/role-edit/access", "holder-1")).json.door).toBe("power");
      const saved = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { words: { aim: "Keep the reading room alive" } });
      expect(saved.status).toBe(200);
      expect(saved.json.changed).toEqual(["Purpose"]);
      expect((await row(id)).aim).toBe("Keep the reading room alive");
      const [[draft]]: any = await pool.query("SELECT d.status, d.source_kind, d.published_by FROM org_drafts d JOIN org_draft_changes c ON c.draft_id = d.id WHERE c.org_role_id = ? AND d.title LIKE 'Edit role:%'", [id]); // module-review-ok: a test reading the table it asserts on
      expect([draft.status, draft.source_kind, draft.published_by]).toEqual(["published", "human", "holder-1"]);
    });

    it("a member without the power sees no editor and every route refuses; the holder's same request succeeds", async () => {
      const { id } = await seedRole();
      expect((await call("GET", "/api/org/role-edit/access", "member-1")).json.door).toBeNull();
      expect((await call("GET", "/api/org/role-edit/access", null)).json.door).toBeNull();
      const body = { words: { aim: "A word the member must not be able to write" } };
      for (const [method, route, payload] of [
        ["GET", `/api/org/role-edit/${id}`, undefined],
        ["POST", `/api/org/role-edit/${id}`, body],
        ["GET", `/api/org/role-edit/${id}/history`, undefined],
        ["GET", `/api/org/role-edit/${id}/drafts`, undefined],
        ["GET", `/api/org/role-edit/${id}/sera`, undefined],
        ["POST", `/api/org/role-edit/${id}/history/none/revert`, {}],
        ["POST", "/api/org/role-edit/new-from-card", { text: "x" }],
      ] as const) {
        expect((await call(method, route, "member-1", payload)).status, `${method} ${route}`).toBe(403);
        expect((await call(method, route, null, payload)).status, `${method} ${route} signed out`).toBe(401);
      }
      expect((await row(id)).aim).toBe("Old aim");
      // The control: the same request from a holder is the one that works.
      holders = new Set(["holder-1"]);
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", body)).status).toBe(200);
      expect((await row(id)).aim).toBe(body.words.aim);
    });

    it("names the open drafts that change this role, for the card's \"a change is waiting\" link, and no others", async () => {
      holders = new Set(["holder-1"]);
      const { id } = await seedRole();
      const { addChange, createDraft } = await import("../lib/orgDrafts");
      const mine = await createDraft(pool, { title: "Sharpen the reading room's aim", rationale: null, createdBy: "holder-1", sourceKind: "human", openCap: null });
      const other = await createDraft(pool, { title: "Something else entirely", rationale: null, createdBy: "holder-1", sourceKind: "human", openCap: null });
      if (!mine.ok || !other.ok) throw new Error("draft");
      await addChange(pool, mine.id, { op: "update_seat", orgRoleId: id, payload: { aim: "A sharper aim" } });
      await addChange(pool, other.id, { op: "update_seat", orgRoleId: "some-other-role", payload: { aim: "x" } });
      const r = await call("GET", `/api/org/role-edit/${id}/drafts`, "holder-1");
      expect(r.status).toBe(200);
      expect(r.json.drafts).toEqual([{ id: mine.id, title: "Sharpen the reading room's aim" }]);
    });

    it("an admin is let in until the village launches by vote, as for any draft", async () => {
      const { id } = await seedRole();
      expect((await call("GET", "/api/org/role-edit/access", "admin-1")).json.door).toBe("admin");
      expect((await call("POST", `/api/org/role-edit/${id}`, "admin-1", { words: { domain: "Decides the shelves" } })).status).toBe(200);
    });
  });

  describe("what a save writes", () => {
    beforeEach(() => {
      holders = new Set(["holder-1"]);
    });

    it("refuses a save that changes nothing, and writes no draft", async () => {
      const { id } = await seedRole();
      const [[before]]: any = await pool.query("SELECT COUNT(*) AS n FROM org_drafts"); // module-review-ok: a test reading the table it asserts on
      const r = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { words: { aim: "Old aim" } });
      expect(r.status).toBe(400);
      const [[after]]: any = await pool.query("SELECT COUNT(*) AS n FROM org_drafts"); // module-review-ok: a test reading the table it asserts on
      expect(after.n).toBe(before.n);
    });

    it("refuses words that look like payment details, in the proposal parser's own sentence", async () => {
      const { id } = await seedRole();
      const r = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { words: { aim: "Pay to account 4111 1111 1111 1111" } });
      expect(r.status).toBe(400);
      expect((await row(id)).aim).toBe("Old aim");
    });

    it("writes the door state", async () => {
      const { id } = await seedRole();
      expect((await row(id)).recruiting).toBe(0);
      const r = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { recruiting: true } });
      expect(r.status).toBe(200);
      expect((await row(id)).recruiting).toBe(1);
    });

    it("COMING SOON (Rye, 16 Nov 2026): marks an unlisted card coming soon with no listing gate, shows it in the editor, and clears it", async () => {
      const { id } = await seedRole();
      // An unfinished, unlisted card: listing it is refused by the gate, marking it coming soon is not.
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { listed: false } })).status).toBe(200);
      const r = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { comingSoon: true } });
      expect(r.status, JSON.stringify(r.json)).toBe(200);
      expect((await row(id)).coming_soon).toBe(1);
      expect((await row(id)).listed).toBe(0);
      const editor = await call("GET", `/api/org/role-edit/${id}`, "holder-1");
      expect(editor.json.state.parameterKeys).toContain("comingSoon");
      expect(editor.json.state.parameters.comingSoon).toBe(true);
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { comingSoon: "maybe" } })).json.error).toBe("Coming soon is yes or no.");
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { comingSoon: false } })).status).toBe(200);
      expect((await row(id)).coming_soon).toBe(0);
    });

    it("MOVES a role to another circle (Rye, 16 Nov 2026), keeping its id and its history, and refuses an unknown circle", async () => {
      const { id } = await seedRole();
      await pool.query("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-moved-to', 'Land and Building Circle', '[]', 0)"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", { words: { aim: "A new aim" } })).status).toBe(200);
      const moved = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { circleId: "c-moved-to" });
      expect(moved.status, JSON.stringify(moved.json)).toBe(200);
      expect(moved.json.changed).toEqual(["Circle"]);
      expect(moved.json.state.circleId).toBe("c-moved-to");
      // Its history is still its own: both changes, under the same id.
      const history = await call("GET", `/api/org/role-edit/${id}/history`, "holder-1");
      expect(history.json.entries.length).toBeGreaterThanOrEqual(2);
      // The editor offers the circles a role can move to.
      expect((await call("GET", `/api/org/role-edit/${id}`, "holder-1")).json.circles.map((c: any) => c.id)).toContain("c-moved-to");
      const nowhere = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { circleId: "no-such-circle" });
      expect(nowhere.status).toBe(409);
      expect(nowhere.json.error).toMatch(/circle does not exist/);
    });

    it("names the listing details in words when this database has no column for them, and writes the ones it has", async () => {
      const { id } = await seedRole();
      const live = await liveParameterKeys(pool);
      const r = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { track: "volunteer" } });
      if (live.includes("track")) expect(r.status).toBe(200);
      else {
        expect(r.status).toBe(409);
        expect(r.json.error).toMatch(/listing details/);
      }
    });

    it("refuses to list a card that has not passed the gate, and says what is missing", async () => {
      const { id } = await seedRole();
      const live = await liveParameterKeys(pool);
      if (!live.includes("listed")) return;
      // A role with no answer reads as listed, so take it off the list first.
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { listed: false } })).status).toBe(200);
      const r = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { listed: true } });
      expect(r.status).toBe(409);
      expect(r.json.fields).toContain("Selection criteria");
    });

    it("lists a coming soon card with only its aim and domain, in one save that sets both", async () => {
      const { id } = await seedRole();
      const live = await liveParameterKeys(pool);
      if (!live.includes("listed") || !live.includes("comingSoon")) return;
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { listed: false } })).status).toBe(200);
      const r = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { listed: true, comingSoon: true } });
      expect(r.status).toBe(200);
      expect((await row(id)).coming_soon).toBe(1);
      // The editor says the card lacks nothing to stay as it is, and still names what it lacks to open.
      const editor = await call("GET", `/api/org/role-edit/${id}`, "holder-1");
      expect(editor.json.lacksToList).toEqual([]);
      expect(editor.json.lacksToOpen).toContain("Selection criteria");
    });

    it("writes the listing details, the ordered conversations and the mode, and puts them back", async () => {
      const { id } = await seedRole();
      const live = await liveParameterKeys(pool);
      if (!live.includes("conversations")) return;
      const other = await seedRole();
      const [[before]]: any = await pool.query("SELECT track, conversations, conversation_mode, booking_url FROM org_roles WHERE id = ?", [id]); // module-review-ok: a test reading the table it asserts on
      expect(before.track).toBeNull();
      const body = {
        parameters: {
          track: "contractor",
          conversationMode: "separate",
          bookingUrl: "https://cal.example/lead",
          conversations: [
            { roleId: other.id, minutes: 60, final: false },
            { roleId: id, minutes: 20, final: true },
          ],
        },
      };
      const saved = await call("POST", `/api/org/role-edit/${id}`, "holder-1", body);
      expect(saved.status).toBe(200);
      const [[after]]: any = await pool.query("SELECT track, conversations, conversation_mode, booking_url FROM org_roles WHERE id = ?", [id]); // module-review-ok: a test reading the table it asserts on
      expect([after.track, after.conversation_mode, after.booking_url]).toEqual(["contractor", "separate", "https://cal.example/lead"]);
      const steps = typeof after.conversations === "string" ? JSON.parse(after.conversations) : after.conversations;
      expect(steps).toEqual(body.parameters.conversations);
      // Two final approvals are refused.
      const two = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { conversations: [{ roleId: other.id, minutes: 20, final: true }, { roleId: id, minutes: 20, final: true }] } });
      expect(two.status).toBe(400);
      const h = await call("GET", `/api/org/role-edit/${id}/history`, "holder-1");
      const edit = h.json.entries.find((e: any) => e.fromEditor);
      expect(edit.canRevert).toBe(true);
      expect((await call("POST", `/api/org/role-edit/${id}/history/${edit.draftId}/revert`, "holder-1")).status).toBe(200);
      const [[back]]: any = await pool.query("SELECT track, conversations, conversation_mode, booking_url FROM org_roles WHERE id = ?", [id]); // module-review-ok: a test reading the table it asserts on
      expect([back.track, back.conversations, back.conversation_mode, back.booking_url]).toEqual([null, null, null, null]);
    });
  });

  describe("the commitment range (Rye, 14 Nov 2026)", () => {
    beforeEach(() => {
      holders = new Set(["holder-1"]);
    });
    it("writes the least one person may propose and what the role needs in all, reads them back on the role, refuses out of range, and puts them back", async () => {
      const { id } = await seedRole();
      const saved = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { commitmentMin: 30, commitmentTarget: 300 } });
      expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      const role = (await listOrgRoles(pool)).find((r) => r.id === id);
      expect([role?.commitmentMin, role?.commitmentTarget]).toEqual([30, 300]);
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { commitmentMin: 0 } })).status).toBe(400);
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { commitmentTarget: 1001 } })).status).toBe(400);
      const h = await call("GET", `/api/org/role-edit/${id}/history`, "holder-1");
      const edit = h.json.entries.find((e: any) => e.fromEditor);
      expect((await call("POST", `/api/org/role-edit/${id}/history/${edit.draftId}/revert`, "holder-1")).status).toBe(200);
      const back = (await listOrgRoles(pool)).find((r) => r.id === id);
      expect([back?.commitmentMin, back?.commitmentTarget]).toEqual([null, null]);
    });
  });

  describe("Sera's range", () => {
    beforeEach(() => {
      holders = new Set(["holder-1"]);
    });

    it("reading Sera's version and range writes nothing; only a save carrying the group puts it on offer", async () => {
      const { id } = await seedRole();
      const before = await row(id);
      const sera = await call("GET", `/api/org/role-edit/${id}/sera`, "holder-1");
      expect(sera.status).toBe(200);
      expect(sera.json).toHaveProperty("pay");
      // The editor is told whether the reader holds terms.read, which the range needs; the route leaves the range out without it.
      expect(typeof (await call("GET", `/api/org/role-edit/${id}`, "holder-1")).json.mayReadTerms).toBe("boolean");
      expect(await row(id)).toEqual(before);
      const [[drafts]]: any = await pool.query("SELECT COUNT(*) AS n FROM org_draft_changes WHERE org_role_id = ? AND op = 'update_seat'", [id]); // module-review-ok: a test reading the table it asserts on
      expect(drafts.n).toBe(0);
      // The person's save is what writes it.
      const group = { kind: "range", currency: "USD", minMinor: 100000, maxMinor: 150000, per: "month", note: "Funding-dependent" };
      const saved = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { pay: group });
      expect(saved.status).toBe(200);
      const after = await row(id);
      const terms = typeof after.terms_offer === "string" ? JSON.parse(after.terms_offer) : after.terms_offer;
      expect(terms.pay).toMatchObject(group);
      expect(after.terms_offer_by).toBe("holder-1");
    });

    it("refuses a pay group the terms' own parser refuses", async () => {
      const { id } = await seedRole();
      const r = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { pay: { kind: "range", currency: "USD", minMinor: 500, maxMinor: 100, per: "month" } });
      expect(r.status).toBe(400);
      expect((await row(id)).terms_offer).toBeNull();
    });

    it("taking the pay off the terms puts the role back to no terms on offer", async () => {
      const { id } = await seedRole();
      await call("POST", `/api/org/role-edit/${id}`, "holder-1", { pay: { kind: "honorary" } });
      expect((await row(id)).terms_offer).not.toBeNull();
      const r = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { pay: null });
      expect(r.status).toBe(200);
      expect((await row(id)).terms_offer).toBeNull();
    });
  });

  describe("the related roles a lead role will onboard (the lead, 24 Nov 2026)", () => {
    it("saves real role ids in order, refuses the card's own role and an unknown id by name, and a removed role never blocks a later save", async () => {
      const { id } = await seedRole();
      const { id: a } = await seedRole();
      const { id: b } = await seedRole();
      holders = new Set(["holder-1"]);
      const saved = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { sections: { relatedRoles: [b, a] } });
      expect(saved.status).toBe(200);
      expect(saved.json.state.sections.relatedRoles).toEqual([b, a]);
      for (const list of [[id], [a, "rt-nowhere"], [a, a]]) {
        const r = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { sections: { relatedRoles: list } });
        expect(r.status, list.join(",")).toBe(400);
        expect(r.json.fields).toEqual(["sections.relatedRoles"]);
      }
      // A related role removed since: the editor sends the list back as it read it, removed role and all, and the save lands.
      await pool.query("DELETE FROM org_roles WHERE id = ?", [b]); // module-review-ok: a test removing the role it then saves around
      const resent = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { sections: { qualities: ["Calm"], relatedRoles: [b, a] } });
      expect(resent.status).toBe(200);
      expect(resent.json.state.sections.relatedRoles).toEqual([a]);
      // And a save of other words alone (the agent connector's partial save) lands with the removed role taken out.
      const { id: c } = await seedRole();
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", { sections: { relatedRoles: [c, a] } })).status).toBe(200);
      await pool.query("DELETE FROM org_roles WHERE id = ?", [c]); // module-review-ok: a test removing the role it then saves around
      const words = await call("POST", `/api/org/role-edit/${id}`, "holder-1", { sections: { qualities: ["Calm", "Kind"] } });
      expect(words.status).toBe(200);
      expect(words.json.state.sections.relatedRoles).toEqual([a]);
    });
  });

  describe("history and revert", () => {
    beforeEach(() => {
      holders = new Set(["holder-1"]);
    });

    it("the history shows who, when and what, and one click puts the change back", async () => {
      const { id } = await seedRole();
      await call("POST", `/api/org/role-edit/${id}`, "holder-1", { words: { aim: "First new aim" } });
      const h = await call("GET", `/api/org/role-edit/${id}/history`, "holder-1");
      const edit = h.json.entries.find((e: any) => e.fromEditor);
      expect(edit).toMatchObject({ status: "published", canRevert: true });
      expect(edit.changes).toEqual([{ field: "aim", label: "Purpose", before: "Old aim", after: "First new aim" }]);
      expect(edit.at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      const back = await call("POST", `/api/org/role-edit/${id}/history/${edit.draftId}/revert`, "holder-1");
      expect(back.status).toBe(200);
      expect((await row(id)).aim).toBe("Old aim");
      const again = await call("GET", `/api/org/role-edit/${id}/history`, "holder-1");
      expect(again.json.entries.find((e: any) => e.draftId === edit.draftId)).toMatchObject({ status: "reverted", canRevert: false });
    });

    it("only the newest change can be put back; an older one waits, and nothing is lost", async () => {
      const { id } = await seedRole();
      await call("POST", `/api/org/role-edit/${id}`, "holder-1", { words: { aim: "Aim one" } });
      await call("POST", `/api/org/role-edit/${id}`, "holder-1", { words: { domain: "Domain two" } });
      const h = await call("GET", `/api/org/role-edit/${id}/history`, "holder-1");
      const editor = h.json.entries.filter((e: any) => e.fromEditor);
      expect(editor).toHaveLength(2);
      const [newest, older] = editor;
      expect([newest.canRevert, older.canRevert]).toEqual([true, false]);
      const refused = await call("POST", `/api/org/role-edit/${id}/history/${older.draftId}/revert`, "holder-1");
      expect(refused.status).toBe(409);
      expect((await row(id)).aim).toBe("Aim one");
      expect((await call("POST", `/api/org/role-edit/${id}/history/${newest.draftId}/revert`, "holder-1")).status).toBe(200);
      expect((await row(id)).domain).toBe("Old domain");
      expect((await row(id)).aim).toBe("Aim one");
    });

    it("a pay group put on offer is put back with the rest", async () => {
      const { id } = await seedRole();
      await call("POST", `/api/org/role-edit/${id}`, "holder-1", { pay: { kind: "honorary" } });
      const h = await call("GET", `/api/org/role-edit/${id}/history`, "holder-1");
      const edit = h.json.entries.find((e: any) => e.fromEditor);
      expect(edit.changes[0].label).toBe("Pay on offer");
      await call("POST", `/api/org/role-edit/${id}/history/${edit.draftId}/revert`, "holder-1");
      expect((await row(id)).terms_offer).toBeNull();
    });
  });

  describe("bringing in a card", () => {
    beforeEach(() => {
      holders = new Set(["holder-1"]);
    });

    it("reads a card against the role and shows only what changed, writing nothing", async () => {
      const { id } = await seedRole();
      const state = await call("GET", `/api/org/role-edit/${id}`, "holder-1");
      const title = state.json.state.name;
      const card = `Village role card v1\n\n## Role title\n${title}\nRole id: ${id}\n\n### Purpose\nA brand new purpose\n\n### What it looks after\nOld domain\n`;
      const r = await call("POST", `/api/org/role-edit/${id}/import`, "holder-1", { text: card });
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ isCard: true, matched: true });
      expect(Object.keys(r.json.words)).toEqual(["aim"]);
      expect(r.json.words.aim).toMatchObject({ before: "Old aim", after: "A brand new purpose", label: "Purpose" });
      expect((await row(id)).aim).toBe("Old aim");
    });

    it("says so when the card is for a different role", async () => {
      const { id } = await seedRole();
      const r = await call("POST", `/api/org/role-edit/${id}/import`, "holder-1", { text: "Village role card v1\n\n## Role title\nSomebody Else Entirely\n\n### Purpose\nWords\n\n### What it looks after\nMore words\n" });
      expect(r.json).toMatchObject({ isCard: true, matched: false });
      expect(r.json.sentence).toMatch(/New role from a card/);
    });

    it("exports the role as a card the import reads back to no change", async () => {
      const { id } = await seedRole();
      const text = (await call("GET", `/api/org/role-edit/${id}/text`, "holder-1")).text;
      expect(text).toMatch(/role card v1/i);
      const r = await call("POST", `/api/org/role-edit/${id}/import`, "holder-1", { text });
      expect(r.json.matched).toBe(true);
      expect(r.json.words).toEqual({});
      expect(r.json.problems.filter((p: any) => p.blocks)).toEqual([]);
    });

    it("makes a new role from a card in the chosen circle, with the door closed", async () => {
      const { circle } = await seedRole();
      const card = "Village role card v1\n\n## Role title\nLantern Keeper\n\n### Purpose\nKeep the lanterns lit\n\n### What it looks after\nThe lantern shelf\n";
      const preview = await call("POST", "/api/org/role-edit/new-from-card", "holder-1", { text: card, circleId: circle });
      expect(preview.status).toBe(200);
      expect(preview.json).toMatchObject({ created: false, title: "Lantern Keeper", circleId: circle });
      expect(preview.json.problems.filter((p: any) => p.blocks)).toEqual([]);
      const made = await call("POST", "/api/org/role-edit/new-from-card", "holder-1", { text: card, circleId: circle, create: true });
      expect(made.status).toBe(200);
      expect(made.json.created).toBe(true);
      const [[created]]: any = await pool.query("SELECT name, circle_id, recruiting, aim FROM org_roles WHERE id = ?", [made.json.roleId]); // module-review-ok: a test reading the table it asserts on
      expect(created).toMatchObject({ name: "Lantern Keeper", circle_id: circle, recruiting: 0, aim: "Keep the lanterns lit" });
    });

    it("refuses a new role without a circle, and a card that is not new", async () => {
      const { id } = await seedRole();
      const state = await call("GET", `/api/org/role-edit/${id}`, "holder-1");
      const noCircle = await call("POST", "/api/org/role-edit/new-from-card", "holder-1", { text: "Village role card v1\n\n## Role title\nStray Role\n\n### Purpose\nWords\n\n### What it looks after\nMore\n", create: true });
      expect(noCircle.status).toBe(409);
      const existing = await call("POST", "/api/org/role-edit/new-from-card", "holder-1", { text: `Village role card v1\n\n## Role title\n${state.json.state.name}\nRole id: ${id}\n\n### Purpose\nWords\n`, create: true, circleId: "x" });
      expect(existing.status).toBe(409);
    });
  });

  /*
   * THE ROLE THAT WELCOMES PEOPLE EDITS THE CARDS (Rye, 29 Nov 2026: "full ability to ... edit the cards"). Three
   * people: a person holding the onboarding role (passes, through the "card" door), member-1 who holds nothing
   * (refused), an agent account seated in the role (refused). The card's own content only: never a new role, never a
   * move to another circle.
   */
  describe("the role that welcomes people edits a card's own content (Rye, 29 Nov 2026)", () => {
    const WELCOMER = "welcomer-1";
    const AGENT = "welcome-agent-1";
    const variable = async (value: string) => {
      await pool.query("INSERT INTO game_variables (config_key, value) VALUES ('org.onboarding_role', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [value]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
      await loadVariables(pool);
    };
    const viaConnector = (method: string, route: string, body?: unknown) =>
      fetch(base + route, { // module-review-ok: the test client dialling its own server on localhost
        method,
        headers: { "Content-Type": "application/json", "x-user": WELCOMER, "x-village-connector": "1" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });

    beforeAll(async () => {
      USERS[WELCOMER] = { id: WELCOMER, name: "Dee Gatewell", role: "member" };
      USERS[AGENT] = { id: AGENT, name: "Oro Connector", role: "member" };
      for (const u of [WELCOMER, AGENT]) await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, 'x')", [u, USERS[u].name, `${u}@example.test`]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
      const { id: welcome } = await seedRole();
      expect(await seatHolder(pool, welcome, { userId: WELCOMER, seasonId: "s1" })).toMatchObject({ ok: true });
      // An agent account cannot be seated: seated as a person, then marked an agent's, is the case to refuse.
      expect(await seatHolder(pool, welcome, { userId: AGENT, seasonId: "s1" })).toMatchObject({ ok: true });
      await pool.query("UPDATE users SET is_agent = 1 WHERE id = ?", [AGENT]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
      await variable(welcome);
    });

    afterAll(async () => {
      await variable("");
    });

    it("gives the community role's holder no card door (Rye, 29 Nov 2026: the community role decides applicants; the cards stay the welcoming role's)", async () => {
      const COMMONER = "commoner-1";
      USERS[COMMONER] = { id: COMMONER, name: "Cy Commons", role: "member" };
      await pool.query("INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, 'x')", [COMMONER, "Cy Commons", `${COMMONER}@example.test`]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
      const { id: community } = await seedRole();
      expect(await seatHolder(pool, community, { userId: COMMONER, seasonId: "s1" })).toMatchObject({ ok: true });
      await pool.query("INSERT INTO game_variables (config_key, value) VALUES ('org.community_role', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [community]); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
      await loadVariables(pool);
      try {
        const { id } = await seedRole();
        expect((await call("GET", "/api/org/role-edit/access", COMMONER)).json.door).toBeNull();
        expect((await call("GET", `/api/org/role-edit/${id}`, COMMONER)).status).toBe(403);
        expect((await call("POST", `/api/org/role-edit/${id}`, COMMONER, { words: { aim: "Not hers to write" } })).status).toBe(403);
        expect((await row(id)).aim).toBe("Old aim");
        // CONTROL: the welcoming role's holder has the door in the same village.
        expect((await call("GET", "/api/org/role-edit/access", WELCOMER)).json.door).toBe("card");
      } finally {
        await pool.query("INSERT INTO game_variables (config_key, value) VALUES ('org.community_role', '') ON DUPLICATE KEY UPDATE value = VALUES(value)"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
        await loadVariables(pool);
      }
    });

    it("opens the card door for her, no door for a member without the role or an agent seated in it, and her own agent reads and saves nothing", async () => {
      const { id } = await seedRole();
      expect((await call("GET", "/api/org/role-edit/access", WELCOMER)).json.door).toBe("card");
      expect((await call("GET", "/api/org/role-edit/access", AGENT)).json.door).toBeNull();
      expect((await call("GET", "/api/org/role-edit/access", "member-1")).json.door).toBeNull();
      const body = { words: { aim: "A word nobody but an editor writes" } };
      for (const who of ["member-1", AGENT]) {
        expect((await call("GET", `/api/org/role-edit/${id}`, who)).status, who).toBe(403);
        expect((await call("POST", `/api/org/role-edit/${id}`, who, body)).status, who).toBe(403);
      }
      // Her own agent through the connector reads the card (Rye, 29 Nov 2026: "Agents can read applications if their role
      // tells them to and has the power"); a save and an import through it are refused.
      expect((await viaConnector("GET", "/api/org/role-edit/access")).status).toBe(200);
      expect(((await (await viaConnector("GET", "/api/org/role-edit/access")).json()) as any).door).toBe("card");
      expect((await viaConnector("GET", `/api/org/role-edit/${id}`)).status).toBe(200);
      expect((await viaConnector("GET", `/api/org/role-edit/${id}/history`)).status).toBe(200);
      expect((await viaConnector("POST", `/api/org/role-edit/${id}`, body)).status).toBe(403);
      expect((await viaConnector("POST", `/api/org/role-edit/${id}/import`, { text: "x" })).status).toBe(403);
      expect((await row(id)).aim).toBe("Old aim");
    });

    it("edits the card: reads it, saves its words, reads its text, history and drafts, and puts her edit back", async () => {
      const { id } = await seedRole();
      const open = await call("GET", `/api/org/role-edit/${id}`, WELCOMER);
      expect(open.status, JSON.stringify(open.json)).toBe(200);
      expect(open.json.door).toBe("card");
      // No circle to move it to: that is the structure's.
      expect(open.json.circles).toEqual([]);
      const saved = await call("POST", `/api/org/role-edit/${id}`, WELCOMER, { words: { aim: "Welcome the reading room" } });
      expect(saved.status, JSON.stringify(saved.json)).toBe(200);
      expect((await row(id)).aim).toBe("Welcome the reading room");
      expect((await call("GET", `/api/org/role-edit/${id}/text`, WELCOMER)).status).toBe(200);
      expect((await call("GET", `/api/org/role-edit/${id}/drafts`, WELCOMER)).status).toBe(200);
      const history = await call("GET", `/api/org/role-edit/${id}/history`, WELCOMER);
      expect(history.status).toBe(200);
      const edit = history.json.entries.find((e: any) => e.fromEditor);
      const back = await call("POST", `/api/org/role-edit/${id}/history/${edit.draftId}/revert`, WELCOMER);
      expect(back.status, JSON.stringify(back.json)).toBe(200);
      expect((await row(id)).aim).toBe("Old aim");
    });

    it("never the structure: no new role from a card, no move to another circle, and no putting a move back", async () => {
      const { id, circle } = await seedRole();
      await pool.query("INSERT INTO circles (id, name, aliases, is_example) VALUES ('c-welcome-elsewhere', 'Elsewhere Circle', '[]', 0)"); // module-review-ok: fixture SQL on the scratch schema this suite provisioned
      expect((await call("POST", "/api/org/role-edit/new-from-card", WELCOMER, { text: "x" })).status).toBe(403);
      const moved = await call("POST", `/api/org/role-edit/${id}`, WELCOMER, { circleId: "c-welcome-elsewhere", words: { aim: "Moved and changed" } });
      expect(moved.status).toBe(403);
      expect(moved.json.error).toBe("structure");
      expect((await row(id)).aim).toBe("Old aim");
      // Saying the circle it already sits in is no move, and the save goes through.
      expect((await call("POST", `/api/org/role-edit/${id}`, WELCOMER, { circleId: circle, words: { aim: "Same circle, new aim" } })).status).toBe(200);
      // A move a holder of org.decide made is theirs to put back, never hers.
      holders = new Set(["holder-1"]);
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", { circleId: "c-welcome-elsewhere" })).status).toBe(200);
      const history = await call("GET", `/api/org/role-edit/${id}/history`, WELCOMER);
      const move = history.json.entries.find((e: any) => e.fromEditor && e.changes.some((c: any) => c.field === "circleId"));
      expect(move).toBeTruthy();
      const refused = await call("POST", `/api/org/role-edit/${id}/history/${move.draftId}/revert`, WELCOMER);
      expect(refused.status).toBe(403);
      expect(refused.json.error).toBe("structure");
      // CONTROL: the holder of org.decide may.
      expect((await call("POST", `/api/org/role-edit/${id}/history/${move.draftId}/revert`, "holder-1")).status).toBe(200);
    });

    it("never the pay, who may hold it, or its listing (review of train 154); the editor's unchanged fields still save", async () => {
      const { id } = await seedRole();
      const st = (await call("GET", `/api/org/role-edit/${id}`, WELCOMER)).json.state;
      const kept = { heldBy: st.parameters.heldBy ?? null, listed: st.parameters.listed, comingSoon: st.parameters.comingSoon };
      // The editor sends pay and the listing details on every save: sent back unchanged, the words save.
      const same = await call("POST", `/api/org/role-edit/${id}`, WELCOMER, { words: { aim: "Kept words" }, pay: st.pay, parameters: kept });
      expect(same.status, JSON.stringify(same.json)).toBe(200);
      expect((await row(id)).aim).toBe("Kept words");
      // A change to any of the three is refused, naming the field, and nothing is written.
      const otherHolder = (st.parameters.heldBy ?? "person") === "agent" ? "person" : "agent";
      for (const [field, ask] of [
        ["pay", { pay: { kind: "stipend", amount: 999, currency: "USD", per: "month" } }],
        ["heldBy", { parameters: { ...kept, heldBy: otherHolder } }],
        ["listed", { parameters: { ...kept, listed: !st.parameters.listed } }],
        ["comingSoon", { parameters: { ...kept, comingSoon: !st.parameters.comingSoon } }],
      ] as const) {
        const refused = await call("POST", `/api/org/role-edit/${id}`, WELCOMER, { words: { aim: `Changed ${field}` }, ...ask });
        expect(refused.status, field).toBe(403);
        expect(refused.json).toMatchObject({ error: "card_door", field });
        expect((await row(id)).aim, field).toBe("Kept words");
      }
      // CONTROL: a holder of org.decide changes who may hold it.
      holders = new Set(["holder-1"]);
      expect((await call("POST", `/api/org/role-edit/${id}`, "holder-1", { parameters: { heldBy: otherHolder } })).status).toBe(200);
      // And a change of who may hold it is theirs to put back, never hers.
      const history = await call("GET", `/api/org/role-edit/${id}/history`, WELCOMER);
      const held = history.json.entries.find((e: any) => e.fromEditor && e.changes.some((c: any) => c.field === "heldBy"));
      expect(held).toBeTruthy();
      const back = await call("POST", `/api/org/role-edit/${id}/history/${held.draftId}/revert`, WELCOMER);
      expect(back.status).toBe(403);
    });
  });
});
