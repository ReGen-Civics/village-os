/**
 * THE PRICE SOMEBODY AGREED TO REACHES THE CHARGE, without a database: the real `rsvp()` and `chargeForPlace` over a village kept in
 * memory, with the ledger's post stood in for by a balance. What a lock holds back, and what the real ledger does, is in
 * rsvpAgreedPrice.db.test.ts.
 */
import type { Pool } from "mysql2/promise";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const purse = vi.hoisted(() => ({ left: {} as Record<string, number>, posts: [] as Array<{ from: string; to: string; tokenType: string; amount: number }> }));
vi.mock("./ledger", async (original) => ({
  ...(await original<typeof import("./ledger")>()),
  postTransfer: async (_pool: unknown, t: { from: string; to: string; tokenType: string; amount: number }) => {
    if (t.from.startsWith("mem:") && (purse.left[t.from] ?? 0) < t.amount) return { ok: false, duplicate: false, toBalance: 0, error: "insufficient balance" };
    purse.left[t.from] = (purse.left[t.from] ?? 0) - t.amount;
    purse.left[t.to] = (purse.left[t.to] ?? 0) + t.amount;
    purse.posts.push({ from: t.from, to: t.to, tokenType: t.tokenType, amount: t.amount });
    return { ok: true, duplicate: false, toBalance: 0 };
  },
}));

import { commsSink } from "./commsSink";
import { chargeForPlace, seatPriceShown, type SeatPrice } from "./eventSeats";
import { rsvp } from "./gatherings";
import { loadTokenRegistry } from "./ledger";

const TOKENS = [
  { slug: "credits", name: "Seeds", kind: "credit", governance: "platform", transferable: 1, decimals: 0, active: 1, is_example: 0 },
  { slug: "hours", name: "Hours", kind: "credit", governance: "platform", transferable: 1, decimals: 4, active: 1, is_example: 0 },
];
type Row = Record<string, any>;
const SEAT = "WHERE event_id = ? AND user_id = ? AND occurrence_key = ? AND status = 'going'";

/** One gathering and its rows. Every statement these functions make is answered here; any other throws. */
class Village {
  event: Row = { id: "ev", title: "Long supper", capacity: null, status: "scheduled", recurrence: null, removed_at: null, seat_price: 12, seat_token: "credits" };
  rsvps: Row[] = [];
  charges: Row[] = [];
  queue: Row[] = [];
  said: string[] = [];
  /** Runs after a statement was answered, as somebody else's save would. */
  after: (sql: string) => void = () => {};
  private clock = 0;
  private kept: string | null = null;

  answer(user: string, status: string, over: Row = {}) {
    this.rsvps.push({ id: `rs-${user}-${over.occurrence_key ?? ""}`, event_id: "ev", user_id: user, status, idempotency_key: `first:${user}:${over.occurrence_key ?? ""}`, occurrence_key: "", created_at: "long ago", updated_at: "last week", ...over });
  }
  line(user: string, over: Row = {}) {
    this.queue.push({ id: `wl-${user}`, user_id: user, occurrence_key: "", promoted_at: null, ...over });
  }
  of(user: string, occ = "") {
    return this.rsvps.find((r) => r.user_id === user && r.occurrence_key === occ) ?? null;
  }
  get pool(): Pool {
    return { query: this.query, getConnection: async () => this.conn } as unknown as Pool;
  }
  private conn = {
    beginTransaction: async () => { this.said.push("BEGIN"); this.kept = JSON.stringify([this.rsvps, this.charges, this.queue]); },
    commit: async () => { this.said.push("COMMIT"); this.kept = null; },
    rollback: async () => { this.said.push("ROLLBACK"); if (this.kept) [this.rsvps, this.charges, this.queue] = JSON.parse(this.kept); this.kept = null; },
    release: () => {},
    query: (sql: string, p?: unknown[]) => this.query(sql, p),
  };
  query = async (sql: string, p: any[] = []): Promise<any> => {
    this.said.push(sql);
    const out = this.run(sql, p);
    this.after(sql);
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
    if (sql.startsWith("SELECT id, user_id FROM event_waitlist")) return [this.queue.filter((r) => r.occurrence_key === p[1] && !r.promoted_at).slice(0, 1)];
    if (sql.startsWith("UPDATE event_waitlist SET promoted_at")) { this.queue.find((r) => r.id === p[0])!.promoted_at = "now"; return [{}]; }
    if (sql.startsWith("SELECT * FROM event_seat_charges")) return [place(this.charges, 0, 1, 2)];
    if (sql.startsWith("INSERT INTO event_seat_charges")) { this.charges.push({ id: p[0], event_id: p[1], user_id: p[2], occurrence_key: p[3], token_type: p[4], amount: p[5], status: "held", charge_seq: 1 }); return [{}]; }
    if (sql.startsWith("DELETE FROM event_seat_charges")) { this.charges = this.charges.filter((r) => r.id !== p[0]); return [{}]; }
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
      expect(told, "the answer did not change, so nothing is said about it").toEqual([]);
    }
    expect(purse.posts).toEqual([]);
  });

  it.each(refusals)("%s: no row is left where there was none", async (reason, who, agreed) => {
    expect(await going(agreed && seatPriceShown(agreed), who)).toMatchObject({ ok: false, reason });
    expect(v.rsvps).toEqual([]);
    expect(told).toEqual([]);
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

  it("the seat goes to somebody who started waiting for it meanwhile, and only they are told", async () => {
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
    expect(told).toEqual(["waitlist_promoted ben"]);
  });

  it("an answer the member gave meanwhile stands, and so does a place they paid for", async () => {
    v.answer("cai", "maybe");
    v.after = (sql) => { if (sql.startsWith("SELECT seat_price")) v.of("cai") && (v.rsvps[0].status = "declined"); };
    expect(await going(undefined, "cai")).toMatchObject({ ok: false, reason: "unpaid" });
    expect(v.of("cai")?.status).toBe("declined");

    v = new Village();
    v.answer("ana", "maybe");
    v.after = (sql) => {
      if (!sql.startsWith("SELECT id, starts_at, ends_at, recurrence FROM events")) return;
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
