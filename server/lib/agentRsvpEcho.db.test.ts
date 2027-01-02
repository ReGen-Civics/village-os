/**
 * THE PRICE IN AN AGENT'S RSVP ECHO IS THE PRICE `rsvp()` TAKES (server/lib/agentRsvpEcho.ts).
 *
 * Each case reads the price the echo would name for this member, this answer and this evening, then makes that very answer through the
 * real `rsvp()` and the real ledger, and holds the two together: what left the balance is what was named, and where nothing was named
 * nothing left. No TEST_DATABASE_URL and the suite skips.
 */
import type { Pool } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RsvpStatus } from "../../shared/gatherings";
import { seatPriceSentence } from "../../shared/seatPriceWords";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { seatPriceInEcho } from "./agentRsvpEcho";
import { joinWaitlist } from "./calendarCommunity";
import { toLedgerUnits } from "./economy";
import { rsvp, withdrawRsvp } from "./gatherings";
import { CYCLE_POOL_FAUCET, balanceOf, checkLedgerInvariants, loadTokenRegistry, memberAccount, postTransfer, tokenDef } from "./ledger";

const configured = testDbConfigured();
const TOKEN = "credits";

let db: TestDb;
let pool: Pool;

const q = (sql: string, params: unknown[] = []) => pool.query(sql, params); // module-review-ok: seeding the scratch schema this suite provisioned
const held = (id: string) => balanceOf(pool, memberAccount(id), TOKEN);

async function gathering(id: string, price: number, over: { capacity?: number; recurrence?: unknown } = {}) {
  await q("INSERT INTO events (id, title, starts_at, status, kind, layer, capacity, recurrence, seat_price, seat_token) VALUES (?,?,?, 'scheduled', 'gathering', 'village', ?,?,?,?)", [
    id, `Gathering ${id}`, new Date(Date.now() + 7 * 86_400_000), over.capacity ?? null, over.recurrence ? JSON.stringify(over.recurrence) : null, price, price > 0 ? TOKEN : null,
  ]);
}
async function member(id: string) {
  await q("INSERT INTO users (id, name, email, password_hash) VALUES (?,?,?,?)", [id, id, `${id}@example.test`, "x"]);
  const r = await postTransfer(pool, { from: CYCLE_POOL_FAUCET, to: memberAccount(id), tokenType: TOKEN, amount: toLedgerUnits(TOKEN, 100), source: "gratitude_pool", idempotencyKey: `seed:${id}` });
  expect(r.ok).toBe(true);
}

/** What the echo names for this answer, and what making the answer took from the balance, both as the host's whole number. */
async function toldAndTaken(eventId: string, userId: string, status: RsvpStatus = "going", occurrenceKey: string | null = null) {
  const told = (await seatPriceInEcho(pool, { eventId, userId, status, occurrenceKey, lang: "en" }))?.seatPrice ?? null;
  const before = await held(userId);
  const outcome = await rsvp(pool, eventId, userId, status, undefined, occurrenceKey ?? undefined);
  expect(outcome.ok, JSON.stringify(outcome)).toBe(true);
  return { told, taken: (before - (await held(userId))) / toLedgerUnits(TOKEN, 1) };
}

beforeAll(async () => {
  if (!configured) return;
  db = await provisionTestDb();
  pool = testPool(db, { connectionLimit: 6 });
  await loadTokenRegistry(pool);
});
afterAll(async () => {
  await pool?.end();
  await db?.drop();
});

