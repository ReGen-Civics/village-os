/**
 * THE PRICE SOMEBODY AGREED TO REACHES THE CHARGE, without a database: the real `rsvp()` and `chargeForPlace` over a village kept in
 * memory, with the ledger's post stood in for by a balance. What a lock holds back, and what the real ledger does, is in
 * rsvpAgreedPrice.db.test.ts.
 */
import type { Pool } from "mysql2/promise";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const purse = vi.hoisted(() => ({
  left: {} as Record<string, number>,
  posts: [] as Array<{ from: string; to: string; tokenType: string; amount: number }>,
  keys: new Set<string>(),
  /** Runs once, as the next fee is about to be posted: what somebody else does in that moment. */
  before: null as null | (() => Promise<unknown> | unknown),
  /** Runs once, as the next refund is about to be posted. */
  back: null as null | (() => Promise<unknown> | unknown),
  /** Runs once, right after the next fee has landed and before its caller hears so. */
  landed: null as null | (() => void),
  /** Whose refunds the ledger refuses outright, as it does one that escrow cannot cover. */
  refuses: new Set<string>(),
}));
vi.mock("./ledger", async (original) => ({
  ...(await original<typeof import("./ledger")>()),
  ledgerEntryExists: async (_pool: unknown, key: string) => purse.keys.has(key),
  postTransfer: async (_pool: unknown, t: { from: string; to: string; tokenType: string; amount: number; idempotencyKey: string }) => {
    const before = t.from.startsWith("mem:") ? purse.before : null;
    if (before) { purse.before = null; await before(); }
    const back = t.idempotencyKey.endsWith(":refund") ? purse.back : null;
    if (back) { purse.back = null; await back(); }
    if (t.idempotencyKey.endsWith(":refund") && purse.refuses.has(t.to)) return { ok: false, duplicate: false, toBalance: 0, error: "insufficient balance" };
    if (purse.keys.has(t.idempotencyKey)) return { ok: true, duplicate: true, toBalance: 0 };
    if (t.from.startsWith("mem:") && (purse.left[t.from] ?? 0) < t.amount) return { ok: false, duplicate: false, toBalance: 0, error: "insufficient balance" };
    purse.left[t.from] = (purse.left[t.from] ?? 0) - t.amount;
    purse.left[t.to] = (purse.left[t.to] ?? 0) + t.amount;
    purse.keys.add(t.idempotencyKey);
    purse.posts.push({ from: t.from, to: t.to, tokenType: t.tokenType, amount: t.amount });
    const landed = t.from.startsWith("mem:") ? purse.landed : null;
    if (landed) { purse.landed = null; landed(); }
    return { ok: true, duplicate: false, toBalance: 0 };
  },
}));

import { joinWaitlist, joinWaitlistInTurn, leaveWaitlist, leaveWaitlistInTurn, releasePlacesOf, setPromotionSink } from "./calendarCommunity";
import { cantMakeItAction } from "./comms/cantMakeIt";
import { takeSeatOrQueue } from "./comms/guests";
import { commsSink } from "./commsSink";
import { chargeForPlace, finishRefund, refundAllPlaces, refundPlace, seatPriceSent, seatPriceShown, settleFinishedSeats, type SeatChargeRow, type SeatPrice } from "./eventSeats";
import { deleteGathering, rsvp, rsvpInTurn, updateGathering, withdrawRsvp, withdrawRsvpInTurn } from "./gatherings";
import { loadTokenRegistry } from "./ledger";
import { confirmRsvpDraft } from "./rsvpDraftPrice";

const TOKENS = [
  { slug: "credits", name: "Seeds", kind: "credit", governance: "platform", transferable: 1, decimals: 0, active: 1, is_example: 0 },
  { slug: "hours", name: "Hours", kind: "credit", governance: "platform", transferable: 1, decimals: 4, active: 1, is_example: 0 },
];
type Row = Record<string, any>;
/** How a removal reads the charges of its gathering. */
const CHARGES = "SELECT * FROM event_seat_charges WHERE event_id = ?";
const SEAT = "WHERE event_id = ? AND user_id = ? AND occurrence_key = ? AND status = 'going'";

/** One gathering and its rows. Every statement these functions make is answered here; any other throws. */
class Village {
  event: Row = { id: "ev", title: "Long supper", capacity: null, status: "scheduled", recurrence: null, removed_at: null, seat_price: 12, seat_token: "credits" };
  rsvps: Row[] = [];
  charges: Row[] = [];
  queue: Row[] = [];
  /** How each assistant's draft was decided. */
  drafts: Record<string, string> = {};
  /** Set once the gathering's row is deleted. */
  gone = false;
  said: string[] = [];
  /** Runs after a statement was answered, as somebody else's save would. */
  after: (sql: string) => void | Promise<void> = () => {};
  /** Runs before a connection is handed out, when nobody holds one. */
  released: () => Promise<void> = async () => {};
  /** Runs right after a transaction commits. */
  committed: () => Promise<void> = async () => {};
  /** Connections handed out and not given back. */
  out = 0;
  private clock = 0;
  private kept: string | null = null;

  answer(user: string, status: string, over: Row = {}) {
    this.rsvps.push({ id: `rs-${user}-${over.occurrence_key ?? ""}`, event_id: "ev", user_id: user, status, idempotency_key: `first:${user}:${over.occurrence_key ?? ""}`, occurrence_key: "", created_at: "long ago", updated_at: "last week", ...over });
  }
  line(user: string, over: Row = {}) {
    this.queue.push({ id: `wl-${user}`, event_id: "ev", user_id: user, occurrence_key: "", created_at: `joined ${++this.clock}`, promoted_at: null, left_at: null, ...over });
  }
  of(user: string, occ = "") {
    return this.rsvps.find((r) => r.user_id === user && r.occurrence_key === occ) ?? null;
  }
  get pool(): Pool {
    return { query: this.query, getConnection: async () => { await this.released(); this.out++; return this.conn; } } as unknown as Pool;
  }
  private conn = {
    beginTransaction: async () => { this.said.push("BEGIN"); this.kept = JSON.stringify([this.rsvps, this.charges, this.queue]); },
    commit: async () => { this.said.push("COMMIT"); this.kept = null; await this.committed(); },
    rollback: async () => { this.said.push("ROLLBACK"); if (this.kept) [this.rsvps, this.charges, this.queue] = JSON.parse(this.kept); this.kept = null; },
    release: () => { this.out--; },
    query: (sql: string, p?: unknown[]) => this.query(sql, p),
  };
  query = async (sql: string, p: any[] = []): Promise<any> => {
    this.said.push(sql);
    const out = this.run(sql, p);
    await this.after(sql);
    return out;
  };
  /** An UPDATE, which moves `updated_at` by itself unless the statement sets it. */
  private touch(r: Row, set: Row) {
    Object.assign(r, { updated_at: `tick ${++this.clock}` }, set);
    return [{}];
  }
  private run(sql: string, p: any[]): any {
    const place = (rows: Row[], event: number, user: number, occ: number) => rows.filter((r) => r.event_id === p[event] && r.user_id === p[user] && r.occurrence_key === p[occ]).map((r) => ({ ...r }));
    if (sql.includes("FROM tokens")) return [TOKENS];
    // Removing the gathering: closed, its charges read, and then its rows, table by table.
    const closed = sql.match(/^UPDATE events SET status = '(\w+)' WHERE id = \?$/);
    if (closed) { this.event.status = closed[1]; return [{}]; }
    // A save from the editor: each column it names, in order. The count of answers on its card is nobody's question here.
    const saved = sql.match(/^UPDATE events SET (.+) WHERE id = \?$/);
    if (saved) { saved[1].split(", ").forEach((column, i) => { this.event[column.replace(" = ?", "")] = p[i]; }); return [{}]; }
    if (/^SELECT event_id, occurrence_key,\s+SUM\(/.test(sql)) return [[]];
    if (sql.startsWith("SELECT DISTINCT occurrence_key FROM event_waitlist")) {
      const live = this.queue.filter((r) => !r.promoted_at && !r.left_at).map((r) => r.occurrence_key);
      return [Array.from(new Set(live)).map((occurrence_key) => ({ occurrence_key }))];
    }
    if (sql === CHARGES) return [this.charges.map((r) => ({ ...r }))];
    if (sql.startsWith("UPDATE member_drafts SET status = ?")) {
      if (this.drafts[p[2]] !== "proposed") return [{ affectedRows: 0 }];
      this.drafts[p[2]] = p[0];
      return [{ affectedRows: 1 }];
    }
    // What an erasure reads and drops of one person.
    if (sql.startsWith("SELECT c.event_id, c.user_id")) {
      const { starts_at, ends_at, recurrence } = this.event;
      return [this.charges.filter((r) => r.user_id === p[0] && r.status !== "kept").map((r) => ({ ...r, ...(this.gone ? { gathering_id: null } : { gathering_id: "ev", starts_at, ends_at, recurrence }) }))];
    }
    if (sql.startsWith("SELECT event_id, occurrence_key, status FROM event_rsvps WHERE user_id = ?")) return [this.rsvps.filter((r) => r.user_id === p[0]).map((r) => ({ ...r }))];
    if (sql === "DELETE FROM event_waitlist WHERE user_id = ?") { const held = this.queue.length; this.queue = this.queue.filter((r) => r.user_id !== p[0]); return [{ affectedRows: held - this.queue.length }]; }
    // The charges that say released, newest first and a page at a time, and which of their legs the ledger holds.
    if (sql.startsWith("SELECT * FROM event_seat_charges WHERE status = 'released'")) {
      const older = this.charges.filter((r) => r.status === "released" && (p.length === 1 || r.id < p[0]));
      return [older.sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, p[p.length - 1]).map((r) => ({ ...r }))];
    }
    if (sql.startsWith("SELECT idempotency_key FROM token_ledger")) return [p.filter((k) => purse.keys.has(k)).map((k) => ({ idempotency_key: k }))];
    if (sql === "DELETE FROM event_seat_charges WHERE event_id = ? AND (id, charge_seq) IN (?)") {
      this.charges = this.charges.filter((r) => !(p[1] as unknown[][]).some(([id, seq]) => r.id === id && r.charge_seq === seq));
      return [{}];
    }
    if (sql === "DELETE FROM event_rsvps WHERE event_id = ?") { this.rsvps = []; return [{}]; }
    if (sql === "DELETE FROM event_waitlist WHERE event_id = ?") { this.queue = []; return [{}]; }
    if (/^DELETE (ss )?FROM event_slot/.test(sql)) return [{}];
    if (sql === "DELETE FROM events WHERE id = ?") { const there = !this.gone; this.gone = true; return [{ affectedRows: there ? 1 : 0 }]; }
    if (this.gone && / FROM events /.test(sql)) return [[]];
    if (sql.startsWith("SELECT e.id FROM events e")) {
      const on = !this.event.removed_at && ["scheduled", "postponed"].includes(this.event.status);
      return [on && (place(this.rsvps, 1, 2, 3).some((r) => r.status === "going") || place(this.queue, 4, 5, 6).some((r) => !r.promoted_at && !r.left_at)) ? [{ id: p[0] }] : []];
    }
    if (sql.includes("FROM events e WHERE e.id")) return [[{ starts_at: new Date("2027-01-08T19:00:00Z"), ...this.event }]];
    if (/^SELECT .* FROM events WHERE id = \?( FOR UPDATE)?$/.test(sql)) return [[{ ...this.event }]];
    if (sql.startsWith("SELECT COUNT(*) AS going FROM event_rsvps")) return [[{ going: this.rsvps.filter((r) => r.status === "going" && r.occurrence_key === p[1]).length }]];
    if (/^SELECT .* FROM event_rsvps WHERE event_id = \? AND user_id = \? AND occurrence_key = \?/.test(sql)) return [place(this.rsvps, 0, 1, 2)];
    if (sql === "UPDATE event_rsvps SET status = ?, idempotency_key = ? WHERE id = ?") return this.touch(this.rsvps.find((r) => r.id === p[2])!, { status: p[0], idempotency_key: p[1] });
    if (sql === `UPDATE event_rsvps SET status = ?, idempotency_key = ?, updated_at = ? ${SEAT}` || sql === `DELETE FROM event_rsvps ${SEAT}`) {
      const at = sql.startsWith("UPDATE") ? 3 : 0;
      const seat = this.rsvps.find((r) => r.event_id === p[at] && r.user_id === p[at + 1] && r.occurrence_key === p[at + 2] && r.status === "going");
      if (seat && at) this.touch(seat, { status: p[0], idempotency_key: p[1], updated_at: p[2] });
      else this.rsvps = this.rsvps.filter((r) => r !== seat);
      return [{ affectedRows: seat ? 1 : 0 }];
    }
    if (sql.startsWith("UPDATE event_rsvps SET status = 'going', idempotency_key = ?")) return this.touch(this.rsvps.find((r) => r.id === p[1])!, { status: "going", idempotency_key: p[0] });
    if (sql.startsWith("INSERT INTO event_rsvps")) {
      const going = sql.includes("'going'");
      const [id, event_id, user_id] = p;
      this.rsvps.push({ id, event_id, user_id, status: going ? "going" : p[3], idempotency_key: p[going ? 3 : 4], occurrence_key: p[going ? 4 : 5], created_at: "now", updated_at: "now" });
      return [{}];
    }
    if (sql === "DELETE FROM event_rsvps WHERE id = ?") { this.rsvps = this.rsvps.filter((r) => r.id !== p[0]); return [{}]; }
    // Whether somebody is waiting and has no seat.
    if (sql.startsWith("SELECT w.id FROM event_waitlist w")) return [place(this.queue, 0, 1, 2).filter((r) => !r.promoted_at && !r.left_at && !place(this.rsvps, 0, 1, 2).some((a) => a.status === "going"))];
    if (sql.startsWith("SELECT id, user_id FROM event_waitlist")) return [this.queue.filter((r) => r.occurrence_key === p[1] && !r.promoted_at && !r.left_at).slice(0, 1)];
    // Where somebody stands in the line, as joining counts it and as it is read later.
    if (sql.startsWith("SELECT COUNT(*) AS ahead")) {
      const later = sql.includes("event_waitlist w JOIN");
      const live = this.queue.filter((r) => r.occurrence_key === p[later ? 2 : 1] && !r.promoted_at && !r.left_at);
      const since = later ? live.find((r) => r.user_id === p[0])?.created_at : p[4];
      const moment = (at: string) => Number(/\d+$/.exec(at)?.[0]);
      return [[{ ahead: since ? live.filter((r) => moment(r.created_at) <= moment(since)).length : 0, waiting: live.length }]];
    }
    if (/^SELECT .* FROM event_waitlist WHERE event_id = \? AND user_id = \? AND occurrence_key = \?$/.test(sql)) return [place(this.queue, 0, 1, 2)];
    if (sql.startsWith("INSERT INTO event_waitlist")) { this.line(p[2], { id: p[0], occurrence_key: p[3] }); return [{}]; }
    // Whether one position was given up.
    if (sql === "SELECT id FROM event_waitlist WHERE id = ? AND left_at IS NOT NULL") return [this.queue.filter((r) => r.id === p[0] && r.left_at).map((r) => ({ ...r }))];
    if (sql.startsWith("UPDATE event_waitlist SET left_at = NOW() WHERE id = ?")) {
      const at = this.queue.find((r) => r.id === p[0] && (!sql.includes("created_at = ?") || r.created_at === p[1]) && !r.promoted_at && !r.left_at);
      if (at) at.left_at = "now";
      return [{ affectedRows: at ? 1 : 0 }];
    }
    if (sql.startsWith("UPDATE event_waitlist SET left_at")) {
      const waiting = this.queue.filter((r) => r.user_id === p[1] && r.occurrence_key === p[2] && !r.promoted_at && !r.left_at);
      for (const r of waiting) r.left_at = "now";
      return [{ affectedRows: waiting.length }];
    }
    if (sql.startsWith("UPDATE event_waitlist SET promoted_at = NULL, left_at = NULL")) { Object.assign(this.queue.find((r) => r.id === p[0])!, { promoted_at: null, left_at: null, created_at: `later ${++this.clock}` }); return [{}]; }
    if (sql.startsWith("UPDATE event_waitlist SET promoted_at")) { this.queue.find((r) => r.id === p[0])!.promoted_at = "now"; return [{}]; }
    if (sql.startsWith("SELECT * FROM event_seat_charges")) return [place(this.charges, 0, 1, 2)];
    if (sql.startsWith("INSERT INTO event_seat_charges")) { this.charges.push({ id: p[0], event_id: p[1], user_id: p[2], occurrence_key: p[3], token_type: p[4], amount: p[5], status: "held", charge_seq: 1 }); return [{}]; }
    // A charge is ended by its id, while it is held, and by its sequence number when the statement names one.
    const mine = (id: number) => this.charges.find((r) => r.id === p[id] && r.status === "held" && (!sql.endsWith("AND charge_seq = ?") || r.charge_seq === p[id + 1]));
    if (sql.startsWith("DELETE FROM event_seat_charges WHERE id = ?")) { const held = mine(0); this.charges = this.charges.filter((r) => r !== held); return [{}]; }
    if (sql.startsWith("UPDATE event_seat_charges SET status = 'released'")) {
      const held = mine(0);
      if (held) held.status = "released";
      return [{ affectedRows: held ? 1 : 0 }];
    }
    if (sql.startsWith("SELECT c.* FROM event_seat_charges c LEFT JOIN events e")) return [this.gone ? this.charges.filter((r) => r.status === "held").map((r) => ({ ...r })) : []];
    if (sql.startsWith("SELECT c.* FROM event_seat_charges c JOIN events e")) return [this.gone ? [] : this.charges.filter((r) => r.status === "held").map((r) => ({ ...r }))];
    if (sql.startsWith("UPDATE event_seat_charges SET status = 'kept'")) {
      const held = mine(0);
      if (held) held.status = "kept";
      return [{ affectedRows: held ? 1 : 0 }];
    }
    if (sql.startsWith("UPDATE event_seat_charges SET status = ?, charge_seq = ?")) {
      const held = mine(5);
      if (held) Object.assign(held, { status: p[0], charge_seq: p[1], token_type: p[2], amount: p[3] });
      return [{}];
    }
    if (sql.startsWith("UPDATE event_seat_charges SET status = 'held'")) { Object.assign(this.charges.find((r) => r.id === p[3])!, { status: "held", charge_seq: p[0], token_type: p[1], amount: p[2] }); return [{}]; }
    throw new Error(`an unexpected statement: ${sql}`);
  }
}

