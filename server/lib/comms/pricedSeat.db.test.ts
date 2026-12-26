/**
 * A GATHERING WITH A SEAT PRICE, THROUGH THE ONE-PRESS PAGES AND THE LETTERS THAT OFFER IT (the email-words work, PR 4, the priced seat).
 *
 * What a person meets: the next-gathering page for a gathering with a price says "This gathering has a price", names the price and leads to
 * the gathering's own page; it offers no seat to save. Pressing the old "save me a seat" link for such a gathering seats nobody, charges
 * nothing and says why, for a member and for a guest, in English and in Spanish; a seat already saved can still be given back in one press.
 * A letter that offers a gathering with a price has a button that reads "See the gathering". A free gathering is unchanged.
 *
 * Through the real database, the real handlers, the real post office and the real ledger. No TEST_DATABASE_URL and the suite skips.
 */
import type { Pool, RowDataPacket } from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownSitePath } from "../../../shared/ownSitePath";
import { seatPriceSentence } from "../../../shared/seatPriceWords";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../../db/testDb";
import { usersRepo } from "../../repos/users";
import { commsSink } from "../commsSink";
import { toLedgerUnits } from "../economy";
import { CYCLE_POOL_FAUCET, balanceOf, loadTokenRegistry, memberAccount, postTransfer, tokenDef } from "../ledger";
import { markAttendance } from "./attendance";
import { guestConfirmAction, requestGuestSeat, takeSeatOrQueue } from "./guests";
import { signLink, verifyLink, type LinkPayload } from "./links";
import type { PostOfficeDeps } from "./postOffice";
import { nextGatheringLinkValues, rsvpNextAction, saveRecap, sendRecap, type NextGathering, type RecapDeps } from "./recaps";
import type { Transport, TransportMessage } from "./transport";

const configured = testDbConfigured();
const ORIGIN = "https://village.example.test";
const TOKEN = "credits";

let db: TestDb;
let pool: Pool;
const sent: TransportMessage[] = [];
const transport: Transport = {
  name: "recorder",
  async send(m) {
    sent.push(m);
    return { ok: true, providerId: `prov-${sent.length}` };
  },
};
const postOffice = (): PostOfficeDeps => ({
  getPool: () => pool,
  transport,
  sender: () => "Test Village <hello@village.example.test>",
  hasApiKey: () => true,
  origin: () => ORIGIN,
  mode: async () => ({ lifecycle: "public", paused: false, rehearsalTo: [] }),
  dial: () => 50,
});
const deps = (): RecapDeps => ({
  getPool: () => pool,
  postOffice: postOffice(),
  origin: () => ORIGIN,
  commsLifecycle: () => "public",
  eventsLifecycle: () => "public",
  members: usersRepo(pool),
  memberMayRsvp: async () => true,
  member: async (id) => {
    const u = await usersRepo(pool).byId(id);
    return u?.email ? { id: String(u.id), name: u.name ?? null, email: String(u.email) } : null;
  },
  rsvpEnabled: () => true,
  guestsDefault: () => true,
  timezone: () => "UTC",
});

async function q(sql: string, params: unknown[] = []): Promise<RowDataPacket[]> {
  const [rows] = await pool.query<RowDataPacket[]>(sql, params); // module-review-ok: seeding and reading back the scratch schema this suite provisioned
  return rows;
}
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000);

