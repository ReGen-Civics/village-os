/**
 * THE BOOKING CALENDAR'S DOOR, ON A REAL SCHEMA (the lead, 30 Nov 2026): signed over the raw body, matched by the
 * proposal's ref AND its address, recorded once as a step of the review, and a booking before a shortlist recorded and
 * flagged, never silently taken.
 */
import crypto from "node:crypto";
import http from "node:http";
import express from "express";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { loadSecrets, putSecret } from "../lib/secrets";
import { CALENDAR_BOOKINGS_PATH, register } from "./calendarBookings";

const SECRET = "a-long-random-calendar-secret-for-the-test"; // module-review-ok: a test value for a scratch schema, never a real credential
const KEY = "6c".repeat(32);

describe.skipIf(!testDbConfigured())("the booking calendar's deliveries, on a real schema", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  let server: http.Server;
  let base = "";
  const prior = process.env.VILLAGE_SECRETS_KEY;
  const q = (sql: string, args: unknown[] = []) => pool.query<any[]>(sql, args).then(([rows]) => rows); // module-review-ok: fixture SQL on the scratch schema this suite provisioned

  const sign = (body: string, secret = SECRET) => crypto.createHmac("sha256", secret).update(body).digest("hex");
  const post = async (payload: unknown, headers: Record<string, string> | null = null) => {
    const body = JSON.stringify(payload);
    const res = await fetch(`${base}${CALENDAR_BOOKINGS_PATH}`, { method: "POST", // module-review-ok: this suite's own loopback server, not an outbound call
       headers: { "Content-Type": "application/json", ...(headers ?? { "x-village-signature": `sha256=${sign(body)}` }) }, body });
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  let n = 0;
  /** A confirmed proposal with its first conversation open, shortlisted or not. */
  const proposal = async (opts: { shortlisted: boolean; email?: string }) => {
    const id = `op-${crypto.randomBytes(10).toString("hex")}`;
    const email = opts.email ?? `cal-${++n}@example.test`;
    await q("INSERT INTO open_role_proposals (id, name, email, email_key, status, body_json, confirm_hash, created_at) VALUES (?, 'Ana Lee', ?, ?, 'confirmed', '{}', 'h', NOW())", [id, email, email]);
    await q("INSERT INTO application_steps (application_ref, kind, subject, stamped_at, detail_json) VALUES (?, 'confirmed', '', NOW(3), ?)", [id, JSON.stringify({ roleIds: ["r-ops"] })]);
    if (opts.shortlisted) await q("INSERT INTO application_steps (application_ref, kind, subject, stamped_at, detail_json) VALUES (?, 'shortlist', '', NOW(3), ?)", [id, JSON.stringify({ answer: "yes" })]);
    await q("INSERT INTO application_interviews (application_ref, position, interviewer_role_id, state, opened_at) VALUES (?, 1, 'r-ops', 'open', NOW(3))", [id]);
    return { id, email };
  };
  const booking = (ref: string, email: string, extra: Record<string, unknown> = {}) => ({ action: "booked", bookingId: `b-${ref}`, startsAt: "2030-01-15T15:00:00.000Z", email, ref, ...extra });
  const steps = (ref: string) => q("SELECT kind, actor_user_id, detail_json FROM application_steps WHERE application_ref = ? AND kind IN ('booked', 'unbooked') ORDER BY id", [ref]);
  const bookedAt = async (ref: string) => (await q("SELECT booked_at FROM application_interviews WHERE application_ref = ?", [ref]))[0]?.booked_at ?? null;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
    process.env.VILLAGE_SECRETS_KEY = KEY;
    await loadSecrets(pool);
    const app = express();
    register(app, { getPool: () => pool, clientIp: () => "203.0.113.7" } as any);
    app.use(express.json());
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  }, 180_000);

  afterAll(async () => {
    server?.close();
    await pool?.end();
    await db?.drop();
    if (prior === undefined) delete process.env.VILLAGE_SECRETS_KEY;
    else process.env.VILLAGE_SECRETS_KEY = prior;
  });

  it("answers 503 until the village sets the secret, and records nothing", async () => {
    const p = await proposal({ shortlisted: true });
    expect((await post(booking(p.id, p.email))).status).toBe(503);
    expect(await steps(p.id)).toEqual([]);
    await putSecret(pool, "calendar_booking_webhook_secret", SECRET, "test");
  });

  it("refuses a delivery that is not signed by the secret, in every way the same", async () => {
    const p = await proposal({ shortlisted: true });
    const body = booking(p.id, p.email);
    expect((await post(body, {})).status).toBe(401);
    expect((await post(body, { "x-village-signature": "sha256=" + "0".repeat(64) })).status).toBe(401);
    expect((await post(body, { "x-village-signature": `sha256=${sign(JSON.stringify(body), "another-secret")}` })).status).toBe(401);
    expect(await steps(p.id)).toEqual([]);
    // Cal.com's own header, the same HMAC as bare hex, is taken.
    expect((await post(body, { "x-cal-signature-256": sign(JSON.stringify(body)) })).status).toBe(200);
  });

  it("a shortlisted proposal's booking is recorded once, sets the conversation's time, and keeps no name or address", async () => {
    const p = await proposal({ shortlisted: true });
    const first = await post(booking(p.id, p.email.toUpperCase()));
    expect(first).toMatchObject({ status: 200, body: { matched: true, recorded: true, flagged: false } });
    // The calendar sends it again: answered, recorded nowhere twice.
    expect((await post(booking(p.id, p.email))).body).toMatchObject({ matched: true, recorded: false });
    const rows = await steps(p.id);
    expect(rows).toHaveLength(1);
    const detail = JSON.parse(rows[0].detail_json);
    expect(detail).toMatchObject({ via: "calendar", action: "booked", position: 1, at: "2030-01-15T15:00:00.000Z" });
    expect(detail.flag).toBeUndefined();
    expect(rows[0].detail_json).not.toContain(p.email);
    expect(rows[0].detail_json).not.toContain("Ana");
    expect(new Date(await bookedAt(p.id)).toISOString()).toBe("2030-01-15T15:00:00.000Z");
    // A cancellation takes that time off, and is its own step.
    expect((await post(booking(p.id, p.email, { action: "cancelled" }))).body).toMatchObject({ recorded: true, flagged: false });
    expect((await steps(p.id)).map((r: any) => r.kind)).toEqual(["booked", "unbooked"]);
    expect(await bookedAt(p.id)).toBeNull();
  });

  it("NEVER SILENTLY TAKEN: before a shortlist, or with another address, it is recorded flagged and sets nothing", async () => {
    const early = await proposal({ shortlisted: false });
    expect((await post(booking(early.id, early.email))).body).toMatchObject({ matched: true, recorded: true, flagged: true });
    expect(JSON.parse((await steps(early.id))[0].detail_json).flag).toBe("not_shortlisted");
    expect(await bookedAt(early.id)).toBeNull();

    const other = await proposal({ shortlisted: true });
    expect((await post(booking(other.id, "somebody-else@example.test"))).body).toMatchObject({ flagged: true });
    const row = (await steps(other.id))[0];
    expect(JSON.parse(row.detail_json).flag).toBe("email_mismatch");
    expect(row.detail_json).not.toContain("somebody-else");
    expect(await bookedAt(other.id)).toBeNull();
  });

  it("a delivery that names no proposal we hold is answered and kept nowhere; a body that is no booking is a 400", async () => {
    const before = (await q("SELECT COUNT(*) AS n FROM application_steps"))[0].n;
    expect((await post(booking("op-ffffffffffffffffffff", "x@example.test"))).body).toEqual({ ok: true, matched: false });
    expect((await post({ action: "booked", bookingId: "b-none", email: "x@example.test" })).body).toEqual({ ok: true, matched: false });
    expect((await q("SELECT COUNT(*) AS n FROM application_steps"))[0].n).toBe(before);
    expect((await post({ hello: "world" })).status).toBe(400);
  });

  // THE VILLAGE'S OWN CALENDAR (its builder, 1 Dec 2026): `event`, `booking_id` (the same across a move), `start` with
  // its offset, `email`, `ref`, signed `x-village-signature: sha256=<hex>`.
  it("reads the village calendar's own spelling: a booking, a move to another time, a cancellation", async () => {
    const p = await proposal({ shortlisted: true });
    const said = (event: string, start: string | null) => ({ event, booking_id: `bk-${p.id}`, ...(start ? { start } : {}), email: p.email, ref: p.id });
    expect((await post(said("booked", "2030-01-15T09:00:00-06:00"))).body).toEqual({ ok: true, matched: true, recorded: true, flagged: false });
    expect(new Date(await bookedAt(p.id)).toISOString()).toBe("2030-01-15T15:00:00.000Z");
    expect((await post(said("rescheduled", "2030-01-16T10:30:00-06:00"))).body).toEqual({ ok: true, matched: true, recorded: true, flagged: false });
    expect(new Date(await bookedAt(p.id)).toISOString()).toBe("2030-01-16T16:30:00.000Z");
    expect((await post(said("cancelled", null))).body).toEqual({ ok: true, matched: true, recorded: true, flagged: false });
    expect(await bookedAt(p.id)).toBeNull();
    const rows = await steps(p.id);
    expect(rows.map((r: any) => [r.kind, JSON.parse(r.detail_json).action])).toEqual([["booked", "booked"], ["booked", "rescheduled"], ["unbooked", "cancelled"]]);
  });

  // The calendar's first signed test (the lead, 2 Dec 2026): the body on the wire was the object JSON-encoded twice, and
  // the signature was over those bytes. It is read now, the signature still checked over exactly what was sent.
  it("a body JSON-encoded twice, signed over the bytes sent, is read; a signature over anything else, or none, is refused", async () => {
    const p = await proposal({ shortlisted: true });
    const raw = JSON.stringify(JSON.stringify({ event: " Booked", booking_id: `bk2-${p.id}`, start: "2030-03-01T09:00:00-06:00", email: p.email, ref: p.id }));
    const send = async (headers: Record<string, string>) => {
      const res = await fetch(`${base}${CALENDAR_BOOKINGS_PATH}`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: raw }); // module-review-ok: this suite's own loopback server, not an outbound call
      return { status: res.status, body: await res.json().catch(() => null) };
    };
    // Signed over the object's own text (the inner string) and not the bytes on the wire: refused.
    expect(await send({ "x-village-signature": `sha256=${sign(JSON.parse(raw) as string)}` })).toMatchObject({ status: 401 });
    expect(await send({})).toMatchObject({ status: 401 });
    expect(await send({ "x-village-signature": `sha256=${sign(raw)}` })).toEqual({ status: 200, body: { ok: true, matched: true, recorded: true, flagged: false } });
    expect(new Date(await bookedAt(p.id)).toISOString()).toBe("2030-03-01T15:00:00.000Z");
  });

  it("the calendar's TEST ref is answered as a test, noted for admins only, and touches no proposal", async () => {
    const before = (await q("SELECT COUNT(*) AS n FROM application_steps"))[0].n;
    const said = (event: string, start: string | null) => ({ event, booking_id: "bk-test-1", ...(start ? { start } : {}), email: "builder@example.test", ref: "TEST" });
    for (const [event, start] of [["booked", "2030-02-01T09:00:00-06:00"], ["rescheduled", "2030-02-02T09:00:00-06:00"], ["cancelled", null]] as const) {
      const r = await post(said(event, start));
      expect(r, event).toEqual({ status: 200, body: { ok: true, matched: false, test: true } });
    }
    expect((await q("SELECT COUNT(*) AS n FROM application_steps"))[0].n).toBe(before);
    const notes = await q("SELECT text, audience, actor_user_id FROM health_events WHERE entity_type = 'calendar_booking_test' ORDER BY id");
    expect(notes.map((r: any) => r.text)).toEqual([
      "Booking calendar test delivery: booked, booking bk-test-1, for 2030-02-01T15:00:00.000Z. Nothing was recorded on any proposal.",
      "Booking calendar test delivery: rescheduled, booking bk-test-1, for 2030-02-02T15:00:00.000Z. Nothing was recorded on any proposal.",
      "Booking calendar test delivery: cancelled, booking bk-test-1. Nothing was recorded on any proposal.",
    ]);
    expect(notes.every((r: any) => r.audience === "admin" && r.actor_user_id === null)).toBe(true);
    expect(JSON.stringify(notes)).not.toContain("builder@example.test");
    // CONTROL: unsigned, a TEST is refused like anything else, and noted nowhere.
    expect((await post(said("booked", "2030-02-01T09:00:00-06:00"), {})).status).toBe(401);
    expect(await q("SELECT id FROM health_events WHERE entity_type = 'calendar_booking_test'")).toHaveLength(3);
  });

  it("the Gate's cards read names each flagged booking's proposal, and only those", async () => {
    const flagged = await proposal({ shortlisted: false });
    await post(booking(flagged.id, flagged.email));
    const clean = await proposal({ shortlisted: true });
    await post(booking(clean.id, clean.email));
    const { calendarFlags } = await import("../repos/gateCards");
    const map = await calendarFlags(pool);
    expect(map.get(flagged.id)).toEqual(["not_shortlisted"]);
    expect(map.has(clean.id)).toBe(false);
  });
});
