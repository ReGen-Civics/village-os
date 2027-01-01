/**
 * THE PRICE ON AN ASSISTANT'S RSVP DRAFT (server/lib/rsvpDraftPrice.ts), without a database: which drafts name a price and in which
 * words, that a yes is for the price the card showed, and what a refused answer says. The pool answers the reads from a small record;
 * server/agent.routes.e2e.test.ts and server/companions.routes.e2e.test.ts hold the same over HTTP, on the real schema and ledger.
 */
import type { Response } from "express";
import type { Pool } from "mysql2/promise";
import { beforeAll, describe, expect, it } from "vitest";
import type { CompanionItemView } from "../../shared/companionItems";
import { seatPriceChangedSentence, seatPriceIfGoingSentence, seatPriceSentence } from "../../shared/seatPriceWords";
import { toLedgerUnits } from "./economy";
import { sameSeatPrice, seatPriceShown } from "./eventSeats";
import { loadTokenRegistry } from "./ledger";
import { draftYesStands, namePricesOnCompanions, priceOfDraft } from "./rsvpDraftPrice";
import { refuseRsvp } from "./rsvpRefusal";

const TOKENS = [
  { slug: "credits", name: "Seeds", kind: "credit", governance: "platform", transferable: 1, decimals: 0, active: 1, is_example: 0 },
  { slug: "hours", name: "Hours", kind: "credit", governance: "platform", transferable: 1, decimals: 4, active: 1, is_example: 0 },
];

interface Village {
  price?: number;
  token?: string | null;
  recurrence?: unknown;
  /** "<evening>|<member>" to the answer given. */
  answers?: Record<string, string>;
  /** "<evening>|<member>" to the state of the fee. */
  charges?: Record<string, "held" | "released" | "kept">;
}

/** The reads these functions make, answered from a record. Anything else throws, so a write or a new read cannot pass unseen. */
const poolOf = (v: Village): Pool => ({
  query: async (sql: string, p: unknown[] = []) => {
    if (sql.includes("FROM tokens")) return [TOKENS];
    if (sql.startsWith("SELECT seat_price, seat_token FROM events")) return [[{ seat_price: v.price ?? 0, seat_token: v.token === undefined ? "credits" : v.token }]];
    if (sql.includes("FROM events e WHERE e.id")) return [[{ id: p[0], title: "Long supper", starts_at: new Date("2027-01-08T19:00:00Z"), status: "scheduled", recurrence: v.recurrence ?? null }]];
    if (sql.startsWith("SELECT status FROM event_rsvps")) {
      const answer = v.answers?.[`${p[2]}|${p[1]}`];
      return [answer ? [{ status: answer }] : []];
    }
    if (sql.includes("FROM event_seat_charges")) {
      const status = v.charges?.[`${p[2]}|${p[1]}`];
      return [status ? [{ id: "sc-1", event_id: p[0], user_id: p[1], occurrence_key: p[2], token_type: "credits", amount: 12, status, charge_seq: 1 }] : []];
    }
    throw new Error(`an unexpected read: ${sql}`);
  },
}) as unknown as Pool;

const ana = { id: "ana" };
const anaEs = { id: "ana", prefs: { locale: "es" } };
type Draft = Parameters<typeof priceOfDraft>[1];
const draft = (payload: Record<string, unknown> = {}, over: Partial<Draft> = {}): Draft => ({ kind: "event_rsvp", status: "proposed", payload: { eventId: "ev-1", status: "going", ...payload }, ...over });
const TWELVE = { seatPrice: 12, seatToken: "credits", seatTokenName: "Seeds", priceSentence: "The price is 12 Seeds." };

beforeAll(async () => {
  await loadTokenRegistry(poolOf({}));
});

