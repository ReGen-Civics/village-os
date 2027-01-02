/**
 * THE JOURNEYS OF A GATHERING THAT IS A DRAFT (`waitsForDraft`, server/lib/comms/journeys.ts), without a database: the real run and the
 * real planner over one person on one gathering, with the post office keeping what it is handed. journeys.db.test.ts and
 * eventEmails.db.test.ts hold the same on the real schema.
 */
import type { Pool } from "mysql2/promise";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { defaultJourney } from "../../../shared/comms/defaults/journeys";

const world = vi.hoisted(() => ({
  journey: "gathering.going",
  status: "scheduled",
  answer: "going" as string | null,
  posted: [] as string[],
  state: "active",
  next: null as number | null,
  suppressed: false,
}));
const STARTS = new Date("2027-01-08T19:00:00Z");
const ENDS = new Date("2027-01-08T21:00:00Z");
const before = (minutes: number) => new Date(STARTS.getTime() - minutes * 60_000);
const after = (minutes: number) => new Date(ENDS.getTime() + minutes * 60_000);

vi.mock("./postOffice", async (original) => ({
  ...(await original<typeof import("./postOffice")>()),
  ledgerKey: (key: string) => key,
  post: async (_deps: unknown, mail: { idempotencyKey: string }) => { world.posted.push(mail.idempotencyKey); return { status: "sent", messageId: "m" }; },
}));
vi.mock("./render", () => ({
  loadEmailVillage: async () => ({ name: "Test Village" }),
  renderTemplate: async () => ({ subject: "s", html: "h", text: "t", preheader: "p", lang: "en", version: null }),
}));
vi.mock("./journeyDefinitions", async (original) => ({
  ...(await original<typeof import("./journeyDefinitions")>()),
  journeyStatus: async (_deps: unknown, key: string) => ({ key, state: "on", version: 1, definition: defaultJourney(key), own: false, platform: null, row: null }),
}));
vi.mock("../../repos/commsContacts", async (original) => ({
  ...(await original<typeof import("../../repos/commsContacts")>()),
  contactById: async (_pool: unknown, id: string) => ({ id, email: `${id}@example.test`, name: id, userId: null, timezone: null }),
}));
vi.mock("../../repos/commsJourneys", async (original) => ({
  ...(await original<typeof import("../../repos/commsJourneys")>()),
  dueEnrollments: async () =>
    world.state === "active"
      ? [{ id: "e1", journeyKey: world.journey, journeyVersion: 1, contactId: "una", subjectRef: "event:ev-1:", state: "active", stopReason: null, enrolledAt: Date.parse("2027-01-01T12:00:00Z") / 1000, nextCheckAt: 0, facts: {} }]
      : [],
  postedLedgerKeys: async (_pool: unknown, keys: string[]) => new Set(keys.filter((k) => world.posted.includes(k))),
  setNextCheck: async (_pool: unknown, _id: string, at: number | null) => void (world.next = at),
  touchEnrollments: async (_pool: unknown, subject: string) => { if (subject === "event:ev-1") world.next = 0; return 1; },
  finishEnrollment: async () => { world.state = "finished"; return true; },
  stopEnrollmentById: async (_pool: unknown, _id: string, reason: string) => { world.state = reason; return true; },
}));
vi.mock("../calendar", async (original) => ({
  ...(await original<typeof import("../calendar")>()),
  getCalendarRow: async () => ({ id: "ev-1", title: "Long supper", startsAt: STARTS, endsAt: ENDS, recurrence: null, removedAt: null, status: world.status }),
}));
vi.mock("../../repos/commsEventFacts", () => ({
  rsvpStatusOf: async () => world.answer,
  takesAnswers: async () => world.status === "scheduled" || world.status === "postponed",
  goingCountOf: async () => 4,
  recapSentFor: async () => false,
  attendanceOf: async () => null,
}));
vi.mock("./suppressions", () => ({ isSuppressed: async () => world.suppressed }));
vi.mock("./timePollSummary", () => ({ timeStillBeingVoted: async () => false }));

import { handleGatheringTrigger, type EventEmailDeps } from "./eventEmails";
import { tick, type TickDeps } from "./journeys";