let v: Village;
/** The notices fired about an answer, in order. */
let told: string[];
const shown = (seatPrice: number, seatToken = "credits"): SeatPrice | null => seatPriceShown({ seatPrice, seatToken });
const NONE = null;
const going = (agreed?: SeatPrice | null, user = "ana", occ?: string) => rsvp(v.pool, "ev", user, "going", undefined, occ, agreed);

beforeAll(async () => {
  await loadTokenRegistry(new Village().pool);
});
beforeEach(() => {
  v = new Village();
  told = [];
  vi.spyOn(commsSink, "fire").mockImplementation((t) => void told.push("status" in t && "personKey" in t ? `${t.type} ${t.personKey} ${t.status}` : "personKey" in t ? `${t.type} ${t.personKey}` : t.type));
  purse.left = { "mem:ana": 100, "mem:ben": 100, "mem:cai": 3 };
  purse.posts = [];
  purse.keys.clear();
  purse.before = null;
  purse.back = null;
  purse.landed = null;
  purse.refuses.clear();
});

describe("the fee is the price agreed to, or there is no fee", () => {
  it("takes it when the gathering asks exactly that", async () => {
    expect(await going(shown(12))).toMatchObject({ ok: true, status: "going", charged: 12, tokenType: "credits" });
    expect(purse.left["mem:ana"]).toBe(88);
    expect(v.charges).toMatchObject([{ user_id: "ana", amount: 12, status: "held" }]);
    expect(told).toEqual(["rsvp_changed ana going"]);
  });

  it.each([
    ["raised", 20, "credits", shownOf(12)],
    ["lowered", 7, "credits", shownOf(12)],
    ["taken away", 0, null, shownOf(12)],
    ["added", 12, "credits", null],
    ["in another token", 12, "hours", shownOf(12)],
  ])("a price %s since it was shown takes nothing and seats nobody", async (_how, price, token, agreed) => {
    Object.assign(v.event, { seat_price: price, seat_token: token });
    expect(await going(agreed && seatPriceShown(agreed))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(purse.posts).toEqual([]);
    expect(v.charges).toEqual([]);
    expect(v.rsvps).toEqual([]);
  });

  it("compares the amounts the ledger would post, whatever scale the token is kept at", async () => {
    Object.assign(v.event, { seat_price: 3, seat_token: "hours" });
    purse.left["mem:ana"] = 30_000;
    expect(await going(shown(3, "hours"))).toMatchObject({ ok: true, charged: 30_000, tokenType: "hours" });
  });

  it("a free gathering shown as free is free, and so is a price whose token is out of the registry", async () => {
    Object.assign(v.event, { seat_price: 0, seat_token: null });
    expect(await going(NONE)).toMatchObject({ ok: true, charged: 0 });
    Object.assign(v.event, { seat_price: 12, seat_token: "gone" });
    expect(await going(shown(12, "gone"), "ben")).toMatchObject({ ok: true, charged: 0 });
    expect(purse.posts).toEqual([]);
  });

  it("a caller that does not say what was shown is charged what the gathering asks, and the price is read without a lock", async () => {
    v.event.seat_price = 20;
    expect(await going()).toMatchObject({ ok: true, charged: 20 });
    expect(v.said.filter((s) => s.includes("seat_price"))).toEqual(["SELECT seat_price, seat_token FROM events WHERE id = ?"]);
  });
});

describe("where the comparison happens", () => {
  it("is in the transaction that writes the charge row, on the gathering's row, locked, before the row is written", async () => {
    await going(shown(12));
    const from = v.said.lastIndexOf("BEGIN");
    const inside = v.said.slice(from, v.said.indexOf("COMMIT", from) + 1).map((s) => s.slice(0, 40));
    expect(inside).toEqual(["BEGIN", "SELECT seat_price, seat_token FROM event", "SELECT * FROM event_seat_charges WHERE e", "INSERT INTO event_seat_charges (id, even", "COMMIT"]);
    expect(v.said[from + 1]).toBe("SELECT seat_price, seat_token FROM events WHERE id = ? FOR UPDATE");
  });

  it("so a save that lands just before it is seen", async () => {
    let saved = false;
    v.after = (sql) => {
      if (saved || sql !== "SELECT seat_price, seat_token FROM events WHERE id = ?") return;
      saved = true;
      v.event.seat_price = 20;
    };
    expect(await going(shown(12))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(saved).toBe(true);
    expect(purse.posts).toEqual([]);
  });

  it("and the amount decided there is the amount posted, whatever is saved after", async () => {
    v.after = (sql) => { if (sql.startsWith("INSERT INTO event_seat_charges")) v.event.seat_price = 20; };
    expect(await going(shown(12))).toMatchObject({ ok: true, charged: 12 });
    expect(purse.posts).toEqual([{ from: "mem:ana", to: "sys:event-escrow", tokenType: "credits", amount: 12 }]);
  });
});

describe("an answer that takes no fee never asks about one", () => {
  it("maybe and declined go through whatever was shown", async () => {
    expect(await rsvp(v.pool, "ev", "ana", "maybe", undefined, undefined, shown(5))).toMatchObject({ ok: true, status: "maybe" });
    expect(await rsvp(v.pool, "ev", "ana", "declined", undefined, undefined, NONE)).toMatchObject({ ok: true, status: "declined" });
  });

  it("somebody already going stays going, and a place in the queue that is paid for becomes a seat", async () => {
    v.answer("ana", "going");
    expect(await going(shown(5))).toMatchObject({ ok: true, duplicate: true });
    v.charges.push({ id: "sc-ben", event_id: "ev", user_id: "ben", occurrence_key: "", token_type: "credits", amount: 12, status: "held", charge_seq: 1 });
    v.event.seat_price = 20;
    for (const agreed of [NONE, shown(12), shown(20)]) {
      v.rsvps = [];
      expect(await going(agreed, "ben")).toMatchObject({ ok: true, charged: 0 });
    }
    expect(purse.posts).toEqual([]);
  });

  it("a full gathering says so first", async () => {
    v.event.capacity = 0;
    expect(await going(shown(5))).toMatchObject({ ok: false, reason: "full" });
  });
});

describe("a refused fee leaves the answer as it was", () => {
  const refusals = [["unpaid", "cai", undefined], ["price_changed", "ana", { seatPrice: 5, seatToken: "credits" }]] as const;

  it.each(refusals)("%s: an earlier maybe or declined stands with its own fields", async (reason, who, agreed) => {
    for (const status of ["maybe", "declined"]) {
      v = new Village();
      told = [];
      v.answer(who, status);
      const before = { ...v.of(who)! };
      expect(await going(agreed && seatPriceShown(agreed), who)).toMatchObject({ ok: false, reason });
      expect(v.rsvps).toEqual([before]);
      expect(v.charges).toEqual([]);
      expect(told, "comms hears the answer that stands").toEqual([`rsvp_changed ${who} ${status}`]);
    }
    expect(purse.posts).toEqual([]);
  });

  it.each(refusals)("%s: no row is left where there was none", async (reason, who, agreed) => {
    expect(await going(agreed && seatPriceShown(agreed), who)).toMatchObject({ ok: false, reason });
    expect(v.rsvps).toEqual([]);
    expect(told).toEqual([`rsvp_changed ${who} withdrawn`]);
  });

  it("one evening of a series goes back to its own answer, and the other evenings are not touched", async () => {
    v.event.recurrence = JSON.stringify({ freq: "weekly", byWeekday: [5] });
    v.answer("ana", "maybe", { occurrence_key: "2027-01-08" });
    v.answer("ana", "declined", { occurrence_key: "2027-01-15" });
    const before = v.rsvps.map((r) => ({ ...r }));
    expect(await going(shown(5), "ana", "2027-01-08")).toMatchObject({ ok: false, reason: "price_changed" });
    expect(await going(shown(5), "ana", "2027-01-22")).toMatchObject({ ok: false, reason: "price_changed" });
    expect(v.rsvps).toEqual(before);
  });

  it("the seat goes to somebody who started waiting for it meanwhile, and they are told they have it", async () => {
    v.event.capacity = 1;
    v.answer("cai", "maybe");
    const before = { ...v.of("cai")! };
    let queued = false;
    v.after = (sql) => {
      if (queued || !sql.startsWith("SELECT seat_price")) return;
      queued = true;
      expect(v.of("cai")?.status).toBe("going");
      v.line("ben");
    };
    expect(await going(undefined, "cai")).toMatchObject({ ok: false, reason: "unpaid" });
    expect(v.of("cai")).toEqual(before);
    expect(v.of("ben")?.status).toBe("going");
    expect(told).toEqual(["rsvp_changed cai maybe", "waitlist_promoted ben"]);
  });

  it("somebody refused who is also first in the queue is given the seat by the queue, and hears that they are going", async () => {
    v.answer("cai", "maybe");
    v.line("cai");
    expect(await going(undefined, "cai")).toEqual({ ok: true, status: "going", goingCount: 1, duplicate: false, charged: 0, tokenType: null });
    expect(v.of("cai")?.status).toBe("going");
    expect(purse.posts).toEqual([]);
    expect(told).toEqual(["waitlist_promoted cai"]);
  });

  it("a second yes while the first is being refused: the last word comms hears is the answer that stands", async () => {
    purse.before = () => going(undefined, "cai");
    expect(await going(undefined, "cai")).toMatchObject({ ok: false, reason: "unpaid" });
    expect(told).toEqual(["rsvp_changed cai going", "rsvp_changed cai withdrawn"]);
    expect(v.rsvps).toEqual([]);
  });

  it("a charge that throws leaves the answer as it was too, and the next yes is asked for the fee", async () => {
    v.answer("ana", "maybe");
    const before = { ...v.of("ana")! };
    purse.before = () => { throw new Error("the connection dropped"); };
    await expect(going()).rejects.toThrow("the connection dropped");
    expect(v.rsvps).toEqual([before]);
    expect(v.charges).toMatchObject([{ status: "released", charge_seq: 1 }]);
    expect(await going()).toMatchObject({ ok: true, charged: 12 });
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 2 }]);
  });

  it.each([
    ["the charge row", "INSERT INTO event_seat_charges", "ana", { ok: true, charged: 12 }],
    ["handing the seat back", "SELECT id, starts_at, ends_at, recurrence, status FROM events", "cai", { ok: false, reason: "unpaid" }],
  ])("a lost race over %s is run again", async (_what, statement, who, outcome) => {
    let lost = 0;
    v.after = (sql) => { if (sql.startsWith(statement) && !lost++) throw Object.assign(new Error("Deadlock found"), { code: "ER_LOCK_DEADLOCK" }); };
    expect(await going(undefined, who)).toMatchObject(outcome);
    expect(lost).toBe(2);
    expect(v.charges).toHaveLength(outcome.ok ? 1 : 0);
    expect(v.rsvps).toHaveLength(outcome.ok ? 1 : 0);
  });

  it("an answer the member gave meanwhile stands, and so does a place they paid for", async () => {
    v.answer("cai", "maybe");
    v.after = (sql) => { if (sql.startsWith("SELECT seat_price")) v.of("cai") && (v.rsvps[0].status = "declined"); };
    expect(await going(undefined, "cai")).toMatchObject({ ok: false, reason: "unpaid" });
    expect(v.of("cai")?.status).toBe("declined");

    v = new Village();
    v.answer("ana", "maybe");
    v.after = (sql) => {
      if (!sql.startsWith("SELECT id, starts_at, ends_at, recurrence, status FROM events")) return;
      v.charges.push({ id: "sc-2", event_id: "ev", user_id: "ana", occurrence_key: "", token_type: "credits", amount: 12, status: "held", charge_seq: 1 });
    };
    expect(await going(shown(5))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(v.of("ana")?.status).toBe("going");
  });

  it("nothing is written for an answer that was taken off the calendar with its gathering", async () => {
    v.answer("cai", "maybe");
    v.after = (sql) => { if (sql.startsWith("SELECT seat_price")) v.rsvps = []; };
    expect(await going(undefined, "cai")).toMatchObject({ ok: false, reason: "unpaid" });
    expect(v.rsvps).toEqual([]);
  });
});