async function addEvent(id: string, over: { price?: number; startsAt?: Date } = {}) {
  const starts = over.startsAt ?? inHours(48);
  await q("INSERT INTO events (id, title, starts_at, ends_at, status, kind, layer, seat_price, seat_token) VALUES (?,?,?,?,?,?,?,?,?)", [
    id,
    `Gathering ${id}`,
    starts,
    new Date(starts.getTime() + 2 * 3_600_000),
    "scheduled",
    "gathering",
    "public",
    over.price ?? 0,
    (over.price ?? 0) > 0 ? TOKEN : null,
  ]);
}
async function member(id: string, credits: number) {
  await q("INSERT INTO users (id, name, email, password_hash, email_verified_at) VALUES (?,?,?,?,?)", [id, id, `${id}@example.test`, "x", "2026-12-01 00:00:00"]);
  if (credits > 0) {
    const r = await postTransfer(pool, { from: CYCLE_POOL_FAUCET, to: memberAccount(id), tokenType: TOKEN, amount: toLedgerUnits(TOKEN, credits), source: "gratitude_pool", idempotencyKey: `seed:${id}` });
    expect(r.ok).toBe(true);
  }
}
const held = (id: string) => balanceOf(pool, memberAccount(id), TOKEN);
const seatsOf = async (eventId: string) => (await q("SELECT user_id FROM event_rsvps WHERE event_id = ? AND status = 'going'", [eventId])).map((r) => String(r.user_id));
const chargesOf = async (eventId: string) => (await q("SELECT COUNT(*) AS n FROM event_seat_charges WHERE event_id = ?", [eventId]))[0].n as number;

const signedToken = (eventId: string, personKey: string, over: Record<string, string> = {}): string => signLink("rsvp_next", { e: eventId, p: personKey, ...over }, 7);
const signedNextLink = (eventId: string, personKey: string): LinkPayload => verifyLink("rsvp_next", signedToken(eventId, personKey))!;

