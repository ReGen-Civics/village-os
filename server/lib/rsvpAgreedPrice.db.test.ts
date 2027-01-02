/**
 * THE PRICE SOMEBODY AGREED TO IS THE PRICE `rsvp()` TAKES, through the real `rsvp()`, the real ledger and real row locks.
 *
 * `agreed` is what the person was shown: the amount and the token, or null for none. Each case moves the gathering's price between the
 * showing and the yes, and reads the balance, the charge row and the answers afterwards. `watched` runs a step right after a named
 * statement, which puts somebody else's save at one exact moment. No TEST_DATABASE_URL and the suite skips.
 */
import type { Pool } from "mysql2/promise";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { RsvpStatus } from "../../shared/gatherings";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { joinWaitlist, joinWaitlistInTurn, leaveWaitlist, leaveWaitlistInTurn, releasePlacesOf, setPromotionSink } from "./calendarCommunity";
import { toLedgerUnits } from "./economy";
import { refundPlace, seatChargeFor, seatEscrowDrift, seatPriceShown, settleFinishedSeats } from "./eventSeats";
import { memberDraftById, proposeMemberDraft } from "./agentProfile";
import { deleteGathering, rsvp, rsvpInTurn, updateGathering, withdrawRsvp, withdrawRsvpInTurn } from "./gatherings";
import { confirmRsvpDraft } from "./rsvpDraftPrice";
import { CYCLE_POOL_FAUCET, TREASURY, balanceOf, checkLedgerInvariants, loadTokenRegistry, memberAccount, postTransfer } from "./ledger";

const configured = testDbConfigured();
const TOKEN = "credits";
/** Another registered token: a price in it is another price, whatever anybody holds of it. */
const OTHER = "gratitude";

let db: TestDb;
let pool: Pool;

const q = (sql: string, params: unknown[] = []) => pool.query<any>(sql, params); // module-review-ok: seeding and reading the scratch schema this suite provisioned
const units = (n: number) => toLedgerUnits(TOKEN, n);
const credits = async (id: string) => (await balanceOf(pool, memberAccount(id), TOKEN)) / units(1);
const shown = (seatPrice: number, seatToken: string = TOKEN) => seatPriceShown({ seatPrice, seatToken });
const priceIt = (id: string, price: number, token: string = TOKEN) => q("UPDATE events SET seat_price = ?, seat_token = ? WHERE id = ?", [price, price ? token : null, id]);

async function gathering(id: string, price: number, over: { capacity?: number; recurrence?: unknown } = {}) {
  await q("INSERT INTO events (id, title, starts_at, status, kind, layer, capacity, recurrence, seat_price, seat_token) VALUES (?,?,?, 'scheduled', 'gathering', 'village', ?,?,?,?)", [
    id, `Gathering ${id}`, new Date(Date.now() + 7 * 86_400_000), over.capacity ?? null, over.recurrence ? JSON.stringify(over.recurrence) : null, price, price > 0 ? TOKEN : null,
  ]);
}
async function member(id: string, holds = 100) {
  await q("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?,?)", [id, id, `${id}@example.test`, "x"]);
  const r = await postTransfer(pool, { from: CYCLE_POOL_FAUCET, to: memberAccount(id), tokenType: TOKEN, amount: units(holds), source: "gratitude_pool", idempotencyKey: `seed:${id}` });
  expect(r.ok).toBe(true);
}
/** Every answer to one gathering, as "who evening status". */
async function answers(eventId: string): Promise<string[]> {
  const [rows] = await q("SELECT user_id, occurrence_key, status FROM event_rsvps WHERE event_id = ? ORDER BY user_id, occurrence_key", [eventId]);
  return rows.map((r: any) => [r.user_id, r.occurrence_key, r.status].filter(Boolean).join(" "));
}
const say = (eventId: string, userId: string, status: RsvpStatus, agreed?: ReturnType<typeof shown>, occ?: string, on: Pool = pool) => rsvp(on, eventId, userId, status, undefined, occ, agreed);

/** The pool, with a step run right after each statement was answered, on the pool or on a connection taken from it, and before each connection is taken. */
function watched(after: (sql: string) => Promise<void>): Pool {
  const wrap = (target: any): any =>
    new Proxy(target, {
      get(t, key) {
        if (key === "query") return async (...a: any[]) => { const r = await t.query(...a); await after(String(a[0])); return r; };
        if (key === "commit") return async () => { await t.commit(); await after(COMMITTED); };
        if (key === "getConnection") return async () => { await after(CONNECTION); return wrap(await t.getConnection()); };
        const value = t[key];
        return typeof value === "function" ? value.bind(t) : value;
      },
    });
  return wrap(pool) as Pool;
}
const CONNECTION = "a connection is taken";
const COMMITTED = "a transaction is committed";
const READ = "SELECT seat_price, seat_token FROM events WHERE id = ?";

beforeAll(async () => {
  if (!configured) return;
  db = await provisionTestDb();
  pool = testPool(db, { connectionLimit: 8 });
  await loadTokenRegistry(pool);
});
afterAll(async () => {
  await pool?.end();
  await db?.drop();
});
/** After every case: value conserves, and escrow holds exactly what the open charges say. */
afterEach(async () => {
  if (!configured) return;
  expect((await checkLedgerInvariants(pool)).problems).toEqual([]);
  expect(await seatEscrowDrift(pool)).toEqual([]);
});

