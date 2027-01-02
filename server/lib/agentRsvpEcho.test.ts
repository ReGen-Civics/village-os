/**
 * THE PRICE IN AN AGENT'S RSVP ECHO (server/lib/agentRsvpEcho.ts), without a database: which answers name a price, that a free gathering's
 * echo keeps its bytes, that the yes is bound to the price it was asked with, and that the served skill and the OpenAPI file say what the
 * echo carries. The pool here answers the four reads from a small record; agentRsvpEcho.db.test.ts holds the same price against what
 * `rsvp()` takes through the real ledger.
 */
import fs from "node:fs";
import path from "node:path";
import type { Pool } from "mysql2/promise";
import { beforeAll, describe, expect, it } from "vitest";
import { seatPriceSentence } from "../../shared/seatPriceWords";
import { rsvpYesStands, seatPriceInEcho, type EchoedSeatPrice, type RsvpEcho } from "./agentRsvpEcho";
import { CONFIRM_REASON_SENTENCE, createConfirmSpendBook, mintConfirmToken } from "./agentTokens";
import { toLedgerUnits } from "./economy";
import { loadTokenRegistry } from "./ledger";

const SECRET = "agent-rsvp-echo-secret"; // module-review-ok: a fixture signing secret, in this test alone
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

/** The reads the function makes, answered from a record. Anything else throws, so a new read cannot pass unseen. */
function poolOf(v: Village) {
  const asked: string[] = [];
  const query = async (sql: string, p: unknown[] = []) => {
    asked.push(sql);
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
  };
  return { pool: { query } as unknown as Pool, asked };
}

const ana = { eventId: "ev-1", userId: "ana", status: "going", occurrenceKey: null, lang: "en" as const };
const priceOf = (v: Village, over: Partial<Omit<typeof ana, "occurrenceKey" | "lang">> & { occurrenceKey?: string | null; lang?: "en" | "es" } = {}) =>
  seatPriceInEcho(poolOf(v).pool, { ...ana, ...over });
const SEEDS_12: EchoedSeatPrice = { seatPrice: 12, seatToken: "credits", seatTokenName: "Seeds", priceSentence: "The price is 12 Seeds." };

beforeAll(async () => {
  await loadTokenRegistry(poolOf({}).pool);
});

describe("the price the echo names", () => {
  it("is the amount, the token and the one shared sentence, in the member's language", async () => {
    expect(await priceOf({ price: 12 })).toEqual(SEEDS_12);
    const es = await priceOf({ price: 12 }, { lang: "es" });
    expect(es).toEqual({ ...SEEDS_12, priceSentence: seatPriceSentence("es", 12, "Seeds") });
    expect(es?.priceSentence).not.toBe(SEEDS_12.priceSentence);
  });

  it("is the number the host set, whatever scale the ledger keeps the token at", async () => {
    expect(toLedgerUnits("hours", 3)).toBe(30000);
    expect(await priceOf({ price: 3, token: "hours" })).toMatchObject({ seatPrice: 3, seatToken: "hours", priceSentence: "The price is 3 Hours." });
  });

  it("is absent where nothing would be taken: a free gathering, a price with no token, a token out of the registry", async () => {
    expect(await priceOf({ price: 0 })).toBeUndefined();
    expect(await priceOf({ price: 12, token: null })).toBeUndefined();
    expect(await priceOf({ price: 12, token: "gone" })).toBeUndefined();
  });

  it("is absent for maybe and declined, which take nothing", async () => {
    expect(await priceOf({ price: 12 }, { status: "maybe" })).toBeUndefined();
    expect(await priceOf({ price: 12 }, { status: "declined" })).toBeUndefined();
  });

  it("is absent for a member who holds the place already, or whose queue place is paid for, and for nobody else", async () => {
    expect(await priceOf({ price: 12, answers: { "|ana": "going" } })).toBeUndefined();
    expect(await priceOf({ price: 12, charges: { "|ana": "held" } })).toBeUndefined();
    expect(await priceOf({ price: 12, answers: { "|ben": "going" }, charges: { "|ben": "held" } })).toEqual(SEEDS_12);
    // A maybe holds no place, and a fee given back is taken again.
    expect(await priceOf({ price: 12, answers: { "|ana": "maybe" }, charges: { "|ana": "released" } })).toEqual(SEEDS_12);
    // So is one the village kept: `chargeForPlace` passes over a held fee alone.
    expect(await priceOf({ price: 12, charges: { "|ana": "kept" } })).toEqual(SEEDS_12);
  });

  it("is each evening's own on a recurring gathering, and a one-off ignores a key as the write does", async () => {
    const weekly: Village = { price: 12, recurrence: JSON.stringify({ freq: "weekly", byWeekday: [5] }), answers: { "2027-01-08|ana": "going" }, charges: { "2027-01-08|ana": "held" } };
    expect(await priceOf(weekly, { occurrenceKey: "2027-01-08" })).toBeUndefined();
    expect(await priceOf(weekly, { occurrenceKey: "2027-01-15" })).toEqual(SEEDS_12);
    expect(await priceOf({ price: 12, answers: { "|ana": "going" } }, { occurrenceKey: "2027-01-08" })).toBeUndefined();
  });

  it("asks a free gathering one question", async () => {
    const { pool, asked } = poolOf({ price: 0 });
    await seatPriceInEcho(pool, ana);
    expect(asked).toHaveLength(1);
  });
});