describe("somebody seated by the queue is told once the connection is back in the pool", () => {
  it.each([
    ["taking the answer back", () => withdrawRsvp(v.pool, "ev", "ana")],
    ["answering maybe", () => rsvp(v.pool, "ev", "ana", "maybe")],
    ["a seat handed back by a refused fee", () => going(undefined, "cai")],
  ] as const)("%s", async (how, press) => {
    v.event.capacity = 1;
    if (how.startsWith("a seat")) v.after = (sql) => { if (sql.startsWith("SELECT seat_price") && !v.queue.length) v.line("ben"); };
    else { v.answer("ana", "going"); v.line("ben"); }
    const heard: unknown[] = [];
    setPromotionSink(async (people) => void heard.push([people.map((p) => p.userId), v.out]));
    try { await press(); } finally { setPromotionSink(null); }
    expect(heard).toEqual([[["ben"], 0]]);
    expect(v.out).toBe(0);
  });
});

describe("a gathering that goes on the calendar serves its line", () => {
  const DISTINCT = "SELECT DISTINCT occurrence_key FROM event_waitlist";
  const save = (patch: Parameters<typeof updateGathering>[2]) => updateGathering(v.pool, "ev", patch);
  const live = () => v.queue.filter((r) => !r.promoted_at && !r.left_at).map((r) => r.user_id);
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-05T12:00:00Z") });
    Object.assign(v.event, { capacity: 1, seat_price: 0, seat_token: null, starts_at: new Date("2027-01-08T19:00:00Z"), ends_at: new Date("2027-01-08T21:00:00Z") });
  });
  afterEach(() => { vi.useRealTimers(); });

  it.each([
    ["draft", "scheduled", ["waitlist_promoted ben", "gathering_published"]],
    ["cancelled", "scheduled", ["waitlist_promoted ben", "gathering_published"]],
    ["draft", "postponed", ["waitlist_promoted ben"]],
    ["cancelled", "postponed", ["waitlist_promoted ben"]],
  ] as const)("from %s to %s the first in line has the free seat, and hears it once, as after a raised capacity", async (from, to, notices) => {
    v.event.status = from;
    v.line("ben");
    v.line("cai");
    const heard: unknown[] = [];
    setPromotionSink(async (people) => void heard.push([people.map((p) => p.userId), v.out]));
    try { await save({ status: to }); } finally { setPromotionSink(null); }
    expect(v.event.status).toBe(to);
    expect(v.rsvps.map((r) => [r.user_id, r.status])).toEqual([["ben", "going"]]);
    expect(live()).toEqual(["cai"]);
    expect(heard).toEqual([[["ben"], 0]]);
    expect(told).toEqual(notices);
    // Saved again as it is, nobody else is seated and nobody hears it again.
    await save({ status: to });
    expect([v.rsvps.length, told]).toEqual([1, notices]);
  });

  it("a seat given back while it was a draft goes to the first in line when it is published", async () => {
    v.answer("ana", "going");
    v.line("ben");
    await save({ status: "draft" });
    await withdrawRsvp(v.pool, "ev", "ana");
    expect([v.rsvps, live()]).toEqual([[], ["ben"]]);
    told = [];
    await save({ status: "scheduled" });
    expect(v.of("ben")?.status).toBe("going");
    expect(told).toEqual(["waitlist_promoted ben", "gathering_published"]);
  });

  it("each evening of a series serves its own line, and a full one seats nobody", async () => {
    Object.assign(v.event, { status: "draft", recurrence: JSON.stringify({ freq: "weekly", byWeekday: [5] }) });
    v.answer("ana", "going", { occurrence_key: "2027-01-08" });
    v.line("ben", { occurrence_key: "2027-01-08" });
    v.line("cai", { occurrence_key: "2027-01-15" });
    await save({ status: "scheduled" });
    expect([v.of("ben", "2027-01-08"), v.of("cai", "2027-01-15")?.status]).toEqual([null, "going"]);
    expect(told.filter((t) => t.startsWith("waitlist_promoted"))).toEqual(["waitlist_promoted cai"]);
  });

  it.each([
    ["put on the calendar", { status: "draft" }, { status: "scheduled" }],
    ["given more seats", { capacity: 0 }, { capacity: 1 }],
  ] as const)("a series that is %s serves the evenings still ahead, each by the time it has now", async (_how, from, patch) => {
    const at = (day: string) => ({ startsAt: `2027-01-${day}T19:00:00.000Z`, endsAt: `2027-01-${day}T21:00:00.000Z` });
    const overrides = { "2027-01-04": at("06"), "2027-01-07": at("03"), "2027-01-11": { ...at("11"), cancelled: true } };
    Object.assign(v.event, { starts_at: new Date("2027-01-01T19:00:00Z"), ends_at: new Date("2027-01-01T21:00:00Z"), recurrence: JSON.stringify({ freq: "weekly", byWeekday: [1, 2, 4, 5], overrides }), ...from });
    for (const [who, day] of [["over", "01"], ["moved-on", "04"], ["today", "05"], ["moved-back", "07"], ["friday", "08"], ["off", "11"]]) v.line(who, { occurrence_key: `2027-01-${day}` });
    await save(patch);
    expect(v.rsvps.map((r) => [r.user_id, r.status])).toEqual([["moved-on", "going"], ["today", "going"], ["friday", "going"]]);
    expect(live()).toEqual(["over", "moved-back", "off"]);
    expect(told.filter((t) => t.startsWith("waitlist_promoted"))).toEqual(["waitlist_promoted moved-on", "waitlist_promoted today", "waitlist_promoted friday"]);
  });

  it.each([
    ["scheduled, and its evening is over", "scheduled", "2027-01-05T11:00:00Z", []],
    ["scheduled, and its evening goes on", "scheduled", "2027-01-05T13:00:00Z", ["ben"]],
    ["postponed, and its row still has the old date", "postponed", "2027-01-05T11:00:00Z", ["ben"]],
  ] as const)("one evening, %s: who is seated", async (_how, status, ends, seated) => {
    Object.assign(v.event, { status: "draft", starts_at: new Date("2027-01-05T09:00:00Z"), ends_at: new Date(ends) });
    v.line("ben");
    await save({ status });
    expect(v.rsvps.map((r) => r.user_id)).toEqual(seated);
    expect(told.filter((t) => t.startsWith("waitlist_promoted"))).toEqual(seated.map((who) => `waitlist_promoted ${who}`));
  });

  it("with a price, a draft gives back the line's fee too, and the place served when it is published carries none", async () => {
    Object.assign(v.event, { seat_price: 12, seat_token: "credits" });
    await going();
    expect(await joinWaitlist(v.pool, "ev", "ben")).toMatchObject({ ok: true, charged: 12 });
    await save({ status: "draft" });
    await withdrawRsvp(v.pool, "ev", "ana");
    const moved = purse.posts.length;
    expect([purse.left["mem:ana"], purse.left["mem:ben"], live()]).toEqual([100, 100, ["ben"]]);
    await save({ status: "scheduled" });
    expect([v.of("ben")?.status, purse.left["mem:ben"], purse.left["sys:event-escrow"], purse.posts.length]).toEqual(["going", 100, 0, moved]);
  });

  it("the line is served once when the same save names the capacity", async () => {
    Object.assign(v.event, { status: "draft", capacity: 0 });
    v.line("ben");
    await save({ status: "scheduled", capacity: 1 });
    expect(v.said.filter((s) => s.startsWith(DISTINCT))).toHaveLength(1);
    expect(told).toEqual(["waitlist_promoted ben", "gathering_published"]);
  });

  it.each([["scheduled", "draft"], ["scheduled", "cancelled"], ["draft", "cancelled"], ["cancelled", "draft"], ["scheduled", "postponed"], ["postponed", "scheduled"]] as const)(
    "from %s to %s nobody asks about the line",
    async (from, to) => {
      v.event.status = from;
      v.line("ben");
      await save({ status: to });
      expect(v.said.filter((s) => s.startsWith(DISTINCT))).toEqual([]);
      expect([v.rsvps, live()]).toEqual([[], ["ben"]]);
      expect(told.filter((t) => t.startsWith("waitlist_promoted"))).toEqual([]);
    },
  );

  it("a failure there leaves the save standing", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    v.event.status = "draft";
    v.line("ben");
    v.after = (sql) => { if (sql.startsWith(DISTINCT)) throw new Error("the connection dropped"); };
    expect(await save({ status: "scheduled" })).toMatchObject({ status: "scheduled" });
    expect([live(), v.out, log.mock.calls.length]).toEqual([["ben"], 0, 1]);
    log.mockRestore();
  });
});

describe("a fee is kept only for a place that still stands", () => {
  const ESCROW = "sys:event-escrow";

  it("a place given up while its fee was on the way gets the fee back, once", async () => {
    purse.before = () => withdrawRsvp(v.pool, "ev", "ana");
    expect(await going(shown(12))).toEqual({ ok: false, reason: "not_open" });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    expect(purse.posts.map((p) => p.to)).toEqual([ESCROW, "mem:ana"]);
    expect(v.charges).toMatchObject([{ status: "released" }]);
    expect(v.rsvps).toEqual([]);
  });

  it("so does a place at a gathering called off in that moment, and the next place is asked for its own fee", async () => {
    purse.before = () => { v.event.status = "cancelled"; };
    expect(await going()).toEqual({ ok: false, reason: "not_open" });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    Object.assign(v, { rsvps: [] });
    v.event.status = "scheduled";
    expect(await going()).toMatchObject({ ok: true, charged: 12 });
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 2 }]);
  });

  it("a place given up and taken again while the first fee was on the way: one place, one fee, and both answers say going", async () => {
    let second: unknown;
    purse.before = async () => { await withdrawRsvp(v.pool, "ev", "ana"); second = await going(shown(12)); };
    expect(await going(shown(12))).toEqual({ ok: true, status: "going", goingCount: 1, duplicate: true, charged: 0, tokenType: null });
    expect(second).toMatchObject({ ok: true, charged: 12 });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 12]);
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 2 }]);
    expect(v.rsvps).toMatchObject([{ user_id: "ana", status: "going" }]);
    expect(told, "one answer, told once").toEqual(["rsvp_changed ana withdrawn", "rsvp_changed ana going"]);
    // Giving that place up returns the one fee there is.
    await withdrawRsvp(v.pool, "ev", "ana");
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
  });

  it.each([
    ["taking the answer back", () => withdrawRsvp(v.pool, "ev", "ana"), () => going(shown(12))],
    ["answering maybe", () => rsvp(v.pool, "ev", "ana", "maybe"), () => going(shown(12))],
    ["leaving the line", () => leaveWaitlist(v.pool, "ev", "ana"), () => joinWaitlist(v.pool, "ev", "ana", undefined, shown(12))],
  ] as const)("%s ends the charge with the place, so a place taken in that very moment is asked for its own fee", async (how, leave, take) => {
    if (how === "leaving the line") v.event.capacity = 0;
    await take();
    let again: unknown;
    v.committed = async () => { v.committed = async () => {}; again = await take(); };
    await leave();
    expect(again).toMatchObject({ ok: true, charged: 12 });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 12]);
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 2 }]);
  });

  it("and when the balance covers one fee alone, the first is refused and the second answer's place and charge stand", async () => {
    purse.left["mem:ana"] = 20;
    purse.before = async () => { await withdrawRsvp(v.pool, "ev", "ana"); await going(shown(12)); };
    expect(await going(shown(12))).toMatchObject({ ok: false, reason: "unpaid" });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([8, 12]);
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 2 }]);
    expect(v.of("ana")?.status).toBe("going");
  });

  it("the same with a charge row that was there before: the refused one leaves the later one as it is", async () => {
    await going(shown(12));
    await withdrawRsvp(v.pool, "ev", "ana");
    purse.left["mem:ana"] = 20;
    purse.before = async () => { await withdrawRsvp(v.pool, "ev", "ana"); await going(shown(12)); };
    expect(await going(shown(12))).toMatchObject({ ok: false, reason: "unpaid" });
    expect(purse.left["mem:ana"]).toBe(8);
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 3 }]);
  });

  it("a gathering removed in that moment gives the fee back too, and the settlement posts nothing more", async () => {
    v.answer("ben", "maybe");
    purse.before = () => deleteGathering(v.pool, "ev");
    expect(await going(shown(12))).toEqual({ ok: false, reason: "not_open" });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    expect([v.gone, v.rsvps]).toEqual([true, []]);
    // The removal read a charge with no fee in the ledger, so its row is still there to be asked about.
    expect(v.charges).toMatchObject([{ status: "released" }]);
    await settleFinishedSeats(v.pool, { now: new Date("2027-01-05T12:00:00Z"), timezone: "UTC" });
    expect(purse.posts).toHaveLength(2);
  });

  it.each([
    ["a seat", "going", () => going(shown(12))],
    ["a place in the line", "line", () => joinWaitlist(v.pool, "ev", "ana", undefined, shown(12))],
  ] as const)("%s whose fee landed although its call heard an error: the fee goes back with the place, and the reason is heard", async (_what, how, take) => {
    if (how === "line") v.event.capacity = 0;
    purse.landed = () => { throw new Error("the connection dropped"); };
    await expect(take()).rejects.toThrow("the connection dropped");
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    expect(v.charges).toMatchObject([{ status: "released", charge_seq: 1 }]);
    expect([v.rsvps, v.queue.filter((r) => !r.left_at)]).toEqual([[], []]);
  });

  it("and when the refund does not go through in that moment either, the settlement posts it, once", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    purse.landed = () => { purse.back = () => { throw new Error("gone again"); }; throw new Error("the connection dropped"); };
    await expect(going()).rejects.toThrow("the connection dropped");
    log.mockRestore();
    expect([purse.left["mem:ana"], v.rsvps]).toEqual([88, []]);
    for (let run = 0; run < 2; run++) {
      await settleFinishedSeats(v.pool, { now: new Date("2027-01-05T12:00:00Z"), timezone: "UTC" });
      expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    }
    expect(purse.posts).toHaveLength(2);
  });

  it("a gathering is closed before its fees are read, and a charge written after that keeps its row until its fee is back", async () => {
    await going(shown(12), "ben");
    v.after = (sql) => {
      if (sql !== CHARGES) return;
      v.after = () => {};
      expect(v.event.status, "off the calendar, and its people's journeys go on").toBe("draft");
      v.charges.push({ id: "sc-late", event_id: "ev", user_id: "ana", occurrence_key: "", token_type: "credits", amount: 12, status: "held", charge_seq: 1 });
    };
    expect(await deleteGathering(v.pool, "ev")).toBe(true);
    expect(v.charges).toMatchObject([{ id: "sc-late", status: "held" }]);
    expect([purse.left["mem:ben"], purse.left[ESCROW]]).toEqual([100, 0]);
  });

  /** The process stops as the next refund is about to be posted: its charge already says released. */
  const stopsAtTheRefund = () => { purse.back = () => { throw new Error("the connection dropped"); }; };

  it("a removal that stops part way through its refunds is finished by removing it again: every balance is whole", async () => {
    await going(shown(12));
    await going(shown(12), "ben");
    stopsAtTheRefund();
    await expect(deleteGathering(v.pool, "ev")).rejects.toThrow("the connection dropped");
    expect(v.charges.map((c) => c.status)).toEqual(["released", "held"]);
    expect([purse.left["mem:ana"], purse.left["mem:ben"], v.gone]).toEqual([88, 88, false]);
    expect(await deleteGathering(v.pool, "ev")).toBe(true);
    expect([purse.left["mem:ana"], purse.left["mem:ben"], purse.left[ESCROW]]).toEqual([100, 100, 0]);
    expect(v.charges).toEqual([]);
  });

  it.each([
    ["taking the answer back", () => withdrawRsvp(v.pool, "ev", "ana")],
    ["answering declined", () => rsvp(v.pool, "ev", "ana", "declined")],
    ["leaving the line", () => leaveWaitlist(v.pool, "ev", "ana")],
  ] as const)("%s, pressed again, finishes a refund that stopped part way, and pressed once more posts nothing", async (how, press) => {
    if (how === "leaving the line") { v.event.capacity = 0; await joinWaitlist(v.pool, "ev", "ana"); } else await going();
    expect(purse.left["mem:ana"]).toBe(88);
    stopsAtTheRefund();
    await expect(press()).rejects.toThrow("the connection dropped");
    expect(purse.left["mem:ana"]).toBe(88);
    for (let again = 0; again < 2; again++) {
      await press();
      expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    }
    expect(purse.posts).toHaveLength(2);
  });

  it("and so does the next yes, which is then asked for its own fee", async () => {
    purse.left["mem:ana"] = 12;
    await going();
    stopsAtTheRefund();
    await expect(withdrawRsvp(v.pool, "ev", "ana")).rejects.toThrow("the connection dropped");
    expect(await going()).toMatchObject({ ok: true, charged: 12 });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([0, 12]);
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 2 }]);
  });

  it("that earlier fee is back before the row goes on to the next number", async () => {
    await going();
    stopsAtTheRefund();
    await expect(withdrawRsvp(v.pool, "ev", "ana")).rejects.toThrow("the connection dropped");
    const then: unknown[] = [];
    v.after = (sql) => { if (sql.startsWith("UPDATE event_seat_charges SET status = 'held'")) then.push([purse.left["mem:ana"], purse.left[ESCROW]]); };
    expect(await going()).toMatchObject({ ok: true, charged: 12 });
    expect(then).toEqual([[100, 0]]);
  });

  it("taking back an answer that is not there leaves a paid place in the line, and its fee, as they are", async () => {
    v.event.capacity = 0;
    await joinWaitlist(v.pool, "ev", "ana");
    expect(await withdrawRsvp(v.pool, "ev", "ana")).toBe(false);
    expect(v.charges).toMatchObject([{ status: "held" }]);
    expect(purse.left["mem:ana"]).toBe(88);
  });

  it("a fee that never arrived is not paid out of what others put in", async () => {
    purse.left[ESCROW] = 24;
    purse.before = () => withdrawRsvp(v.pool, "ev", "cai");
    expect(await going(undefined, "cai")).toMatchObject({ ok: false, reason: "unpaid" });
    expect([purse.left["mem:cai"], purse.left[ESCROW]]).toEqual([3, 24]);
    expect(purse.posts).toEqual([]);
  });
});