describe.skipIf(!configured)("the price the echo names is the price the answer takes", () => {
  it("names the host's number and the village's word for the token, and takes exactly that", async () => {
    await member("m-new");
    await gathering("ev-priced", 12);
    const name = tokenDef(TOKEN)!.name;
    expect(await seatPriceInEcho(pool, { eventId: "ev-priced", userId: "m-new", status: "going", occurrenceKey: null, lang: "es" })).toEqual({
      seatPrice: 12, seatToken: TOKEN, seatTokenName: name, priceSentence: seatPriceSentence("es", 12, name),
    });
    expect(await toldAndTaken("ev-priced", "m-new")).toEqual({ told: 12, taken: 12 });
    // Said again, the place is theirs already.
    expect(await toldAndTaken("ev-priced", "m-new")).toEqual({ told: null, taken: 0 });
  });

  it("names nothing for a free gathering, or for maybe and declined", async () => {
    await member("m-free");
    await gathering("ev-free", 0);
    expect(await toldAndTaken("ev-free", "m-free")).toEqual({ told: null, taken: 0 });
    expect(await toldAndTaken("ev-priced", "m-free", "maybe")).toEqual({ told: null, taken: 0 });
    expect(await toldAndTaken("ev-priced", "m-free", "declined")).toEqual({ told: null, taken: 0 });
    // From there, going takes the fee, and it is named.
    expect(await toldAndTaken("ev-priced", "m-free")).toEqual({ told: 12, taken: 12 });
  });

  it("names nothing to somebody seated while it was free, and the new price to somebody who answers after", async () => {
    await member("m-early");
    await member("m-late");
    await gathering("ev-later", 0);
    expect(await toldAndTaken("ev-later", "m-early")).toEqual({ told: null, taken: 0 });
    await q("UPDATE events SET seat_price = 7, seat_token = ? WHERE id = 'ev-later'", [TOKEN]);
    expect(await toldAndTaken("ev-later", "m-early")).toEqual({ told: null, taken: 0 });
    expect(await toldAndTaken("ev-later", "m-late")).toEqual({ told: 7, taken: 7 });
  });

  it("names the price again once the place and its fee were given back", async () => {
    await member("m-back");
    expect(await toldAndTaken("ev-priced", "m-back")).toEqual({ told: 12, taken: 12 });
    expect(await withdrawRsvp(pool, "ev-priced", "m-back")).toBe(true);
    expect(await held("m-back")).toBe(toLedgerUnits(TOKEN, 100));
    expect(await toldAndTaken("ev-priced", "m-back")).toEqual({ told: 12, taken: 12 });
  });

  it("names nothing to somebody who paid for their place in the queue, and the price to somebody who did not", async () => {
    await member("m-seat");
    await member("m-queue");
    await member("m-walk");
    await gathering("ev-small", 9, { capacity: 1 });
    expect(await toldAndTaken("ev-small", "m-seat")).toEqual({ told: 9, taken: 9 });
    expect(await joinWaitlist(pool, "ev-small", "m-queue")).toMatchObject({ ok: true });
    expect(await held("m-queue")).toBe(toLedgerUnits(TOKEN, 91));
    // The host makes room without the queue being served, so the next answer is the queue holder's own.
    await q("UPDATE events SET capacity = 3 WHERE id = 'ev-small'");
    expect(await toldAndTaken("ev-small", "m-queue")).toEqual({ told: null, taken: 0 });
    expect(await toldAndTaken("ev-small", "m-walk")).toEqual({ told: 9, taken: 9 });
  });

  it("names a full gathering's price, and the refused answer takes nothing", async () => {
    await member("m-full");
    await gathering("ev-full", 9, { capacity: 0 });
    expect(await seatPriceInEcho(pool, { eventId: "ev-full", userId: "m-full", status: "going", occurrenceKey: null, lang: "en" })).toMatchObject({ seatPrice: 9 });
    expect(await rsvp(pool, "ev-full", "m-full", "going")).toMatchObject({ ok: false, reason: "full" });
    expect(await held("m-full")).toBe(toLedgerUnits(TOKEN, 100));
  });

  it("a price the balance does not cover takes nothing, and the earlier maybe stands, as the OpenAPI file says", async () => {
    await member("m-short");
    await gathering("ev-dear", 500);
    expect(await toldAndTaken("ev-dear", "m-short", "maybe")).toEqual({ told: null, taken: 0 });
    expect(await rsvp(pool, "ev-dear", "m-short", "going")).toMatchObject({ ok: false, reason: "unpaid" });
    expect(await held("m-short")).toBe(toLedgerUnits(TOKEN, 100));
    const [answers] = await pool.query<any[]>("SELECT status FROM event_rsvps WHERE event_id = 'ev-dear'"); // module-review-ok: reading the scratch schema this suite provisioned
    expect(answers.map((a) => a.status)).toEqual(["maybe"]);
  });

  it("names each evening of a weekly gathering on its own", async () => {
    await member("m-weekly");
    await gathering("ev-weekly", 5, { recurrence: { freq: "weekly", byWeekday: [5] } });
    expect(await toldAndTaken("ev-weekly", "m-weekly", "going", "2027-01-08")).toEqual({ told: 5, taken: 5 });
    expect(await toldAndTaken("ev-weekly", "m-weekly", "going", "2027-01-08")).toEqual({ told: null, taken: 0 });
    expect(await toldAndTaken("ev-weekly", "m-weekly", "going", "2027-01-15")).toEqual({ told: 5, taken: 5 });
  });

  it("names the host's number whatever scale the token is kept at, and the ledger still conserves", async () => {
    await q("UPDATE tokens SET decimals = 4 WHERE slug = ?", [TOKEN]);
    await loadTokenRegistry(pool);
    await member("m-scale");
    await gathering("ev-scale", 12);
    expect(toLedgerUnits(TOKEN, 12)).toBe(120000);
    expect(await toldAndTaken("ev-scale", "m-scale")).toEqual({ told: 12, taken: 12 });
    expect((await checkLedgerInvariants(pool)).problems).toEqual([]);
  });
});