describe("the price a draft names", () => {
  it("is the amount, the token, its name and the one shared sentence, in the member's language", async () => {
    expect(await priceOfDraft(poolOf({ price: 12 }), draft(), ana)).toEqual(TWELVE);
    expect(await priceOfDraft(poolOf({ price: 12 }), draft(), anaEs)).toEqual({ ...TWELVE, priceSentence: seatPriceSentence("es", 12, "Seeds") });
    expect(seatPriceSentence("es", 12, "Seeds")).not.toBe(TWELVE.priceSentence);
  });

  it("is absent where the yes takes nothing: a free gathering, maybe, declined, a place held, a queue place paid for", async () => {
    expect(await priceOfDraft(poolOf({ price: 0 }), draft(), ana)).toBeUndefined();
    expect(await priceOfDraft(poolOf({ price: 12 }), draft({ status: "maybe" }), ana)).toBeUndefined();
    expect(await priceOfDraft(poolOf({ price: 12 }), draft({ status: "declined" }), ana)).toBeUndefined();
    expect(await priceOfDraft(poolOf({ price: 12, answers: { "|ana": "going" } }), draft(), ana)).toBeUndefined();
    expect(await priceOfDraft(poolOf({ price: 12, charges: { "|ana": "held" } }), draft(), ana)).toBeUndefined();
  });

  it("is absent on a draft that was decided, and asks nothing for it", async () => {
    const never = { query: async () => { throw new Error("asked"); } } as unknown as Pool;
    expect(await priceOfDraft(never, draft({}, { status: "rejected" }), ana)).toBeUndefined();
  });

  it("is each evening's own on a recurring gathering", async () => {
    const weekly: Village = { price: 12, recurrence: JSON.stringify({ freq: "weekly", byWeekday: [5] }), answers: { "2027-01-08|ana": "going" } };
    expect(await priceOfDraft(poolOf(weekly), draft({ occurrenceKey: "2027-01-08" }), ana)).toBeUndefined();
    expect(await priceOfDraft(poolOf(weekly), draft({ occurrenceKey: "2027-01-15" }), ana)).toEqual(TWELVE);
  });
});

describe("the yes is for the price the card showed", () => {
  const stands = (v: Village, shown: unknown, payload: Record<string, unknown> = {}) => draftYesStands(poolOf(v), draft(payload), ana, shown);

  it("stands while the price is the one shown, and a free draft's yes stands with none", async () => {
    expect(await stands({ price: 12 }, TWELVE)).toBe(true);
    expect(await stands({ price: 0 }, undefined)).toBe(true);
    // Only the amount and the token count: a token renamed in between is the same price.
    expect(await stands({ price: 12 }, { seatPrice: 12, seatToken: "credits" })).toBe(true);
  });

  it("is asked again when the price went up, down or away, when the token changed, and when there is a price and none was sent", async () => {
    expect(await stands({ price: 20 }, TWELVE)).toBe(false);
    expect(await stands({ price: 7 }, TWELVE)).toBe(false);
    expect(await stands({ price: 0 }, TWELVE)).toBe(false);
    expect(await stands({ price: 12, token: "hours" }, TWELVE)).toBe(false);
    for (const none of [undefined, null, {}, "12", { seatPrice: 12 }, { seatPrice: "x", seatToken: "credits" }, { seatPrice: 12, seatToken: "gone" }]) {
      expect(await stands({ price: 12 }, none), JSON.stringify(none)).toBe(false);
    }
  });

  it("maybe and declined take nothing, so they stand whatever the gathering asks", async () => {
    expect(await stands({ price: 12 }, undefined, { status: "maybe" })).toBe(true);
    expect(await stands({ price: 20 }, TWELVE, { status: "declined" })).toBe(true);
  });

  it("stands for somebody who took the place on another page, while the gathering asks what the card showed", async () => {
    const seated = { answers: { "|ana": "going" }, charges: { "|ana": "held" as const } };
    expect(await stands({ price: 12, ...seated }, TWELVE)).toBe(true);
    expect(await stands({ price: 12, ...seated }, undefined)).toBe(true);
    expect(await stands({ price: 20, ...seated }, TWELVE)).toBe(false);
  });
});