describe("joining the line from two processes, the first one's fee refused", () => {
  const ESCROW = "sys:event-escrow";
  const live = () => v.queue.filter((r) => !r.left_at);
  /**
   * The second join finds the position there, and writes its charge right after the first one's charge is undone. Its own fee is sent
   * once the first join has its answer. No turn is taken: each process has its own.
   */
  const bothJoin = async (meanwhile: () => void = () => {}) => {
    let firstHeard!: () => void;
    const answered = new Promise<void>((r) => { firstHeard = r; });
    let second!: Promise<unknown>;
    v.after = async (sql) => {
      if (!sql.startsWith("DELETE FROM event_seat_charges WHERE id = ?")) return;
      v.after = () => {};
      await new Promise<void>((sent) => {
        purse.before = () => { sent(); return answered; };
        second = joinWaitlist(v.pool, "ev", "cai", undefined, shown(12));
      });
      expect(v.charges).toMatchObject([{ user_id: "cai", status: "held" }]);
    };
    const first = await joinWaitlist(v.pool, "ev", "cai", undefined, shown(12));
    meanwhile();
    firstHeard();
    return [first, await second];
  };
  beforeEach(() => { v.event.capacity = 0; });

  it("and the second one's too: both hear it, and nobody is left waiting", async () => {
    expect(await bothJoin()).toMatchObject([{ ok: false, reason: "unpaid" }, { ok: false, reason: "unpaid" }]);
    expect(live()).toEqual([]);
    expect([purse.left["mem:cai"], purse.posts]).toEqual([3, []]);
    expect(v.charges.filter((c) => c.status === "held")).toEqual([]);
  });

  it("and the second one's fee arrives after all: it goes back, once, and the next press is asked for a fee of its own", async () => {
    expect(await bothJoin(() => { purse.left["mem:cai"] = 20; })).toMatchObject([{ ok: false, reason: "unpaid" }, { ok: false, reason: "not_open" }]);
    expect(live()).toEqual([]);
    expect([purse.left["mem:cai"], purse.left[ESCROW], purse.posts.length]).toEqual([20, 0, 2]);
    expect(await joinWaitlist(v.pool, "ev", "cai", undefined, shown(12))).toMatchObject({ ok: true, charged: 12, position: 1 });
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 2 }]);
  });

  /** Another call's charge, held, written as the first join takes the gathering's lock to give its position back. */
  const heldByAnother = (landed: "before the look" | "right after it" | "not yet") => {
    const fee = () => { purse.keys.add("seat:ev:-:ana:1:pay"); purse.left["mem:ana"] -= 12; purse.left[ESCROW] = 12; };
    v.after = (sql) => {
      if (sql.startsWith("SELECT id, starts_at, ends_at, recurrence, status FROM events")) {
        v.charges.push({ id: "sc-other", event_id: "ev", user_id: "ana", occurrence_key: "", token_type: "credits", amount: 12, status: "held", charge_seq: 1 });
        if (landed === "before the look") fee();
      }
      if (sql.startsWith("UPDATE event_waitlist SET left_at") && landed === "right after it") fee();
    };
    return joinWaitlist(v.pool, "ev", "ana", undefined, shown(5));
  };

  it("a position whose fee is in the ledger has been paid for, and stands", async () => {
    expect(await heldByAnother("before the look")).toMatchObject({ ok: false, reason: "price_changed" });
    expect(live()).toMatchObject([{ user_id: "ana" }]);
    expect(v.charges).toMatchObject([{ status: "held" }]);
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 12]);
  });

  it.each(["right after it", "not yet"] as const)("a charge ends with the position when its fee is in the ledger %s, and a fee that arrived goes back", async (landed) => {
    expect(await heldByAnother(landed)).toMatchObject({ ok: false, reason: "price_changed" });
    expect(live()).toEqual([]);
    expect(v.charges).toMatchObject([{ status: "released" }]);
    expect([purse.left["mem:ana"], purse.left[ESCROW] ?? 0]).toEqual([100, 0]);
  });

  it("a seat taken in the other process, with its fee on the way, keeps its charge and its fee, and the position is given up", async () => {
    let refused!: () => void;
    const answered = new Promise<void>((r) => { refused = r; });
    let yes!: Promise<unknown>;
    // The room opens and a yes at the price of now takes the seat, before the third connection of the join: the one that gives its position back.
    let connections = 0;
    v.released = async () => {
      if (++connections < 3) return;
      v.released = async () => {};
      v.event.capacity = 1;
      await new Promise<void>((sent) => {
        purse.before = () => { sent(); return answered; };
        yes = going(shown(12));
      });
    };
    expect(await joinWaitlist(v.pool, "ev", "ana", undefined, shown(5))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(live()).toEqual([]);
    expect(v.charges).toMatchObject([{ user_id: "ana", status: "held", charge_seq: 1 }]);
    refused();
    expect(await yes).toMatchObject({ ok: true, status: "going", charged: 12 });
    expect(v.of("ana")?.status).toBe("going");
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 1 }]);
    expect([purse.left["mem:ana"], purse.left[ESCROW], purse.posts.length]).toEqual([88, 12, 1]);
  });
});

describe("a charge that is held with no place behind it ends when the person presses again", () => {
  const ESCROW = "sys:event-escrow";
  const HELD = "SELECT e.id FROM events e WHERE";
  const presses = [
    ["taking the answer back", () => withdrawRsvp(v.pool, "ev", "ana")],
    ["answering declined", () => rsvp(v.pool, "ev", "ana", "declined")],
    ["leaving the line", () => leaveWaitlist(v.pool, "ev", "ana")],
  ] as const;
  /** The seat is taken back before its charge is written, and the process of the first call stops once the fee is in the ledger. */
  const feeWithoutPlace = async () => {
    v.committed = async () => { v.committed = async () => {}; await withdrawRsvp(v.pool, "ev", "ana"); };
    purse.landed = () => { v.after = () => { v.after = () => {}; throw new Error("the process stopped"); }; };
    await expect(going(shown(12))).rejects.toThrow("the process stopped");
    expect([v.rsvps, v.queue]).toEqual([[], []]);
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 1 }]);
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 12]);
  };

  it.each(presses)("%s: the fee goes back, once", async (_how, press) => {
    await feeWithoutPlace();
    for (let again = 0; again < 2; again++) {
      await press();
      expect(v.charges).toMatchObject([{ status: "released", charge_seq: 1 }]);
      expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    }
    expect(purse.posts).toHaveLength(2);
  });

  const DAY = 86_400_000;
  /** The letter's own "can't make it", on an evening this many days from now. */
  const letter = (days: number) => {
    v.event.starts_at = new Date(Date.now() + days * DAY);
    return cantMakeItAction({ getPool: () => v.pool, eventsOn: () => true, timezone: () => "UTC" }).act({ e: "ev", p: "ana", o: "" } as any, { choice: "cant" } as any, {} as any);
  };

  it("the letter's own \"can't make it\", pressed again, returns it too, and leaves a maybe as it is", async () => {
    const press = () => letter(7);
    await feeWithoutPlace();
    expect(await press()).toMatchObject({ ok: true });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    v.answer("ana", "maybe");
    expect(await press()).toMatchObject({ ok: true });
    expect(v.of("ana")?.status).toBe("maybe");
  });

  it("once the evening is over the letter leaves a fee with no answer to the settlement", async () => {
    await going(shown(12));
    // As an erasure leaves a used place.
    v.rsvps = [];
    expect(await letter(-2)).toMatchObject({ ok: true });
    expect(v.charges).toMatchObject([{ status: "held" }]);
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 12]);
  });

  it("the letter gives a seat back at a draft, and its fee, and says so; called off, there is nothing to do", async () => {
    await going(shown(12));
    v.event.status = "cancelled";
    expect(await letter(7)).toMatchObject({ ok: false, status: 409 });
    expect(v.of("ana")?.status).toBe("going");
    v.event.status = "draft";
    expect(await letter(7)).toMatchObject({ ok: true, outcome: { title: "Seat given back" } });
    expect(v.of("ana")).toBeNull();
    expect(told.at(-1)).toBe("rsvp_changed ana withdrawn");
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
  });

  it.each(presses)("%s in the transaction that holds the gathering and the charge", async (_how, press) => {
    await feeWithoutPlace();
    const from = v.said.length;
    await press();
    const inside = v.said.slice(from, v.said.indexOf("COMMIT", from));
    const at = (what: string) => inside.findIndex((s) => s.includes(what));
    expect(inside[0]).toBe("BEGIN");
    expect(at("FROM events WHERE id = ? FOR UPDATE")).toBe(1);
    expect(inside[2]).toMatch(/^SELECT \* FROM event_seat_charges .* FOR UPDATE$/);
    expect(at(HELD)).toBeGreaterThan(2);
    expect(at("SET status = 'released'")).toBeGreaterThan(at(HELD));
  });

  it("a seat keeps its fee when somebody leaves a line they are not in, and a place in the line keeps its fee through a declined", async () => {
    await going(shown(12));
    expect(await leaveWaitlist(v.pool, "ev", "ana")).toBe(false);
    v.event.capacity = 1;
    await joinWaitlist(v.pool, "ev", "ben", undefined, shown(12));
    expect(await withdrawRsvp(v.pool, "ev", "ben")).toBe(false);
    await rsvp(v.pool, "ev", "ben", "declined");
    expect(v.charges).toMatchObject([{ user_id: "ana", status: "held" }, { user_id: "ben", status: "held" }]);
    expect([purse.left["mem:ana"], purse.left["mem:ben"], purse.left[ESCROW]]).toEqual([88, 88, 24]);
  });

  it("a fee that is still on its way goes back by the call that posts it, once", async () => {
    v.committed = async () => { v.committed = async () => {}; await withdrawRsvp(v.pool, "ev", "ana"); };
    purse.before = async () => {
      expect(v.charges).toMatchObject([{ status: "held" }]);
      await withdrawRsvp(v.pool, "ev", "ana");
      expect(v.charges).toMatchObject([{ status: "released" }]);
      expect(purse.posts).toEqual([]);
    };
    expect(await going(shown(12))).toEqual({ ok: false, reason: "not_open" });
    expect([purse.left["mem:ana"], purse.left[ESCROW], purse.posts.length]).toEqual([100, 0, 2]);
  });

  it("a free gathering is asked nothing more, and the settlement does not ask", async () => {
    Object.assign(v.event, { seat_price: 0, seat_token: null });
    await going(NONE);
    for (const [, press] of presses) await press();
    expect(v.said.filter((s) => s.startsWith(HELD))).toEqual([]);
    Object.assign(v.event, { seat_price: 12, seat_token: "credits" });
    await going(shown(12), "ben");
    // The fee of a used place whose answer is gone, as an erasure leaves it.
    v.rsvps = [];
    v.said = [];
    expect(await settleFinishedSeats(v.pool, { now: new Date("2027-01-12T12:00:00Z"), timezone: "UTC" })).toMatchObject({ settled: 1, amount: 12 });
    expect(v.said.filter((s) => s.startsWith(HELD))).toEqual([]);
  });
});

