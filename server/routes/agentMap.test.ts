/**
 * The founder's agent drafts the map: the brief, the gate, and the two calls,
 * over real HTTP against a real scratch schema.
 *
 * What only a database proves here: the draft lands in the holder's own row
 * byte for byte, it forks from the version that is live, nothing at all is
 * written before the yes, and the trail names an agent. The resolver is a
 * stand-in for the agent block's own (`resolveAgent` in server/index.ts), and
 * it records what it was asked, so the scope and the kind each route asks for
 * are asserted and not assumed. The capability gate is the real one.
 *
 * The example draft the brief hands an agent is held to the same gate a real
 * draft passes, outside the database block, so it is checked on every run. So
 * is what the pair answers while the map module is off or in preview: the
 * module gate there is the real one, and only the rows are made up.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import express from "express";
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { CapabilityCtx } from "../../shared/capabilities";
import { DRAFT_SCENE_VERSION, draftSceneProblems } from "../../shared/mapFromMasterplan";
import { switchVerdict } from "../../shared/moduleSwitch";
import type { ModuleLifecycle } from "../../shared/modules";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { keepMasterplan } from "../lib/mapMasterplan";
import { getDraft, publishScene, saveDraft } from "../lib/mapScene";
import { loadModuleSettings, requireModule, wireModuleAuth } from "../lib/modules";
import { DRAFT_RULES, exampleDraft, register } from "./agentMap";

/** The map's stored lifecycle, set the way boot reads it: one module_settings row, or none. */
async function mapIs(lifecycle: ModuleLifecycle | null) {
  const rows = lifecycle ? [{ module_id: "map", lifecycle, config: null, updated_at: null }] : [];
  await loadModuleSettings({ query: async () => [rows, []] } as any);
}

describe("what the brief hands an agent", () => {
  it("carries an example the gate accepts, at the version the gate wants", () => {
    expect(draftSceneProblems(exampleDraft())).toEqual([]);
    expect((exampleDraft() as any).map_scene.version).toBe(DRAFT_SCENE_VERSION);
  });

  it("says the lines a generator keeps, plainly", () => {
    expect(DRAFT_RULES.join("\n")).toMatch(/Draw only what the masterplan shows/);
    expect(DRAFT_RULES.join("\n")).toMatch(/Nothing you send is live/);
  });
});

const MAP_MAKER: CapabilityCtx = { stageIndex: 0, stageIndexOf: () => 1e9, roleCapabilities: ["map.edit"] };
const MEMBER: CapabilityCtx = { stageIndex: 0, stageIndexOf: () => 1e9, roleCapabilities: [] };

/**
 * THE PAIR FOLLOWS THE MAP MODULE. Nothing here needs a database: the gate
 * reads settings loaded as boot loads them, and the pool is a stand-in that
 * keeps every statement it is sent, so "nothing was read or written" is a list
 * with nothing in it.
 */
