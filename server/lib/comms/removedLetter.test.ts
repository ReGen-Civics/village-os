/**
 * WHO A REMOVED GATHERING'S LETTER GOES TO (server/lib/comms/eventEmails.ts), without a database: the people on its journey, the ones
 * whose journey is finished, and the ones the journeys' own run stopped because it found the gathering gone. The enrollments are a small list behind the pool, and the
 * post office keeps what it is handed. eventEmails.db.test.ts holds the same on the real schema, with the real post office.
 */
import type { Pool } from "mysql2/promise";
import { beforeEach, describe, expect, it, vi } from "vitest";

const office = vi.hoisted(() => ({ posted: [] as string[] }));
vi.mock("./postOffice", async (original) => ({
  ...(await original<typeof import("./postOffice")>()),
  post: async (_deps: unknown, mail: { to: { email: string }; source?: { templateKey?: string } } & Record<string, unknown>) => {
    const line = `${mail.source?.templateKey} ${mail.to.email}`;
    if (office.posted.includes(line)) return { status: "duplicate", messageId: null };
    office.posted.push(line);
    return { status: "sent", messageId: line };
  },
}));
vi.mock("./render", () => ({
  loadEmailVillage: async () => ({ name: "Test Village" }),
  renderTemplate: async () => ({ subject: "s", html: "h", text: "t", preheader: "p", lang: "en", version: null }),
}));
vi.mock("./gatheringVars", async (original) => ({ ...(await original<typeof import("./gatheringVars")>()), gatheringValues: async () => ({}) }));
vi.mock("../../repos/commsContacts", async (original) => ({
  ...(await original<typeof import("../../repos/commsContacts")>()),
  contactById: async (_pool: unknown, id: string) => ({ id, email: `${id}@example.test`, name: id, userId: null, timezone: null }),
}));

import { handleGatheringTrigger, type EventEmailDeps } from "./eventEmails";

interface Enrolled { id: string; contact_id: string; state: string; stop_reason: string | null; old?: boolean }
let people: Enrolled[];
const told = { title: "Long supper", startsAt: "2027-01-08T19:00:00.000Z", endsAt: null, where: null, sequence: 0 };
const pool = {
  query: async (sql: string, p: unknown[] = []) => {
    if (sql.startsWith("SELECT id, journey_key")) {
      const finished = sql.includes("state IN ('active', 'finished')");
      const stopped = sql.includes("state = 'stopped' AND stop_reason = 'gathering_removed' AND updated_at > CURRENT_TIMESTAMP - INTERVAL 1 DAY");
      const found = p.includes("gathering.going")
        ? people.filter((e) => sql.includes("contact_id = ?") ? p.includes(e.contact_id) : e.state === "active" || (finished && e.state === "finished") || (stopped && e.state === "stopped" && e.stop_reason === "gathering_removed" && !e.old))
        : [];
      return [found.map((e) => ({ ...e, journey_key: "gathering.going", subject_ref: "event:ev-1:", facts: { eventId: "ev-1", occurrenceKey: "", personKey: `guest:${e.contact_id}`, told } }))];
    }
    if (sql.startsWith("UPDATE comms_enrollments SET state = 'stopped'")) {
      // One finished journey by its id, or every active one, of one person when the statement names them.
      const mine = sql.endsWith("state = 'finished'")
        ? people.filter((e) => e.state === "finished" && p.includes(e.id))
        : people.filter((e) => e.state === "active" && (!sql.includes("contact_id = ?") || p.includes(e.contact_id)));
      for (const e of mine) Object.assign(e, { state: "stopped", stop_reason: p[0] });
      return [{ affectedRows: mine.length }];
    }
    // The gathering is gone, and so is everything else anybody asks about it.
    return [sql.startsWith("SELECT") ? [] : { affectedRows: 0 }];
  },
} as unknown as Pool;
const deps = {
  getPool: () => pool,
  postOffice: { origin: () => "https://village.example.test", sender: () => "Test Village <hello@village.example.test>" },
  timezone: () => "UTC",
  now: () => new Date("2027-01-05T12:00:00Z"),
} as unknown as EventEmailDeps;
const removed = () => handleGatheringTrigger(deps, { type: "gathering_cancelled", eventId: "ev-1" });

beforeEach(() => {
  office.posted = [];
  people = [
    { id: "e1", contact_id: "una", state: "active", stop_reason: null },
    { id: "e2", contact_id: "ben", state: "stopped", stop_reason: "gathering_removed" },
    { id: "e3", contact_id: "cai", state: "stopped", stop_reason: "withdrew" },
    { id: "e4", contact_id: "ivy", state: "stopped", stop_reason: "gathering_removed", old: true },
    { id: "e5", contact_id: "dee", state: "finished", stop_reason: null },
  ];
});

describe("the letter of a gathering that was removed", () => {
  const LETTERS = ["una", "ben", "dee"].map((name) => `gathering.cancelled ${name}@example.test`);
  const answers = (who: string, status: "withdrawn" | "maybe") =>
    handleGatheringTrigger(deps, { type: "rsvp_changed", eventId: "ev-1", occurrenceKey: "", personKey: `guest:${who}`, status });

  it("goes to the people on its journey, to those whose last reminder has gone and to those the journeys' run has stopped since, and to nobody who took a yes back", async () => {
    expect(await removed()).toMatchObject({ notices: 3 });
    expect(office.posted).toEqual(LETTERS);
    expect(people.slice(0, 2).map((e) => [e.state, e.stop_reason])).toEqual([["stopped", "gathering_removed"], ["stopped", "gathering_removed"]]);
  });

  it("goes once, however often the trigger is heard", async () => {
    await removed();
    expect(await removed()).toMatchObject({ notices: 0 });
    expect(office.posted).toEqual(LETTERS);
  });

  it.each(["withdrawn", "maybe"] as const)("somebody whose yes became %s after their last reminder has left the journey, and is not written to", async (status) => {
    expect(await answers("dee", status)).toBe(1);
    expect(people.map((e) => [e.contact_id, e.state, e.stop_reason])).toEqual([
      ["una", "active", null],
      ["ben", "stopped", "gathering_removed"],
      ["cai", "stopped", "withdrew"],
      ["ivy", "stopped", "gathering_removed"],
      ["dee", "stopped", "withdrew"],
    ]);
    await removed();
    expect(office.posted).toEqual(LETTERS.slice(0, 2));
  });
});
