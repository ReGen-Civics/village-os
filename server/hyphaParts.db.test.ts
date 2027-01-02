/**
 * HOW EACH PART OF THE HYPHA MODULE STANDS, read from a scratch schema's own
 * settings and links, and the module's readiness that follows from it.
 */
import mysql from "mysql2/promise";
import express from "express";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { partInUse, type HyphaPart, type HyphaPartId } from "../shared/hyphaParts";
import { MODULES_BY_ID } from "../shared/modules";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "./db/testDb";
import { hyphaParts } from "./lib/hypha/parts";
import { attachModuleReadiness, loadModuleSettings } from "./lib/modules";
import { setVariable } from "./lib/variables";
import { register } from "./routes/hyphaParts";

const DIALS = {
  "hypha.org_url": "", "hypha.space_id": "", "hypha.tokens_home": "village", "hypha.bridge_mode": "off", "hypha.bridge_paused": "false",
  "hypha.decisions_home": "village", "hypha.people": "off", "hypha.seal": "off", "hypha.signals": "off", "hypha.delivery": "people", "governance.default_method": "custom",
};

describe.skipIf(!testDbConfigured)("the parts, from the village's own tables", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  const set = async (dials: Partial<Record<keyof typeof DIALS, string>>) => { for (const [k, v] of Object.entries(dials)) await setVariable(pool, k, v!); };
  const part = async (id: HyphaPartId, hasKey = false): Promise<HyphaPart> => (await hyphaParts(pool, () => hasKey)).find((p) => p.id === id)!;
  const link = (slug: string, home: string, state: string) =>
    pool.query("INSERT INTO hypha_links (token_slug, home, state) VALUES (?,?,?)", [slug, home, state]); // module-review-ok: fixture SQL against the S5 scratch schema

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db); // module-review-ok: the S5 scratch-schema harness pool
    attachModuleReadiness(() => pool);
  }, 180_000);
  afterAll(async () => { await pool?.end(); await db?.drop(); });
  beforeEach(async () => {
    await pool.query("DELETE FROM hypha_links"); // module-review-ok: fixture SQL against the S5 scratch schema
    await pool.query("DELETE FROM hypha_token_bindings"); // module-review-ok: fixture SQL against the S5 scratch schema
    await set(DIALS);
  });

  it("a village that chose nothing uses nothing and waits for nothing", async () => {
    const all = await hyphaParts(pool, () => false);
    expect(all.filter(partInUse)).toEqual([]);
    expect(all.flatMap((p) => p.needs)).toEqual([]);
  });

  it("tokens: names each thing still missing, and stops asking once it is there", async () => {
    await set({ "hypha.tokens_home": "both" });
    expect(await part("tokens")).toMatchObject({ choice: "both", needs: ["number", "link", "live"] });
    await link("sun", "both", "pending");
    expect((await part("tokens")).needs, "a planned token is not a linked one").toContain("link");
    await pool.query("UPDATE hypha_links SET state = 'linked'"); // module-review-ok: fixture SQL against the S5 scratch schema
    await set({ "hypha.bridge_mode": "shadow" });
    expect((await part("tokens")).needs, "a linked token carries its own space, and practice is not live").toEqual(["live"]);
    await set({ "hypha.bridge_mode": "live", "hypha.bridge_paused": "true" });
    expect((await part("tokens")).needs).toEqual(["paused"]);
    await set({ "hypha.bridge_paused": "false" });
    expect((await part("tokens")).needs).toEqual([]);
    await pool.query("UPDATE hypha_links SET state = 'quarantined'"); // module-review-ok: fixture SQL against the S5 scratch schema
    expect((await part("tokens")).needs).toEqual(["stopped"]);
  });

  it("tokens: what a token already does counts over where a new one would start", async () => {
    await link("sun", "both", "linked");
    expect(await part("tokens")).toMatchObject({ choice: "both" });
    await link("moon", "hypha", "linked");
    expect(await part("tokens")).toMatchObject({ choice: "hypha" });
    await pool.query("UPDATE hypha_links SET home = 'village'"); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(await part("tokens")).toEqual({ id: "tokens", choice: "village", needs: [] });
  });

  it("decisions: both settings say where, and both need the space", async () => {
    await set({ "hypha.decisions_home": "both" });
    expect(await part("decisions")).toEqual({ id: "decisions", choice: "both", needs: ["address", "number"] });
    await set({ "governance.default_method": "hypha", "hypha.decisions_home": "village", "hypha.org_url": "https://app.hypha.earth/en/dho/river", "hypha.space_id": "42" });
    expect(await part("decisions")).toEqual({ id: "decisions", choice: "hypha", needs: [] });
    await set({ "hypha.org_url": "https://app.hypha.earth/river" });
    expect((await part("decisions")).needs, "an address that names no space is no address").toEqual(["address"]);
  });

  it("people: on by itself is said, and is not a choice", async () => {
    await set({ "hypha.decisions_home": "both" });
    expect(await part("people")).toEqual({ id: "people", choice: "on", byItself: true, needs: [] });
    await set({ "hypha.people": "on" });
    expect(await part("people")).toEqual({ id: "people", choice: "on", needs: [] });
  });

  it("signals wait for the address and the key; automatic delivery for a contract that was started", async () => {
    await set({ "hypha.signals": "on", "hypha.delivery": "automatic" });
    expect((await part("signals")).needs).toEqual(["address", "key"]);
    expect((await part("signals", true)).needs).toEqual(["address"]);
    expect(await part("automatic")).toMatchObject({ choice: "automatic", needs: ["contract"] });
  });

  it("signals: a key Hypha refused, or a note that gave up, is something to look at until it goes", async () => {
    await set({ "hypha.signals": "on", "hypha.org_url": "https://app.hypha.earth/en/dho/river" });
    const row = (state: string, error: string | null) =>
      pool.query("REPLACE INTO hypha_signals (id, source_key, kind, state, last_error) VALUES ('sig-1','decision:b1','decision',?,?)", [state, error]); // module-review-ok: fixture SQL against the S5 scratch schema
    for (const [state, error, needs] of [["waiting", "status:401", ["refused"]], ["waiting", "no-answer", []], ["gave_up", "status:400", ["refused"]], ["sent", null, []]] as const) {
      await row(state, error);
      expect((await part("signals", true)).needs, `${state} ${error}`).toEqual(needs);
    }
    await pool.query("DELETE FROM hypha_signals"); // module-review-ok: fixture SQL against the S5 scratch schema
  });

  it("the module's readiness follows the parts, and points at what is missing first", async () => {
    const ready = () => MODULES_BY_ID.hypha!.readiness!();
    expect(await ready()).toMatchObject({ ready: false, hint: "Choose what Hypha should do for this village first", target: { kind: "config", module: "hypha" } });
    await set({ "hypha.decisions_home": "both" });
    expect(await ready()).toMatchObject({ ready: false, target: { kind: "setting", key: "hypha.org_url" } });
    await set({ "hypha.org_url": "https://app.hypha.earth/en/dho/river" });
    expect(await ready()).toMatchObject({ ready: false, target: { kind: "setting", key: "hypha.space_id" } });
    await set({ "hypha.space_id": "42" });
    expect(await ready(), "no token contract is asked for").toMatchObject({ ready: true });
    await set(DIALS);
    await set({ "hypha.seal": "on" });
    expect(await ready(), "the books need no space").toMatchObject({ ready: true });
  });

  it("a village that set up the readings before the parts came stays ready", async () => {
    await set({ "hypha.org_url": "https://app.hypha.earth/en/dho/river" });
    await pool.query("INSERT INTO hypha_token_bindings (token_slug, contract_address, chain_name, chain_symbol, decimals, read_at, confirmed_by_user_id, confirmed_at) VALUES ('equity', ?, 'Shares', 'SHR', 18, NOW(), 'u-1', NOW())", ["0x" + "a1".repeat(20)]); // module-review-ok: fixture SQL against the S5 scratch schema
    expect(await MODULES_BY_ID.hypha!.readiness!()).toMatchObject({ ready: true });
  });

  it("answers an admin or a holder of token.mint with the module off, and nobody else", async () => {
    await pool.query("DELETE FROM module_settings"); // module-review-ok: fixture SQL against the S5 scratch schema
    await loadModuleSettings(pool);
    await set({ "hypha.org_url": "https://app.hypha.earth/en/dho/river" });
    const who = { admin: false, mint: false };
    const app = express();
    register(app, { getPool: () => pool, isAdmin: async () => who.admin, mayStillSee: async (_req: unknown, key: string) => key === "token.mint" && who.mint } as any);
    const server = app.listen(0);
    const ask = () => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/admin/hypha/parts`); // module-review-ok: the test's own server on loopback
    try {
      expect((await ask()).status).toBe(401);
      who.mint = true;
      expect((await ask()).status).toBe(200);
      Object.assign(who, { admin: true, mint: false });
      expect(await (await ask()).json()).toMatchObject({ moduleOn: false, open: false, spaceSlug: "river", parts: expect.arrayContaining([{ id: "books", choice: "off", needs: [] }]) });
    } finally {
      server.close();
    }
  });
});
