/**
 * WHAT A TIME VOTE WRITES ON THE JOURNEYS OF A GATHERING (`refreshToldTime`, server/lib/comms/eventEmails.ts), without a database: each
 * active or finished journey takes the time its evening has now, so a letter written later names the time as it is. The enrollments are a
 * small list behind the pool, and the post office keeps what it is handed. eventEmails.db.test.ts holds the same on the real schema.
 */
import type { Pool } from "mysql2/promise";
import { beforeEach, describe, expect, it, vi } from "vitest";

const office = vi.hoisted(() => ({ posted: [] as string[] }));
const world = vi.hoisted(() => ({ row: null as null | Record<string, unknown> }));
vi.mock("./postOffice", async (original) => ({
  ...(await original<typeof import("./postOffice")>()),
  post: async (_deps: unknown, mail: { to: { email: string }; expiresAt: Date; source?: { templateKey?: string } }) => {
    // A letter about a gathering is good until the gathering starts, so this is the time it names.
    office.posted.push(`${mail.source?.templateKey} ${mail.to.email} ${mail.expiresAt.toISOString()}`);
    return { status: "sent", messageId: "m" };
  },
}));
vi.mock("./render", () => ({
  loadEmailVillage: async () => ({ name: "Test Village" }),
  renderTemplate: async () => ({ subject: "s", html: "h", text: "t", preheader: "p", lang: "en", version: null }),
}));
vi.mock("./gatheringVars", async (original) => ({ ...(await original<typeof import("./gatheringVars")>()), gatheringValues: async () => ({}) }));
vi.mock("../calendar", async (original) => ({ ...(await original<typeof import("../calendar")>()), getCalendarRow: async () => world.row }));
vi.mock("../../repos/commsContacts", async (original) => ({
  ...(await original<typeof import("../../repos/commsContacts")>()),
  contactById: async (_pool: unknown, id: string) => ({ id, email: `${id}@example.test`, name: id, userId: null, timezone: null }),
}));

import { cleanRecurrence } from "../calendar";
import { handleGatheringTrigger, type EventEmailDeps, type Told } from "./eventEmails";

interface Enrolled { id: string; contact_id: string; state: string; stop_reason: string | null; subject_ref: string; facts: { eventId: string; occurrenceKey: string; personKey: string; told: Told | null } }
let people: Enrolled[];
let saves: string[];
let now: Date;
const T = (day: number, hour = 19) => `2027-01-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00.000Z`;
const told = (startsAt: string, endsAt: string | null): Told => ({ title: "Long supper", startsAt, endsAt, where: "The old barn", sequence: 3 });

function enrolled(who: string, state: string, was: Told | null, evening = "", stop_reason: string | null = null, eventId = "ev-1") {
  people.push({ id: `e-${who}`, contact_id: who, state, stop_reason, subject_ref: `event:${eventId}:${evening}`, facts: { eventId, occurrenceKey: evening, personKey: `guest:${who}`, told: was } });
}
/** The gathering as it stands on the calendar. */
function gathering(startsAt: string, endsAt: string | null, over: Record<string, unknown> = {}) {
  world.row = {
    id: "ev-1", title: "Long supper, renamed", description: null, startsAt: new Date(startsAt), endsAt: endsAt ? new Date(endsAt) : null, allDay: false,
    locationText: "The common house", structureKeys: [], attendanceMode: "offline", onlineUrl: null, status: "scheduled", kind: "gathering", layer: "village", recurrence: null, removedAt: null, ...over,
  };
}
const query = async (sql: string, p: unknown[] = []): Promise<unknown> => {
  // Everybody who has not taken the yes back is going.
  if (sql.startsWith("SELECT user_id, occurrence_key FROM event_rsvps")) return [people.filter((e) => e.state !== "stopped").map((e) => ({ user_id: e.facts.personKey, occurrence_key: e.facts.occurrenceKey }))];
  if (sql.startsWith("SELECT id, journey_key")) {
    // One person's journey, whatever its state, or everybody's in the states the statement names.
    const one = sql.includes("contact_id = ?");
    const states = /state IN \(([^)]*)\)/.exec(sql)?.[1] ?? "'active'";
    // The gathering, when the statement names one: everybody's journeys on it, every evening.
    const on = p.find((x) => typeof x === "string" && x.startsWith("event:")) as string | undefined;
    return [people.filter((e) => p.includes("gathering.going") && (!on || e.subject_ref.startsWith(on)) && (one ? p.includes(e.contact_id) : states.includes(`'${e.state}'`))).map((e) => ({ ...e, journey_key: "gathering.going", facts: JSON.stringify(e.facts) }))];
  }
  if (sql.startsWith("SELECT facts FROM comms_enrollments")) return [people.filter((e) => e.id === p[1]).map((e) => ({ facts: JSON.stringify(e.facts) }))];
  if (sql.startsWith("UPDATE comms_enrollments SET facts = ?")) {
    people.find((e) => e.id === p[2])!.facts = JSON.parse(String(p[0]));
    saves.push(String(p[2]));
    return [{ affectedRows: 1 }];
  }
  if (sql.startsWith("UPDATE comms_enrollments SET state = 'stopped'")) {
    const active = people.filter((e) => e.state === "active");
    for (const e of active) Object.assign(e, { state: "stopped", stop_reason: p[0] });
    return [{ affectedRows: active.length }];
  }
  return [sql.startsWith("SELECT") ? [] : { affectedRows: 0 }];
};
const conn = { query, beginTransaction: async () => {}, commit: async () => {}, rollback: async () => {}, release: () => {} };
const deps = {
  getPool: () => ({ query, getConnection: async () => conn }) as unknown as Pool,
  postOffice: { origin: () => "https://village.example.test", sender: () => "Test Village <hello@village.example.test>" },
  timezone: () => "UTC",
  now: () => now,
} as unknown as EventEmailDeps;
const voted = () => handleGatheringTrigger(deps, { type: "gathering_changed", eventId: "ev-1", fields: ["time"], cause: "time_vote" });
const removed = () => { world.row = null; return handleGatheringTrigger(deps, { type: "gathering_cancelled", eventId: "ev-1" }); };
const timeOf = (who: string) => { const t = people.find((e) => e.contact_id === who)?.facts.told; return t && [t.startsAt, t.endsAt]; };