describe("one person, one evening, one place, one fee", () => {
  const ESCROW = "sys:event-escrow";
  const HELD = "SELECT e.id FROM events e WHERE";
  const live = (user = "ana") => v.queue.some((r) => r.user_id === user && !r.promoted_at && !r.left_at);
  /** What ana has: her seat, her place in the line, how her charge stands, and her balance. */
  const ana = () => [v.of("ana")?.status === "going", live(), v.charges.find((c) => c.user_id === "ana")?.status, purse.left["mem:ana"]];
  /** Ben has the one seat and ana waits. The room opens, and her yes comes before the line is served: a seat, her place in the line, one fee. */
  const both = async () => {
    v.event.capacity = 1;
    await going(shown(12), "ben");
    expect(await joinWaitlist(v.pool, "ev", "ana", undefined, shown(12))).toMatchObject({ ok: true, charged: 12 });
    v.event.capacity = 2;
    expect(await going(shown(12))).toMatchObject({ ok: true, charged: 0 });
    expect(ana()).toEqual([true, true, "held", 88]);
    told = [];
  };
  const leave = () => leaveWaitlist(v.pool, "ev", "ana");
  const exits = [
    ["taking the answer back", () => withdrawRsvp(v.pool, "ev", "ana"), "withdrawn"],
    ["answering declined", () => rsvp(v.pool, "ev", "ana", "declined"), "declined"],
    ["answering maybe", () => rsvp(v.pool, "ev", "ana", "maybe"), "maybe"],
  ] as const;
  /** Every fee that left escrow, by who got it. */
  const backTo = () => purse.posts.filter((p) => p.from === ESCROW).map((p) => p.to);

  it.each(exits)("leaving the line keeps the seat and its fee, and %s then returns it, once", async (_how, press) => {
    await both();
    expect(await leave()).toBe(true);
    expect(ana()).toEqual([true, false, "held", 88]);
    expect(await leave()).toBe(false);
    expect([ana(), backTo()]).toEqual([[true, false, "held", 88], []]);
    for (let again = 0; again < 2; again++) {
      await press();
      expect(ana()).toEqual([false, false, "released", 100]);
    }
    expect([backTo(), purse.left[ESCROW]]).toEqual([["mem:ana"], 12]);
  });

  it.each(exits)("%s while the line seats the same person again: the seat is theirs, the fee stays, and the next press returns it", async (_how, press, status) => {
    await both();
    await press();
    expect(ana()).toEqual([true, false, "held", 88]);
    expect(told).toEqual(["waitlist_promoted ana", `rsvp_changed ana ${status}`]);
    await press();
    expect(ana()).toEqual([false, false, "released", 100]);
    expect(backTo()).toEqual(["mem:ana"]);
  });

  it.each(exits)("%s with somebody ahead in the line: they get the seat, the place in the line keeps its fee, and leaving it returns it", async (_how, press, status) => {
    await both();
    purse.left["mem:cai"] = 20;
    v.queue.unshift({ id: "wl-cai", event_id: "ev", user_id: "cai", occurrence_key: "", created_at: "joined 0", promoted_at: null, left_at: null });
    await press();
    expect(ana()).toEqual([false, true, "held", 88]);
    expect(told).toEqual(["waitlist_promoted cai", `rsvp_changed ana ${status}`]);
    expect(await leave()).toBe(true);
    expect([ana(), backTo()]).toEqual([[false, false, "released", 100], ["mem:ana"]]);
  });

  it("the same when the room is full again: nobody is seated, and the fee stays with the place in the line until it becomes a seat", async () => {
    await both();
    v.event.capacity = 1;
    await withdrawRsvp(v.pool, "ev", "ana");
    expect([ana(), told]).toEqual([[false, true, "held", 88], ["rsvp_changed ana withdrawn"]]);
    await withdrawRsvp(v.pool, "ev", "ben");
    expect(ana()).toEqual([true, false, "held", 88]);
    expect([backTo(), purse.posts.filter((p) => p.from === "mem:ana").length]).toEqual([["mem:ben"], 1]);
  });

  it("the letter's \"can't make it\" follows the same rule", async () => {
    await both();
    v.event.starts_at = new Date(Date.now() + 7 * 86_400_000);
    const letter = () => cantMakeItAction({ getPool: () => v.pool, eventsOn: () => true, timezone: () => "UTC" }).act({ e: "ev", p: "ana", o: "" } as any, { choice: "cant" } as any, {} as any);
    await letter();
    expect(ana()).toEqual([true, false, "held", 88]);
    await letter();
    expect(ana()).toEqual([false, false, "released", 100]);
  });

  it("somebody else's seat serves the line past a person who has one: no second seat, no notice, and their fee stays", async () => {
    await both();
    v.line("dan");
    await withdrawRsvp(v.pool, "ev", "ben");
    expect(v.rsvps.filter((r) => r.status === "going").map((r) => r.user_id).sort()).toEqual(["ana", "dan"]);
    expect(told.filter((t) => t.startsWith("waitlist_promoted"))).toEqual(["waitlist_promoted dan"]);
    expect([ana(), await leave()]).toEqual([[true, false, "held", 88], false]);
    expect(ana()).toEqual([true, false, "held", 88]);
  });

  it.each([
    ["called off", "cancelled", "the seat", () => withdrawRsvp(v.pool, "ev", "ana"), [false, true, "released", 100]],
    ["back to draft", "draft", "the seat", () => withdrawRsvp(v.pool, "ev", "ana"), [false, true, "released", 100]],
    ["called off", "cancelled", "the line", leave, [true, false, "released", 100]],
  ] as const)("at a gathering that is %s (%s), giving up %s returns a fee that is still held, once", async (_how, status, _what, press, after) => {
    await both();
    v.event.status = status;
    await press();
    expect([ana(), backTo()]).toEqual([after, ["mem:ana"]]);
    await leave();
    await withdrawRsvp(v.pool, "ev", "ana");
    expect([ana(), backTo()]).toEqual([[false, false, "released", 100], ["mem:ana"]]);
  });

  it("the question is asked once, in the same transaction, after the seat was given up", async () => {
    await both();
    const from = v.said.length;
    await withdrawRsvp(v.pool, "ev", "ana");
    const inside = v.said.slice(from, v.said.indexOf("COMMIT", from));
    const at = (what: string) => inside.findIndex((s) => s.startsWith(what));
    expect(at("DELETE FROM event_rsvps")).toBeGreaterThan(0);
    expect(at(HELD)).toBeGreaterThan(at("DELETE FROM event_rsvps"));
    expect(v.said.slice(from).filter((s) => s.startsWith(HELD))).toHaveLength(1);
  });

  it("each evening of a series has a place and a fee of its own", async () => {
    v.event.recurrence = JSON.stringify({ freq: "weekly", byWeekday: [5] });
    const [first, second] = ["2027-01-08", "2027-01-15"];
    v.event.capacity = 0;
    for (const occ of [first, second]) await joinWaitlist(v.pool, "ev", "ana", occ, shown(12));
    v.event.capacity = 1;
    expect(await going(shown(12), "ana", first)).toMatchObject({ ok: true, status: "going", charged: 0 });
    expect(purse.left["mem:ana"]).toBe(76);
    await leaveWaitlist(v.pool, "ev", "ana", first);
    expect(purse.left["mem:ana"]).toBe(76);
    await leaveWaitlist(v.pool, "ev", "ana", second);
    expect(purse.left["mem:ana"]).toBe(88);
    expect(v.charges.map((c) => [c.occurrence_key, c.status])).toEqual([[first, "held"], [second, "released"]]);
  });

  const settle = () => settleFinishedSeats(v.pool, { now: new Date("2027-01-12T12:00:00Z"), timezone: "UTC" });

  it("a used seat's fee is kept, once, with a place in the line still open beside it, and leaving that line changes nothing", async () => {
    await both();
    expect(await settle()).toEqual({ settled: 2, amount: 24, returned: 0 });
    expect(ana()).toEqual([true, true, "kept", 88]);
    expect(await leave()).toBe(true);
    await settle();
    expect([ana(), backTo()]).toEqual([[true, false, "kept", 88], ["sys:treasury", "sys:treasury"]]);
  });

  it("a seat given up for the place in the line that is left: the evening ends without a seat, and the settlement returns the fee", async () => {
    await both();
    v.event.capacity = 1;
    await withdrawRsvp(v.pool, "ev", "ana");
    expect(await settle()).toEqual({ settled: 1, amount: 12, returned: 1 });
    expect(ana()).toEqual([false, true, "released", 100]);
  });

  it("leaving the village gives both up: one fee back while the evening is ahead, and a used seat's fee waits for the settlement", async () => {
    await both();
    v.event.starts_at = new Date("2027-01-08T19:00:00Z");
    expect(await releasePlacesOf(v.pool, "ana", { now: new Date("2027-01-05T12:00:00Z"), timeZone: "UTC" })).toMatchObject({ refunded: 1 });
    expect([ana(), backTo()]).toEqual([[false, false, "released", 100], ["mem:ana"]]);

    v = new Village();
    purse.left = { "mem:ana": 100, "mem:ben": 100 };
    purse.posts = [];
    purse.keys.clear();
    await both();
    v.event.starts_at = new Date("2027-01-08T19:00:00Z");
    expect(await releasePlacesOf(v.pool, "ana", { now: new Date("2027-01-09T08:00:00Z"), timeZone: "UTC" })).toMatchObject({ refunded: 0 });
    expect(ana()).toEqual([false, false, "held", 88]);
    expect(await settle()).toMatchObject({ settled: 2, returned: 0 });
    expect(backTo()).toEqual(["sys:treasury", "sys:treasury"]);
  });

  describe.each([
    ["the line is gone", () => { v.after = (sql) => { if (sql === "DELETE FROM event_waitlist WHERE user_id = ?") { v.after = () => {}; throw new Error("the process stopped"); } }; }],
    ["the first answer is gone", () => { v.committed = async () => { v.committed = async () => {}; throw new Error("the process stopped"); }; }],
  ])("leaving the village after the evening, stopped once %s", (_when, stop) => {
    const goes = () => releasePlacesOf(v.pool, "ana", { now: new Date("2027-01-09T08:00:00Z"), timeZone: "UTC" });
    it.each([
      ["the resume and then the settlement", [goes, settle]],
      ["the settlement and then the resume", [settle, goes]],
    ])("%s: a used seat's fee is kept, once", async (_order, steps) => {
      await both();
      v.event.starts_at = new Date("2027-01-08T19:00:00Z");
      stop();
      await expect(goes()).rejects.toThrow("the process stopped");
      for (const step of [...steps, ...steps]) await step();
      expect([ana(), backTo()]).toEqual([[false, false, "kept", 88], ["sys:treasury", "sys:treasury"]]);
    });
  });

  describe("while the fee is on its way, from a second process", () => {
    /** She joined the line while it was free; the gathering has a price now, and a room that opened. */
    beforeEach(() => { v.event.capacity = 1; v.line("ana"); });

    /** Runs once, as soon as her seat is taken and before its charge is written. */
    const onceSeated = (step: () => Promise<unknown>) => { v.committed = async () => { v.committed = async () => {}; expect(v.charges).toEqual([]); await step(); }; };
    const danAhead = async () => {
      v.queue.unshift({ id: "wl-dan", event_id: "ev", user_id: "dan", occurrence_key: "", created_at: "joined 0", promoted_at: null, left_at: null });
      await withdrawRsvp(v.pool, "ev", "ana");
    };

    it.each([["a one-off", ""], ["one evening of a series", "2027-01-08"]])("%s: a seat given up that the line gives back to her: one fee, and the line alone tells her", async (_what, occ) => {
      if (occ) {
        v.event.recurrence = JSON.stringify({ freq: "weekly", byWeekday: [5] });
        v.queue = [];
        v.line("ana", { occurrence_key: occ });
      }
      purse.before = () => withdrawRsvp(v.pool, "ev", "ana", occ);
      expect(await going(shown(12), "ana", occ)).toEqual({ ok: true, status: "going", goingCount: 1, duplicate: true, charged: 12, tokenType: "credits" });
      expect([v.of("ana", occ)?.status, live(), v.charges[0].status, purse.left["mem:ana"]]).toEqual(["going", false, "held", 88]);
      expect(told).toEqual(["waitlist_promoted ana", "rsvp_changed ana withdrawn"]);
      await withdrawRsvp(v.pool, "ev", "ana", occ);
      expect([v.of("ana", occ), v.charges[0].status, purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([null, "released", 100, 0]);
    });

    it("given up before its charge is written, and given back by the line: the yes takes the fee and sends no notice of its own", async () => {
      onceSeated(() => withdrawRsvp(v.pool, "ev", "ana"));
      expect(await going(shown(12))).toEqual({ ok: true, status: "going", goingCount: 1, duplicate: true, charged: 12, tokenType: "credits" });
      expect(ana()).toEqual([true, false, "held", 88]);
      expect(told).toEqual(["waitlist_promoted ana", "rsvp_changed ana withdrawn"]);
    });

    it("given up before its charge is written, with somebody ahead: she hears that it is full, and the yes sends no notice of its own", async () => {
      onceSeated(danAhead);
      expect(await going(shown(12))).toEqual({ ok: false, reason: "full" });
      expect(ana()).toEqual([false, true, "held", 88]);
      expect(told).toEqual(["waitlist_promoted dan", "rsvp_changed ana withdrawn"]);
      await leave();
      expect([ana(), purse.left[ESCROW]]).toEqual([[false, false, "released", 100], 0]);
    });

    it("a seat that goes to somebody ahead of her: she hears that it is full, and the fee stays with her place in the line", async () => {
      purse.before = danAhead;
      expect(await going(shown(12))).toEqual({ ok: false, reason: "full" });
      expect(ana()).toEqual([false, true, "held", 88]);
      expect(told).toEqual(["waitlist_promoted dan", "rsvp_changed ana withdrawn"]);
      await leave();
      expect([ana(), purse.left[ESCROW]]).toEqual([[false, false, "released", 100], 0]);
    });

    it("a place in the line given up for a seat: she hears that she has a seat, and the fee stays with it", async () => {
      Object.assign(v, { queue: [] });
      v.event.capacity = 0;
      purse.before = async () => { v.event.capacity = 1; await going(shown(12)); await leave(); };
      expect(await joinWaitlist(v.pool, "ev", "ana", undefined, shown(12))).toEqual({ ok: false, reason: "already_going" });
      expect(ana()).toEqual([true, false, "held", 88]);
      expect(told).toEqual(["rsvp_changed ana going"]);
    });
  });

  it("who hears what goes by the seats and the line, press by press", async () => {
    const inApp: string[] = [];
    setPromotionSink((people) => void inApp.push(...people.map((p) => p.userId)));
    const heard = async (...steps: Array<() => unknown>) => {
      v = new Village();
      purse.left = { "mem:ana": 100, "mem:ben": 100 };
      purse.keys.clear();
      inApp.length = 0;
      await both();
      for (const step of steps) await step();
      return [told, [...inApp]];
    };
    const back = () => withdrawRsvp(v.pool, "ev", "ana");
    const dan = () => v.queue.unshift({ id: "wl-dan", event_id: "ev", user_id: "dan", occurrence_key: "", created_at: "joined 0", promoted_at: null, left_at: null });
    try {
      expect(await heard(leave, back)).toEqual([["rsvp_changed ana withdrawn"], []]);
      expect(await heard(back, back)).toEqual([["waitlist_promoted ana", "rsvp_changed ana withdrawn", "rsvp_changed ana withdrawn"], ["ana"]]);
      expect(await heard(dan, back, leave)).toEqual([["waitlist_promoted dan", "rsvp_changed ana withdrawn"], ["dan"]]);
      expect(await heard(() => rsvp(v.pool, "ev", "ana", "maybe"), leave)).toEqual([["waitlist_promoted ana", "rsvp_changed ana maybe"], ["ana"]]);
      expect(await heard(dan, () => withdrawRsvp(v.pool, "ev", "ben"), back)).toEqual([["waitlist_promoted dan", "rsvp_changed ben withdrawn", "waitlist_promoted ana", "rsvp_changed ana withdrawn"], ["dan", "ana"]]);
    } finally { setPromotionSink(null); }
  });

  it("a free gathering takes the statements it always took, counted press by press", async () => {
    Object.assign(v.event, { seat_price: 0, seat_token: null, capacity: 1 });
    await going(NONE, "ben");
    const count = async (press: () => Promise<unknown>) => { const before = v.said.length; await press(); return v.said.length - before; };
    const counts: Record<string, number> = {};
    counts.join = await count(() => joinWaitlist(v.pool, "ev", "ana", undefined, NONE));
    v.event.capacity = 2;
    counts.yes = await count(() => going(NONE));
    counts.seatedAgain = await count(() => withdrawRsvp(v.pool, "ev", "ana"));
    expect([v.of("ana")?.status, live()]).toEqual(["going", false]);
    counts.leave = await count(leave);
    counts.maybe = await count(() => rsvp(v.pool, "ev", "ana", "maybe"));
    counts.back = await count(() => withdrawRsvp(v.pool, "ev", "ana"));
    expect(counts).toEqual({ join: 10, yes: 7, seatedAgain: 13, leave: 5, maybe: 10, back: 6 });
    expect([v.charges, purse.posts]).toEqual([[], []]);
  });
});

describe("a removal that stops part way", () => {
  it.each([
    ["while the fees go back", () => { purse.back = () => { throw new Error("the connection dropped"); }; }],
    ["while the rows are dropped", () => { v.after = (sql) => { if (sql.startsWith("DELETE FROM event_waitlist")) { v.after = () => {}; throw new Error("the connection dropped"); } }; }],
  ])("%s leaves a draft, names it in the log, and is finished by doing it again", async (_when, stops) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await going(shown(12));
    stops();
    await expect(deleteGathering(v.pool, "ev")).rejects.toThrow("the connection dropped");
    expect([v.event.status, v.gone]).toEqual(["draft", false]);
    expect(log.mock.calls.map(([line, id]) => [line, id])).toEqual([[expect.stringContaining("a removal stopped part way"), "ev"]]);
    expect(told.filter((t) => t === "gathering_cancelled")).toEqual([]);
    expect(await deleteGathering(v.pool, "ev")).toBe(true);
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
    expect(told.filter((t) => t === "gathering_cancelled")).toHaveLength(1);
    expect([v.gone, purse.left["mem:ana"]]).toEqual([true, 100]);
  });

  it("and one that could not close the gathering leaves it as it was, with no such line", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const stopped = new Proxy(v.pool, { get: (t: any, key) => (key === "query" ? async () => { throw new Error("no connection"); } : t[key]) }) as Pool;
    await expect(deleteGathering(stopped, "ev")).rejects.toThrow("no connection");
    expect([v.event.status, log.mock.calls]).toEqual(["scheduled", []]);
    log.mockRestore();
  });
});