/** The echo as the route builds it. */
const echoOf = (price: EchoedSeatPrice | undefined, over: Partial<RsvpEcho> = {}): RsvpEcho => ({
  eventId: "ev-1", title: "Long supper", startsAt: "2027-01-08T19:00:00.000Z", status: "going", idempotencyKey: null, occurrenceKey: null, ...over, ...price,
});
/** One member's two calls: the echo and token of the first, then the second against whatever the gathering asks by then. */
function asked(shown: RsvpEcho) {
  const book = createConfirmSpendBook();
  const { token } = mintConfirmToken(SECRET, { action: "rsvp", userId: "ana", echo: shown });
  const sent = JSON.parse(JSON.stringify(shown)) as RsvpEcho;
  return {
    yes: (now: RsvpEcho, body: Record<string, unknown> = {}, who = "ana") => rsvpYesStands(SECRET, book, who, now, { confirm: true, confirmToken: token, echo: sent, ...body }),
  };
}

describe("the echo of a free gathering", () => {
  it("keeps its bytes", () => {
    expect(JSON.stringify(echoOf(undefined))).toBe(
      '{"eventId":"ev-1","title":"Long supper","startsAt":"2027-01-08T19:00:00.000Z","status":"going","idempotencyKey":null,"occurrenceKey":null}',
    );
  });
});