const run = (at: Date) =>
  tick({
    getPool: () => ({ query: async () => [[]] }) as unknown as Pool,
    postOffice: { origin: () => "https://village.example.test", sender: () => null } as unknown as TickDeps["postOffice"],
    lifecycle: () => "members",
    villageZone: () => "UTC",
    quietHours: () => ({ start: 8, end: 20 }),
    reminderDials: () => ({ reminderMinutes: null, hostNudgeMinutes: null }),
    now: () => at,
  });
const QUARTER = 15 * 60;
const steps = () => world.posted.map((k) => k.split(":")[2]);

beforeEach(() => {
  Object.assign(world, { journey: "gathering.going", status: "scheduled", answer: "going", posted: ["j:gathering.going:confirm:e1"], state: "active", next: null, suppressed: false });
});

describe("while a gathering is a draft", () => {
  it.each([["the day before", 24 * 60 - 5], ["two hours before", 115], ["when both have passed", 30]])("its journeys send nothing %s, and the person stays on them", async (_when, minutes) => {
    world.status = "draft";
    const at = before(minutes);
    expect(await run(at)).toMatchObject({ checked: 1, posted: 0, stopped: 0, finished: 0, waiting: 1, failed: 0 });
    expect(steps()).toEqual(["confirm"]);
    expect([world.state, world.next]).toEqual(["active", at.getTime() / 1000 + QUARTER]);
  });

  it("so it is when its answers are gone already, as a removal leaves them", async () => {
    Object.assign(world, { status: "draft", answer: null });
    expect(await run(before(115))).toMatchObject({ posted: 0, stopped: 0, waiting: 1 });
    expect(world.state).toBe("active");
  });

  it("the host's question about the evening waits too", async () => {
    Object.assign(world, { journey: "gathering.host", status: "draft", posted: [] });
    expect(await run(after(61))).toMatchObject({ posted: 0, finished: 0, waiting: 1 });
    world.status = "scheduled";
    expect(await run(after(76))).toMatchObject({ posted: 1 });
    expect(steps()).toEqual(["nudge"]);
  });

  it("back on the calendar, the step whose moment it is goes, and one whose moment has passed does not", async () => {
    world.status = "draft";
    await run(before(24 * 60 - 5));
    world.status = "scheduled";
    expect(await run(before(110))).toMatchObject({ posted: 1 });
    expect(steps()).toEqual(["confirm", "soon"]);
  });

  it("put back on the calendar, everybody on its journeys is looked at on the next run", async () => {
    world.status = "draft";
    const publish = () =>
      handleGatheringTrigger({ getPool: () => ({ query: async () => [[]] }) as unknown as Pool, postOffice: { origin: () => "https://village.example.test" }, timezone: () => "UTC", now: () => before(115) } as unknown as EventEmailDeps, { type: "gathering_published", eventId: "ev-1" });
    await run(before(120));
    expect(world.next).toBe(before(105).getTime() / 1000);
    world.status = "scheduled";
    await publish();
    expect(world.next).toBe(0);
    expect(await run(before(115))).toMatchObject({ posted: 1 });
  });

  it("an address that takes no more mail ends the journey at a draft too", async () => {
    Object.assign(world, { status: "draft", suppressed: true });
    expect(await run(before(115))).toMatchObject({ posted: 0, stopped: 1, waiting: 0 });
    expect(world.state).toBe("suppressed");
  });

  it("called off or gone, the journey ends as it does for any gathering", async () => {
    world.status = "cancelled";
    expect(await run(before(115))).toMatchObject({ posted: 0, stopped: 1 });
    expect(world.state).toBe("gathering_cancelled");
  });

  it("and once the evening is over and nothing on the plan is ahead, the journey is over", async () => {
    world.status = "draft";
    expect(await run(after(-5))).toMatchObject({ finished: 0, waiting: 1 });
    expect(await run(after(5))).toMatchObject({ posted: 0, finished: 1, waiting: 0 });
    expect(steps()).toEqual(["confirm"]);
  });

  it("control: at a gathering that is on, the same moments send", async () => {
    for (const minutes of [24 * 60 - 5, 115]) await run(before(minutes));
    expect(steps()).toEqual(["confirm", "day", "soon"]);
    expect(world.state).toBe("finished");
  });
});