describe("a finished evening keeps the fees that arrived", () => {
  const ESCROW = "sys:event-escrow";
  const TREASURY = "sys:treasury";
  // The gathering was on 8 January 2027.
  const settle = () => settleFinishedSeats(v.pool, { now: new Date("2027-01-12T12:00:00Z"), timezone: "UTC" });

  it("a charge whose fee is not in the ledger is ended, and nothing leaves escrow for it", async () => {
    await going();
    await going(undefined, "ben");
    // A place given up and taken again: the first fee was paid and came back, and the second charge has no fee in the ledger.
    purse.left["mem:cai"] = 12;
    await going(undefined, "cai");
    await withdrawRsvp(v.pool, "ev", "cai");
    v.answer("cai", "going");
    Object.assign(v.charges.find((c) => c.user_id === "cai")!, { status: "held", charge_seq: 2 });
    // Another gathering's fees, in the same account.
    purse.left[ESCROW] += 30;
    expect(await settle()).toMatchObject({ settled: 2, amount: 24 });
    expect([purse.left[TREASURY], purse.left[ESCROW], purse.left["mem:cai"]]).toEqual([24, 30, 12]);
    expect(v.charges.map((c) => c.status)).toEqual(["kept", "kept", "released"]);
    expect(await settle()).toMatchObject({ settled: 0, amount: 0 });
  });

  it("a fee that went back while the run was on is not kept as well", async () => {
    await going();
    purse.left[ESCROW] += 30;
    let once = false;
    v.after = (sql) => { if (!once && sql.startsWith("SELECT c.* FROM event_seat_charges c JOIN events e")) { once = true; Object.assign(v.charges[0], { status: "released" }); } };
    expect(await settle()).toMatchObject({ settled: 0, amount: 0 });
    expect(once).toBe(true);
    expect([purse.left[TREASURY] ?? 0, purse.left[ESCROW]]).toEqual([0, 42]);
  });

  it("and a fee that was kept while somebody was giving the place up stays kept", async () => {
    await going();
    purse.left[ESCROW] += 30;
    const own = await chargeForPlace(v.pool, "ev", "ana", "", "Seat");
    expect(own).toMatchObject({ ok: true, duplicate: true });
    await settle();
    expect(await refundPlace(v.pool, "ev", "ana", "", "You changed your answer", (own.ok && own.row) || undefined)).toEqual({ refunded: 0, tokenType: "credits", alreadySettled: true });
    expect([purse.left["mem:ana"], purse.left[TREASURY], purse.left[ESCROW]]).toEqual([88, 12, 30]);
    // And so it does once the same row has gone on to a later charge.
    v.charges[0].charge_seq = 2;
    expect(await refundPlace(v.pool, "ev", "ana", "", "You changed your answer", (own.ok && own.row) || undefined)).toMatchObject({ refunded: 0 });
    expect(purse.left["mem:ana"]).toBe(88);
  });

  it("a charge still held at a gathering that was removed is ended: a fee that arrived goes back, and nothing is paid for one that did not", async () => {
    await going();
    v.charges.push({ id: "sc-ben", event_id: "ev", user_id: "ben", occurrence_key: "", token_type: "credits", amount: 12, status: "held", charge_seq: 1 });
    v.gone = true;
    purse.left[ESCROW] += 30;
    for (let run = 0; run < 2; run++) {
      expect(await settle()).toMatchObject({ settled: 0, amount: 0 });
      expect([purse.left["mem:ana"], purse.left["mem:ben"], purse.left[ESCROW]]).toEqual([100, 100, 30]);
      expect(v.charges.map((c) => c.status)).toEqual(["released", "released"]);
    }
  });

  it("a charge that took up a number another call gave back keeps its fee when that other call is being ended", async () => {
    await going();
    const earlier = { id: "sc-earlier", eventId: "ev", userId: "ana", occurrenceKey: "", tokenType: "credits", amount: 12, status: "held" as const, chargeSeq: 1 };
    expect(await refundPlace(v.pool, "ev", "ana", "", "You took your answer back", earlier)).toMatchObject({ refunded: 0, alreadySettled: true });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 12]);
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 1 }]);
  });
});

describe("a refund that stopped part way is finished by the settlement", () => {
  const ESCROW = "sys:event-escrow";
  const settle = () => settleFinishedSeats(v.pool, { now: new Date("2027-01-05T12:00:00Z"), timezone: "UTC" });
  const stopsAtTheRefund = () => { purse.back = () => { throw new Error("the connection dropped"); }; };
  const balances = () => [purse.left["mem:ana"], purse.left["mem:ben"], purse.left[ESCROW]];
  /** How many keys each question to the ledger named, in order. */
  const asked = () => v.said.filter((s) => s.startsWith("SELECT idempotency_key FROM token_ledger")).map((s) => s.split("?").length - 1);

  it("at a gathering that was removed: the charge was ended, and its fee goes back on the next run, once", async () => {
    await going();
    await going(undefined, "ben");
    v.gone = true;
    stopsAtTheRefund();
    await expect(settle()).rejects.toThrow("the connection dropped");
    expect(v.charges.map((c) => c.status)).toEqual(["released", "held"]);
    expect(balances()).toEqual([88, 88, 24]);
    for (let run = 0; run < 2; run++) {
      await settle();
      expect(balances()).toEqual([100, 100, 0]);
      expect(v.charges.map((c) => c.status)).toEqual(["released", "released"]);
    }
    expect(purse.posts).toHaveLength(4);
  });

  it.each([
    ["taking the answer back", () => withdrawRsvp(v.pool, "ev", "ana")],
    ["answering maybe", () => rsvp(v.pool, "ev", "ana", "maybe")],
    ["leaving the line", () => leaveWaitlist(v.pool, "ev", "ana")],
  ] as const)("after %s, with nobody pressing anything again", async (how, press) => {
    if (how === "leaving the line") { v.event.capacity = 0; await joinWaitlist(v.pool, "ev", "ana"); } else await going();
    stopsAtTheRefund();
    await expect(press()).rejects.toThrow("the connection dropped");
    expect(purse.left["mem:ana"]).toBe(88);
    expect(await settle()).toEqual({ settled: 0, amount: 0, returned: 0 });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
  });

  /** A charge somebody's place ended, whose fee arrived and, when `back`, went back. */
  const ended = (n: number, back: boolean) => {
    const row = { id: `sc-${String(n).padStart(4, "0")}`, event_id: "ev", user_id: `u${n}`, occurrence_key: "", token_type: "credits", amount: 12, status: "released", charge_seq: 1 };
    v.charges.push(row);
    purse.keys.add(`seat:ev:-:u${n}:1:pay`);
    if (back) purse.keys.add(`seat:ev:-:u${n}:1:refund`); else purse.left[ESCROW] = (purse.left[ESCROW] ?? 0) + 12;
  };

  it("somebody who says yes again while the run is on keeps the new place and its fee, and the earlier fee goes back once", async () => {
    await going();
    stopsAtTheRefund();
    await expect(withdrawRsvp(v.pool, "ev", "ana")).rejects.toThrow("the connection dropped");
    let again: unknown;
    v.after = async (sql) => {
      if (again || !sql.startsWith("SELECT idempotency_key FROM token_ledger")) return;
      again = {};
      again = await going(shown(12));
    };
    await settle();
    expect(again).toMatchObject({ ok: true, charged: 12 });
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 2 }]);
    expect(v.of("ana")?.status).toBe("going");
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 12]);
    expect(purse.posts.filter((p) => p.to === "mem:ana")).toHaveLength(1);
  });

  it("the oldest of many is reached, a page at a time, with two statements for each page", async () => {
    for (let n = 1; n <= 450; n++) ended(n, n !== 1);
    await settle();
    expect(purse.left["mem:u1"]).toBe(12);
    expect(purse.posts).toHaveLength(1);
    expect(v.said.filter((s) => s.startsWith("SELECT * FROM event_seat_charges WHERE status = 'released'"))).toHaveLength(3);
    // One question for each page, for the three legs of each charge on it, and one for the refund that was due.
    expect(asked()).toEqual([600, 600, 150, 2]);
    // Only the one that was due is marked again.
    expect(v.said.filter((s) => s.startsWith("UPDATE event_seat_charges"))).toHaveLength(1);
  });

  it("one that fails waits for the next run, and the others go on", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (let n = 1; n <= 3; n++) ended(n, false);
    stopsAtTheRefund();
    expect(await settle(), "the run says how many wait").toEqual({ settled: 0, amount: 0, returned: 0, waiting: 1 });
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
    expect([purse.left["mem:u1"], purse.left["mem:u2"], purse.left["mem:u3"]]).toEqual([12, 12, undefined]);
    await settle();
    expect([purse.left["mem:u3"], purse.left[ESCROW]]).toEqual([12, 0]);
  });

  it("nothing is paid for a fee that never arrived", async () => {
    v.charges.push({ id: "sc-none", event_id: "ev", user_id: "ana", occurrence_key: "", token_type: "credits", amount: 12, status: "released", charge_seq: 1 });
    purse.left[ESCROW] = 30;
    await settle();
    expect(purse.posts).toEqual([]);
    expect(purse.left[ESCROW]).toBe(30);
  });
});

