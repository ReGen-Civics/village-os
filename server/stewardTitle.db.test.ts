/**
 * MAKING A STEWARD, SCOPED AT THAT MOMENT (docs/POWER_SOURCES.md 2.4; the lead,
 * 28 Nov 2026: "when creating a new steward we can scope what powers they have
 * at that moment and they hold them until they pass them off").
 *
 * The pure scope first, then the real tables: the one transaction that writes a
 * title, its powers and their history; the door (a founder before the Game
 * starts, a vote after it, never an admin alone, never an agent); the proof
 * snapshot reading the new steward's powers through the title; and erasure
 * ending them. Every person here is invented.
 */
import http from "node:http";
import express from "express";
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HANDOVER_SET } from "../shared/capabilities";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { STEWARD_TITLE, STEWARD_TITLE_WORDS, makeSteward, stewardScope, stewardScopeAllowed, stewardsByTitle } from "./lib/stewardTitle";
import { readPowerSnapshot } from "./lib/powerSnapshot";
import { diffSnapshots, sourceKey } from "./lib/powerSnapshotDiff";
import { forgetTitlesAndGrantsOf } from "./repos/powerSources";
import { STEWARD_DOOR_WORDS, STEWARDS_PATH, register } from "./routes/stewardTitles";

describe("what a new steward may hold", () => {
  it("by default every hand-on power, less the veto and what the village holds", () => {
    const all = stewardScopeAllowed([]);
    expect(all).toEqual(HANDOVER_SET.filter((c) => c !== "steward.veto"));
    expect(stewardScopeAllowed(["cash.pay"])).not.toContain("cash.pay");
    const d = stewardScope(undefined, ["cash.pay"]);
    expect(d.ok && d.capabilities).toEqual(stewardScopeAllowed(["cash.pay"]));
  });

  it("a chosen list is exactly that list, in the platform's order", () => {
    const s = stewardScope(["org.seat", "library.keep", "library.keep"], []);
    expect(s.ok && s.capabilities).toEqual(HANDOVER_SET.filter((c) => c === "library.keep" || c === "org.seat"));
  });

  it("refuses the veto, a key that is not a hand-on power, a key the village holds, an empty list and a non-list", () => {
    expect(stewardScope(["steward.veto"], [])).toEqual({ ok: false, error: STEWARD_TITLE_WORDS.veto, code: "steward.vetoComesOnlyStewardRole" });
    expect(stewardScope(["ballot.vote"], [])).toEqual({ ok: false, error: STEWARD_TITLE_WORDS.notHandOn("ballot.vote") });
    expect(stewardScope(["cash.pay"], ["cash.pay"])).toEqual({ ok: false, error: STEWARD_TITLE_WORDS.villageHolds("cash.pay") });
    expect(stewardScope([], [])).toEqual({ ok: false, error: STEWARD_TITLE_WORDS.nonePicked, code: "steward.chooseLeastOnePowerLeave" });
    expect(stewardScope("all", [])).toEqual({ ok: false, error: STEWARD_TITLE_WORDS.notAList, code: "steward.sendPowersListKeysLeave" });
  });
});

const configured = testDbConfigured();