describe.skipIf(!configured)("the price agreed to, and the price at the yes", () => {
  it("takes the price agreed to, once", async () => {
    await member("m-agree");
    await gathering("ev-agree", 12);
    expect(await say("ev-agree", "m-agree", "going", shown(12))).toMatchObject({ ok: true, charged: units(12), tokenType: TOKEN });
    expect(await credits("m-agree")).toBe(88);
    // Said again the place is theirs, whatever the gathering asks by now.
    await priceIt("ev-agree", 20);
    expect(await say("ev-agree", "m-agree", "going", shown(12))).toMatchObject({ ok: true, duplicate: true });
    expect(await credits("m-agree")).toBe(88);
  });

  it.each([
    ["raised", 12, 20, TOKEN],
    ["lowered", 12, 7, TOKEN],
    ["taken away", 12, 0, TOKEN],
    ["added", 0, 12, TOKEN],
    ["the same number of another token", 12, 12, OTHER],
  ])("%s: nothing is charged and nobody is seated, and a yes to the price as it is stands", async (how, was, is, token) => {
    const ev = `ev-${how.replace(/\W/g, "")}`;
    const who = `m-${how.replace(/\W/g, "")}`;
    await member(who);
    await gathering(ev, was);
    await priceIt(ev, is, token);
    expect(await say(ev, who, "going", was ? shown(was) : null)).toMatchObject({ ok: false, reason: "price_changed" });
    expect(await answers(ev)).toEqual([]);
    expect(await seatChargeFor(pool, ev, who, "")).toBeNull();
    expect(await credits(who)).toBe(100);
    if (token !== TOKEN) return;
    expect(await say(ev, who, "going", is ? shown(is) : null)).toMatchObject({ ok: true });
    expect(await credits(who)).toBe(100 - is);
  });

  it("a fee that came back is taken again only at the price agreed to, and a refusal leaves its row as it was", async () => {
    await member("m-again");
    await gathering("ev-again", 12);
    expect((await say("ev-again", "m-again", "going", shown(12))).ok).toBe(true);
    expect((await say("ev-again", "m-again", "declined")).ok).toBe(true);
    const row = await seatChargeFor(pool, "ev-again", "m-again", "");
    expect(row).toMatchObject({ status: "released", chargeSeq: 1 });
    await priceIt("ev-again", 20);
    expect(await say("ev-again", "m-again", "going", shown(12))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(await seatChargeFor(pool, "ev-again", "m-again", "")).toEqual(row);
    expect(await credits("m-again")).toBe(100);
  });

  it("a queue place that was paid for becomes a seat without a fee, whatever was shown since", async () => {
    await member("m-sits");
    await member("m-waits");
    await gathering("ev-queue", 9, { capacity: 1 });
    expect((await say("ev-queue", "m-sits", "going", shown(9))).ok).toBe(true);
    expect(await joinWaitlist(pool, "ev-queue", "m-waits")).toMatchObject({ ok: true });
    // A full gathering says so, and the queue place and its fee stay.
    expect(await say("ev-queue", "m-waits", "going", shown(9))).toMatchObject({ ok: false, reason: "full" });
    expect(await seatChargeFor(pool, "ev-queue", "m-waits", "")).toMatchObject({ status: "held" });
    // Room is made without the queue being served, at another price.
    await q("UPDATE events SET capacity = 2, seat_price = 15 WHERE id = 'ev-queue'");
    expect(await say("ev-queue", "m-waits", "going", null)).toMatchObject({ ok: true, charged: 0 });
    expect(await credits("m-waits")).toBe(91);
  });

  it("each evening of a series is its own: a refusal on one leaves the other's place and fee", async () => {
    await member("m-series");
    await gathering("ev-series", 5, { recurrence: { freq: "weekly", byWeekday: [5] } });
    expect((await say("ev-series", "m-series", "going", shown(5), "2027-01-15")).ok).toBe(true);
    await priceIt("ev-series", 8);
    expect(await say("ev-series", "m-series", "going", shown(5), "2027-01-08")).toMatchObject({ ok: false, reason: "price_changed" });
    expect(await answers("ev-series")).toEqual(["m-series 2027-01-15 going"]);
    expect(await seatChargeFor(pool, "ev-series", "m-series", "2027-01-15")).toMatchObject({ status: "held", amount: units(5) });
    expect(await seatChargeFor(pool, "ev-series", "m-series", "2027-01-08")).toBeNull();
    expect(await credits("m-series")).toBe(95);
  });

  it("maybe and declined take no fee, so no price is asked about", async () => {
    await member("m-may");
    await gathering("ev-may", 12);
    expect(await say("ev-may", "m-may", "maybe", shown(3))).toMatchObject({ ok: true, status: "maybe" });
    expect(await say("ev-may", "m-may", "declined", null)).toMatchObject({ ok: true, status: "declined" });
  });

  it("a caller that says nothing about a price is charged what the gathering asks", async () => {
    await member("m-plain");
    await gathering("ev-plain", 12);
    await priceIt("ev-plain", 20);
    expect(await say("ev-plain", "m-plain", "going")).toMatchObject({ ok: true, charged: units(20) });
    expect(await credits("m-plain")).toBe(80);
  });
});

describe.skipIf(!configured)("a refused fee leaves the answer as it was", () => {
  /** One person's rows at one gathering, every column, times as text. */
  const rowsOf = async (eventId: string, userId: string) =>
    (await q("SELECT id, status, idempotency_key, occurrence_key, CAST(created_at AS CHAR) AS created_at, CAST(updated_at AS CHAR) AS updated_at FROM event_rsvps WHERE event_id = ? AND user_id = ? ORDER BY occurrence_key", [eventId, userId]))[0];
  /** An earlier answer, given last month, so a row that was written again shows it. */
  const earlier = async (eventId: string, userId: string, status: RsvpStatus, occ?: string) => {
    expect((await rsvp(pool, eventId, userId, status, `first:${eventId}:${userId}:${occ ?? ""}`, occ)).ok).toBe(true);
    await q("UPDATE event_rsvps SET created_at = '2026-11-01 08:00:00', updated_at = '2026-11-02 09:30:00' WHERE event_id = ? AND user_id = ? AND occurrence_key = ?", [eventId, userId, occ ?? ""]);
    return rowsOf(eventId, userId);
  };

  it.each(["maybe", "declined"] as const)("an earlier %s stands with its own fields, when the balance is short and when the price is another one", async (status) => {
    const who = `m-was-${status}`;
    const ev = `ev-was-${status}`;
    await member(who, 10);
    await gathering(ev, 12);
    const before = await earlier(ev, who, status);
    expect(before).toMatchObject([{ status, updated_at: "2026-11-02 09:30:00" }]);
    expect(await say(ev, who, "going")).toMatchObject({ ok: false, reason: "unpaid" });
    expect(await rowsOf(ev, who)).toEqual(before);
    expect(await say(ev, who, "going", shown(7))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(await rowsOf(ev, who)).toEqual(before);
    expect(await credits(who)).toBe(10);
    expect(await seatChargeFor(pool, ev, who, "")).toBeNull();
    // And once the fee is one they can pay, the same row becomes their seat.
    await priceIt(ev, 9);
    expect(await say(ev, who, "going", shown(9))).toMatchObject({ ok: true, charged: units(9) });
    expect(await rowsOf(ev, who)).toMatchObject([{ id: before[0].id, status: "going" }]);
  });

  it("no row is left where there was none", async () => {
    await member("m-never", 10);
    await gathering("ev-never", 12);
    expect(await say("ev-never", "m-never", "going")).toMatchObject({ ok: false, reason: "unpaid" });
    expect(await say("ev-never", "m-never", "going", shown(7))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(await answers("ev-never")).toEqual([]);
  });

  it("one evening of a series goes back to its own answer, beside a place held on another evening", async () => {
    await member("m-evenings", 10);
    await gathering("ev-evenings", 8, { recurrence: { freq: "weekly", byWeekday: [5] } });
    expect((await say("ev-evenings", "m-evenings", "going", shown(8), "2027-01-15")).ok).toBe(true);
    await earlier("ev-evenings", "m-evenings", "maybe", "2027-01-08");
    const before = await rowsOf("ev-evenings", "m-evenings");
    expect(await say("ev-evenings", "m-evenings", "going", shown(8), "2027-01-08")).toMatchObject({ ok: false, reason: "unpaid" });
    expect(await say("ev-evenings", "m-evenings", "going", shown(3), "2027-01-08")).toMatchObject({ ok: false, reason: "price_changed" });
    expect(await say("ev-evenings", "m-evenings", "going", shown(3), "2027-01-22")).toMatchObject({ ok: false, reason: "price_changed" });
    expect(await rowsOf("ev-evenings", "m-evenings")).toEqual(before);
    expect(await seatChargeFor(pool, "ev-evenings", "m-evenings", "2027-01-15")).toMatchObject({ status: "held" });
    expect(await credits("m-evenings")).toBe(2);
  });

  it("the last seat, given back, goes to somebody who queued for it meanwhile, with the fee they paid to queue", async () => {
    await member("m-brief", 10);
    await member("m-next");
    await gathering("ev-brief", 12, { capacity: 1 });
    const before = await earlier("ev-brief", "m-brief", "maybe");
    const told: string[] = [];
    setPromotionSink(async (people) => void told.push(...people.map((p) => p.userId)));
    let queued: unknown = null;
    const on = watched(async (sql) => {
      if (sql !== READ || queued) return;
      queued = {};
      queued = await joinWaitlist(pool, "ev-brief", "m-next");
    });
    try {
      expect(await say("ev-brief", "m-brief", "going", undefined, undefined, on)).toMatchObject({ ok: false, reason: "unpaid" });
    } finally {
      setPromotionSink(null);
    }
    expect(queued).toMatchObject({ ok: true, position: 1, charged: units(12) });
    expect(await rowsOf("ev-brief", "m-brief")).toEqual(before);
    expect(await answers("ev-brief")).toEqual(["m-brief maybe", "m-next going"]);
    expect(told).toEqual(["m-next"]);
    expect(await credits("m-next")).toBe(88);
    expect(await seatChargeFor(pool, "ev-brief", "m-next", "")).toMatchObject({ status: "held", amount: units(12) });
  });

  it("two people at once for one seat, one of them short: the room is never over, and the short one's maybe stands", async () => {
    await member("m-short", 10);
    await member("m-able");
    await gathering("ev-pair", 12, { capacity: 1 });
    const before = await earlier("ev-pair", "m-short", "maybe");
    const [short, able] = await Promise.all([say("ev-pair", "m-short", "going", shown(12)), say("ev-pair", "m-able", "going", shown(12))]);
    // Whoever reached the gathering's row first held the seat while they were asked for the fee.
    expect(short.ok).toBe(false);
    expect(["unpaid", "full"]).toContain(!short.ok && short.reason);
    if (!able.ok) expect(able.reason).toBe("full");
    expect(await rowsOf("ev-pair", "m-short")).toEqual(before);
    expect(await answers("ev-pair")).toEqual(able.ok ? ["m-able going", "m-short maybe"] : ["m-short maybe"]);
    expect(await credits("m-able")).toBe(able.ok ? 88 : 100);
    // The seat is free or paid for, so the next answer hears the truth of it.
    const next = await say("ev-pair", "m-able", "going", shown(12));
    expect(next).toMatchObject({ ok: true });
    expect(await credits("m-able")).toBe(88);
  });

  it("two people at once, both for a price that moved: neither is seated and the room is empty", async () => {
    await member("m-pa");
    await member("m-pb");
    await gathering("ev-moved", 20, { capacity: 1 });
    await earlier("ev-moved", "m-pa", "declined");
    const both = await Promise.all(["m-pa", "m-pb"].map((who) => say("ev-moved", who, "going", shown(12))));
    for (const o of both) expect(["price_changed", "full"]).toContain(!o.ok && o.reason);
    expect(await answers("ev-moved")).toEqual(["m-pa declined"]);
    expect(await say("ev-moved", "m-pb", "going", shown(20))).toMatchObject({ ok: true, goingCount: 1 });
  });
});

describe.skipIf(!configured)("a fee is kept only for a place that still stands", () => {
  /** Runs `step` once, after the charge row is committed and before the fee is posted: the ledger takes the next connection. */
  const asTheFeeIsSent = (step: () => Promise<unknown>) => {
    let wrote = false;
    let ran = false;
    return watched(async (sql) => {
      if (sql.startsWith("INSERT INTO event_seat_charges")) wrote = true;
      else if (wrote && !ran && sql === CONNECTION) { ran = true; await step(); }
    });
  };

  it("a place given up, or called off, while the fee is on its way: the fee comes back, once", async () => {
    await member("m-left");
    await member("m-off");
    await gathering("ev-left", 12);
    await gathering("ev-off", 12);
    expect(await say("ev-left", "m-left", "going", shown(12), undefined, asTheFeeIsSent(() => withdrawRsvp(pool, "ev-left", "m-left")))).toMatchObject({ ok: false, reason: "not_open" });
    expect(await answers("ev-left")).toEqual([]);
    expect(await say("ev-off", "m-off", "going", shown(12), undefined, asTheFeeIsSent(() => updateGathering(pool, "ev-off", { status: "cancelled" })))).toMatchObject({ ok: false, reason: "not_open" });
    for (const [ev, who] of [["ev-left", "m-left"], ["ev-off", "m-off"]]) {
      expect(await credits(who)).toBe(100);
      expect(await seatChargeFor(pool, ev, who, "")).toMatchObject({ status: "released" });
    }
  });

  it("a place given up and taken again while the first fee is on its way: one place, one fee, and giving it up returns that one", async () => {
    await member("m-twice");
    await gathering("ev-twice", 12);
    let second: unknown;
    const on = asTheFeeIsSent(async () => {
      await withdrawRsvp(pool, "ev-twice", "m-twice");
      second = await say("ev-twice", "m-twice", "going", shown(12));
    });
    expect(await say("ev-twice", "m-twice", "going", shown(12), undefined, on)).toMatchObject({ ok: true, duplicate: true, charged: 0 });
    expect(second).toMatchObject({ ok: true, charged: units(12) });
    expect(await credits("m-twice")).toBe(88);
    expect(await seatChargeFor(pool, "ev-twice", "m-twice", "")).toMatchObject({ status: "held", chargeSeq: 2 });
    expect(await answers("ev-twice")).toEqual(["m-twice going"]);
    expect(await seatEscrowDrift(pool)).toEqual([]);
    await withdrawRsvp(pool, "ev-twice", "m-twice");
    expect(await credits("m-twice")).toBe(100);
  });

  it("the same when the balance covers one fee alone: the second answer's place and charge stand", async () => {
    await member("m-once", 20);
    await gathering("ev-once", 12);
    const on = asTheFeeIsSent(async () => {
      await withdrawRsvp(pool, "ev-once", "m-once");
      expect(await say("ev-once", "m-once", "going", shown(12))).toMatchObject({ ok: true, charged: units(12) });
    });
    expect(await say("ev-once", "m-once", "going", shown(12), undefined, on)).toMatchObject({ ok: false, reason: "unpaid" });
    expect(await credits("m-once")).toBe(8);
    expect(await seatChargeFor(pool, "ev-once", "m-once", "")).toMatchObject({ status: "held", chargeSeq: 2 });
    expect(await answers("ev-once")).toEqual(["m-once going"]);
  });

  it("giving a place up ends its charge with it: a place taken in that very moment is asked for its own fee", async () => {
    await member("m-full-up");
    await member("m-moment");
    await gathering("ev-moment", 12);
    await gathering("ev-moment-line", 12, { capacity: 1 });
    expect((await say("ev-moment-line", "m-full-up", "going")).ok).toBe(true);
    const seat = () => say("ev-moment", "m-moment", "going", shown(12));
    const inLine = () => joinWaitlist(pool, "ev-moment-line", "m-moment", undefined, shown(12));
    const exits = [
      ["ev-moment", seat, (on: Pool) => withdrawRsvp(on, "ev-moment", "m-moment")],
      ["ev-moment", seat, (on: Pool) => say("ev-moment", "m-moment", "maybe", undefined, undefined, on)],
      ["ev-moment-line", inLine, (on: Pool) => leaveWaitlist(on, "ev-moment-line", "m-moment")],
    ] as const;
    for (const [ev, take, leave] of exits) {
      expect(await take()).toMatchObject({ ok: true, charged: units(12) });
      const before = await credits("m-moment");
      const was = await seatChargeFor(pool, ev, "m-moment", "");
      let again: unknown = null;
      await leave(watched(async (sql) => { if (sql === COMMITTED && !again) { again = {}; again = await take(); } }));
      expect(again).toMatchObject({ ok: true, charged: units(12) });
      expect(await credits("m-moment"), "one place, one fee").toBe(before);
      expect(await seatChargeFor(pool, ev, "m-moment", "")).toMatchObject({ status: "held", chargeSeq: was!.chargeSeq + 1 });
      expect(await seatEscrowDrift(pool)).toEqual([]);
      await leave(pool);
    }
    expect(await credits("m-moment")).toBe(100);
  });

  it("a queue place left and joined again while the first fee is on its way: one place, one fee, at the position they have now", async () => {
    await member("m-sat");
    await member("m-behind");
    await member("m-back");
    await gathering("ev-back", 12, { capacity: 1 });
    expect((await say("ev-back", "m-sat", "going")).ok).toBe(true);
    const on = asTheFeeIsSent(async () => {
      await leaveWaitlist(pool, "ev-back", "m-back");
      expect((await joinWaitlist(pool, "ev-back", "m-behind")).ok).toBe(true);
      expect(await joinWaitlist(pool, "ev-back", "m-back", undefined, shown(12))).toMatchObject({ ok: true, charged: units(12) });
    });
    expect(await joinWaitlist(on, "ev-back", "m-back", undefined, shown(12))).toMatchObject({ ok: true, duplicate: true, charged: 0, position: 2 });
    expect(await credits("m-back")).toBe(88);
    expect(await seatChargeFor(pool, "ev-back", "m-back", "")).toMatchObject({ status: "held", chargeSeq: 2 });
    expect(await leaveWaitlist(pool, "ev-back", "m-back")).toBe(true);
    expect(await credits("m-back")).toBe(100);
  });

  it("a gathering removed while a fee is on its way: that fee comes back, and so does one already held", async () => {
    await member("m-held");
    await member("m-way");
    await gathering("ev-gone", 12);
    expect((await say("ev-gone", "m-held", "going")).ok).toBe(true);
    let removed: unknown;
    const on = asTheFeeIsSent(async () => { removed = await deleteGathering(pool, "ev-gone"); });
    expect(await say("ev-gone", "m-way", "going", shown(12), undefined, on)).toMatchObject({ ok: false, reason: "not_open" });
    expect(removed).toBe(true);
    for (const who of ["m-held", "m-way"]) expect(await credits(who)).toBe(100);
    expect(await seatChargeFor(pool, "ev-gone", "m-held", "")).toBeNull();
    expect(await seatChargeFor(pool, "ev-gone", "m-way", ""), "its fee was not in the ledger when the removal looked").toMatchObject({ status: "released" });
    expect(await answers("ev-gone")).toEqual([]);
    expect((await q("SELECT id FROM events WHERE id = 'ev-gone'"))[0]).toEqual([]);
  });

  it("a fee that landed although its call heard an error goes back with the place, and the next yes is asked for its own", async () => {
    await member("m-heard");
    await gathering("ev-heard", 12);
    let wrote = false;
    let commits = 0;
    // The charge row is committed, then the fee, and the word of that second commit does not arrive.
    const on = watched(async (sql) => {
      if (sql.startsWith("INSERT INTO event_seat_charges")) wrote = true;
      else if (wrote && sql === COMMITTED && ++commits === 2) throw new Error("the connection dropped");
    });
    await expect(say("ev-heard", "m-heard", "going", shown(12), undefined, on)).rejects.toThrow("the connection dropped");
    expect(commits).toBeGreaterThan(1);
    expect(await credits("m-heard")).toBe(100);
    expect(await answers("ev-heard")).toEqual([]);
    expect(await seatChargeFor(pool, "ev-heard", "m-heard", "")).toMatchObject({ status: "released", chargeSeq: 1 });
    expect(await say("ev-heard", "m-heard", "going", shown(12))).toMatchObject({ ok: true, charged: units(12) });
    expect(await credits("m-heard")).toBe(88);
  });

  it("pressed twice and then taken back while the first fee is on its way: nobody has a place, and the balance is whole", async () => {
    await member("m-thrice");
    await member("m-thrice-sits");
    await gathering("ev-thrice", 12);
    await gathering("ev-thrice-line", 12, { capacity: 1 });
    expect((await say("ev-thrice-line", "m-thrice-sits", "going")).ok).toBe(true);
    const presses = [
      ["ev-thrice", (on: Pool) => rsvpInTurn(on, "ev-thrice", "m-thrice", "going", undefined, undefined, shown(12)), () => withdrawRsvpInTurn(pool, "ev-thrice", "m-thrice")],
      ["ev-thrice-line", (on: Pool) => joinWaitlistInTurn(on, "ev-thrice-line", "m-thrice", undefined, shown(12)), () => leaveWaitlistInTurn(pool, "ev-thrice-line", "m-thrice")],
    ] as const;
    for (const [ev, take, back] of presses) {
      let rest: Promise<unknown[]> | null = null;
      const on = asTheFeeIsSent(async () => { rest = Promise.all([take(pool), back()]); await new Promise((r) => setTimeout(r, 300)); });
      expect(await take(on)).toMatchObject({ ok: true, charged: units(12) });
      expect(await rest).toMatchObject([{ ok: true, duplicate: true }, true]);
      expect(await answers(ev)).toEqual(ev === "ev-thrice" ? [] : ["m-thrice-sits going"]);
      expect(await credits("m-thrice")).toBe(100);
      expect(await seatChargeFor(pool, ev, "m-thrice", "")).toMatchObject({ status: "released" });
    }
  });

  it("a gathering is closed before its fees are read: nobody is seated after that, and a charge written after it is returned by its own call", async () => {
    await member("m-seated");
    await member("m-after");
    await gathering("ev-closing", 12);
    /** Lets one side wait for the other. */
    const gate = () => { let open = () => {}; const passed = new Promise<void>((r) => { open = r; }); return { open, passed }; };
    const feesRead = gate();
    const chargeWritten = gate();
    let removing: Promise<boolean> | null = null;
    let after: unknown;
    // The removal has read the fees to return, and waits there until the charge below is written.
    const removal = watched(async (sql) => {
      if (sql !== "SELECT * FROM event_seat_charges WHERE event_id = ?") return;
      after = await say("ev-closing", "m-after", "going", shown(12));
      feesRead.open();
      await chargeWritten.passed;
    });
    let wrote = false;
    let sent = false;
    const on = watched(async (sql) => {
      // Seated, and about to be charged.
      if (sql === READ && !removing) { removing = deleteGathering(removal, "ev-closing"); await feesRead.passed; }
      if (sql.startsWith("INSERT INTO event_seat_charges")) wrote = true;
      else if (wrote && !sent && sql === CONNECTION) {
        sent = true;
        chargeWritten.open();
        expect(await removing).toBe(true);
        expect(await seatChargeFor(pool, "ev-closing", "m-seated", ""), "the row of a fee on its way stays").toMatchObject({ status: "held" });
      }
    });
    expect(await say("ev-closing", "m-seated", "going", shown(12), undefined, on)).toMatchObject({ ok: false, reason: "not_open" });
    expect(sent).toBe(true);
    expect(after).toMatchObject({ ok: false, reason: "not_open" });
    expect(await seatChargeFor(pool, "ev-closing", "m-seated", "")).toMatchObject({ status: "released" });
    for (const who of ["m-seated", "m-after"]) expect(await credits(who)).toBe(100);
  });

  /** The pool, with its connection lost once, after a charge was marked released and before its refund is posted. */
  const stopsAtTheRefund = () => {
    let marked = false;
    let stopped = false;
    return watched(async (sql) => {
      if (sql.startsWith("UPDATE event_seat_charges SET status = 'released'")) marked = true;
      else if (marked && !stopped && sql === CONNECTION) { stopped = true; throw new Error("the connection dropped"); }
    });
  };

  it("a removal, or a calling-off, that stops part way through its refunds is finished by doing it again", async () => {
    for (const who of ["m-stop-1", "m-stop-2", "m-stop-3", "m-stop-4"]) await member(who);
    await gathering("ev-stop-gone", 12);
    await gathering("ev-stop-off", 12);
    for (const [ev, who] of [["ev-stop-gone", "m-stop-1"], ["ev-stop-gone", "m-stop-2"], ["ev-stop-off", "m-stop-3"], ["ev-stop-off", "m-stop-4"]]) expect((await say(ev, who, "going")).ok).toBe(true);

    await expect(deleteGathering(stopsAtTheRefund(), "ev-stop-gone")).rejects.toThrow("the connection dropped");
    expect((await credits("m-stop-1")) + (await credits("m-stop-2"))).toBe(176);
    expect(await deleteGathering(pool, "ev-stop-gone")).toBe(true);
    // The save stands, and its refunds are finished by the next one.
    await updateGathering(stopsAtTheRefund(), "ev-stop-off", { status: "cancelled" });
    expect((await credits("m-stop-3")) + (await credits("m-stop-4"))).toBe(176);
    await updateGathering(pool, "ev-stop-off", { status: "cancelled" });
    for (const who of ["m-stop-1", "m-stop-2", "m-stop-3", "m-stop-4"]) expect(await credits(who)).toBe(100);
  });

  it("taking the answer back a second time finishes a refund that stopped part way, and so does the next yes", async () => {
    await member("m-press");
    await member("m-yes", 12);
    await gathering("ev-press", 12);
    for (const who of ["m-press", "m-yes"]) {
      expect((await say("ev-press", who, "going")).ok).toBe(true);
      await expect(withdrawRsvp(stopsAtTheRefund(), "ev-press", who)).rejects.toThrow("the connection dropped");
    }
    expect(await withdrawRsvp(pool, "ev-press", "m-press")).toBe(false);
    expect(await credits("m-press")).toBe(100);
    expect(await say("ev-press", "m-yes", "going", shown(12))).toMatchObject({ ok: true, charged: units(12) });
    expect(await credits("m-yes")).toBe(0);
    expect(await seatChargeFor(pool, "ev-press", "m-yes", "")).toMatchObject({ status: "held", chargeSeq: 2 });
  });

  it("a fee that never arrived is not paid out of what others put in", async () => {
    await member("m-others");
    await member("m-short-left", 3);
    await gathering("ev-shared", 12);
    expect((await say("ev-shared", "m-others", "going")).ok).toBe(true);
    expect(await say("ev-shared", "m-short-left", "going", undefined, undefined, asTheFeeIsSent(() => withdrawRsvp(pool, "ev-shared", "m-short-left")))).toMatchObject({ ok: false, reason: "unpaid" });
    expect(await credits("m-short-left")).toBe(3);
    expect(await seatChargeFor(pool, "ev-shared", "m-others", "")).toMatchObject({ status: "held" });
  });

  it("a queue place costs the price agreed to, and one given up while its fee is on the way gets it back", async () => {
    await member("m-full");
    await member("m-line");
    await gathering("ev-line", 12, { capacity: 1 });
    expect((await say("ev-line", "m-full", "going")).ok).toBe(true);
    for (const agreed of [shown(9), null]) expect(await joinWaitlist(pool, "ev-line", "m-line", undefined, agreed)).toMatchObject({ ok: false, reason: "price_changed" });
    expect(await joinWaitlist(asTheFeeIsSent(() => leaveWaitlist(pool, "ev-line", "m-line")), "ev-line", "m-line", undefined, shown(12))).toMatchObject({ ok: false, reason: "not_open" });
    expect(await credits("m-line")).toBe(100);
    expect(await joinWaitlist(pool, "ev-line", "m-line", undefined, shown(12))).toMatchObject({ ok: true, position: 1, charged: units(12) });
  });

  /** A full gathering, and who is waiting for it in order, each with the moment they joined. */
  const fullAt = async (ev: string, sits: string, price: number) => {
    await member(sits);
    await gathering(ev, price, { capacity: 1 });
    expect((await say(ev, sits, "going")).ok).toBe(true);
  };
  const line = async (ev: string) =>
    (await q("SELECT user_id, CAST(created_at AS CHAR) AS since FROM event_waitlist WHERE event_id = ? AND promoted_at IS NULL AND left_at IS NULL ORDER BY created_at, id", [ev]))[0];

  it.each([
    ["priced since they joined", 0, 12, null, 100, "price_changed"],
    ["free since the page was read", 0, 0, 12, 100, "price_changed"],
    ["dearer than their balance", 0, 12, 12, 3, "unpaid"],
  ] as const)("a queue place already held, %s: a refused press leaves the position as it was", async (how, was, is, seen, holds, reason) => {
    const key = how.replace(/\W/g, "").slice(0, 12);
    const [ev, who, behind] = [`ev-${key}`, `m-${key}`, `b-${key}`];
    await fullAt(ev, `s-${key}`, was);
    await member(who, holds);
    await member(behind);
    expect(await joinWaitlist(pool, ev, who, undefined, null)).toMatchObject({ ok: true, position: 1 });
    expect(await joinWaitlist(pool, ev, behind, undefined, null)).toMatchObject({ ok: true, position: 2 });
    const before = await line(ev);
    await priceIt(ev, is);
    expect(await joinWaitlist(pool, ev, who, undefined, seen === null ? null : shown(seen))).toMatchObject({ ok: false, reason });
    expect(await line(ev)).toEqual(before);
    expect(await credits(who)).toBe(holds);
    expect(await seatChargeFor(pool, ev, who, "")).toBeNull();
  });

  it("a queue place taken at an earlier price goes back, unless it was paid for at the price as it is in that moment", async () => {
    await fullAt("ev-two-pages", "m-two-sits", 5);
    await member("m-two-pages");
    await priceIt("ev-two-pages", 10);
    expect(await joinWaitlist(pool, "ev-two-pages", "m-two-pages", undefined, shown(5))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(await line("ev-two-pages")).toEqual([]);

    let compared = false;
    let other: unknown = null;
    // The other page joins after the first one's price was compared, and before its position goes back.
    const on = watched(async (sql) => {
      if (sql === `${READ} FOR UPDATE`) compared = true;
      else if (compared && !other && sql === CONNECTION) { other = {}; other = await joinWaitlist(pool, "ev-two-pages", "m-two-pages", undefined, shown(10)); }
    });
    expect(await joinWaitlist(on, "ev-two-pages", "m-two-pages", undefined, shown(5))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(other).toMatchObject({ ok: true, duplicate: true, charged: units(10) });
    expect(await line("ev-two-pages")).toMatchObject([{ user_id: "m-two-pages" }]);
    expect(await credits("m-two-pages")).toBe(90);
    expect(await leaveWaitlist(pool, "ev-two-pages", "m-two-pages")).toBe(true);
    expect(await credits("m-two-pages")).toBe(100);
  });

  it.each([
    ["is refused too: no position is left", 3, { ok: false, reason: "unpaid" }, 0],
    ["is taken: the position is theirs, and paid for", 100, { ok: true, position: 1, charged: 10 }, 1],
  ])("joining the line from two pages, the first one's fee refused, and the second one's %s", async (_how, holds, outcome, waiting) => {
    const [ev, who] = [`ev-pages-${holds}`, `m-pages-${holds}`];
    await fullAt(ev, `s-pages-${holds}`, 10);
    await member(who, holds);
    const page = (price: number, on: Pool = pool) => joinWaitlistInTurn(on, ev, who, undefined, shown(price));
    let firstHeard!: () => void;
    const answered = new Promise<void>((r) => { firstHeard = r; });
    // The second page's fee is not sent before the first page has its answer.
    let wrote = false;
    const onSecond = watched(async (sql) => {
      if (sql.startsWith("INSERT INTO event_seat_charges")) wrote = true;
      else if (wrote && sql === CONNECTION) await answered;
    });
    let compared = false;
    let second: Promise<unknown> | null = null;
    // It is pressed after the first page's price was compared, and before the first page's position goes back.
    const onFirst = watched(async (sql) => {
      if (sql === `${READ} FOR UPDATE`) compared = true;
      else if (compared && !second && sql === CONNECTION) { second = page(10, onSecond); await new Promise((r) => setTimeout(r, 300)); }
    });
    expect(await page(5, onFirst)).toMatchObject({ ok: false, reason: "price_changed" });
    firstHeard();
    expect(second).not.toBeNull();
    expect(await second).toMatchObject("charged" in outcome ? { ...outcome, charged: units(10) } : outcome);
    expect(await line(ev)).toHaveLength(waiting);
    expect(await credits(who)).toBe(waiting ? 90 : 3);
    if (waiting) expect(await seatChargeFor(pool, ev, who, "")).toMatchObject({ status: "held" });
    else expect(await seatChargeFor(pool, ev, who, "")).toBeNull();
  });

  it.each([
    ["is refused too", 3, "unpaid"],
    ["arrives after all", 100, "not_open"],
  ])("joining the line from two processes, the first one's fee refused, and the second one's %s: no position is left and the balance is whole", async (_how, holds, reason) => {
    const [ev, who] = [`ev-two-proc-${holds}`, `m-two-proc-${holds}`];
    await fullAt(ev, `s-two-proc-${holds}`, 10);
    await member(who, holds);
    let firstHeard!: () => void;
    const answered = new Promise<void>((r) => { firstHeard = r; });
    let sent!: () => void;
    const aboutToSend = new Promise<void>((r) => { sent = r; });
    // The second one's charge is written, and its fee waits until the first one has its answer. No turn is taken: each process has its own.
    let wrote = false;
    const onSecond = watched(async (sql) => {
      if (sql.startsWith("INSERT INTO event_seat_charges")) wrote = true;
      else if (wrote && sql === CONNECTION) { sent(); await answered; }
    });
    let compared = false;
    let second: Promise<unknown> | null = null;
    const onFirst = watched(async (sql) => {
      if (sql === `${READ} FOR UPDATE`) compared = true;
      else if (compared && !second && sql === CONNECTION) { second = joinWaitlist(onSecond, ev, who, undefined, shown(10)); await aboutToSend; }
    });
    expect(await joinWaitlist(onFirst, ev, who, undefined, shown(5))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(await line(ev)).toEqual([]);
    expect(await seatChargeFor(pool, ev, who, "")).toMatchObject({ status: "released" });
    firstHeard();
    expect(await second).toMatchObject({ ok: false, reason });
    expect(await line(ev)).toEqual([]);
    expect(await credits(who)).toBe(holds);
  });

  it("a fee that is held with no place behind it goes back when the person presses again, and a fee with a place stays", async () => {
    await member("m-ahead");
    const presses = [
      ["m-press-back", (ev: string, who: string) => withdrawRsvp(pool, ev, who)],
      ["m-press-no", (ev: string, who: string) => say(ev, who, "declined")],
      ["m-press-line", (ev: string, who: string) => leaveWaitlist(pool, ev, who)],
    ] as const;
    for (const [who, press] of presses) {
      const ev = `ev-${who}`;
      await member(who);
      await gathering(ev, 12);
      // The seat is taken back before its charge is written, and the process stops once the fee is in the ledger.
      let seated = false;
      let wrote = false;
      const stops = watched(async (sql) => {
        if (sql === COMMITTED && !seated) { seated = true; await withdrawRsvp(pool, ev, who); }
        else if (sql.startsWith("INSERT INTO event_seat_charges")) wrote = true;
        else if (wrote && sql.startsWith("SELECT * FROM event_seat_charges WHERE event_id = ?")) { wrote = false; throw new Error("the process stopped"); }
      });
      await expect(say(ev, who, "going", shown(12), undefined, stops)).rejects.toThrow("the process stopped");
      expect(await answers(ev)).toEqual([]);
      expect(await seatChargeFor(pool, ev, who, "")).toMatchObject({ status: "held", chargeSeq: 1 });
      expect(await credits(who)).toBe(88);
      for (let again = 0; again < 2; again++) {
        await press(ev, who);
        expect(await credits(who)).toBe(100);
        expect(await seatChargeFor(pool, ev, who, "")).toMatchObject({ status: "released", chargeSeq: 1 });
      }
    }
    // Somebody seated who leaves a line they are not in, and somebody waiting who says they can't make it: each place keeps its fee.
    await fullAt("ev-both-kinds", "m-has-seat", 12);
    expect(await joinWaitlist(pool, "ev-both-kinds", "m-ahead", undefined, shown(12))).toMatchObject({ ok: true });
    expect(await leaveWaitlist(pool, "ev-both-kinds", "m-has-seat")).toBe(false);
    expect(await withdrawRsvp(pool, "ev-both-kinds", "m-ahead")).toBe(false);
    for (const who of ["m-has-seat", "m-ahead"]) {
      expect(await seatChargeFor(pool, "ev-both-kinds", who, "")).toMatchObject({ status: "held" });
      expect(await credits(who)).toBe(88);
    }
  });

  it("pressed while a fee is still on its way, the charge ends and the call that posts the fee returns it, once", async () => {
    await member("m-still-way");
    await gathering("ev-still-way", 12);
    let step = 0;
    let wrote = false;
    const on = watched(async (sql) => {
      if (sql === COMMITTED && step === 0) { step = 1; await withdrawRsvp(pool, "ev-still-way", "m-still-way"); }
      else if (sql.startsWith("INSERT INTO event_seat_charges")) wrote = true;
      else if (wrote && step === 1 && sql === CONNECTION) {
        step = 2;
        await withdrawRsvp(pool, "ev-still-way", "m-still-way");
        expect(await seatChargeFor(pool, "ev-still-way", "m-still-way", "")).toMatchObject({ status: "released" });
      }
    });
    expect(await say("ev-still-way", "m-still-way", "going", shown(12), undefined, on)).toMatchObject({ ok: false, reason: "not_open" });
    expect(step).toBe(2);
    expect(await credits("m-still-way")).toBe(100);
  });

  it("first answers to two priced gatherings at the same moment are both seated and charged", async () => {
    const places = [1, 2].map((i) => [`ev-many-${i}`, `m-many-${i}`] as const);
    for (const [ev, who] of places) { await member(who); await gathering(ev, 12); }
    const all = await Promise.all(places.map(([ev, who]) => say(ev, who, "going", shown(12))));
    expect(all.map((o) => o.ok && o.charged)).toEqual(places.map(() => units(12)));
    for (const [, who] of places) expect(await credits(who)).toBe(88);
  });
});

describe.skipIf(!configured)("a finished evening keeps the fees that arrived", () => {
  /** Evenings long over, and a clock of their own, so no other case's gathering is finished here. */
  const past = async (id: string, price: number, day: number) => {
    await gathering(id, price);
    await q("UPDATE events SET starts_at = ?, ends_at = ? WHERE id = ?", [`2020-01-0${day} 18:00:00`, `2020-01-0${day} 21:00:00`, id]);
  };
  const settle = (day: number, on: Pool = pool) => settleFinishedSeats(on, { now: new Date(`2020-01-1${day}T12:00:00Z`), timezone: "UTC" });
  const treasury = async () => (await balanceOf(pool, TREASURY, TOKEN)) / units(1);

  it("a charge whose fee is not in the ledger is ended, and every other fee is still there to give back", async () => {
    for (const who of ["m-paid-1", "m-paid-2", "m-elsewhere"]) await member(who);
    await member("m-unpaid", 12);
    await past("ev-over", 12, 1);
    await gathering("ev-ahead", 12);
    for (const who of ["m-paid-1", "m-paid-2"]) expect((await say("ev-over", who, "going")).ok).toBe(true);
    expect((await say("ev-ahead", "m-elsewhere", "going")).ok).toBe(true);
    // A place given up and taken again: the first fee was paid and came back, and the second charge has no pay leg in the ledger.
    expect((await say("ev-over", "m-unpaid", "going")).ok).toBe(true);
    await withdrawRsvp(pool, "ev-over", "m-unpaid");
    await q("INSERT INTO event_rsvps (id, event_id, user_id, status, idempotency_key) VALUES ('rs-unpaid', 'ev-over', 'm-unpaid', 'going', 'rs-unpaid')");
    await q("UPDATE event_seat_charges SET status = 'held', charge_seq = 2 WHERE event_id = 'ev-over' AND user_id = 'm-unpaid'");
    const before = await treasury();
    expect(await settle(1)).toMatchObject({ settled: 2, amount: units(24) });
    expect((await treasury()) - before).toBe(24);
    expect(await seatChargeFor(pool, "ev-over", "m-unpaid", "")).toMatchObject({ status: "released" });
    expect(await credits("m-unpaid")).toBe(12);
    expect(await seatEscrowDrift(pool)).toEqual([]);
    await withdrawRsvp(pool, "ev-ahead", "m-elsewhere");
    expect(await credits("m-elsewhere")).toBe(100);
  });

  /** The pool, with its connection lost once: after a charge was marked released, before its refund is posted. */
  const lostAtTheRefund = () => {
    let marked = false;
    let lost = false;
    return watched(async (sql) => {
      if (sql.startsWith("UPDATE event_seat_charges SET status = 'released'")) marked = true;
      else if (marked && !lost && sql === CONNECTION) { lost = true; throw new Error("the connection dropped"); }
    });
  };
  const refundsOf = async (ev: string) => (await q("SELECT id FROM token_ledger WHERE source = 'event_seat_refund' AND source_ref = ?", [ev]))[0].length;

  it("a refund that stopped part way is finished by the next settlement, at a gathering that was removed and at one that stands", async () => {
    for (const who of ["m-ended-1", "m-ended-2", "m-ended-3", "m-ended-line"]) await member(who);
    await past("ev-ended", 12, 1);
    expect((await say("ev-ended", "m-ended-1", "going")).ok).toBe(true);
    await q("DELETE FROM event_rsvps WHERE event_id = 'ev-ended'");
    await q("DELETE FROM events WHERE id = 'ev-ended'");
    await expect(settle(1, lostAtTheRefund())).rejects.toThrow("the connection dropped");
    expect(await seatChargeFor(pool, "ev-ended", "m-ended-1", "")).toMatchObject({ status: "released" });
    expect(await credits("m-ended-1")).toBe(88);

    // At a gathering ahead: one answer taken back, and one place in the line left.
    await gathering("ev-ends", 12, { capacity: 1 });
    expect((await say("ev-ends", "m-ended-2", "going")).ok).toBe(true);
    expect((await joinWaitlist(pool, "ev-ends", "m-ended-line")).ok).toBe(true);
    await expect(leaveWaitlist(lostAtTheRefund(), "ev-ends", "m-ended-line")).rejects.toThrow("the connection dropped");
    await expect(withdrawRsvp(lostAtTheRefund(), "ev-ends", "m-ended-2")).rejects.toThrow("the connection dropped");
    expect((await say("ev-ends", "m-ended-3", "going")).ok).toBe(true);

    for (let run = 0; run < 2; run++) {
      await settle(1);
      for (const who of ["m-ended-1", "m-ended-2", "m-ended-line"]) expect(await credits(who)).toBe(100);
      expect(await credits("m-ended-3"), "a place that stands keeps its fee").toBe(88);
      expect([await refundsOf("ev-ended"), await refundsOf("ev-ends")]).toEqual([1, 2]);
    }
  });

  it("a refund the ledger refuses keeps its row through a removal, and the settlement returns it once the ledger takes it", async () => {
    for (const who of ["m-refused", "m-paid-back"]) await member(who);
    await gathering("ev-refused", 12);
    for (const who of ["m-paid-back", "m-refused"]) expect((await say("ev-refused", who, "going")).ok).toBe(true);
    // An amount that escrow cannot cover, so the ledger refuses this one refund outright.
    const fee = units(12);
    await q("UPDATE event_seat_charges SET amount = 2000000000 WHERE event_id = 'ev-refused' AND user_id = 'm-refused'");
    expect(await deleteGathering(pool, "ev-refused")).toBe(true);
    expect(await seatChargeFor(pool, "ev-refused", "m-paid-back", "")).toBeNull();
    expect(await credits("m-paid-back")).toBe(100);
    expect(await seatChargeFor(pool, "ev-refused", "m-refused", "")).toMatchObject({ status: "released" });
    await settle(1);
    expect(await credits("m-refused")).toBe(88);
    await q("UPDATE event_seat_charges SET amount = ? WHERE event_id = 'ev-refused' AND user_id = 'm-refused'", [fee]);
    for (let run = 0; run < 2; run++) {
      await settle(1);
      expect(await credits("m-refused")).toBe(100);
    }
    expect(await refundsOf("ev-refused")).toBe(2);
  });

  it("a removal drops a kept charge once its keep leg is in the ledger, and leaves one without it", async () => {
    for (const who of ["m-keep-1", "m-keep-2"]) await member(who);
    await past("ev-keeps", 12, 3);
    for (const who of ["m-keep-1", "m-keep-2"]) expect((await say("ev-keeps", who, "going")).ok).toBe(true);
    // The run stops after it marked the second charge kept, before that one's transfer.
    let marked = 0;
    const on = watched(async (sql) => {
      if (sql.startsWith("UPDATE event_seat_charges SET status = 'kept'")) marked += 1;
      if (marked === 2 && sql === CONNECTION) throw new Error("the connection dropped");
    });
    await expect(settle(3, on)).rejects.toThrow("the connection dropped");
    expect(await deleteGathering(pool, "ev-keeps")).toBe(true);
    const [left] = await q("SELECT user_id, status FROM event_seat_charges WHERE event_id = 'ev-keeps'");
    expect(left.map((r: any) => r.status)).toEqual(["kept"]);
    // Opened again by hand, it is ended like any other charge at a gathering that is gone.
    await q("UPDATE event_seat_charges SET status = 'held' WHERE event_id = 'ev-keeps'");
    await settle(3);
    expect(await credits(left[0].user_id)).toBe(100);
    expect((await credits("m-keep-1")) + (await credits("m-keep-2"))).toBe(188);
  });

  it("a charge whose keep leg is in the ledger gets no refund, whichever call asks, and a removal drops its row", async () => {
    for (const who of ["m-settled", "m-beside"]) await member(who);
    await past("ev-settled", 12, 3);
    expect((await say("ev-settled", "m-settled", "going")).ok).toBe(true);
    expect(await settle(3)).toMatchObject({ settled: 1 });
    // Another person's fee is in escrow beside it, for an evening ahead.
    await gathering("ev-beside", 12);
    expect((await say("ev-beside", "m-beside", "going")).ok).toBe(true);
    await q("UPDATE event_seat_charges SET status = 'released' WHERE event_id = 'ev-settled'");
    for (let run = 0; run < 2; run++) {
      const r = await settle(3);
      expect([r.settled, r.returned, r.waiting]).toEqual([0, 0, undefined]);
    }
    await withdrawRsvp(pool, "ev-settled", "m-settled");
    expect(await refundPlace(pool, "ev-settled", "m-settled", "", "You changed your answer")).toMatchObject({ refunded: 0, alreadySettled: true });
    await releasePlacesOf(pool, "m-settled");
    expect(await deleteGathering(pool, "ev-settled")).toBe(true);
    expect(await refundsOf("ev-settled")).toBe(0);
    expect([await credits("m-settled"), await credits("m-beside")]).toEqual([88, 88]);
    expect(await seatChargeFor(pool, "ev-settled", "m-settled", "")).toBeNull();
  });

  it("a charge still held at a gathering that was removed is ended, and its fee goes back", async () => {
    await member("m-orphan");
    await past("ev-orphan", 12, 1);
    expect((await say("ev-orphan", "m-orphan", "going")).ok).toBe(true);
    await q("DELETE FROM event_rsvps WHERE event_id = 'ev-orphan'");
    await q("DELETE FROM events WHERE id = 'ev-orphan'");
    expect(await settle(1)).toMatchObject({ settled: 0, amount: 0 });
    expect(await credits("m-orphan")).toBe(100);
    expect(await seatChargeFor(pool, "ev-orphan", "m-orphan", "")).toMatchObject({ status: "released" });
  });

  it("a fee is either kept or returned, whichever of the two comes first", async () => {
    await member("m-returned");
    await member("m-kept");
    await past("ev-returned", 12, 2);
    expect((await say("ev-returned", "m-returned", "going")).ok).toBe(true);
    const before = await treasury();
    let gave = false;
    // Given up after the run has read which fees are held.
    const on = watched(async (sql) => {
      if (gave || !sql.startsWith("SELECT c.* FROM event_seat_charges c JOIN events e")) return;
      gave = true;
      await withdrawRsvp(pool, "ev-returned", "m-returned");
    });
    expect(await settle(2, on)).toMatchObject({ settled: 0, amount: 0 });
    expect(gave).toBe(true);
    expect(await credits("m-returned")).toBe(100);
    expect(await treasury()).toBe(before);

    await past("ev-kept", 12, 2);
    expect((await say("ev-kept", "m-kept", "going")).ok).toBe(true);
    let kept: unknown = null;
    // Kept after the refund has read the charge as held.
    const giving = watched(async (sql) => {
      if (kept || !sql.startsWith("SELECT * FROM event_seat_charges WHERE event_id = ?")) return;
      kept = {};
      kept = await settle(2);
    });
    expect(await refundPlace(giving, "ev-kept", "m-kept", "", "You changed your answer")).toMatchObject({ refunded: 0, alreadySettled: true });
    expect(kept).toMatchObject({ settled: 1, amount: units(12) });
    expect(await credits("m-kept")).toBe(88);
    expect((await treasury()) - before).toBe(12);
  });
});

describe.skipIf(!configured)("a draft closes as confirmed when its answer stands", () => {
  const PRICE = { seatPrice: 12, seatToken: TOKEN };
  const drafted = async (who: string, ev: string) => {
    const made = await proposeMemberDraft(pool, who, "event_rsvp", { eventId: ev, status: "going" }, "assistant");
    if (!made.ok) throw new Error(made.error);
    return made.draft;
  };
  /** The first yes is seated, its charge is written and its fee is about to be sent when the second one is given. */
  const together = async (first: (on: Pool) => Promise<unknown>, second: () => Promise<unknown>) => {
    let wrote = false;
    let other: Promise<unknown> | null = null;
    let heard = false;
    const on = watched(async (sql) => {
      if (sql.startsWith("INSERT INTO event_seat_charges")) wrote = true;
      else if (wrote && !other && sql === CONNECTION) {
        other = second().finally(() => { heard = true; });
        await new Promise((r) => setTimeout(r, 300));
        expect(heard, "the second yes waits for the first").toBe(false);
      }
    });
    const one = await first(on);
    expect(other).not.toBeNull();
    return [one, await other];
  };

  it("two yeses at once and a balance that is short: both hear why, nobody is seated, and the draft waits on", async () => {
    await member("m-two-yes", 3);
    await gathering("ev-two-yes", 12);
    const draft = await drafted("m-two-yes", "ev-two-yes");
    const yes = (on: Pool = pool) => confirmRsvpDraft(on, draft, { id: "m-two-yes" }, PRICE);
    const page = () => rsvpInTurn(pool, "ev-two-yes", "m-two-yes", "going", undefined, undefined, shown(12));
    for (const second of [() => yes(), page]) {
      const [one, two] = (await together(yes, second)) as any[];
      expect(one).toMatchObject({ ok: false, reason: "unpaid" });
      expect(two).toEqual(one);
      expect(await answers("ev-two-yes")).toEqual([]);
      expect(await seatChargeFor(pool, "ev-two-yes", "m-two-yes", "")).toBeNull();
      expect((await memberDraftById(pool, draft.id))?.status).toBe("proposed");
    }
    expect(await credits("m-two-yes")).toBe(3);
  });

  it("two yeses at once that the balance covers: one place, one fee, and the draft is confirmed", async () => {
    await member("m-both-yes");
    await gathering("ev-both-yes", 12);
    const draft = await drafted("m-both-yes", "ev-both-yes");
    const yes = (on: Pool = pool) => confirmRsvpDraft(on, draft, { id: "m-both-yes" }, PRICE);
    const [one, two] = await together(yes, () => yes());
    expect(one).toMatchObject({ ok: true, charged: units(12) });
    expect(two).toMatchObject({ ok: true, duplicate: true });
    expect(await credits("m-both-yes")).toBe(88);
    expect(await memberDraftById(pool, draft.id)).toMatchObject({ status: "confirmed", createdRef: "ev-both-yes" });
  });
});

describe.skipIf(!configured)("somebody who leaves the village gets back the fee of every place they have not used", () => {
  /** The erasure's pool, with a step run once, right after it read the person's fees for the `nth` time. */
  const afterRead = (nth: number, step: () => Promise<unknown>) => {
    let read = 0;
    return watched(async (sql) => { if (sql.startsWith("SELECT c.event_id, c.user_id") && ++read === nth) await step(); });
  };
  const afterTheFirstRead = (step: () => Promise<unknown>) => afterRead(1, step);
  const refunds = async (ev: string) => (await q("SELECT id FROM token_ledger WHERE source = 'event_seat_refund' AND source_ref = ?", [ev]))[0].length;

  it("a yes, and a place in the line, seated and paid for after the fees were read", async () => {
    for (const who of ["m-goes", "m-goes-sits", "m-goes-next"]) await member(who);
    await gathering("ev-goes", 12, { capacity: 1 });
    await gathering("ev-goes-line", 12, { capacity: 1 });
    expect((await say("ev-goes-line", "m-goes-sits", "going")).ok).toBe(true);
    const out = await releasePlacesOf(afterTheFirstRead(async () => {
      expect(await say("ev-goes", "m-goes", "going", shown(12))).toMatchObject({ ok: true, charged: units(12) });
      expect(await joinWaitlist(pool, "ev-goes", "m-goes-next", undefined, shown(12))).toMatchObject({ ok: true });
      expect(await joinWaitlist(pool, "ev-goes-line", "m-goes", undefined, shown(12))).toMatchObject({ ok: true, charged: units(12) });
    }), "m-goes", { timeZone: "UTC" });
    expect(out).toEqual({ answers: 1, promoted: 1, refunded: 2 });
    expect(await credits("m-goes")).toBe(100);
    expect(await answers("ev-goes")).toEqual(["m-goes-next going"]);
    // Run again: nothing is left to do, and nothing is posted.
    expect(await releasePlacesOf(pool, "m-goes", { timeZone: "UTC" })).toEqual({ answers: 0, promoted: 0, refunded: 0 });
    expect([await refunds("ev-goes"), await refunds("ev-goes-line")]).toEqual([1, 1]);
  });

  it("a place in the line that is paid for right after the fees were read for the second time", async () => {
    for (const who of ["m-second", "m-second-sits"]) await member(who);
    await gathering("ev-second", 12, { capacity: 1 });
    expect((await say("ev-second", "m-second-sits", "going")).ok).toBe(true);
    let took: unknown;
    const on = afterRead(2, async () => { took = await joinWaitlist(pool, "ev-second", "m-second", undefined, shown(12)); });
    expect(await releasePlacesOf(on, "m-second", { timeZone: "UTC" })).toEqual({ answers: 0, promoted: 0, refunded: 1 });
    expect(took).toMatchObject({ ok: true, charged: units(12) });
    expect(await credits("m-second")).toBe(100);
    expect(await refunds("ev-second")).toBe(1);
  });

  it("a fee that lands after the last read is returned by the call that posted it", async () => {
    await member("m-lands");
    await gathering("ev-lands", 12);
    let wrote = false;
    let left: unknown = null;
    const on = watched(async (sql) => {
      if (sql.startsWith("INSERT INTO event_seat_charges")) wrote = true;
      else if (wrote && !left && sql === CONNECTION) { left = {}; left = await releasePlacesOf(pool, "m-lands", { timeZone: "UTC" }); }
    });
    expect(await say("ev-lands", "m-lands", "going", shown(12), undefined, on)).toMatchObject({ ok: false, reason: "not_open" });
    expect(left).toMatchObject({ answers: 1, refunded: 0 });
    expect(await credits("m-lands")).toBe(100);
    expect(await refunds("ev-lands")).toBe(1);
  });

  it("a place that was not used comes back once its evening is over, and a used one waits for the settlement", async () => {
    for (const who of ["m-parts", "m-parts-sits"]) await member(who);
    for (const ev of ["ev-p-line", "ev-p-seat", "ev-p-off", "ev-p-gone"]) await gathering(ev, 5, { capacity: 1 });
    expect((await say("ev-p-line", "m-parts-sits", "going")).ok).toBe(true);
    expect((await joinWaitlist(pool, "ev-p-line", "m-parts")).ok).toBe(true);
    for (const ev of ["ev-p-seat", "ev-p-off", "ev-p-gone"]) expect((await say(ev, "m-parts", "going")).ok).toBe(true);
    expect(await credits("m-parts")).toBe(80);
    await q("UPDATE events SET status = 'cancelled' WHERE id = 'ev-p-off'");
    await q("DELETE FROM events WHERE id = 'ev-p-gone'");
    const over = { now: new Date(Date.now() + 8 * 86_400_000), timeZone: "UTC" };
    for (let run = 0; run < 2; run++) {
      expect(await releasePlacesOf(pool, "m-parts", over)).toMatchObject({ refunded: run === 0 ? 3 : 0 });
      expect(await credits("m-parts")).toBe(95);
    }
    expect(await seatChargeFor(pool, "ev-p-seat", "m-parts", "")).toMatchObject({ status: "held" });
  });
});

describe.skipIf(!configured)("one person, one evening, one place, one fee", () => {
  const waiting = async (ev: string) => (await q("SELECT user_id FROM event_waitlist WHERE event_id = ? AND promoted_at IS NULL AND left_at IS NULL ORDER BY created_at, id", [ev]))[0].map((r: any) => r.user_id);
  const legs = async (ev: string, source: string) => (await q("SELECT id FROM token_ledger WHERE source = ? AND source_ref = ?", [source, ev]))[0].length;
  const stands = async (ev: string, who: string) => {
    const charge = await seatChargeFor(pool, ev, who, "");
    return [(await answers(ev)).includes(`${who} going`), (await waiting(ev)).includes(who), charge?.status, await credits(who)];
  };
  /** One seat taken and `who` waiting, paid. The room opens, and their yes comes before the line is served. */
  const both = async (ev: string, who: string, sits: string, ahead?: string) => {
    for (const m of [who, sits, ...(ahead ? [ahead] : [])]) await member(m);
    await gathering(ev, 12, { capacity: 1 });
    expect((await say(ev, sits, "going", shown(12))).ok).toBe(true);
    if (ahead) expect(await joinWaitlist(pool, ev, ahead, undefined, shown(12))).toMatchObject({ ok: true, position: 1 });
    // The line goes by the millisecond somebody joined.
    await new Promise((r) => setTimeout(r, 5));
    expect(await joinWaitlist(pool, ev, who, undefined, shown(12))).toMatchObject({ ok: true, charged: units(12) });
    await q("UPDATE events SET capacity = 2 WHERE id = ?", [ev]);
    expect(await say(ev, who, "going", shown(12))).toMatchObject({ ok: true, charged: 0 });
    expect(await stands(ev, who)).toEqual([true, true, "held", 88]);
    expect(await seatEscrowDrift(pool)).toEqual([]);
  };
  const exits = [
    ["back", (ev: string, who: string) => withdrawRsvp(pool, ev, who)],
    ["declined", (ev: string, who: string) => say(ev, who, "declined")],
  ] as const;

  it.each(exits)("leaving the line first and then the seat (%s): the fee goes back with the seat, once", async (how, press) => {
    const [ev, who] = [`ev-one-line-${how}`, `m-one-line-${how}`];
    await both(ev, who, `s-one-line-${how}`);
    expect(await leaveWaitlist(pool, ev, who)).toBe(true);
    expect(await stands(ev, who)).toEqual([true, false, "held", 88]);
    for (let again = 0; again < 2; again++) {
      await press(ev, who);
      expect(await stands(ev, who)).toEqual([false, false, "released", 100]);
    }
    expect([await legs(ev, "event_seat_fee"), await legs(ev, "event_seat_refund")]).toEqual([2, 1]);
  });

  it.each(exits)("giving the seat up (%s) while the line seats the same person again: the fee stays, and the next press returns it", async (how, press) => {
    const [ev, who] = [`ev-one-again-${how}`, `m-one-again-${how}`];
    await both(ev, who, `s-one-again-${how}`);
    await press(ev, who);
    expect(await stands(ev, who)).toEqual([true, false, "held", 88]);
    await press(ev, who);
    expect(await stands(ev, who)).toEqual([false, false, "released", 100]);
    expect(await legs(ev, "event_seat_refund")).toBe(1);
  });

  it.each(exits)("giving the seat up (%s) with somebody ahead in the line: the fee stays with the place in the line, and leaving it returns it", async (how, press) => {
    const [ev, who, ahead] = [`ev-one-ahead-${how}`, `m-one-ahead-${how}`, `a-one-ahead-${how}`];
    await both(ev, who, `s-one-ahead-${how}`, ahead);
    await press(ev, who);
    expect(await stands(ev, ahead)).toEqual([true, false, "held", 88]);
    expect(await stands(ev, who)).toEqual([false, true, "held", 88]);
    expect(await leaveWaitlist(pool, ev, who)).toBe(true);
    expect(await stands(ev, who)).toEqual([false, false, "released", 100]);
  });

  it("the line and the seat given up at the same moment, from two processes: whoever comes second returns the fee, once", async () => {
    await both("ev-one-race", "m-one-race", "s-one-race");
    await q("UPDATE events SET capacity = 1 WHERE id = 'ev-one-race'");
    await Promise.all([leaveWaitlist(pool, "ev-one-race", "m-one-race"), withdrawRsvp(pool, "ev-one-race", "m-one-race")]);
    expect(await stands("ev-one-race", "m-one-race")).toEqual([false, false, "released", 100]);
    expect(await legs("ev-one-race", "event_seat_refund")).toBe(1);
  });

  it("a seat given up while its fee is on its way, with an earlier place in the line: one place, one fee, and the answer says which", async () => {
    for (const [ev, who, ahead] of [["ev-one-way", "m-one-way", ""], ["ev-one-full", "m-one-full", "a-one-full"]]) {
      await member(who);
      await gathering(ev, 0, { capacity: 1 });
      await member(`s-${ev}`);
      expect((await say(ev, `s-${ev}`, "going", null)).ok).toBe(true);
      if (ahead) { await member(ahead); expect((await joinWaitlist(pool, ev, ahead, undefined, null)).ok).toBe(true); }
      await new Promise((r) => setTimeout(r, 5));
      expect((await joinWaitlist(pool, ev, who, undefined, null)).ok).toBe(true);
      await priceIt(ev, 12);
      await q("UPDATE events SET capacity = 2 WHERE id = ?", [ev]);
      let wrote = false;
      const on = watched(async (sql) => {
        if (sql.startsWith("INSERT INTO event_seat_charges")) wrote = true;
        else if (wrote && sql === CONNECTION) { wrote = false; await withdrawRsvp(pool, ev, who); }
      });
      const heard = await say(ev, who, "going", shown(12), undefined, on);
      if (ahead) expect(heard).toEqual({ ok: false, reason: "full" });
      else expect(heard).toMatchObject({ ok: true, duplicate: true, charged: units(12) });
      expect(await stands(ev, who)).toEqual([!ahead, !!ahead, "held", 88]);
      await (ahead ? leaveWaitlist(pool, ev, who) : withdrawRsvp(pool, ev, who));
      expect(await stands(ev, who)).toEqual([false, false, "released", 100]);
    }
  });

  it("a position given up for a seat while its fee is on its way: one fee, which stays with the seat", async () => {
    for (const m of ["m-one-swap", "s-one-swap"]) await member(m);
    await gathering("ev-one-swap", 12, { capacity: 1 });
    expect((await say("ev-one-swap", "s-one-swap", "going", shown(12))).ok).toBe(true);
    let wrote = false;
    const on = watched(async (sql) => {
      if (sql.startsWith("INSERT INTO event_seat_charges")) wrote = true;
      else if (wrote && sql === CONNECTION) {
        wrote = false;
        await q("UPDATE events SET capacity = 2 WHERE id = 'ev-one-swap'");
        expect(await say("ev-one-swap", "m-one-swap", "going", shown(12))).toMatchObject({ ok: true, status: "going" });
        expect(await leaveWaitlist(pool, "ev-one-swap", "m-one-swap")).toBe(true);
      }
    });
    expect(await joinWaitlist(on, "ev-one-swap", "m-one-swap", undefined, shown(12))).toEqual({ ok: false, reason: "already_going" });
    expect(await stands("ev-one-swap", "m-one-swap")).toEqual([true, false, "held", 88]);
    expect([await legs("ev-one-swap", "event_seat_fee"), await legs("ev-one-swap", "event_seat_refund")]).toEqual([2, 0]);
  });

  it("at a gathering that is called off or back to draft, giving either up returns a fee that is still held, once", async () => {
    for (const status of ["cancelled", "draft"]) {
      const [ev, who] = [`ev-one-${status}`, `m-one-${status}`];
      await both(ev, who, `s-one-${status}`);
      // The state a save leaves when its refunds stopped part way.
      await q("UPDATE events SET status = ? WHERE id = ?", [status, ev]);
      await (status === "draft" ? leaveWaitlist(pool, ev, who) : withdrawRsvp(pool, ev, who));
      expect(await stands(ev, who)).toEqual([status === "draft", status !== "draft", "released", 100]);
      await leaveWaitlist(pool, ev, who);
      await withdrawRsvp(pool, ev, who);
      expect(await stands(ev, who)).toEqual([false, false, "released", 100]);
      expect(await legs(ev, "event_seat_refund")).toBe(1);
    }
  });

  it("a used seat's fee is kept with a place in the line still open beside it, and somebody who only waited gets theirs back", async () => {
    await both("ev-one-used", "m-one-used", "s-one-used");
    await member("w-one-used");
    expect((await joinWaitlist(pool, "ev-one-used", "w-one-used", undefined, shown(12))).ok).toBe(true);
    await q("UPDATE events SET starts_at = '2020-02-10 19:00:00' WHERE id = 'ev-one-used'");
    for (let run = 0; run < 2; run++) await settleFinishedSeats(pool, { now: new Date("2020-02-12T12:00:00Z"), timezone: "UTC" });
    expect([await legs("ev-one-used", "event_seat_kept"), await legs("ev-one-used", "event_seat_refund")]).toEqual([2, 1]);
    expect(await stands("ev-one-used", "m-one-used")).toEqual([true, true, "kept", 88]);
    expect(await credits("w-one-used")).toBe(100);
    expect(await leaveWaitlist(pool, "ev-one-used", "m-one-used")).toBe(true);
    expect(await stands("ev-one-used", "m-one-used")).toEqual([true, false, "kept", 88]);
  });

  it("leaving the village gives both up: one fee back ahead of the evening, and a used seat's fee waits for the settlement", async () => {
    await both("ev-one-goes", "m-one-goes", "s-one-goes");
    expect(await releasePlacesOf(pool, "m-one-goes", { timeZone: "UTC" })).toMatchObject({ refunded: 1 });
    expect(await stands("ev-one-goes", "m-one-goes")).toEqual([false, false, "released", 100]);
    await both("ev-one-went", "m-one-went", "s-one-went");
    expect(await releasePlacesOf(pool, "m-one-went", { now: new Date(Date.now() + 8 * 86_400_000), timeZone: "UTC" })).toMatchObject({ refunded: 0 });
    expect(await stands("ev-one-went", "m-one-went")).toEqual([false, false, "held", 88]);
  });

  it("leaving the village after the evening, stopped once the answer is gone: the resume leaves a used seat's fee to the settlement, which keeps it once", async () => {
    await both("ev-one-stop", "m-one-stop", "s-one-stop");
    const over = { now: new Date(Date.now() + 8 * 86_400_000), timeZone: "UTC" };
    const stops = watched(async (sql) => { if (sql === COMMITTED) throw new Error("the process stopped"); });
    await expect(releasePlacesOf(stops, "m-one-stop", over)).rejects.toThrow("the process stopped");
    expect(await releasePlacesOf(pool, "m-one-stop", over)).toMatchObject({ refunded: 0 });
    expect(await stands("ev-one-stop", "m-one-stop")).toEqual([false, false, "held", 88]);
    await q("UPDATE events SET starts_at = '2020-02-10 19:00:00' WHERE id = 'ev-one-stop'");
    for (let run = 0; run < 2; run++) await settleFinishedSeats(pool, { now: new Date("2020-02-12T12:00:00Z"), timezone: "UTC" });
    expect([await legs("ev-one-stop", "event_seat_kept"), await legs("ev-one-stop", "event_seat_refund")]).toEqual([2, 0]);
    expect(await stands("ev-one-stop", "m-one-stop")).toEqual([false, false, "kept", 88]);
  });
});

describe.skipIf(!configured)("somebody seated by the queue is told once the connection is back in the pool", () => {
  it("a notice that reads the same pool is written while that pool has one connection", async () => {
    for (const who of ["m-gives-1", "m-gives-2", "m-told-1", "m-told-2"]) await member(who);
    const one = testPool(db, { connectionLimit: 1 });
    const told: string[] = [];
    setPromotionSink(async (people) => {
      for (const p of people) {
        const [[row]] = await one.query<any>("SELECT status FROM event_rsvps WHERE event_id = ? AND user_id = ?", [p.eventId, p.userId]); // module-review-ok: the notice's own read, on this suite's scratch schema
        told.push(`${p.userId} ${row?.status}`);
      }
    });
    try {
      for (const n of [1, 2]) {
        await gathering(`ev-notice-${n}`, 12, { capacity: 1 });
        expect((await say(`ev-notice-${n}`, `m-gives-${n}`, "going")).ok).toBe(true);
        expect((await joinWaitlist(pool, `ev-notice-${n}`, `m-told-${n}`)).ok).toBe(true);
      }
      expect(await withdrawRsvp(one, "ev-notice-1", "m-gives-1")).toBe(true);
      expect(await rsvp(one, "ev-notice-2", "m-gives-2", "declined")).toMatchObject({ ok: true });
    } finally {
      setPromotionSink(null);
      await one.end();
    }
    expect(told).toEqual(["m-told-1 going", "m-told-2 going"]);
    for (const who of ["m-gives-1", "m-gives-2"]) expect(await credits(who)).toBe(100);
    for (const who of ["m-told-1", "m-told-2"]) expect(await credits(who)).toBe(88);
  }, 20_000);
});

describe.skipIf(!configured)("a save at the moment of charging", () => {
  it("that lands after the seat and before the charge is decided is compared, so nothing is taken", async () => {
    await member("m-between");
    await gathering("ev-between", 12);
    let saves = 0;
    const on = watched(async (sql) => {
      if (sql !== READ || saves) return;
      saves = 1;
      await priceIt("ev-between", 20);
    });
    expect(await say("ev-between", "m-between", "going", shown(12), undefined, on)).toMatchObject({ ok: false, reason: "price_changed" });
    expect(saves).toBe(1);
    expect(await answers("ev-between")).toEqual([]);
    expect(await credits("m-between")).toBe(100);
  });

  it("that comes after the comparison waits for the charge to be decided, and the fee is the price agreed to", async () => {
    await member("m-locks");
    await gathering("ev-locks", 12);
    let saved = false;
    let saving: Promise<unknown> | null = null;
    const on = watched(async (sql) => {
      if (sql !== `${READ} FOR UPDATE` || saving) return;
      saving = priceIt("ev-locks", 20).then(() => { saved = true; });
      await new Promise((r) => setTimeout(r, 300));
      expect(saved, "the host's save waits on the gathering's row").toBe(false);
    });
    expect(await say("ev-locks", "m-locks", "going", shown(12), undefined, on)).toMatchObject({ ok: true, charged: units(12) });
    expect(saving).not.toBeNull();
    await saving;
    expect(await credits("m-locks")).toBe(88);
    expect(await seatChargeFor(pool, "ev-locks", "m-locks", "")).toMatchObject({ status: "held", amount: units(12) });
    const [[row]] = await q("SELECT seat_price FROM events WHERE id = 'ev-locks'");
    expect(Number(row.seat_price)).toBe(20);
  });

  it("two people answering at once for the last place: one is seated at the price agreed to, and one fee is held", async () => {
    await member("m-one");
    await member("m-two");
    await gathering("ev-last", 12, { capacity: 1 });
    const both = await Promise.all(["m-one", "m-two"].map((who) => say("ev-last", who, "going", shown(12))));
    expect(both.filter((o) => o.ok)).toHaveLength(1);
    expect(both.find((o) => !o.ok)).toMatchObject({ reason: "full" });
    expect(await answers("ev-last")).toHaveLength(1);
    expect((await credits("m-one")) + (await credits("m-two"))).toBe(188);
  });
});
