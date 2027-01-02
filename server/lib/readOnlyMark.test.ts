/**
 * A READ MADE FOR admin_read WRITES NOTHING (server/lib/readOnlyMark.ts), held over real HTTP against a guarded pool
 * that records what reached it: a GET whose handler writes is stopped and says so, also when the handler swallows the
 * failure or asks this server again; a rate limit still counts; and a request without the mark is as it was.
 */
import fs from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import path from "node:path";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { guardPool, readOnlyReason } from "../db/readOnlyRequest";
import { limitState } from "../repos/rateHits";
import { carriedReadOnlyHeaders, carryWriteRefused, readOnlyHeaders, readOnlyMark, writeWasRefused } from "./readOnlyMark";

const ran: string[] = [];
const conn = {
  query: async (sql: string) => {
    ran.push(sql);
    return [/GET_LOCK/.test(sql) ? [{ ok: 1 }] : [{ n: 0 }], []];
  },
  release() {},
};
const pool = guardPool({ query: conn.query, getConnection: async () => ({ ...conn }) }) as any;

let server: Server;
let base = "";

beforeAll(async () => {
  const app = express();
  app.use(readOnlyMark());
  app.get("/reads", async (_req, res) => {
    await pool.query("SELECT 1"); // module-review-ok: a fake pool that only records the words it was sent
    res.json({ marked: readOnlyReason() !== null });
  });
  app.get("/writes", async (_req, res) => {
    try {
      await pool.query("UPDATE rooms SET closed = 1"); // module-review-ok: a fake pool that only records the words it was sent
      res.json({ ok: true });
    } catch {
      res.status(500).json({ error: "failed" });
    }
  });
  // A handler that swallows the failure and answers anyway, as a record of a read does.
  app.get("/swallows", async (_req, res) => {
    await pool.query("INSERT INTO health_events (id) VALUES (1)").catch(() => undefined); // module-review-ok: a fake pool that only records the words it was sent
    res.json({ ok: true });
  });
  app.get("/limited", async (_req, res) => {
    res.json({ state: await limitState(pool, "b", 5, 1000) });
  });
  app.get("/asks-again", async (_req, res) => {
    const r = await fetch(`${base}/swallows`, { headers: carriedReadOnlyHeaders() }); // module-review-ok: this suite's own loopback server, not an outbound call
    carryWriteRefused(r.headers);
    res.json(await r.json());
  });
  server = await new Promise<Server>((done) => {
    const s = app.listen(0, "127.0.0.1", () => done(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((done) => void server.close(() => done())));
beforeEach(() => void (ran.length = 0));

const marked = (p: string, method = "GET") => fetch(`${base}${p}`, { method, headers: readOnlyHeaders() }); // module-review-ok: this suite's own loopback server, not an outbound call
const writes = () => ran.filter((s) => /^(INSERT|UPDATE|DELETE)/.test(s));

describe("a read that only reads", () => {
  it("answers a handler that reads, with no word of a write", async () => {
    const r = await marked("/reads");
    expect([r.status, writeWasRefused(r.headers), await r.json()]).toEqual([200, false, { marked: true }]);
  });

  it("is set by this server alone: the same header from a caller changes nothing, and the record is written", async () => {
    for (const value of ["1", "", "true", "0".repeat(64), "é".repeat(64), `${readOnlyHeaders()["x-village-read-only"]}0`]) {
      ran.length = 0;
      const r = await fetch(`${base}/swallows`, { headers: { "x-village-read-only": Buffer.from(value, "utf8").toString("latin1") } }); // module-review-ok: this suite's own loopback server, not an outbound call
      expect([value, r.status, writeWasRefused(r.headers), writes().length]).toEqual([value, 200, false, 1]);
    }
  });

  it("stops a handler that writes and says so, for GET and for HEAD, also when the handler answers anyway", async () => {
    for (const method of ["GET", "HEAD"]) {
      for (const p of ["/writes", "/swallows"]) {
        const r = await marked(p, method);
        expect([method, p, writeWasRefused(r.headers)]).toEqual([method, p, true]);
      }
    }
    expect(writes()).toEqual([]);
  });

  it("holds a route that asks this server again to the same rule", async () => {
    const r = await marked("/asks-again");
    expect(writeWasRefused(r.headers)).toBe(true);
    expect(writes()).toEqual([]);
  });

  it("still counts a rate limit, so a marked read spends its limits like any other", async () => {
    const r = await marked("/limited");
    expect([writeWasRefused(r.headers), await r.json()]).toEqual([false, { state: "under" }]);
    expect(writes().filter((s) => s.startsWith("INSERT INTO rate_hits"))).toHaveLength(1);
  });

  it("changes nothing for a request without the mark", async () => {
    for (const p of ["/writes", "/swallows", "/asks-again"]) {
      const r = await fetch(`${base}${p}`); // module-review-ok: this suite's own loopback server, not an outbound call
      expect([p, r.status, writeWasRefused(r.headers)]).toEqual([p, 200, false]);
    }
    expect(writes()).toHaveLength(3);
    expect(await (await fetch(`${base}/reads`)).json()).toEqual({ marked: false }); // module-review-ok: this suite's own loopback server, not an outbound call
  });
});

describe("the server's own wiring", () => {
  const read = (p: string) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

  it("mounts the mark ahead of the gates and of every route the connector may call", () => {
    const src = read("index.ts");
    const at = src.indexOf("app.use(readOnlyMark())");
    expect(at).toBeGreaterThan(0);
    expect(src.indexOf("registerPeopleLock(app")).toBeGreaterThan(at);
    const before = [...src.matchAll(/\bapp\.get\(\s*"(\/api\/[^"]+)"/g)].filter((m) => m.index! < at).map((m) => m[1]);
    expect(before).toEqual([]);
  });

  it("the sessions list and one session settle nothing in a marked read, so both still answer", () => {
    const src = read("routes/liveSessions.ts");
    expect(src).toMatch(/if \(!readOnlyReason\(\)\) \{\s*await closeStaleRooms\(pool, ctx, notices\);[\s\S]{0,200}await reconcileLibrary\(pool\);\s*\}/);
    expect(src).toMatch(/if \(!found \|\| readOnlyReason\(\) \|\|/);
  });
});