describe.skipIf(!configured)("a steward made on the real tables", () => {
  let db: TestDb;
  let pool: Pool;
  let server: http.Server;
  let base = "";
  let viewer: string | null = null;
  const q = (sql: string, args: unknown[] = []) => pool.query(sql, args); // module-review-ok: the suite's fixture helper onto the scratch schema it provisioned
  const PEOPLE: Record<string, { id: string; name: string; role: string; isExample?: boolean }> = {
    "u-ana": { id: "u-ana", name: "Ana Quill", role: "founder" },
    "u-rook": { id: "u-rook", name: "Rook Salt", role: "admin" },
    "u-ivo": { id: "u-ivo", name: "Ivo Lantern", role: "member" },
    "u-wren": { id: "u-wren", name: "Wren Alder", role: "member" },
    "u-fen": { id: "u-fen", name: "Iris Fen", role: "member" },
    "u-bot": { id: "u-bot", name: "Ops Agent", role: "member" },
  };
  const call = async (method: "GET" | "POST", body?: unknown) => {
    const r = await fetch(`${base}${STEWARDS_PATH}`, { // module-review-ok: this test IS the client, calling the server it booted itself
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: r.status, json: (await r.json()) as any };
  };

  beforeAll(async () => {
    db = await provisionTestDb({ gameStarted: false });
    pool = testPool(db, { connectionLimit: 4 });
    for (const p of Object.values(PEOPLE)) {
      await q("INSERT INTO users (id, name, email, password_hash, role, is_agent, membership_granted) VALUES (?,?,?,?,?,?,1)", [
        p.id, p.name, `${p.id}@example.invalid`, "x", p.role, p.id === "u-bot" ? 1 : null,
      ]);
    }
    const app = express();
    app.use(express.json());
    register(app, {
      getPool: () => pool,
      authedUser: async () => (viewer ? PEOPLE[viewer] ?? null : null),
      overLimit: async () => false,
      members: { byId: async (id: string) => PEOPLE[id] ?? null } as any,
    });
    server = app.listen(0);
    await new Promise<void>((r) => server.once("listening", () => r()));
    const addr = server.address();
    base = `http://127.0.0.1:${typeof addr === "object" && addr ? addr.port : 0}`;
  }, 180_000);

  afterAll(async () => {
    await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
    await pool?.end();
    await db?.drop();
  });

  it("only a founder makes a steward before the Game starts: never an admin alone, never somebody signed out", async () => {
    viewer = null;
    expect((await call("POST", { userId: "u-ivo", confirm: true })).status).toBe(401);
    viewer = "u-rook";
    expect(await call("POST", { userId: "u-ivo", confirm: true })).toEqual({ status: 403, json: { error: STEWARD_DOOR_WORDS.notFounder, code: "steward.beforeGameStartsFounderMakes" } });
    viewer = "u-ivo";
    expect((await call("POST", { userId: "u-ivo", confirm: true })).status).toBe(403);
    expect((await stewardsByTitle(pool)).length).toBe(0);
  });

  it("a founder makes a steward with a scope, recorded in one act, and the snapshot reads the powers through the title", async () => {
    const before = await readPowerSnapshot(pool);
    viewer = "u-ana";
    expect((await call("POST", { userId: "u-ivo" })).json).toEqual({ error: STEWARD_DOOR_WORDS.unconfirmed, code: "steward.confirmThenPersonHoldsEvery" });
    const made = await call("POST", { userId: "u-ivo", capabilities: ["library.keep", "org.seat"], reason: "keeps the library", confirm: true });
    expect(made.status, JSON.stringify(made.json)).toBe(200);
    expect(made.json.capabilities).toEqual(HANDOVER_SET.filter((c) => c === "library.keep" || c === "org.seat"));
    const [events]: any = await q("SELECT act, capability, source_ref, actor_user_id, reason FROM power_events WHERE user_id = 'u-ivo' ORDER BY capability");
    expect(events).toEqual([
      { act: "give", capability: "library.keep", source_ref: STEWARD_TITLE, actor_user_id: "u-ana", reason: "keeps the library" },
      { act: "give", capability: "org.seat", source_ref: STEWARD_TITLE, actor_user_id: "u-ana", reason: "keeps the library" },
    ]);
    const after = await readPowerSnapshot(pool);
    const d = diffSnapshots(before, after);
    // The named change, and nothing else: Ivo gains exactly the two powers, through the title.
    expect(d.gained).toEqual([
      { userId: "u-ivo", capability: "library.keep" },
      { userId: "u-ivo", capability: "org.seat" },
    ]);
    expect(d.lost).toEqual([]);
    const ivo = after.people.find((p) => p.userId === "u-ivo")!;
    expect(ivo.powers.find((x) => x.capability === "library.keep")?.sources.map(sourceKey)).toEqual([expect.stringMatching(/^title:steward@title-.* until taken away$/)]);
    expect(ivo.powers.find((x) => x.capability === "org.seat")?.counted).toBe(true);
    expect(after.disagreements).toEqual([]);
    const listed = await call("GET");
    expect(listed.json.stewards).toEqual([expect.objectContaining({ userId: "u-ivo", byVote: false, capabilities: ["library.keep", "org.seat"] })]);
  });

  it("left out, the list gives every power a steward may hold", async () => {
    viewer = "u-ana";
    const made = await call("POST", { userId: "u-wren", confirm: true });
    expect(made.status).toBe(200);
    expect(made.json.capabilities).toEqual(stewardScopeAllowed([]));
    const s = await readPowerSnapshot(pool);
    const wren = s.people.find((p) => p.userId === "u-wren")!;
    expect(wren.powers.find((x) => x.capability === "steward.veto")?.held ?? false).toBe(false);
    for (const c of stewardScopeAllowed([])) expect(wren.powers.find((x) => x.capability === c)?.held, c).toBe(true);
  });

  it("refuses an agent, a second title, and a person who is not here, and writes nothing", async () => {
    viewer = "u-ana";
    expect((await call("POST", { userId: "u-bot", confirm: true })).json).toEqual({ error: STEWARD_TITLE_WORDS.agent, code: "agent" });
    expect((await call("POST", { userId: "u-ivo", confirm: true })).json).toEqual({ error: STEWARD_TITLE_WORDS.already, code: "already" });
    expect((await call("POST", { userId: "u-nobody", confirm: true })).status).toBe(404);
    const [n]: any = await q("SELECT COUNT(*) AS n FROM person_titles WHERE user_id IN ('u-bot','u-nobody')");
    expect(Number(n[0].n)).toBe(0);
    // Two writers at once: the unique live slot lets one through.
    const [a, b] = await Promise.all([
      makeSteward(pool, { userId: "u-fen", givenBy: "u-ana", villageHeld: [] }),
      makeSteward(pool, { userId: "u-fen", givenBy: "u-ana", villageHeld: [] }),
    ]);
    expect([a.ok, b.ok].filter(Boolean).length).toBe(1);
    const [fen]: any = await q("SELECT COUNT(*) AS n FROM person_titles WHERE user_id = 'u-fen'");
    expect(Number(fen[0].n)).toBe(1);
  });

  it("after the Game starts the door is a village vote, for a founder too", async () => {
    await q("INSERT INTO app_config (config_key, value) VALUES ('game-start', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [JSON.stringify({ startedAt: "2026-11-01T00:00:00.000Z" })]);
    try {
      viewer = "u-ana";
      const r = await call("POST", { userId: "u-ivo", confirm: true });
      expect(r.status).toBe(409);
      expect(r.json).toMatchObject({ error: STEWARD_DOOR_WORDS.afterStart, ballots: ["role_seat"], roleId: "steward" });
    } finally {
      await q("DELETE FROM app_config WHERE config_key = 'game-start'");
    }
  });

  it("erasure ends a steward's title and powers and takes their words, and the act stays on the record", async () => {
    await forgetTitlesAndGrantsOf(pool, "u-ivo", "member left the village");
    const s = await readPowerSnapshot(pool);
    expect(s.people.find((p) => p.userId === "u-ivo")?.powers.some((x) => x.held) ?? false).toBe(false);
    const [rows]: any = await q("SELECT reason FROM power_events WHERE user_id = 'u-ivo'");
    expect(rows.length).toBe(2);
    expect(rows.every((r: any) => r.reason === null)).toBe(true);
    // The bystander keeps every power.
    expect(s.people.find((p) => p.userId === "u-wren")?.powers.find((x) => x.capability === "org.seat")?.held).toBe(true);
    // And may be made a steward again later: the live slot is free.
    expect((await makeSteward(pool, { userId: "u-ivo", givenBy: "u-ana", villageHeld: [] })).ok).toBe(true);
  });
});