describe("the agent's map routes follow the map module", () => {
  const CLOSED = { status: 404, body: { error: "module_disabled", module: "map" } };
  const BRIEF = "/api/agent/v1/map";
  const DRAFT = "/api/agent/v1/map/draft";
  const statements: string[] = [];
  let server: http.Server;
  let base = "";
  let ctx: CapabilityCtx = MAP_MAKER;
  let adminCheckFails = false;

  /** A village that has published nothing and keeps no draft. */
  const pool = {
    query: async (sql: string) => {
      statements.push(sql);
      return [/MAX\(version\)/.test(sql) ? [{ v: 0 }] : [], []];
    },
  };

  beforeAll(async () => {
    // The gate's questions, answered from the session on the request. A `vat_` token answers
    // neither, so a gate asked before the resolver would call every agent a stranger.
    wireModuleAuth({
      isAdmin: async (req) => {
        if (adminCheckFails) throw new Error("the admin check could not be read");
        return req.headers.authorization === "Bearer session-admin";
      },
      isAuthed: async (req) => String(req.headers.authorization).startsWith("Bearer session-"),
      meterUserId: () => null,
    });
    const app = express();
    app.use(express.json({ limit: "8mb" }));
    // The web's own mount, beside the pair, so one case can hold the two answers to each other.
    app.use("/api/map", requireModule("map"));
    app.get("/api/map/draft", (_req, res) => void res.json({ served: true }));
    register(app, {
      // The real resolver puts the holder's own session on the request; so does this one.
      resolveAgent: async (req, res) => {
        const who = /^Bearer vat_(.+)$/.exec(String(req.headers.authorization))?.[1];
        if (!who) {
          res.status(401).json({ error: "auth_required" });
          return null;
        }
        req.headers.authorization = `Bearer session-${who}`;
        return { row: { id: "atk-1", prefix: "vat_abc123" } as any, user: { id: who } };
      },
      capabilityCtx: async () => ctx,
      getPool: () => pool as any,
      confirmSecret: randomBytes(24).toString("hex"),
    });
    app.use(((_err, _req, res, _next) => void res.status(500).json({ error: "server" })) as express.ErrorRequestHandler);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("the test server did not report a port");
    base = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    ctx = MAP_MAKER;
    adminCheckFails = false;
    statements.length = 0;
  });

  const call = async (method: string, url: string, bearer: string | null, body?: unknown) => {
    const res = await fetch(`${base}${url}`, { // module-review-ok: this suite's own loopback server, not an outbound call
      method,
      headers: { "Content-Type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as any };
  };

  it.each([["no row", null], ["a row that says off", "off"]] as const)(
    "answers the module's own 404 while the map is off (%s), to an admin's agent too, and touches no data",
    async (_label, lifecycle) => {
      await mapIs(lifecycle);
      for (const who of ["vat_admin", "vat_maphand"]) {
        expect(await call("GET", BRIEF, who), who).toEqual(CLOSED);
        expect(await call("POST", DRAFT, who, { scene: exampleDraft() }), who).toEqual(CLOSED);
      }
      // The module answers before the power does, so this is the 404 and never `map_edit_required`.
      ctx = MEMBER;
      expect(await call("GET", BRIEF, "vat_member")).toEqual(CLOSED);
      expect(statements).toEqual([]);
    },
  );

  it("lets an admin's agent draft in preview, and answers any other holder as if the map were off", async () => {
    await mapIs("preview");
    expect(await call("GET", BRIEF, "vat_maphand")).toEqual(CLOSED);
    expect(await call("POST", DRAFT, "vat_maphand", { scene: exampleDraft() })).toEqual(CLOSED);
    expect(statements).toEqual([]);
    const brief = await call("GET", BRIEF, "vat_admin");
    expect(brief.status).toBe(200);
    expect(brief.body.live).toEqual({ version: 0 });
    expect((await call("POST", DRAFT, "vat_admin", { scene: exampleDraft() })).status).toBe(202);
  });

  it.each(["members", "public"] as const)("serves anyone who may draft the land while the map is open (%s)", async (lifecycle) => {
    await mapIs(lifecycle);
    expect((await call("GET", BRIEF, "vat_maphand")).status).toBe(200);
    expect((await call("POST", DRAFT, "vat_maphand", { scene: exampleDraft() })).status).toBe(202);
  });

  it("opens and closes with the web's own map routes, for the same person", async () => {
    for (const lifecycle of [null, "off", "preview", "members", "public"] as const) {
      await mapIs(lifecycle);
      for (const who of ["admin", "maphand"]) {
        const web = await call("GET", "/api/map/draft", `session-${who}`);
        const agent = await call("GET", BRIEF, `vat_${who}`);
        expect(agent.status, `${who} while the map is ${lifecycle ?? "unset"}`).toBe(web.status);
        if (web.status !== 200) expect(agent.body).toEqual(web.body);
      }
    }
  });

  it("keeps nothing when the map closes between the two calls, and keeps it once it is open again", async () => {
    await mapIs("public");
    const scene = exampleDraft();
    const first = await call("POST", DRAFT, "vat_maphand", { scene });
    const yes = { scene, confirm: true, confirmToken: first.body.confirmToken, echo: first.body.echo };
    await mapIs("off");
    statements.length = 0;
    expect(await call("POST", DRAFT, "vat_maphand", yes)).toEqual(CLOSED);
    expect(statements).toEqual([]);
    // The refused call spent nothing: the founder's yes still stands.
    await mapIs("public");
    expect((await call("POST", DRAFT, "vat_maphand", yes)).status).toBe(200);
    expect(statements.some((sql) => /INSERT INTO map_scene_drafts/.test(sql))).toBe(true);
  });

  it("asks for a live token before it says anything about the module", async () => {
    await mapIs("off");
    expect((await call("GET", BRIEF, null)).status).toBe(401);
    expect((await call("POST", DRAFT, null, { scene: exampleDraft() })).status).toBe(401);
  });

  it("still refuses a holder who may not draft the land while the map is open", async () => {
    await mapIs("public");
    ctx = MEMBER;
    const brief = await call("GET", BRIEF, "vat_maphand");
    expect(brief.status).toBe(403);
    expect(brief.body.error).toBe("map_edit_required");
  });

  it("answers an error, and never hangs, when the gate itself fails", async () => {
    await mapIs("preview");
    adminCheckFails = true;
    expect((await call("GET", BRIEF, "vat_admin")).status).toBe(500);
    expect(statements).toEqual([]);
  });

  const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8").replace(/\s+/g, " ");
  const SKILL = "docs/skills/village-map/SKILL.md";
  const METHOD = "docs/MAP_FROM_A_MASTERPLAN.md";

  it("is what the skill, the OpenAPI document, the overview and the method tell an agent, off and in preview", () => {
    const paths = JSON.parse(read("docs/skills/references/openapi.json")).paths;
    for (const answers of [paths[BRIEF].get.responses, paths[DRAFT].post.responses]) {
      expect(answers["404"].description).toContain("module_disabled: the map module is off, or in preview and the holder is not an admin");
    }
    const skill = read(SKILL);
    expect(skill).toContain(JSON.stringify(CLOSED.body).replace(/([:,])/g, "$1 "));
    expect(skill).toContain("the module is off, or it is in preview, where only an admin and an admin's agent can use it");
    const overview = read("docs/VILLAGE_OVERVIEW.md");
    expect(overview).toContain("the two map routes answer `404` while their module is off");
    expect(overview).toContain("While a module is in preview, they answer an admin's token and give every other token the same `404`");
    const method = read(METHOD);
    expect(method).toContain("While it is off, each answers `404 module_disabled`");
    expect(method).toContain("In preview they answer an admin and an admin's agent");
  });

  it("names who can open the map before the launch and after it, as the switch itself decides", () => {
    // Off to preview, asked by an admin who does not hold the power, and then by somebody who does.
    const opens = (launched: boolean, admin: boolean, holder: boolean) =>
      switchVerdict({ launched, admin, holder, from: "off", to: "preview", moduleId: "map" }).ok;
    expect([opens(false, true, false), opens(true, true, false), opens(true, false, true)]).toEqual([true, false, true]);
    const skill = read(SKILL);
    expect(skill).toContain("Before the village launches, an admin opens it in Admin, Modules.");
    expect(skill).toContain("After the launch, whoever holds the power to switch modules opens it, or the village votes on it");
    const method = read(METHOD);
    expect(method).toContain("Before the village launches, an admin opens the module.");
    expect(method).toContain("After the launch, opening it, even to preview, takes whoever holds the power to switch modules, or a village vote.");
  });
});

describe.skipIf(!testDbConfigured())("the agent's map routes", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  /** Who the stand-in resolver says holds the token, and with what context. */
  let holder: { id: string } | null = { id: "founder-1" };
  let ctx: CapabilityCtx = MAP_MAKER;
  const resolverAsked: { scope: string; kind: string }[] = [];

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    const app = express();
    app.use(express.json({ limit: "8mb" }));
    register(app, {
      resolveAgent: async (_req, res, scope, kind) => {
        resolverAsked.push({ scope, kind });
        if (!holder) {
          res.status(401).json({ error: "auth_required" });
          return null;
        }
        return { row: { id: "atk-1", prefix: "vat_abc123" } as any, user: holder };
      },
      capabilityCtx: async () => ctx,
      getPool: () => pool as any,
      // A fresh secret each run: the two calls only have to share one, and no literal secret sits in the code.
      confirmSecret: randomBytes(24).toString("hex"),
    });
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

  beforeEach(async () => {
    await mapIs("public"); // the module's states are the block above; here the map is open
    holder = { id: "founder-1" };
    ctx = MAP_MAKER;
    resolverAsked.length = 0;
    await pool.query("DELETE FROM map_scene_revisions"); // module-review-ok: resetting the scratch schema this suite provisioned, between cases
    await pool.query("DELETE FROM map_scene_drafts"); // module-review-ok: resetting the scratch schema this suite provisioned, between cases
    await pool.query("DELETE FROM app_config WHERE config_key = 'map-masterplan'"); // module-review-ok: resetting the scratch schema this suite provisioned, between cases
    await pool.query("DELETE FROM health_events WHERE kind = 'map_draft'"); // module-review-ok: resetting the scratch schema this suite provisioned, between cases
  });

  const call = async (method: string, url: string, body?: unknown) => {
    const res = await fetch(`${base}${url}`, { // module-review-ok: this suite's own loopback server, not an outbound call
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as any };
  };
  const drafts = async () => {
    const [rows] = await pool.query<any[]>("SELECT user_id, scene, base_version FROM map_scene_drafts"); // module-review-ok: every holder's row, read back from the scratch schema this suite provisioned; getDraft reads one holder, and "nothing was written" means by anybody
    return rows;
  };
  const sha = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

  describe("who may", () => {
    it("asks the agent block's resolver for map.draft, as a read and as a write", async () => {
      await call("GET", "/api/agent/v1/map");
      await call("POST", "/api/agent/v1/map/draft", { scene: exampleDraft() });
      expect(resolverAsked).toEqual([{ scope: "map.draft", kind: "read" }, { scope: "map.draft", kind: "write" }]);
    });

    it("answers what the resolver answers when there is no holder", async () => {
      holder = null;
      expect((await call("GET", "/api/agent/v1/map")).status).toBe(401);
      expect((await call("POST", "/api/agent/v1/map/draft", { scene: exampleDraft() })).status).toBe(401);
      expect(await drafts()).toEqual([]);
    });

    it("refuses a holder who may not draft the land, and writes nothing", async () => {
      ctx = MEMBER;
      const brief = await call("GET", "/api/agent/v1/map");
      expect(brief.status).toBe(403);
      expect(brief.body.error).toBe("map_edit_required");
      const sent = await call("POST", "/api/agent/v1/map/draft", { scene: exampleDraft(), confirm: true });
      expect(sent.status).toBe(403);
      expect(await drafts()).toEqual([]);
    });
  });

  describe("the brief", () => {
    it("hands over the method, the schema, the rules and where to send the draft", async () => {
      const { status, body } = await call("GET", "/api/agent/v1/map");
      expect(status).toBe(200);
      expect(body.method).toMatch(/^# /);
      expect(body.rules).toEqual([...DRAFT_RULES]);
      expect(body.schema.version).toBe(DRAFT_SCENE_VERSION);
      expect(body.schema.world).toEqual({ w: 2400, h: 1600 });
      expect(body.schema.archetypes).toContain("greenhouse");
      expect(body.schema.emptyBlocks).toContain("quests");
      expect(body.live).toEqual({ version: 0 });
      expect(body.draft).toBeNull();
      expect(body.masterplan).toBeNull();
      expect(body.ground).toMatchObject({ configured: false, spanM: null, centre: null, seedFrame: false });
      expect(body.submit).toEqual({ method: "POST", url: `${base}/api/agent/v1/map/draft` });
      expect(body.reviewUrl).toBe(`${base}/map`);
    });

    it("hands over the masterplan as a link on this village", async () => {
      await keepMasterplan(pool as any, {
        url: "/api/uploads/masterplan-1790000000000-abcde.pdf", filename: "masterplan-1790000000000-abcde.pdf",
        originalName: "Plan.pdf", kind: "pdf", mimeType: "application/pdf", bytes: 2048, width: null, height: null,
        uploadedBy: "founder-1", uploadedAt: "2026-10-02T10:00:00.000Z",
      });
      const { body } = await call("GET", "/api/agent/v1/map");
      expect(body.masterplan).toMatchObject({ url: `${base}/api/uploads/masterplan-1790000000000-abcde.pdf`, kind: "pdf", originalName: "Plan.pdf" });
      expect(body.masterplan.uploadedBy, "who uploaded it is not the agent's business").toBeUndefined();
    });
  });

  describe("the two calls", () => {
    it("refuses a draft that breaks the rules, says every reason, and writes nothing", async () => {
      const bad = exampleDraft() as any;
      bad.quests = [{ title: "Invented quest" }];
      bad.map_structures[0].origin_story = "Raised in nine days.";
      const { status, body } = await call("POST", "/api/agent/v1/map/draft", { scene: bad, confirm: true });
      expect(status).toBe(400);
      expect(body.error).toBe("draft_refused");
      expect(body.problems).toEqual([
        expect.stringMatching(/origin_story must be empty/),
        expect.stringMatching(/quests must be empty/),
      ]);
      expect(await drafts()).toEqual([]);
    });

    it("echoes first and writes nothing, then keeps the exact text after the yes, forked from live", async () => {
      const text = JSON.stringify(exampleDraft());
      const first = await call("POST", "/api/agent/v1/map/draft", { scene: text });
      expect(first.status).toBe(202);
      expect(first.body.echo).toEqual({ sceneSha256: sha(text), buildings: 1, features: 2, flows: 0, changes: 3, liveVersion: 0, replaces: null });
      expect(await drafts(), "nothing before the yes").toEqual([]);

      const second = await call("POST", "/api/agent/v1/map/draft", {
        scene: text, confirm: true, confirmToken: first.body.confirmToken, echo: first.body.echo,
      });
      expect(second.status).toBe(200);
      expect(second.body.success).toBe(true);
      const kept = await getDraft(pool as any, "founder-1");
      expect(kept?.scene).toBe(text);
      expect(kept?.baseVersion).toBe(0);
      const [trail] = await pool.query<any[]>("SELECT text, actor_kind, audience FROM health_events WHERE kind = 'map_draft'"); // module-review-ok: the stored row, read back raw from the scratch schema this suite provisioned; recentEvents filters on audience and normalises actor_kind, the two facts asserted here
      expect(trail).toEqual([{ text: "kept a drafted map from their agent (vat_abc123...): 1 buildings, 2 features", actor_kind: "agent", audience: "admin" }]);
    });

    it("keeps one draft per yes: the same token sent again is refused even when the echo matches", async () => {
      const text = JSON.stringify(exampleDraft());
      const first = await call("POST", "/api/agent/v1/map/draft", { scene: text });
      const yes = { scene: text, confirm: true, confirmToken: first.body.confirmToken, echo: first.body.echo };
      expect((await call("POST", "/api/agent/v1/map/draft", yes)).status).toBe(200);
      // The founder throws the draft away, so the echo reads exactly as it did: only the spent token stands in the way.
      await pool.query("DELETE FROM map_scene_drafts"); // module-review-ok: the founder discarding the draft, in the scratch schema this suite provisioned
      const replay = await call("POST", "/api/agent/v1/map/draft", yes);
      expect(replay.status).toBe(409);
      expect(replay.body.error).toBe("spent");
      expect(await drafts(), "the replay kept nothing").toEqual([]);
    });

    it("hashes an object the way it hashes its text, so either form confirms", async () => {
      const scene = exampleDraft();
      const asObject = await call("POST", "/api/agent/v1/map/draft", { scene });
      expect(asObject.body.echo.sceneSha256).toBe(sha(JSON.stringify(scene)));
      const done = await call("POST", "/api/agent/v1/map/draft", {
        scene, confirm: true, confirmToken: asObject.body.confirmToken, echo: asObject.body.echo,
      });
      expect(done.status).toBe(200);
    });

    it("refuses a yes carried over to a different scene", async () => {
      const first = await call("POST", "/api/agent/v1/map/draft", { scene: exampleDraft() });
      const other = exampleDraft() as any;
      other.map_structures[0].name = "Another Hall";
      const second = await call("POST", "/api/agent/v1/map/draft", {
        scene: other, confirm: true, confirmToken: first.body.confirmToken, echo: first.body.echo,
      });
      expect(second.status).toBe(409);
      expect(second.body.error).toBe("echo_mismatch");
      expect(await drafts()).toEqual([]);
    });

    it("refuses a yes given by another holder's agent", async () => {
      const first = await call("POST", "/api/agent/v1/map/draft", { scene: exampleDraft() });
      holder = { id: "someone-else" };
      const second = await call("POST", "/api/agent/v1/map/draft", {
        scene: exampleDraft(), confirm: true, confirmToken: first.body.confirmToken, echo: first.body.echo,
      });
      expect(second.status).toBe(409);
      expect(second.body.error).toBe("wrong_holder");
      expect(await drafts()).toEqual([]);
    });

    it("says when it would replace work the founder has in progress, and refuses if that work moved before the yes", async () => {
      const mine = JSON.stringify({ ...exampleDraft(), map_edits: [{ seq: 1, actor: "founder", action: "rename", target: "structure:x", at: "2026-10-01T00:00:00.000Z" }] });
      await saveDraft(pool as any, "founder-1", mine, 0);
      const first = await call("POST", "/api/agent/v1/map/draft", { scene: exampleDraft() });
      expect(first.body.echo.replaces).toMatchObject({ buildings: 1, changes: 1 });
      expect(first.body.message).toMatch(/REPLACES the unpublished draft/);
      // The founder keeps working between the two calls.
      await saveDraft(pool as any, "founder-1", mine.replace("2026-10-01", "2026-10-02"), 0);
      const second = await call("POST", "/api/agent/v1/map/draft", {
        scene: exampleDraft(), confirm: true, confirmToken: first.body.confirmToken, echo: first.body.echo,
      });
      expect(second.status).toBe(409);
      expect((await getDraft(pool as any, "founder-1"))?.scene, "the founder's newer work is untouched").toContain("2026-10-02");
    });

    it("forks from the live version on a village that has published", async () => {
      const live = await publishScene(pool as any, { scene: JSON.stringify(exampleDraft()), baseVersion: 0, actorUserId: "founder-1" });
      expect(live.ok).toBe(true);
      const first = await call("POST", "/api/agent/v1/map/draft", { scene: exampleDraft() });
      expect(first.body.echo.liveVersion).toBe(1);
      const second = await call("POST", "/api/agent/v1/map/draft", {
        scene: exampleDraft(), confirm: true, confirmToken: first.body.confirmToken, echo: first.body.echo,
      });
      expect(second.status).toBe(200);
      expect((await getDraft(pool as any, "founder-1"))?.baseVersion).toBe(1);
    });

    it("refuses a scene that is not JSON, and a missing one, writing nothing", async () => {
      expect((await call("POST", "/api/agent/v1/map/draft", { scene: "{not json" })).body.error).toBe("scene_not_json");
      expect((await call("POST", "/api/agent/v1/map/draft", {})).body.error).toBe("scene_required");
      expect(await drafts()).toEqual([]);
    });
  });
});