describe("a charge whose keep leg is in the ledger is settled, and no refund is posted for it", () => {
  const ESCROW = "sys:event-escrow";
  const settle = () => settleFinishedSeats(v.pool, { now: new Date("2027-01-05T12:00:00Z"), timezone: "UTC" });
  /** A charge that says released, with its fee and its keep leg in the ledger, beside another person's fee in escrow. */
  const settled = async (): Promise<SeatChargeRow> => {
    await going();
    await going(undefined, "ben");
    Object.assign(v.charges[0], { status: "released" });
    purse.keys.add("seat:ev:-:ana:1:keep");
    v.said = [];
    return { id: v.charges[0].id, eventId: "ev", userId: "ana", occurrenceKey: "", tokenType: "credits", amount: 12, status: "released", chargeSeq: 1 };
  };
  const nothingMoved = () => {
    expect([purse.left["mem:ana"], purse.left["mem:ben"], purse.left[ESCROW]]).toEqual([88, 88, 24]);
    expect(purse.posts).toHaveLength(2);
  };
  const questions = () => v.said.filter((s) => s.startsWith("SELECT idempotency_key FROM token_ledger")).length;

  it("the settlement leaves its row alone, with the page's one question", async () => {
    await settled();
    for (let run = 1; run <= 2; run++) {
      expect(await settle()).toEqual({ settled: 0, amount: 0, returned: 0 });
      expect(questions()).toBe(run);
    }
    expect(v.said.filter((s) => s.startsWith("UPDATE event_seat_charges"))).toEqual([]);
    nothingMoved();
  });

  it("finishing it is done with one question", async () => {
    const charge = await settled();
    expect(await finishRefund(v.pool, charge, "You took your answer back")).toBe(true);
    expect([questions(), v.said.length]).toEqual([1, 1]);
    nothingMoved();
  });

  it.each([
    ["by its stored row", () => undefined],
    ["by the charge its caller holds, held", (c: SeatChargeRow) => ({ ...c, status: "held" as const })],
    ["by the charge its caller holds, released", (c: SeatChargeRow) => c],
  ])("a refund asked for %s posts nothing and says it is settled", async (_how, own) => {
    const charge = await settled();
    expect(await refundPlace(v.pool, "ev", "ana", "", "You changed your answer", own(charge))).toEqual({ refunded: 0, tokenType: "credits", alreadySettled: true });
    nothingMoved();
  });

  it.each([
    ["taking the answer back", () => withdrawRsvp(v.pool, "ev", "ana")],
    ["answering maybe", () => rsvp(v.pool, "ev", "ana", "maybe")],
    ["leaving the line", () => leaveWaitlist(v.pool, "ev", "ana")],
    ["leaving the village", () => releasePlacesOf(v.pool, "ana", { now: new Date("2027-01-05T12:00:00Z"), timeZone: "UTC" })],
  ] as const)("%s posts nothing", async (_how, press) => {
    await settled();
    await press();
    nothingMoved();
  });

  it("the next yes takes the next number, with a fee of its own", async () => {
    await settled();
    v.rsvps = v.rsvps.filter((r) => r.user_id !== "ana");
    expect(await going(shown(12))).toMatchObject({ ok: true, charged: 12 });
    expect(v.charges[0]).toMatchObject({ user_id: "ana", status: "held", charge_seq: 2 });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([76, 36]);
    expect(purse.posts.filter((p) => p.to === "mem:ana")).toEqual([]);
    // That fee has no keep leg, so it goes back with the place, once.
    await withdrawRsvp(v.pool, "ev", "ana");
    expect(v.charges[0]).toMatchObject({ user_id: "ana", status: "released", charge_seq: 2 });
    for (let run = 0; run < 2; run++) {
      expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 24]);
      await settle();
    }
    expect(purse.posts.filter((p) => p.to === "mem:ana")).toHaveLength(1);
  });

  it("calling the gathering off returns the other fees, and a removal drops the row with the finished ones", async () => {
    const charge = await settled();
    expect(await refundAllPlaces(v.pool, "ev", "The gathering was cancelled")).toMatchObject({ refunded: 12, people: 1, over: [{ id: charge.id, chargeSeq: 1 }, { chargeSeq: 1 }] });
    expect(await deleteGathering(v.pool, "ev")).toBe(true);
    expect(v.charges).toEqual([]);
    expect([purse.left["mem:ana"], purse.left["mem:ben"], purse.left[ESCROW]]).toEqual([88, 100, 12]);
  });
});

describe("a refund the ledger refuses keeps its charge row", () => {
  const ESCROW = "sys:event-escrow";
  const settle = () => settleFinishedSeats(v.pool, { now: new Date("2027-01-05T12:00:00Z"), timezone: "UTC" });
  beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); });
  afterEach(() => { vi.mocked(console.error).mockRestore(); });

  it("a removal drops the charges whose refund or keep leg is in the ledger and no others, and the settlement tries the refused one again", async () => {
    await going();
    await going(undefined, "ben");
    for (const [user, status] of [["ivy", "kept"], ["jo", "kept"], ["cai", "released"]]) {
      v.charges.push({ id: `sc-${user}`, event_id: "ev", user_id: user, occurrence_key: "", token_type: "credits", amount: 12, status, charge_seq: 1 });
    }
    purse.keys.add("seat:ev:-:ivy:1:keep");
    purse.refuses.add("mem:ana");
    const from = v.said.length;
    expect(await deleteGathering(v.pool, "ev")).toBe(true);
    // Jo's fee has no keep leg yet, and Cai's has no pay leg.
    expect(v.charges.map((c) => [c.user_id, c.status])).toEqual([["ana", "released"], ["jo", "kept"], ["cai", "released"]]);
    // The three that are not held are asked about together, and then each refund asks for its own two.
    expect(v.said.slice(from).filter((s) => s.startsWith("SELECT idempotency_key FROM token_ledger")).map((s) => s.split("?").length - 1)).toEqual([3, 2, 2, 2]);
    expect([purse.left["mem:ana"], purse.left["mem:ben"], purse.left[ESCROW]]).toEqual([88, 100, 12]);

    // Refused again, and then not.
    expect(await settle()).toMatchObject({ waiting: 1 });
    expect(purse.left["mem:ana"]).toBe(88);
    purse.refuses.clear();
    for (let run = 0; run < 2; run++) {
      expect(await settle()).not.toHaveProperty("waiting");
      expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    }
  });

  it("a charge that is ended by its own call after the removal read it stays too", async () => {
    await going();
    v.after = (sql) => {
      if (!sql.startsWith("DELETE FROM event_rsvps WHERE event_id = ?")) return;
      v.charges.push({ id: "sc-late", event_id: "ev", user_id: "ben", occurrence_key: "", token_type: "credits", amount: 12, status: "released", charge_seq: 1 });
    };
    expect(await deleteGathering(v.pool, "ev")).toBe(true);
    expect(v.charges.map((c) => c.id)).toEqual(["sc-late"]);
  });

  it("and so does a charge that went on to its next number since the removal read it", async () => {
    await going();
    v.after = (sql) => { if (sql.startsWith("DELETE FROM event_rsvps WHERE event_id = ?")) v.charges[0].charge_seq = 2; };
    expect(await deleteGathering(v.pool, "ev")).toBe(true);
    expect(v.charges).toMatchObject([{ user_id: "ana", status: "released", charge_seq: 2 }]);
  });

  it("a removal while a fee is on its way keeps that row, so a refund refused to the call that posted the fee is the settlement's to finish", async () => {
    purse.before = async () => { await deleteGathering(v.pool, "ev"); purse.refuses.add("mem:ana"); };
    expect(await going(shown(12))).toEqual({ ok: false, reason: "not_open" });
    expect([v.gone, purse.left["mem:ana"]]).toEqual([true, 88]);
    expect(v.charges).toMatchObject([{ user_id: "ana", status: "released" }]);
    purse.refuses.clear();
    for (let run = 0; run < 2; run++) {
      await settle();
      expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    }
  });

  it("the next yes leaves the row with the fee that is still to go back, and takes none of its own", async () => {
    await going();
    purse.refuses.add("mem:ana");
    await withdrawRsvp(v.pool, "ev", "ana");
    await expect(going()).rejects.toThrow("still to go back");
    expect(v.charges).toMatchObject([{ user_id: "ana", status: "released", charge_seq: 1 }]);
    expect(v.rsvps).toEqual([]);
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 12]);
    purse.refuses.clear();
    expect(await going()).toMatchObject({ ok: true, charged: 12 });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 12]);
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 2 }]);
  });

  it("removing a free gathering asks nothing more than closing it, reading its charges and dropping its rows", async () => {
    Object.assign(v.event, { seat_price: 0, seat_token: null });
    await going(NONE);
    const from = v.said.length;
    expect(await deleteGathering(v.pool, "ev")).toBe(true);
    expect(v.said.slice(from).map((s) => s.replace(/ WHERE.*/, ""))).toEqual([
      "UPDATE events SET status = 'draft'", "SELECT * FROM event_seat_charges", "DELETE FROM event_rsvps",
      "DELETE FROM event_waitlist", "DELETE ss FROM event_slot_signups ss JOIN event_slots s ON s.id = ss.slot_id", "DELETE FROM event_slots", "DELETE FROM events",
    ]);
  });
});

describe("somebody who leaves the village gets back the fee of every place they have not used", () => {
  const ESCROW = "sys:event-escrow";
  const AHEAD = { now: new Date("2027-01-05T12:00:00Z"), timeZone: "UTC" };
  const AFTER = { now: new Date("2027-01-09T08:00:00Z"), timeZone: "UTC" };
  const FEES = "SELECT c.event_id, c.user_id";
  const leave = (opts = AHEAD) => releasePlacesOf(v.pool, "ana", opts);
  /** Runs `step` once, right after the erasure read the fees for the `nth` time. */
  const afterRead = (nth: number, step: () => Promise<unknown>) => {
    let read = 0;
    v.after = async (sql) => { if (sql.startsWith(FEES) && ++read === nth) await step(); };
  };
  const afterTheFirstRead = (step: () => Promise<unknown>) => afterRead(1, step);
  beforeEach(() => { v.event.starts_at = new Date("2027-01-08T19:00:00Z"); });

  it("a yes that is seated and paid for after the fees were read comes back, and the seat goes to the line", async () => {
    v.event.capacity = 1;
    afterTheFirstRead(async () => { expect(await going(shown(12))).toMatchObject({ ok: true, charged: 12 }); v.line("ben"); });
    expect(await leave()).toEqual({ answers: 1, promoted: 1, refunded: 1 });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    expect(v.charges).toMatchObject([{ status: "released" }]);
    expect(v.rsvps).toMatchObject([{ user_id: "ben", status: "going" }]);
  });

  it("so does a place in the line, and a fee that lands after the last read is returned by its own call", async () => {
    v.event.capacity = 0;
    afterTheFirstRead(() => joinWaitlist(v.pool, "ev", "ana", undefined, shown(12)));
    expect(await leave()).toMatchObject({ refunded: 1 });
    expect([purse.left["mem:ana"], purse.left[ESCROW], v.queue.length]).toEqual([100, 0, 0]);

    v.event.capacity = null;
    purse.before = () => leave();
    expect(await going(shown(12), "ana")).toEqual({ ok: false, reason: "not_open" });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
  });

  it.each([
    ["a yes", null, () => going(shown(12)), 1],
    ["a place in the line", 0, () => joinWaitlist(v.pool, "ev", "ana", undefined, shown(12)), 0],
  ])("%s that is paid for right after the second read comes back too", async (_what, capacity, take, answers) => {
    v.event.capacity = capacity;
    let took: unknown;
    afterRead(2, async () => { took = await take(); });
    expect(await leave()).toMatchObject({ answers, refunded: 1 });
    expect(took).toMatchObject({ ok: true, charged: 12 });
    expect([purse.left["mem:ana"], purse.left[ESCROW], v.rsvps.length, v.queue.length]).toEqual([100, 0, 0, 0]);
    expect(v.charges).toMatchObject([{ status: "released" }]);
  });

  it("a fee that arrives between the two reads, for a charge the first one ended, goes back once", async () => {
    let landed: unknown;
    purse.before = async () => {
      // The erasure runs beside the answer, and its first round ends the charge before the fee is posted.
      v.after = async (sql) => {
        if (sql !== "DELETE FROM event_waitlist WHERE user_id = ?" || landed) return;
        landed = true;
        purse.keys.add("seat:ev:-:ana:1:pay");
        purse.left["mem:ana"] -= 12;
        purse.left[ESCROW] = 12;
      };
      expect(await leave()).toMatchObject({ refunded: 1 });
      expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    };
    expect(await going(shown(12))).toEqual({ ok: false, reason: "not_open" });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
  });

  it("a place that was used on an evening that is over waits for the settlement, which keeps its fee", async () => {
    await going();
    expect(await leave(AFTER)).toMatchObject({ answers: 1, refunded: 0 });
    expect(v.charges).toMatchObject([{ status: "held" }]);
    expect(await settleFinishedSeats(v.pool, { now: new Date("2027-01-12T12:00:00Z"), timezone: "UTC" })).toMatchObject({ settled: 1 });
  });

  it.each([
    ["a place in the line that never became a seat", async () => { v.event.capacity = 0; await joinWaitlist(v.pool, "ev", "ana"); }],
    ["a gathering that was called off", async () => { await going(); v.event.status = "cancelled"; }],
    ["a gathering that is gone", async () => { await going(); v.gone = true; }],
    ["a charge written while the erasure runs", async () => { afterTheFirstRead(() => going()); }],
  ])("%s was not used, so its fee comes back once the evening is over too, and a second run posts nothing", async (_what, before) => {
    await before();
    expect(await leave(AFTER)).toMatchObject({ refunded: 1 });
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([100, 0]);
    expect(await leave(AFTER)).toMatchObject({ answers: 0, refunded: 0 });
    expect(purse.posts).toHaveLength(2);
  });
});