/** The one-press link a letter would carry for this person and this evening, made the way the sender makes it. */
function nextFor(eventId: string, personKey: string): { payload: LinkPayload; next: NextGathering } {
  const next: NextGathering = { eventId, occurrenceKey: "", title: `Gathering ${eventId}`, startsAt: inHours(48) };
  const values = nextGatheringLinkValues(ORIGIN, next, personKey, Date.now());
  const token = decodeURIComponent(String(values?.["nextGathering.rsvpLink"]).match(/\/email\/a\?t=([^"&<\s]+)/)?.[1] ?? "");
  const payload = verifyLink("rsvp_next", token);
  if (!payload) throw new Error("no one-press link for a free gathering");
  return { payload, next };
}

beforeAll(async () => {
  if (!configured) return;
  db = await provisionTestDb();
  pool = testPool(db, { connectionLimit: 8 });
  commsSink.register(async () => undefined);
  await loadTokenRegistry(pool);
});
afterAll(async () => {
  await pool?.end();
  await db?.drop();
});

const en = { village: "Test Village" };
const es = { village: "Test Village", lang: "es" as const };

describe.skipIf(!configured)("a gathering with a seat price, through the next-gathering page", () => {
  it("a free gathering is unchanged: the page offers a seat and one press saves it", async () => {
    await member("m-free", 10);
    await addEvent("ev-free");
    const { payload } = nextFor("ev-free", "m-free");
    const page = await rsvpNextAction(deps()).describe(payload, en);
    expect(page?.title).toBe("Save a seat at Gathering ev-free");
    expect(page?.choices).toEqual([{ value: "going", label: "Save me a seat", primary: true }]);
    expect(await rsvpNextAction(deps()).act(payload, { choice: "going" }, en)).toMatchObject({ ok: true, outcome: { title: "You're in!" } });
    expect(await seatsOf("ev-free")).toEqual(["m-free"]);
    expect(await held("m-free")).toBe(toLedgerUnits(TOKEN, 10));
  });

  it("a member meets the price and a way to the gathering, and no seat to save; a press seats nobody and charges nothing", async () => {
    await member("m-priced", 20);
    await addEvent("ev-priced", { price: 5 });
    const personKey = "m-priced";
    const link = signedNextLink("ev-priced", personKey);
    const page = await rsvpNextAction(deps()).describe(link, en);
    const token = tokenDef(TOKEN)!.name;
    expect(page?.title).toBe("This gathering has a price");
    expect(page?.paragraphs).toEqual([seatPriceSentence("en", 5, token)]);
    expect(page?.choices).toHaveLength(1);
    expect(page?.choices[0]).toMatchObject({ value: "see", label: "See the gathering", primary: true });
    expect(ownSitePath(page?.choices[0]?.href), String(page?.choices[0]?.href)).toBe(true);
    expect(page?.choices.some((c) => c.value === "going")).toBe(false);

    const pressed = await rsvpNextAction(deps()).act(link, { choice: "going" }, en);
    // A member is not told to create an account: they are sent to the gathering, which is where the page's button leads.
    expect(pressed).toMatchObject({ ok: false, status: 409, error: "This one has a seat price. Open the gathering to see it and take your seat." });
    expect(await seatsOf("ev-priced")).toEqual([]);
    expect(await chargesOf("ev-priced")).toBe(0);
    expect(await held(personKey)).toBe(toLedgerUnits(TOKEN, 20));
  });

  it("says the same in Spanish, with the same price sentence", async () => {
    const link = signedNextLink("ev-priced", "m-priced");
    const page = await rsvpNextAction(deps()).describe(link, es);
    expect(page?.title).toBe("Este encuentro tiene un precio");
    expect(page?.paragraphs).toEqual([seatPriceSentence("es", 5, tokenDef(TOKEN)!.name)]);
    expect(page?.choices[0]).toMatchObject({ label: "Ver el encuentro", value: "see" });
    expect(await rsvpNextAction(deps()).act(link, { choice: "going" }, es)).toMatchObject({
      ok: false,
      status: 409,
      error: "Este encuentro tiene un precio por lugar. Abra el encuentro para verlo y tomar su lugar.",
    });
  });

  it("a guest is refused the same way, and a gathering free for them is unchanged", async () => {
    await addEvent("ev-priced-guest", { price: 3 });
    const asked = await requestGuestSeat(deps(), { eventId: "ev-priced-guest", occurrenceKey: "", name: "Gale Guest", email: "gale@example.test" });
    expect(asked).toMatchObject({ ok: false, status: 409, reason: "priced" });
    expect(await seatsOf("ev-priced-guest")).toEqual([]);

    await addEvent("ev-free-guest");
    const ok = await requestGuestSeat(deps(), { eventId: "ev-free-guest", occurrenceKey: "", name: "Gale Guest", email: "gale@example.test", timezone: "UTC" });
    expect(ok).toMatchObject({ ok: true, sent: true });
  });

  it("a guest key is told to create an account, a member key is not, in both languages", async () => {
    const guest = await takeSeatOrQueue(pool, "ev-priced", "guest:ct_someone", "", "en");
    expect(guest).toEqual({ kind: "refused", status: 409, error: "This one has a seat price. Create an account to come." });
    expect(await takeSeatOrQueue(pool, "ev-priced", "guest:ct_someone", "", "es")).toMatchObject({ error: "Este encuentro tiene un precio por lugar. Cree una cuenta para asistir." });
    expect(await takeSeatOrQueue(pool, "ev-priced", "m-priced", "", "en")).toEqual({ kind: "refused", status: 409, error: "This one has a seat price. Open the gathering to see it and take your seat." });
    expect(await takeSeatOrQueue(pool, "ev-priced", "m-priced", "", "es")).toMatchObject({ error: "Este encuentro tiene un precio por lugar. Abra el encuentro para verlo y tomar su lugar." });
    expect(await seatsOf("ev-priced")).toEqual([]);
  });

  it("a guest confirmation for a contact who is a member also seats nobody once the gathering has a price", async () => {
    await member("m-both", 20);
    await addEvent("ev-late-priced");
    // The member asks as a stranger would, while the gathering is free, then the host sets a price before the link is pressed.
    const asked = await requestGuestSeat(deps(), { eventId: "ev-late-priced", occurrenceKey: "", name: "m-both", email: "m-both@example.test", timezone: "UTC" });
    expect(asked).toMatchObject({ ok: true, sent: true });
    const html = String(sent.filter((m) => m.to === "m-both@example.test").pop()?.html);
    const token = decodeURIComponent(html.match(/\/email\/a\?t=([^"&<\s]+)/)![1].replace(/&amp;/g, "&"));
    const payload = verifyLink("guest_confirm", token)!;
    await q("UPDATE events SET seat_price = 4, seat_token = ? WHERE id = 'ev-late-priced'", [TOKEN]);
    const pressed = await guestConfirmAction(deps()).act(payload, { choice: "confirm" }, en);
    expect(pressed).toMatchObject({ ok: false, status: 409, error: "This one has a seat price. Open the gathering to see it and take your seat." });
    expect(await seatsOf("ev-late-priced")).toEqual([]);
    expect(await chargesOf("ev-late-priced")).toBe(0);
    expect(await held("m-both")).toBe(toLedgerUnits(TOKEN, 20));
  });

  it("an account that only typed the address in is answered as a guest there, and seats and pays nothing either", async () => {
    await member("m-typed", 20);
    await q("UPDATE users SET email_verified_at = NULL WHERE id = 'm-typed'");
    await addEvent("ev-typed-priced");
    expect(await requestGuestSeat(deps(), { eventId: "ev-typed-priced", occurrenceKey: "", name: "m-typed", email: "m-typed@example.test", timezone: "UTC" })).toMatchObject({ ok: true, sent: true });
    const html = String(sent.filter((m) => m.to === "m-typed@example.test").pop()?.html);
    const payload = verifyLink("guest_confirm", decodeURIComponent(html.match(/\/email\/a\?t=([^"&<\s]+)/)![1].replace(/&amp;/g, "&")))!;
    await q("UPDATE events SET seat_price = 4, seat_token = ? WHERE id = 'ev-typed-priced'", [TOKEN]);
    expect(await guestConfirmAction(deps()).act(payload, { choice: "confirm" }, en)).toMatchObject({ ok: false, status: 409, error: "This one has a seat price. Create an account to come." });
    expect(await seatsOf("ev-typed-priced")).toEqual([]);
    expect(await chargesOf("ev-typed-priced")).toBe(0);
    expect(await held("m-typed")).toBe(toLedgerUnits(TOKEN, 20));
  });

  it("a gathering that got its price AFTER the letter went out: the link in the letter opens the price page, and a seat already saved is given back in one press", async () => {
    await member("m-late", 20);
    await addEvent("ev-late");
    const { payload } = nextFor("ev-late", "m-late");
    // A seat is saved while the gathering is free ...
    expect(await rsvpNextAction(deps()).act(payload, { choice: "going" }, en)).toMatchObject({ ok: true });
    expect(await seatsOf("ev-late")).toEqual(["m-late"]);
    await q("UPDATE events SET seat_price = 6, seat_token = ? WHERE id = 'ev-late'", [TOKEN]);
    // ... and is still given back in one press once there is a price.
    expect((await rsvpNextAction(deps()).describe(payload, en))?.choices).toEqual([{ value: "release", label: "Give my place back" }]);
    expect(await rsvpNextAction(deps()).act(payload, { choice: "release" }, en)).toMatchObject({ ok: true, outcome: { title: "Place given back" } });
    expect(await seatsOf("ev-late")).toEqual([]);
    // Pressing "save me a seat" on the old link now meets the price page and saves nothing.
    const page = await rsvpNextAction(deps()).describe(payload, en);
    expect(page?.title).toBe("This gathering has a price");
    expect(await rsvpNextAction(deps()).act(payload, { choice: "going" }, en)).toMatchObject({ ok: false, status: 409 });
    expect(await seatsOf("ev-late")).toEqual([]);
  });

  it("the page link is built from the gathering, never from what the link carries", async () => {
    // A link carries ids only: an address in its place cannot even be signed, so there is nothing for a page to copy into a link.
    expect(() => signedToken("ev-priced", "m-priced", { e: "//elsewhere" })).toThrow();
    expect(() => signedToken("ev-priced", "m-priced", { e: "https://elsewhere.example/x" })).toThrow();
    const real = await rsvpNextAction(deps()).describe(signedNextLink("ev-priced", "m-priced"), en);
    const href = String(real?.choices[0]?.href);
    expect(href.startsWith("/events")).toBe(true);
    expect(ownSitePath(href)).toBe(true);
    expect(href).not.toMatch(/elsewhere|https?:|javascript:/i);
    // And a link naming a gathering that does not exist has no page at all.
    expect(await rsvpNextAction(deps()).describe(signedNextLink("ev-nowhere", "m-priced"), en)).toBeNull();
  });
});

describe.skipIf(!configured)("a letter that offers the next gathering", () => {
  it("offers a gathering with a price with a button that reads \"See the gathering\" and opens its page, and a free one with the one-press link as before", async () => {
    await q("INSERT INTO users (id, name, email, password_hash) VALUES ('u-ana', 'Ana Came', 'ana@example.test', 'x')");
    // Free next gathering first.
    await addEvent("ev-recap-a");
    await addEvent("ev-next", { startsAt: inHours(6) });
    expect((await (await import("../gatherings")).rsvp(pool, "ev-recap-a", "u-ana", "going")).ok).toBe(true);
    await q("UPDATE events SET starts_at = UTC_TIMESTAMP() - INTERVAL 3 HOUR, ends_at = UTC_TIMESTAMP() - INTERVAL 1 HOUR WHERE id = 'ev-recap-a'");
    expect((await markAttendance(deps(), "ev-recap-a", "", { marks: [{ personKey: "u-ana", status: "came" }] }, "u-host")).ok).toBe(true);
    expect((await saveRecap(deps(), "ev-recap-a", "", { bodyMd: "We planted the bed." }, "u-ana")).ok).toBe(true);
    expect(await sendRecap(deps(), "ev-recap-a", "")).toMatchObject({ ok: true, posted: 1 });
    const free = String((await q("SELECT body_html FROM comms_messages WHERE idempotency_key = ?", ["recap:ev-recap-a::u-ana"]))[0]?.body_html);
    expect(free).toContain("Save me a seat");
    expect(free).toMatch(/\/email\/a\?t=/);

    // The same next gathering, now with a price, offered by a second recap.
    await q("UPDATE events SET seat_price = 5, seat_token = ? WHERE id = 'ev-next'", [TOKEN]);
    await addEvent("ev-recap-b");
    expect((await (await import("../gatherings")).rsvp(pool, "ev-recap-b", "u-ana", "going")).ok).toBe(true);
    await q("UPDATE events SET starts_at = UTC_TIMESTAMP() - INTERVAL 3 HOUR, ends_at = UTC_TIMESTAMP() - INTERVAL 1 HOUR WHERE id = 'ev-recap-b'");
    expect((await markAttendance(deps(), "ev-recap-b", "", { marks: [{ personKey: "u-ana", status: "came" }] }, "u-host")).ok).toBe(true);
    expect((await saveRecap(deps(), "ev-recap-b", "", { bodyMd: "We watered it." }, "u-ana")).ok).toBe(true);
    expect(await sendRecap(deps(), "ev-recap-b", "")).toMatchObject({ ok: true, posted: 1 });
    const rows = await q("SELECT body_html, body_text FROM comms_messages WHERE idempotency_key = ?", ["recap:ev-recap-b::u-ana"]);
    const priced = String(rows[0]?.body_html);
    expect(priced).toContain("See the gathering");
    expect(priced).not.toContain("Save me a seat");
    expect(priced).toMatch(/href="https:\/\/village\.example\.test\/events/);
    expect(priced).not.toMatch(/rsvp_next/);
    expect(String(rows[0]?.body_text)).toContain("See the gathering");
  });
});