beforeEach(() => {
  office.posted = [];
  people = [];
  saves = [];
  now = new Date(T(5, 12));
});

describe("a time vote moves a gathering", () => {
  it.each([["earlier", 6], ["later", 12]] as const)("%s: active and finished journeys have the new time, and no letter goes out", async (_how, day) => {
    for (const [who, state] of [["una", "active"], ["dee", "finished"], ["cai", "stopped"]]) enrolled(who, state, told(T(8), T(8, 21)), "", state === "stopped" ? "withdrew" : null);
    gathering(T(day), T(day, 22));
    expect(await voted()).toMatchObject({ changed: 0, cancelledEvenings: 0 });
    expect([timeOf("una"), timeOf("dee")]).toEqual([[T(day), T(day, 22)], [T(day), T(day, 22)]]);
    expect(timeOf("cai"), "somebody who took a yes back is left as they are").toEqual([T(8), T(8, 21)]);
    expect(office.posted).toEqual([]);
  });

  it("the time alone is written: the title, the place and the calendar file's number stay as they were told", async () => {
    enrolled("una", "active", told(T(8), null));
    gathering(T(9), T(9, 21));
    await voted();
    expect(people[0].facts).toEqual({ eventId: "ev-1", occurrenceKey: "", personKey: "guest:una", told: { title: "Long supper", startsAt: T(9), endsAt: T(9, 21), where: "The old barn", sequence: 3 } });
  });

  it("the journeys of another gathering stay as they are", async () => {
    enrolled("una", "active", told(T(8), T(8, 21)));
    enrolled("ola", "active", told(T(15), T(15, 21)), "", null, "ev-2");
    gathering(T(9), T(9, 21));
    await voted();
    expect([timeOf("una"), timeOf("ola")]).toEqual([[T(9), T(9, 21)], [T(15), T(15, 21)]]);
    expect(saves).toEqual(["e-una"]);
  });

  it("once the vote is removed, a host's own change is told from the time the vote set, also back to the one before it", async () => {
    enrolled("una", "active", told(T(8), T(8, 21)));
    gathering(T(9), T(9, 21));
    await voted();
    // The place as she was told it, so that the time alone has changed.
    gathering(T(8), T(8, 21), { locationText: "The old barn" });
    expect(await handleGatheringTrigger(deps, { type: "gathering_changed", eventId: "ev-1", fields: ["time"] })).toMatchObject({ changed: 1 });
    expect(office.posted).toEqual([`gathering.changed una@example.test ${T(8)}`]);
  });

  it("a journey that has the time already is not written again, and one that was told nothing stays so", async () => {
    enrolled("una", "active", told(T(8), T(8, 21)));
    enrolled("ben", "active", null);
    gathering(T(9), T(9, 21));
    await voted();
    await voted();
    expect(saves).toEqual(["e-una"]);
    expect(people[1].facts.told).toBeNull();
  });

  it("each evening of a series has its own time, and one that is called off or gone keeps what was told", async () => {
    const evenings = ["2027-01-08", "2027-01-15", "2027-01-22", "2027-01-29"];
    evenings.forEach((key, i) => enrolled(`p${i}`, i % 2 ? "finished" : "active", told(`${key}T19:00:00.000Z`, `${key}T21:00:00.000Z`), key));
    const recurrence = cleanRecurrence({
      freq: "weekly", byWeekday: [5], exceptions: ["2027-01-29"],
      overrides: { "2027-01-15": { startsAt: T(14, 18), endsAt: T(14, 20) }, "2027-01-22": { startsAt: T(21, 18), endsAt: T(21, 20), cancelled: true } },
    });
    gathering(T(8), T(8, 21), { recurrence });
    await voted();
    expect(evenings.map((_key, i) => timeOf(`p${i}`))).toEqual([[T(8), T(8, 21)], [T(14, 18), T(14, 20)], [T(22), T(22, 21)], [T(29), T(29, 21)]]);
    expect(saves).toEqual(["e-p1"]);
  });
});

describe("a gathering a vote moved is removed", () => {
  const move = async (day: number) => {
    enrolled("una", "active", told(T(8), T(8, 21)));
    enrolled("dee", "finished", told(T(8), T(8, 21)));
    gathering(T(day), T(day, 21));
    await voted();
  };

  it("moved earlier, once its evening is over: no letter", async () => {
    await move(6);
    now = new Date(T(7, 12));
    expect(await removed()).toMatchObject({ notices: 0 });
    expect(office.posted).toEqual([]);
  });

  it("moved later, while its evening is ahead: a letter to each, and it names that evening", async () => {
    await move(12);
    now = new Date(T(9, 12));
    expect(await removed()).toMatchObject({ notices: 2 });
    expect(office.posted).toEqual([`gathering.cancelled una@example.test ${T(12)}`, `gathering.cancelled dee@example.test ${T(12)}`]);
  });

  it("moved earlier and removed before it: the letter names the time as it is", async () => {
    await move(6);
    expect(await removed()).toMatchObject({ notices: 2 });
    expect(office.posted.map((line) => line.split(" ")[2])).toEqual([T(6), T(6)]);
  });
});