describe("two yeses at once, from two devices", () => {
  const ESCROW = "sys:event-escrow";
  const PRICE = { seatPrice: 12, seatToken: "credits" };
  const draft = (user: string) => ({ id: "d1", kind: "event_rsvp" as const, status: "proposed" as const, payload: { eventId: "ev", status: "going", user } });
  const yes = (user: string, price: unknown = PRICE) => confirmRsvpDraft(v.pool, draft(user), { id: user }, price);
  const page = (user: string) => rsvpInTurn(v.pool, "ev", user, "going", undefined, undefined, shown(12));
  /** The first yes is seated and its fee is about to be sent when the second one is given; `meanwhile` sees what the second has done by then. */
  const together = async <A, B>(first: () => Promise<A>, second: () => Promise<B>, meanwhile: () => void = () => {}) => {
    let other!: Promise<B>;
    let heard = false;
    purse.before = async () => {
      other = second();
      void other.then(() => { heard = true; }, () => { heard = true; });
      for (let n = 0; n < 50; n++) await Promise.resolve();
      await new Promise((r) => setTimeout(r, 5));
      expect(heard, "the second yes waits for the first").toBe(false);
      meanwhile();
    };
    const one = await first().catch((e: Error) => e);
    return [one, await other] as const;
  };
  beforeEach(() => { v.drafts.d1 = "proposed"; });

  it.each([
    ["both on the draft", () => yes("cai"), () => yes("cai")],
    ["the calendar page first, and then the draft", () => page("cai"), () => yes("cai")],
    ["the draft first, and then the calendar page", () => yes("cai"), () => page("cai")],
  ] as const)("%s, and the balance is short: both hear that, nobody is seated and the draft waits on", async (_how, first, second) => {
    const short = { ok: false, reason: "unpaid", message: "This one asks for 12 Seeds and your balance does not cover it" };
    expect(await together<unknown, unknown>(first, second)).toMatchObject([short, short]);
    expect(v.drafts.d1).toBe("proposed");
    expect([v.rsvps, v.charges, purse.posts]).toEqual([[], [], []]);
  });

  it("both are seated by one fee, and the draft closes once", async () => {
    const [one, two] = await together(() => yes("ana"), () => yes("ana"), () => expect(v.drafts.d1).toBe("proposed"));
    expect(one).toMatchObject({ ok: true, charged: 12 });
    expect(two).toMatchObject({ ok: true, duplicate: true });
    expect(v.drafts.d1).toBe("confirmed");
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 12]);
  });

  it("when the first one throws, the second is seated by its own fee, and the draft closes on that answer", async () => {
    const [one, two] = await together(() => yes("ana"), () => yes("ana"), () => { throw new Error("the connection dropped"); });
    expect(one).toMatchObject({ message: "the connection dropped" });
    expect(two).toMatchObject({ ok: true, duplicate: false, charged: 12 });
    expect(v.drafts.d1).toBe("confirmed");
    expect([purse.left["mem:ana"], purse.left[ESCROW]]).toEqual([88, 12]);
  });

  it("a price that moved leaves the draft waiting, and so does a full room", async () => {
    v.event.seat_price = 20;
    expect(await yes("ana")).toEqual({ ok: false, reason: "price_changed" });
    Object.assign(v.event, { seat_price: 12, capacity: 0 });
    expect(await yes("ana")).toMatchObject({ ok: false, reason: "full" });
    expect(v.drafts.d1).toBe("proposed");
  });
});

describe("taking it back waits for the presses before it", () => {
  it.each([
    ["a yes", null, () => rsvpInTurn(v.pool, "ev", "ana", "going", undefined, undefined, shown(12)), () => withdrawRsvpInTurn(v.pool, "ev", "ana")],
    ["a place in the line", 0, () => joinWaitlistInTurn(v.pool, "ev", "ana", undefined, shown(12)), () => leaveWaitlistInTurn(v.pool, "ev", "ana")],
  ] as const)("%s pressed twice and then taken back: nobody has a place, and the balance is whole", async (_what, capacity, take, back) => {
    v.event.capacity = capacity;
    let rest!: Promise<unknown[]>;
    // The second press and the taking back both come while the first one's fee is on its way.
    purse.before = async () => { rest = Promise.all([take(), back()]); await new Promise((r) => setTimeout(r, 5)); };
    expect(await take()).toMatchObject({ ok: true, charged: 12 });
    expect(await rest).toMatchObject([{ ok: true, duplicate: true }, true]);
    expect([v.rsvps, v.queue.filter((r) => !r.left_at)]).toEqual([[], []]);
    expect([purse.left["mem:ana"], purse.left["sys:event-escrow"]]).toEqual([100, 0]);
    expect(v.charges).toMatchObject([{ status: "released" }]);
  });
});

describe("a place in the queue", () => {
  const queueFor = (agreed?: SeatPrice | null, user = "ana") => joinWaitlist(v.pool, "ev", user, undefined, agreed);
  beforeEach(() => {
    v.event.capacity = 1;
    v.answer("ben", "going");
  });

  it("costs the price agreed to, and another price takes nothing and leaves nobody waiting", async () => {
    v.event.seat_price = 20;
    for (const agreed of [shown(12), NONE]) expect(await queueFor(agreed)).toMatchObject({ ok: false, reason: "price_changed" });
    expect(v.queue.every((r) => r.left_at)).toBe(true);
    expect(purse.posts).toEqual([]);
    v.queue = [];
    expect(await queueFor(shown(20))).toMatchObject({ ok: true, charged: 20 });
  });

  it("is charged what the gathering asks when nothing was said about a price", async () => {
    expect(await queueFor()).toMatchObject({ ok: true, charged: 12 });
  });

  it("given up while its fee was on the way gets the fee back", async () => {
    purse.before = () => leaveWaitlist(v.pool, "ev", "ana");
    expect(await queueFor()).toEqual({ ok: false, reason: "not_open" });
    expect(purse.left["mem:ana"]).toBe(100);
  });

  it.each([
    ["free when they joined it, and priced since", 12, "credits", null, "ana", "price_changed"],
    ["joined while the page still named a price, and free now", 0, null, shownOf(12), "ana", "price_changed"],
    ["free when they joined it, and dearer than their balance now", 12, "credits", undefined, "cai", "unpaid"],
  ])("a position already held, %s: a refused press leaves it as it was", async (_how, price, token, agreed, who, reason) => {
    Object.assign(v.event, { seat_price: 0, seat_token: null });
    expect(await queueFor(NONE, who)).toMatchObject({ ok: true, position: 1 });
    await queueFor(NONE, "ivy");
    const before = v.queue.map((r) => ({ ...r }));
    Object.assign(v.event, { seat_price: price, seat_token: token });
    expect(await queueFor(agreed && seatPriceShown(agreed), who)).toMatchObject({ ok: false, reason });
    expect(v.queue).toEqual(before);
    expect(purse.posts).toEqual([]);
    expect(v.charges).toEqual([]);
  });

  it("a position this call took goes back under the gathering's lock, and one paid for meanwhile stands", async () => {
    v.event.seat_price = 20;
    expect(await queueFor(shown(12))).toMatchObject({ ok: false, reason: "price_changed" });
    const from = v.said.lastIndexOf("BEGIN");
    expect(v.said.slice(from).map((s) => s.slice(0, 41))).toEqual(["BEGIN", "SELECT id, starts_at, ends_at, recurrence", "SELECT * FROM event_seat_charges WHERE ev", "UPDATE event_waitlist SET left_at = NOW()", "COMMIT"]);
    expect(v.said[from + 1]).toMatch(/FOR UPDATE$/);
    expect(v.queue).toMatchObject([{ user_id: "ana", left_at: "now" }]);

    // Another page, at the price as it is, in the moment before the first one's position goes back.
    let other: unknown;
    let compared = false;
    v.after = (sql) => { if (sql.endsWith("FROM event_seat_charges WHERE event_id = ? AND user_id = ? AND occurrence_key = ? FOR UPDATE")) compared = true; };
    v.released = async () => { if (!compared || other) return; other = {}; other = await queueFor(shown(20)); };
    expect(await queueFor(shown(12))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(other).toMatchObject({ ok: true, duplicate: true, charged: 20 });
    expect(v.queue).toMatchObject([{ user_id: "ana", left_at: null }]);
    expect(v.charges).toMatchObject([{ user_id: "ana", status: "held" }]);
  });

  it("a position left and taken again meanwhile is another one, and stands", async () => {
    v.event.seat_price = 20;
    let again = false;
    v.after = (sql) => {
      if (again || !sql.startsWith("SELECT id, starts_at, ends_at, recurrence, status FROM events")) return;
      again = true;
      Object.assign(v.queue[0], { created_at: "joined again" });
    };
    expect(await queueFor(shown(12))).toMatchObject({ ok: false, reason: "price_changed" });
    expect(v.queue).toMatchObject([{ user_id: "ana", created_at: "joined again", left_at: null }]);
  });

  it("left and joined again while the first fee was on the way: one place, one fee, and both answers name the position they have now", async () => {
    let second: unknown;
    purse.before = async () => { await leaveWaitlist(v.pool, "ev", "ana"); v.line("ivy"); second = await queueFor(shown(12)); };
    expect(await queueFor(shown(12))).toMatchObject({ ok: true, duplicate: true, charged: 0, position: 2, waiting: 2 });
    expect(second).toMatchObject({ ok: true, charged: 12, position: 2 });
    expect(purse.left["mem:ana"]).toBe(88);
    expect(v.charges).toMatchObject([{ status: "held", charge_seq: 2 }]);
    expect(v.queue).toMatchObject([{ user_id: "ana", left_at: null }, { user_id: "ivy" }]);
  });

  it("a seat given up for a place in the line, or the other way round, while the first fee was on the way: the answer is where they stand", async () => {
    v.rsvps = [];
    purse.before = async () => { await withdrawRsvp(v.pool, "ev", "ana"); v.answer("ben", "going"); await queueFor(shown(12)); };
    expect(await going(shown(12))).toEqual({ ok: false, reason: "full" });
    expect(v.rsvps).toMatchObject([{ user_id: "ben" }]);
    expect(v.queue).toMatchObject([{ user_id: "ana", left_at: null }]);
    expect([purse.left["mem:ana"], v.charges.map((c) => [c.status, c.charge_seq])]).toEqual([88, [["held", 2]]]);

    await leaveWaitlist(v.pool, "ev", "ana");
    purse.before = async () => { await leaveWaitlist(v.pool, "ev", "ana"); await withdrawRsvp(v.pool, "ev", "ben"); await going(shown(12)); };
    expect(await queueFor(shown(12))).toEqual({ ok: false, reason: "already_going" });
    expect(v.of("ana")?.status).toBe("going");
    expect([purse.left["mem:ana"], v.charges.map((c) => [c.status, c.charge_seq])]).toEqual([88, [["held", 4]]]);
  });

  /**
   * Two pages, for one person. The first one's price was just compared and refused, and its position is about to go back when the second
   * page is pressed; the second page's fee is not sent before the first page has its answer.
   */
  const twoPages = async (user: string, firstPrice: number, secondPrice: number) => {
    const page = (price: number) => joinWaitlistInTurn(v.pool, "ev", user, undefined, shown(price));
    let compared = false;
    let second: ReturnType<typeof page> | null = null;
    let firstHeard!: () => void;
    const answered = new Promise<void>((r) => { firstHeard = r; });
    v.after = (sql) => { if (sql.startsWith("SELECT seat_price") && sql.endsWith("FOR UPDATE")) compared = true; };
    v.released = async () => {
      if (!compared || second) return;
      purse.before = () => answered;
      second = page(secondPrice);
      await new Promise((r) => setTimeout(r, 5));
    };
    const first = await page(firstPrice);
    firstHeard();
    return [first, await second!] as const;
  };

  it("from two pages, both fees refused: nobody is left waiting", async () => {
    v.event.seat_price = 20;
    const [first, second] = await twoPages("cai", 12, 20);
    expect(first).toMatchObject({ ok: false, reason: "price_changed" });
    expect(second).toMatchObject({ ok: false, reason: "unpaid" });
    expect(v.queue.filter((r) => !r.left_at)).toEqual([]);
    expect([v.charges, purse.posts]).toEqual([[], []]);
  });

  it("from two pages, the first one's fee refused and the second one's taken: the position is theirs, and paid for", async () => {
    v.event.seat_price = 20;
    const [first, second] = await twoPages("ana", 12, 20);
    expect(first).toMatchObject({ ok: false, reason: "price_changed" });
    expect(second).toMatchObject({ ok: true, position: 1, charged: 20, duplicate: false });
    expect(v.queue).toMatchObject([{ user_id: "ana", left_at: null }]);
    expect(v.charges).toMatchObject([{ user_id: "ana", status: "held" }]);
    expect(purse.left["mem:ana"]).toBe(80);
  });

  it("from two pages, the first one's fee on its way: the second finds the position paid for, whatever price it showed", async () => {
    let second: Promise<unknown> | null = null;
    purse.before = async () => { second = joinWaitlistInTurn(v.pool, "ev", "ana", undefined, shown(5)); await new Promise((r) => setTimeout(r, 5)); };
    expect(await joinWaitlistInTurn(v.pool, "ev", "ana", undefined, shown(12))).toMatchObject({ ok: true, position: 1, charged: 12 });
    expect(await second).toMatchObject({ ok: true, position: 1, duplicate: true, charged: 0 });
    expect(purse.left["mem:ana"]).toBe(88);
  });

  it("is handed back when the charge throws", async () => {
    purse.before = () => { throw new Error("the connection dropped"); };
    await expect(queueFor()).rejects.toThrow("the connection dropped");
    expect(v.queue).toMatchObject([{ user_id: "ana", left_at: "now" }]);
  });
});

describe("the one-press doors ask for a free place", () => {
  it("a price saved during the press seats nobody, queues nobody and takes nothing", async () => {
    for (const capacity of [null, 1]) {
      v = new Village();
      Object.assign(v.event, { capacity, seat_price: 0, seat_token: null });
      if (capacity) v.answer("ben", "going");
      const before = v.rsvps.map((r) => ({ ...r }));
      // The gathering reads as free, and the host saves a price right after.
      v.after = (sql) => { if (sql.includes("FROM events e WHERE e.id")) Object.assign(v.event, { seat_price: 12, seat_token: "credits" }); };
      expect(await takeSeatOrQueue(v.pool, "ev", "ana", "", "en")).toEqual({ kind: "refused", status: 409, error: "This one has a seat price. Open the gathering to see it and take your seat." });
      expect(v.rsvps).toEqual(before);
      expect(v.queue.filter((r) => !r.left_at)).toEqual([]);
    }
    expect(purse.posts).toEqual([]);
  });
});

describe("the price a request says its page showed", () => {
  it("is undefined when none was sent, and read however it was written", () => {
    expect(seatPriceSent({})).toBeUndefined();
    expect(seatPriceSent(undefined)).toBeUndefined();
    expect(seatPriceSent({ seatPrice: "12", seatToken: "credits" } as object)).toEqual(shown(12));
    for (const none of [null, 0, "", "x"]) expect(seatPriceSent({ seatPrice: none })).toBeNull();
  });
});

describe("chargeForPlace on its own", () => {
  it("a place asked for without an agreed price is charged as it is, and a refused post carries no reason", async () => {
    expect(await chargeForPlace(v.pool, "ev", "ana", "", "Queue place")).toMatchObject({ ok: true, charged: 12 });
    expect(await chargeForPlace(v.pool, "ev", "cai", "", "Queue place")).toEqual(expect.objectContaining({ ok: false, error: "This one asks for 12 Seeds and your balance does not cover it" }));
    expect(await chargeForPlace(v.pool, "ev", "cai", "", "Queue place")).not.toHaveProperty("reason");
  });
});

/** A price as a page holds it, for the table above, which is read before the registry is loaded. */
function shownOf(seatPrice: number) {
  return { seatPrice, seatToken: "credits" };
}