describe("a price somebody was shown, in the charge's own terms", () => {
  it("is the ledger's amount of a registered token, and none for anything else", () => {
    expect(seatPriceShown({ seatPrice: 3, seatToken: "hours" })).toEqual({ tokenType: "hours", amount: toLedgerUnits("hours", 3) });
    expect(toLedgerUnits("hours", 3)).toBe(30000);
    for (const none of [null, undefined, 12, "12", [], {}, { seatPrice: 0, seatToken: "credits" }, { seatPrice: -4, seatToken: "credits" }, { seatPrice: 12, seatToken: "gone" }, { seatPrice: 12, seatToken: null }]) {
      expect(seatPriceShown(none), JSON.stringify(none)).toBeNull();
    }
  });

  it("is the same only for the same amount of the same token, or for none on both sides", () => {
    const a = { tokenType: "credits", amount: 12 };
    expect(sameSeatPrice(a, { ...a })).toBe(true);
    expect(sameSeatPrice(null, null)).toBe(true);
    for (const other of [null, { ...a, amount: 13 }, { ...a, tokenType: "hours" }]) expect(sameSeatPrice(a, other)).toBe(false);
    expect(sameSeatPrice(null, a)).toBe(false);
  });
});

describe("the companions' card", () => {
  const item = (over: Partial<CompanionItemView> = {}) =>
    ({ id: "it-1", type: "draft", kind: "rsvp", status: "open", detail: "Your answer: going.", payload: { eventId: "ev-1", status: "going" }, ...over }) as CompanionItemView;
  const named = async (v: Village, it: CompanionItemView) => (await namePricesOnCompanions(poolOf(v), ana, [{ drafts: [it] }]))[0].drafts[0];

  it("says the price in its own line about the draft, and holds it for the yes", async () => {
    expect(await named({ price: 12 }, item())).toMatchObject({ detail: "Your answer: going.\nThe price is 12 Seeds.", price: TWELVE });
  });

  it("on a maybe or declined says it is what going takes, because the answer can be changed on this card", async () => {
    for (const status of ["maybe", "declined"]) {
      const other = item({ detail: `Your answer: ${status}.`, payload: { eventId: "ev-1", status } });
      expect(await named({ price: 12 }, other)).toMatchObject({ detail: `Your answer: ${status}.\nIf you answer going, the price is 12 Seeds.`, price: TWELVE });
    }
    const es = item({ detail: "", payload: { eventId: "ev-1", status: "maybe" } });
    await namePricesOnCompanions(poolOf({ price: 12 }), anaEs, [{ drafts: [es] }]);
    expect(es.detail).toBe(seatPriceIfGoingSentence("es", 12, "Seeds"));
    expect(es.detail).toBe("Si respondes que vas, el precio es 12 Seeds.");
  });

  it("leaves a free gathering's card, a decided draft and every other kind as they are", async () => {
    for (const [v, it_] of [
      [{ price: 0 }, item()],
      [{ price: 12 }, item({ status: "confirmed" })],
      [{ price: 12 }, item({ kind: "message" })],
      [{ price: 12, answers: { "|ana": "going" } }, item()],
    ] as Array<[Village, CompanionItemView]>) {
      const before = JSON.stringify(it_);
      expect(JSON.stringify(await named(v, it_))).toBe(before);
    }
  });
});

describe("what a refused answer says", () => {
  const said = (reason: Parameters<typeof refuseRsvp>[1]["reason"], message?: string, member: object = ana) => {
    const out: { status?: number; body?: unknown } = {};
    const res = { status(n: number) { out.status = n; return this; }, json(b: unknown) { out.body = b; return this; } } as unknown as Response;
    refuseRsvp(res, { reason, message }, member);
    return [out.status, out.body];
  };

  it("is a sentence and the reason, with the same status at every door", () => {
    expect(said("not_found")).toEqual([404, { error: "Not found", reason: "not_found" }]);
    expect(said("not_open")).toEqual([409, { error: "This gathering is not taking answers", reason: "not_open" }]);
    expect(said("full")).toEqual([409, { error: "This gathering is full", reason: "full" }]);
    expect(said("unpaid", "This one asks for 12 Seeds and your balance does not cover it")).toEqual([409, { error: "This one asks for 12 Seeds and your balance does not cover it", reason: "unpaid" }]);
    expect(said("unpaid")).toEqual([409, { error: "Your balance does not cover a place here", reason: "unpaid" }]);
  });

  it("says a changed price in the member's language", () => {
    expect(said("price_changed")).toEqual([409, { error: seatPriceChangedSentence("en"), reason: "price_changed" }]);
    expect(said("price_changed", undefined, anaEs)).toEqual([409, { error: seatPriceChangedSentence("es"), reason: "price_changed" }]);
    expect(seatPriceChangedSentence("es")).not.toBe(seatPriceChangedSentence("en"));
  });
});