describe("the yes is for the price the echo said", () => {
  const free = echoOf(undefined);
  const twelve = echoOf(SEEDS_12);
  const twenty = echoOf({ ...SEEDS_12, seatPrice: 20, priceSentence: "The price is 20 Seeds." });

  it("stands while the price is the one the member was told, and a free one stands as before", () => {
    expect(asked(twelve).yes(twelve)).toEqual({ ok: true });
    expect(asked(free).yes(free)).toEqual({ ok: true });
  });

  it("asks again when the gathering got a price, another amount or another token, and when the answer takes nothing now", () => {
    const changed = { ok: false, reason: "price_changed" };
    expect(asked(free).yes(twelve)).toEqual(changed);
    expect(asked(twelve).yes(twenty)).toEqual(changed);
    expect(asked(twenty).yes(twelve)).toEqual(changed);
    expect(asked(twelve).yes(echoOf({ ...SEEDS_12, seatToken: "hours" }))).toEqual(changed);
    expect(asked(twelve).yes(free)).toEqual(changed);
    expect(CONFIRM_REASON_SENTENCE.price_changed).toContain("Nothing was written");
  });

  it("a yes for an earlier price is used up, so it cannot stand later when the price moves back", () => {
    const first = asked(twelve);
    expect(first.yes(twenty)).toEqual({ ok: false, reason: "price_changed" });
    expect(first.yes(twelve)).toEqual({ ok: false, reason: "spent" });
  });

  it("a yes that was written says it was used, though the member holds the place now and the echo names no price", () => {
    const first = asked(twelve);
    expect(first.yes(twelve)).toEqual({ ok: true });
    expect(first.yes(free)).toEqual({ ok: false, reason: "spent" });
  });

  it("is bound to what the echo said: an echo sent back with its price edited or left out is refused, and costs the member nothing", () => {
    const first = asked(twelve);
    expect(first.yes(twelve, { echo: { ...twelve, seatPrice: 1 } })).toEqual({ ok: false, reason: "echo_mismatch" });
    expect(first.yes(twelve, { echo: { ...twelve, priceSentence: "It is free." } })).toEqual({ ok: false, reason: "echo_mismatch" });
    expect(first.yes(twelve, { echo: free })).toEqual({ ok: false, reason: "echo_mismatch" });
    // Neither those nor another holder's attempt uses up her yes.
    expect(first.yes(twelve, {}, "ben")).toEqual({ ok: false, reason: "wrong_holder" });
    expect(first.yes(twelve)).toEqual({ ok: true });
  });

  it("still refuses a token replayed against another gathering, answer, key or evening", () => {
    for (const other of [{ eventId: "ev-2" }, { status: "maybe" }, { idempotencyKey: "k" }, { occurrenceKey: "2027-01-08" }]) {
      expect(asked(twelve).yes(echoOf(SEEDS_12, other))).toEqual({ ok: false, reason: "echo_mismatch" });
    }
  });

  it("a token renamed in between is the same price", () => {
    expect(asked(twelve).yes(echoOf({ ...SEEDS_12, seatTokenName: "Acorns", priceSentence: "The price is 12 Acorns." }))).toEqual({ ok: true });
  });
});

describe("what an agent is told to do with it", () => {
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8").replace(/\r\n/g, "\n");

  it("the OpenAPI file describes exactly the fields an echo can carry, and asks for the four of a price on no free one", () => {
    const api = JSON.parse(read("docs/skills/references/openapi.json"));
    const schema = api.components.schemas.RsvpEcho;
    expect(Object.keys(schema.properties).sort()).toEqual(Object.keys(echoOf(SEEDS_12)).sort());
    expect([...schema.required].sort()).toEqual(Object.keys(echoOf(undefined)).sort());
    const post = api.paths["/api/agent/v1/events/{id}/rsvp"].post;
    expect(post.summary).toContain("tell the member the price aloud, in the words of priceSentence, before asking for the yes");
    // Every refusal leaves the member as they were, a refused fee included.
    const [refusals, after] = String(post.responses["409"].description).split("Nothing was taken, and ");
    for (const reason of ["price_changed", "full", "not_open", "unpaid"]) expect(refusals).toContain(reason);
    expect(after).toBe("the member's answer to this gathering is what it was before the call, an earlier maybe or declined included.");
  });

  it("the calendar skill says to tell the member the price aloud before asking, and to ask again when it changed", () => {
    const skill = read("docs/skills/village-calendar/SKILL.md");
    for (const field of Object.keys(SEEDS_12)) expect(skill, field).toContain(field);
    expect(skill).toContain("Tell the member the price aloud before you ask for the yes");
    expect(skill).toContain("`price_changed` means the gathering got a price, or another price, after the echo");
    expect(skill.indexOf("Tell the member the price aloud")).toBeLessThan(skill.indexOf("Call two, only after the yes"));
    expect(skill).toContain("nothing was taken, and an earlier answer of theirs stands as it was");
  });
});
