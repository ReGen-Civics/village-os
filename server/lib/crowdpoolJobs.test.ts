/**
 * The crowdpool's four jobs (tasks.md ENGINE-8). The store is an in-memory stand-in for ENGINE's repos that counts
 * every write; the post office and the notification spine are fakes keeping their one load-bearing property, a
 * second message under a key they hold is a duplicate and goes nowhere.
 */
import { describe, expect, it, vi } from "vitest";
import type { OutgoingEmail, PostResult } from "../../shared/comms/contracts";
import {
  CROWDPOOL_JOBS,
  ISSUED_HEAL_TRIES,
  chaseCounts,
  dueReminder,
  isoWeekKey,
  lastMorning,
  registerCrowdpoolJobs,
  reminderMoments,
  runBehind,
  runDaily,
  runDigest,
  runLapse,
  runLeaseSweep,
  runIssuedSweep,
  runRecordSweep,
  runReminders,
  runScheduleSweep,
  type AcceptedOffer,
  type CrowdpoolJobDeps,
  type JobCampaign,
  type LapsedOffer,
  type OpenDelivery,
  type StewardNotice,
} from "./crowdpoolJobs";
import { TEST_LINE } from "./crowdpoolTestMark";
import { CampaignBusyError } from "../repos/crowdpool";

const TZ = "America/Costa_Rica"; // UTC-6 all year
const ACCEPTED = new Date("2027-03-01T20:00:00Z"); // 14:00 in the village

describe("when the reminders fall", () => {
  it("day 7, day 12 and the last morning of a 14-day window, in order, each inside the window", () => {
    expect(reminderMoments(ACCEPTED, 14, TZ)).toEqual([
      { mark: "7", at: new Date("2027-03-08T20:00:00Z") },
      { mark: "12", at: new Date("2027-03-13T20:00:00Z") },
      // The window closes 15 March at 14:00 in the village; its last morning is 08:00 that day, 14:00 UTC.
      { mark: "last", at: new Date("2027-03-15T14:00:00Z") },
    ]);
  });

  it("the latest one due, once the moment comes, and nothing after the window closes", () => {
    const at = (iso: string) => dueReminder(ACCEPTED, 14, new Date(iso), TZ);
    expect(at("2027-03-08T19:59:00Z")).toBeNull();
    expect(at("2027-03-08T20:00:00Z")).toBe("7");
    expect(at("2027-03-13T21:00:00Z")).toBe("12");
    expect(at("2027-03-15T14:30:00Z")).toBe("last");
    expect(at("2027-03-15T20:00:00Z")).toBeNull();
  });

  it("a short window keeps only the reminders that fit; no window has none", () => {
    expect(reminderMoments(ACCEPTED, 5, TZ).map((m) => m.mark)).toEqual(["last"]);
    expect(reminderMoments(ACCEPTED, null, TZ)).toEqual([]);
    expect(dueReminder(ACCEPTED, null, new Date("2027-03-10T00:00:00Z"), TZ)).toBeNull();
  });

  it("the last morning is the day before when the window closes before eight", () => {
    // 05:00 in the village on 15 March is 11:00 UTC: the last morning is 14 March at 08:00 (14:00 UTC).
    expect(lastMorning(new Date("2027-03-15T11:00:00Z"), TZ)).toEqual(new Date("2027-03-14T14:00:00Z"));
  });

  it("names the ISO week in the village's zone", () => {
    expect(isoWeekKey(new Date("2027-01-01T12:00:00Z"), TZ)).toBe("2026-W53");
    expect(isoWeekKey(new Date("2027-03-01T12:00:00Z"), TZ)).toBe("2027-W09");
    // Monday 1 March at 03:00 UTC is still Sunday 28 February in the village.
    expect(isoWeekKey(new Date("2027-03-01T03:00:00Z"), TZ)).toBe("2027-W08");
  });
});

// ── A stand-in for ENGINE's repos, counting every write ─────────────────────

const CAMPAIGN: JobCampaign = { id: "camp-1", slug: "founding", title: "Founding", confirmWindowDays: 14, behindAfterDays: 30, disclaimer: "Co-founders only. Investors use the investor route.", investorUrl: null, test: false };
const PERSON = { email: "p@examples.invalid", name: "Pat Person", userId: null };

function world(over: { campaigns?: JobCampaign[]; accepted?: AcceptedOffer[]; deliveries?: OpenDelivery[]; refuseLapse?: string[]; lapsedEarlier?: LapsedOffer[]; awaitingLease?: string[]; awaitingSchedule?: string[]; awaitingStamp?: string[]; stampPage?: number; issuedCounted?: string[] } = {}) {
  const accepted = new Map((over.accepted ?? []).map((o) => [o.id, o]));
  const lapsed: LapsedOffer[] = [...(over.lapsedEarlier ?? [])];
  const writes: string[] = [];
  const letters: OutgoingEmail[] = [];
  const letterKeys = new Set<string>();
  const notices: StewardNotice[] = [];
  const noticeKeys = new Set<string>();
  let on = true;
  let now = new Date("2027-03-20T12:00:00Z");
  const deps: CrowdpoolJobDeps & { submittedCount(id: string): Promise<number> } = {
    store: {
      async campaigns() { return over.campaigns ?? [CAMPAIGN]; },
      async acceptedOffers() { return Array.from(accepted.values()); },
      async lapse(id, at) {
        writes.push(`lapse:${id}`);
        if (over.refuseLapse?.includes(id)) return false;
        const o = accepted.get(id);
        if (!o) return false;
        accepted.delete(id);
        lapsed.push({ id, acceptedAt: o.acceptedAt, lapsedAt: at, to: o.to });
        return true;
      },
      async lapsedSince(_c, since) { return lapsed.filter((l) => l.lapsedAt.getTime() >= since.getTime()); },
      async openDeliveries() { return over.deliveries ?? []; },
      async offersAwaitingLease() { writes.push("read:awaiting-lease"); return over.awaitingLease ?? []; },
      async offersAwaitingSchedule() { writes.push("read:awaiting-schedule"); return over.awaitingSchedule ?? []; },
      // Pages as the real store does: in record-id order, after the last id read, `stampPage` at a time (500 there).
      async moneyInAwaitingIssueStamp(after) {
        writes.push("read:awaiting-stamp");
        const all = [...(over.awaitingStamp ?? [])].sort();
        return all.filter((id) => !after || id > after).slice(0, over.stampPage ?? 500);
      },
      // K38: issued deliveries not set aside, paged the same way.
      async moneyInIssuedStillCounted(after) {
        writes.push("read:issued-counted");
        const all = [...(over.issuedCounted ?? [])].sort();
        return all.filter((id) => !after || id > after).slice(0, over.stampPage ?? 500);
      },
    },
    mail: {
      async postEmail(e): Promise<PostResult> {
        if (letterKeys.has(e.idempotencyKey)) return { status: "duplicate", messageId: null };
        letterKeys.add(e.idempotencyKey);
        letters.push(e);
        return { status: "sent", messageId: `m${letters.length}` };
      },
    },
    async notify(n) {
      if (noticeKeys.has(n.dedupeKey)) return { fresh: false };
      noticeKeys.add(n.dedupeKey);
      notices.push(n);
      return { fresh: true };
    },
    async stewards() { return ["s-1", "s-2"]; },
    moduleOn: () => on,
    villageName: () => "Test Village",
    timeZone: () => TZ,
    origin: () => "https://village.example/",
    now: () => now,
    async submittedCount() { return 2; },
  };
  return {
    deps, writes, letters, notices,
    setNow: (d: Date) => (now = d),
    turnOff: () => (on = false),
    isLapsed: (id: string) => lapsed.some((l) => l.id === id),
  };
}

const offer = (id: string, acceptedAt = ACCEPTED): AcceptedOffer => ({ id, acceptedAt, to: PERSON });

describe("crowdpool-lapse", () => {
  it("lapses only an accepted offer past its window, once, with one letter and one notice per steward", async () => {
    const w = world({ accepted: [offer("of-late"), offer("of-fresh", new Date("2027-03-19T12:00:00Z"))] });
    const ended: string[] = [];
    w.deps.endLeasesOf = async (id) => void ended.push(id);
    expect(await runLapse(w.deps)).toBe("1 offer(s) lapsed, 1 letter(s) posted");
    expect(w.isLapsed("of-late")).toBe(true);
    expect(w.isLapsed("of-fresh")).toBe(false);
    expect(w.letters.map((l) => l.idempotencyKey)).toEqual(["cp:of-late:lapsed"]);
    expect(w.letters[0].text).toContain("15 March 2027");
    expect(w.notices.map((n) => n.dedupeKey)).toEqual(["cp:of-late:lapsed:s-1", "cp:of-late:lapsed:s-2"]);
    // Any lease the lapsed offer held is ended with it, and nothing else's.
    expect(ended).toEqual(["of-late"]);
    // A second hour: nothing more moves, nothing more is sent.
    expect(await runLapse(w.deps)).toBe("0 offer(s) lapsed, 0 letter(s) posted");
    expect(w.letters).toHaveLength(1);
    expect(w.notices).toHaveLength(2);
  });

  it("never lapses at the window's edge minus a minute, and never when the village set no window", async () => {
    const w = world({ accepted: [offer("of-edge")] });
    w.setNow(new Date("2027-03-15T19:59:00Z"));
    await runLapse(w.deps);
    expect(w.writes).toEqual([]);
    const none = world({ campaigns: [{ ...CAMPAIGN, confirmWindowDays: null }], accepted: [offer("of-x", new Date("2026-01-01T00:00:00Z"))] });
    await runLapse(none.deps);
    expect(none.writes).toEqual([]);
  });

  it("tells nobody anything when the store did not move it (the person confirmed a moment before)", async () => {
    const w = world({ accepted: [offer("of-raced")], refuseLapse: ["of-raced"] });
    const ended: string[] = [];
    w.deps.endLeasesOf = async (id) => void ended.push(id);
    await runLapse(w.deps);
    expect(ended).toEqual([]);
    expect(w.writes).toEqual(["lapse:of-raced"]);
    expect(w.letters).toEqual([]);
    expect(w.notices).toEqual([]);
  });

  it("posts the letter a crashed run left unsent, once, and never for an older lapse", async () => {
    const w = world({
      lapsedEarlier: [
        { id: "of-crashed", acceptedAt: ACCEPTED, lapsedAt: new Date("2027-03-19T12:00:00Z"), to: PERSON },
        { id: "of-old", acceptedAt: ACCEPTED, lapsedAt: new Date("2027-03-10T12:00:00Z"), to: PERSON },
      ],
    });
    await runLapse(w.deps);
    await runLapse(w.deps);
    expect(w.letters.map((l) => l.idempotencyKey)).toEqual(["cp:of-crashed:lapsed"]);
  });
});

describe("crowdpool-reminders", () => {
  it("sends each reminder once across hourly runs, and never a missed one late", async () => {
    const w = world({ accepted: [offer("of-r")] });
    const run = async (iso: string) => {
      w.setNow(new Date(iso));
      await runReminders(w.deps);
    };
    // The job was down until day 13: it sends day 12's, never day 7's on top.
    await run("2027-03-13T21:00:00Z");
    await run("2027-03-13T22:00:00Z");
    await run("2027-03-15T14:05:00Z");
    await run("2027-03-15T15:05:00Z");
    await run("2027-03-15T20:00:00Z");
    expect(w.letters.map((l) => l.idempotencyKey)).toEqual(["cp:of-r:reminder:12", "cp:of-r:reminder:last"]);
    expect(w.writes).toEqual([]);
  });
});

const delivery = (over: Partial<OpenDelivery> = {}): OpenDelivery => ({
  id: "dl-1", offerId: "of-1", part: { kind: "equipment", unit: "tractor" }, dueOn: "2027-02-01", saidDelivered: false, confirmed: false, paused: false, to: PERSON, ...over,
});

describe("crowdpool-behind", () => {
  it("makes one steward task and one kind note per delivery past the behind point, and changes nothing", async () => {
    const w = world({ accepted: [offer("of-untouched")], deliveries: [delivery(), delivery({ id: "dl-2", dueOn: "2027-03-01" })] });
    // 20 March: dl-1 is 47 days past due (behind), dl-2 is 19 days past due (due, not behind).
    await runBehind(w.deps);
    await runBehind(w.deps);
    expect(w.letters.map((l) => l.idempotencyKey)).toEqual(["cp:of-1:behind:dl-1"]);
    expect(w.notices.map((n) => n.dedupeKey)).toEqual(["cp:of-1:behind:dl-1:s-1", "cp:of-1:behind:dl-1:s-2"]);
    expect(w.writes).toEqual([]);
    expect(w.isLapsed("of-untouched")).toBe(false);
  });

  it("is never behind when paused, said delivered, confirmed, or when the village set no behind point", async () => {
    const w = world({ deliveries: [delivery({ paused: true }), delivery({ id: "dl-s", saidDelivered: true }), delivery({ id: "dl-c", confirmed: true })] });
    await runBehind(w.deps);
    const none = world({ campaigns: [{ ...CAMPAIGN, behindAfterDays: null }], deliveries: [delivery()] });
    await runBehind(none.deps);
    expect([...w.letters, ...w.notices, ...none.letters, ...none.notices]).toEqual([]);
  });
});

describe("crowdpool-digest", () => {
  it("counts the chase lists", () => {
    const today = "2027-03-20";
    expect(chaseCounts({ submitted: 2, accepted: 1, deliveries: [delivery(), delivery({ id: "soon", dueOn: "2027-04-10" }), delivery({ id: "later", dueOn: "2027-06-01" })] }, today, 30)).toEqual({
      waitingForAnswer: 2, waitingOnPerson: 1, dueSoon: 1, behind: 1,
    });
  });

  it("sends each steward one notice a week, and none for an empty week", async () => {
    const w = world({ accepted: [offer("of-1")] });
    await runDigest(w.deps);
    await runDigest(w.deps);
    expect(w.notices.map((n) => n.dedupeKey)).toEqual(["cp:digest:camp-1:2027-W11:s-1", "cp:digest:camp-1:2027-W11:s-2"]);
    expect(w.notices[0].body).toContain("2 offer(s) waiting for an answer");
    w.setNow(new Date("2027-03-29T12:00:00Z"));
    await runDigest(w.deps);
    expect(w.notices).toHaveLength(4);
    const quiet = world();
    quiet.deps.submittedCount = async () => 0;
    await runDigest(quiet.deps);
    expect(quiet.notices).toEqual([]);
  });
});

describe("with the module off", () => {
  it("no job reads, writes or sends anything", async () => {
    const w = world({ accepted: [offer("of-late")], deliveries: [delivery()] });
    w.turnOff();
    const asked: string[] = [];
    w.deps.leaseDue = async (id) => (asked.push(id), { ok: true });
    w.deps.scheduleDue = async (id) => (asked.push(id), { ok: true, written: 1 });
    w.deps.issuedDue = async (id) => (asked.push(id), { stamped: true });
    for (const run of [runLapse, runReminders, runBehind, runDigest, runLeaseSweep, runScheduleSweep, runIssuedSweep]) expect(await run(w.deps)).toContain("module is off");
    expect(asked).toEqual([]);
    expect([...w.writes, ...w.letters, ...w.notices]).toEqual([]);
  });
});

describe("the daily lease sweep (R19)", () => {
  it("asks once for each offer a lease may be due on, counts what came of it, and one that fails never stops the rest", async () => {
    const w = world({ awaitingLease: ["of-a", "of-b", "of-c", "of-d"] });
    const asked: string[] = [];
    w.deps.leaseDue = async (id) => {
      asked.push(id);
      if (id === "of-c") throw new Error("another press holds the place");
      return id === "of-a" ? { ok: true } : { ok: false, code: "LEASE_UNITS_SHORT" };
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await runLeaseSweep(w.deps)).toBe("1 lease(s) recorded, 2 still waiting, 1 skipped");
    } finally {
      warn.mockRestore();
    }
    expect(asked).toEqual(["of-a", "of-b", "of-c", "of-d"]);
    // It reads, and asks the door; it writes, sends and tells nothing of its own.
    expect(w.writes).toEqual(["read:awaiting-lease"]);
    expect([...w.letters, ...w.notices]).toEqual([]);
  });

  it("K65: first ends each lease that outlived its offer, one that refuses or throws stopping no other, then asks for those due", async () => {
    const w = world({ awaitingLease: ["of-new"] });
    const did: string[] = [];
    w.deps.store.offersOutlivedByLease = async () => ["of-a", "of-b", "of-c", "of-d"];
    w.deps.endLeasesOf = async (id) => {
      did.push(`end:${id}`);
      if (id === "of-b") throw new Error("the ledger is out of reach");
      return id === "of-c" ? [{ ok: true }, { ok: false }] : [{ ok: true }];
    };
    w.deps.leaseDue = async (id) => (did.push(`ask:${id}`), { ok: true });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await runLeaseSweep(w.deps)).toBe("1 lease(s) recorded, 0 still waiting, 0 skipped; 2 ended offer(s) freed of their lease, 2 still holding");
    } finally {
      warn.mockRestore();
    }
    expect(did).toEqual(["end:of-a", "end:of-b", "end:of-c", "end:of-d", "ask:of-new"]);
  });

  it("with no lease door wired, nothing is read or asked", async () => {
    const w = world({ awaitingLease: ["of-a"] });
    expect(await runLeaseSweep(w.deps)).toBe("no lease door is wired, so no lease was asked for");
    expect(w.writes).toEqual([]);
  });

  it("K58 point 1 (D1): the record heal runs before the issued heal, reads every page, asks a lost race again and leaves a busy row for tomorrow", async () => {
    const w = world({ awaitingStamp: ["mi-1"] });
    const said: string[] = [];
    w.deps.store.deliveriesAwaitingRecord = async (after) => (after ? (after === "dv-b" ? ["dv-c", "dv-d"] : []) : ["dv-a", "dv-b"]);
    let lost = false;
    w.deps.recordDue = async (id) => {
      said.push(`record:${id}`);
      if (id === "dv-b" && !lost) {
        lost = true;
        throw Object.assign(new Error("deadlock"), { code: "ER_LOCK_DEADLOCK" });
      }
      if (id === "dv-d") throw new CampaignBusyError();
      return id === "dv-c" ? { recorded: true, setAside: "declined" } : { recorded: true };
    };
    w.deps.issuedDue = async (id) => (said.push(`issued:${id}`), { stamped: false });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await runRecordSweep(w.deps)).toBe("3 delivery(ies) given their money_in record (1 of them set aside, its record ended), 1 skipped");
      said.length = 0;
      lost = false;
      await runDaily(w.deps);
    } finally {
      warn.mockRestore();
    }
    expect(said.filter((x) => x.startsWith("record:"))).toEqual(["record:dv-a", "record:dv-b", "record:dv-b", "record:dv-c", "record:dv-d"]);
    expect(said.indexOf("record:dv-d")).toBeLessThan(said.indexOf("issued:mi-1"));
  });

  it("K60 G2: the record heal's line counts what waits for a steward's press, a real zero said as zero, and says nothing when no count is wired", async () => {
    const w = world({});
    w.deps.store.deliveriesAwaitingRecord = async () => [];
    w.deps.recordDue = async () => ({ recorded: true });
    expect(await runRecordSweep(w.deps)).toBe("0 delivery(ies) given their money_in record, 0 skipped");
    w.deps.pressWaiting = async () => 0;
    expect(await runRecordSweep(w.deps)).toBe("0 delivery(ies) given their money_in record, 0 wait for a steward's press, 0 skipped");
    w.deps.pressWaiting = async () => 2;
    expect(await runRecordSweep(w.deps)).toBe("0 delivery(ies) given their money_in record, 2 wait for a steward's press, 0 skipped");
    // A count that fails leaves the run and its heals standing, and says no number (H5).
    w.deps.pressWaiting = async () => Promise.reject(new Error("no answer"));
    expect(await runRecordSweep(w.deps)).toBe("0 delivery(ies) given their money_in record, 0 skipped");
  });

  it("the daily run is the schedule, the behind chase, then the sweep; a chase that fails never skips the sweep, and still fails the run", async () => {
    const w = world({ deliveries: [delivery()], awaitingLease: ["of-a"], awaitingSchedule: ["of-s"] });
    const asked: string[] = [];
    w.deps.leaseDue = async (id) => (asked.push(id), { ok: true });
    w.deps.scheduleDue = async (id) => (asked.push(`schedule:${id}`), { ok: true, written: 3 });
    expect(await runDaily(w.deps)).toMatch(/^3 delivery row\(s\) scheduled, 0 skipped; \d+ delivery\(ies\) behind; no money_in record heal is wired, so no delivery was given its record; no money_in reader is wired, so nothing issued was checked; 1 lease\(s\) recorded, 0 still waiting, 0 skipped$/);
    expect(asked).toEqual(["schedule:of-s", "of-a"]);
    asked.length = 0;
    w.deps.store.openDeliveries = async () => { throw new Error("the deliveries could not be read"); };
    await expect(runDaily(w.deps)).rejects.toThrow("the deliveries could not be read");
    expect(asked).toEqual(["schedule:of-s", "of-a"]);
  });
});

describe("the schedule's daily backfill (ADV at the integration head, finding 1)", () => {
  it("asks once for each confirmed offer with an unscheduled part, adds up what it wrote, and one that fails never stops the rest", async () => {
    const w = world({ awaitingSchedule: ["of-a", "of-b", "of-c"] });
    const asked: string[] = [];
    w.deps.scheduleDue = async (id) => {
      asked.push(id);
      if (id === "of-b") throw new Error("the offer could not be read");
      return { ok: true, written: id === "of-a" ? 12 : 0 };
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await runScheduleSweep(w.deps)).toBe("12 delivery row(s) scheduled, 1 skipped");
    } finally {
      warn.mockRestore();
    }
    expect(asked).toEqual(["of-a", "of-b", "of-c"]);
    expect([...w.letters, ...w.notices]).toEqual([]);
  });

  it("with no schedule door wired, nothing is read or asked", async () => {
    const w = world({ awaitingSchedule: ["of-a"] });
    expect(await runScheduleSweep(w.deps)).toBe("no schedule door is wired, so no schedule was written");
    expect(w.writes).toEqual([]);
  });
});

describe("the issued heal (ADV round 2, L3)", () => {
  it("asks once for each record a delivery points at that still says not issued, counts what it stamped, and one that fails never stops the rest", async () => {
    const w = world({ awaitingStamp: ["mi-a", "mi-b", "mi-c"] });
    const asked: string[] = [];
    w.deps.issuedDue = async (id) => {
      asked.push(id);
      if (id === "mi-b") throw new Error("money_in could not be read");
      return { stamped: id === "mi-a" };
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await runIssuedSweep(w.deps)).toBe("1 issued delivery(ies) stamped, 1 skipped");
    } finally {
      warn.mockRestore();
    }
    expect(asked).toEqual(["mi-a", "mi-b", "mi-c"]);
    expect([...w.letters, ...w.notices]).toEqual([]);
  });

  it("with no money_in reader wired, nothing is read or asked; the daily run heals before it sweeps the leases", async () => {
    const w = world({ awaitingStamp: ["mi-a"], awaitingLease: ["of-a"] });
    expect(await runIssuedSweep(w.deps)).toBe("no money_in reader is wired, so nothing issued was checked");
    expect(w.writes).toEqual([]);
    const order: string[] = [];
    w.deps.issuedDue = async (id) => (order.push(`heal:${id}`), { stamped: true });
    w.deps.leaseDue = async (id) => (order.push(`lease:${id}`), { ok: true });
    await runDaily(w.deps);
    expect(order).toEqual(["heal:mi-a", "lease:of-a"]);
  });
});

describe("the issued heal never starves (ADV round 3, finding 5)", () => {
  /** 501 records that never issue (declined, or waiting on a yes nobody gives), and the one lost stamp, sorting last. */
  const crowd = Array.from({ length: 501 }, (_, i) => `mi-a${String(i).padStart(4, "0")}`);
  const lost = "mi-z-lost";

  it("reads every page of candidates and keeps only the records money_in says issued: the lost stamp past 501 that never issue heals", async () => {
    const w = world({ awaitingStamp: [...crowd, lost] });
    const asked: string[] = [];
    w.deps.issuedDue = async (id) => (asked.push(id), { stamped: true });
    const pages: number[] = [];
    // money_in's filtered reader: of the ids given, only the one that issued.
    w.deps.issuedAmong = async (ids) => (pages.push(ids.length), ids.filter((id) => id === lost).map((id) => ({ id, issuedAt: "2027-03-19T06:00:00.000Z" })));
    expect(await runIssuedSweep(w.deps)).toBe("1 issued delivery(ies) stamped, 0 skipped");
    expect(asked).toEqual([lost]);
    // Two pages of 500 and the empty one that ends the read; the reader asked once per page.
    expect(w.writes.filter((x) => x === "read:awaiting-stamp")).toHaveLength(3);
    expect(pages).toEqual([500, 2]);
  });

  it("without money_in's reader, every candidate on every page is asked, so nothing starves either way", async () => {
    const w = world({ awaitingStamp: [...crowd, lost] });
    const asked: string[] = [];
    w.deps.issuedDue = async (id) => (asked.push(id), { stamped: id === lost });
    expect(await runIssuedSweep(w.deps)).toBe("1 issued delivery(ies) stamped, 0 skipped");
    expect(asked).toHaveLength(crowd.length + 1);
    expect(asked[asked.length - 1]).toBe(lost);
  });

  it("the oldest issue first; a record money_in does not say issued, or one the heal never offered it, is never asked", async () => {
    const w = world({ awaitingStamp: ["mi-1", "mi-2", "mi-3", "mi-4"] });
    const asked: string[] = [];
    w.deps.issuedDue = async (id) => (asked.push(id), { stamped: true });
    const issued = [{ id: "mi-1", issuedAt: "2027-03-19T06:00:00.000Z" }, { id: "mi-2", issuedAt: "2027-03-01T06:00:00.000Z" }, { id: "mi-4", issuedAt: "2027-03-10T06:00:00.000Z" }, { id: "mi-elsewhere", issuedAt: "2027-01-01T06:00:00.000Z" }];
    w.deps.issuedAmong = async () => issued;
    expect(await runIssuedSweep(w.deps)).toBe("3 issued delivery(ies) stamped, 0 skipped");
    expect(asked).toEqual(["mi-2", "mi-4", "mi-1"]);
  });

  it("a lost race (MariaDB's ER_CHECKREAD under three heals at once) is asked again at once; any other error waits until tomorrow", async () => {
    const w = world({ awaitingStamp: ["mi-race", "mi-broken"] });
    const tries = new Map<string, number>();
    w.deps.issuedDue = async (id) => {
      tries.set(id, (tries.get(id) ?? 0) + 1);
      if (id === "mi-race" && tries.get(id)! < ISSUED_HEAL_TRIES) throw Object.assign(new Error("Record has changed since last read"), { code: "ER_CHECKREAD" });
      if (id === "mi-broken") throw new Error("money_in could not be read");
      return { stamped: true };
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await runIssuedSweep(w.deps)).toBe("1 issued delivery(ies) stamped, 1 skipped");
    } finally {
      warn.mockRestore();
    }
    expect(tries.get("mi-race")).toBe(ISSUED_HEAL_TRIES);
    expect(tries.get("mi-broken")).toBe(1);
  });

  it("K36 c (ADV round 4, H2): a record money_in reversed is handed over once, after the issued ones, and set aside; one that only waits never is", async () => {
    // 501 that wait, the lost stamp, and two reversed before the heal: one on each page.
    const w = world({ awaitingStamp: [...crowd, lost, "mi-a0100-rev", "mi-z-rev"] });
    const asked: string[] = [];
    w.deps.issuedDue = async (id) => (asked.push(id), id === lost ? { stamped: true } : { stamped: false, reversed: true });
    w.deps.issuedAmong = async (ids) => ids.filter((id) => id === lost).map((id) => ({ id, issuedAt: "2027-03-19T06:00:00.000Z" }));
    const reversedPages: string[][] = [];
    w.deps.reversedAmong = async (ids) => (reversedPages.push(ids), ids.filter((id) => id.endsWith("-rev")).map((id) => ({ id })).concat([{ id: "mi-elsewhere-rev" }]));
    expect(await runIssuedSweep(w.deps)).toBe("1 issued delivery(ies) stamped, 0 skipped, 2 reversed set aside");
    expect(asked).toEqual([lost, "mi-a0100-rev", "mi-z-rev"]);
    // Asked once per page, only about the candidates that did not issue.
    expect(reversedPages.map((p) => p.length)).toEqual([500, 3]);
    expect(reversedPages.flat()).not.toContain(lost);
  });

  it("K36 c: without the reversed reader nothing is set aside and the output is as before; without the issued reader, the record's own read sets it aside", async () => {
    const w = world({ awaitingStamp: ["mi-1", "mi-rev"] });
    const asked: string[] = [];
    w.deps.issuedDue = async (id) => (asked.push(id), id === "mi-rev" ? { stamped: false, reversed: true } : { stamped: true });
    w.deps.issuedAmong = async (ids) => ids.filter((id) => id === "mi-1").map((id) => ({ id, issuedAt: "2027-03-19T06:00:00.000Z" }));
    expect(await runIssuedSweep(w.deps)).toBe("1 issued delivery(ies) stamped, 0 skipped");
    expect(asked).toEqual(["mi-1"]);
    asked.length = 0;
    delete w.deps.issuedAmong;
    expect(await runIssuedSweep(w.deps)).toBe("1 issued delivery(ies) stamped, 0 skipped, 1 reversed set aside");
    expect(asked).toEqual(["mi-1", "mi-rev"]);
  });

  it("K38: a record reversed after it issued is found among the issued deliveries, every page, and set aside; one that still counts is never handed over", async () => {
    // 501 issued deliveries that still count, and one reversed past the first page.
    const issuedOk = Array.from({ length: 501 }, (_, i) => `mi-i${String(i).padStart(4, "0")}`);
    const w = world({ awaitingStamp: ["mi-waits"], issuedCounted: [...issuedOk, "mi-z-issued-rev"] });
    const asked: string[] = [];
    w.deps.issuedDue = async (id) => (asked.push(id), { stamped: false, reversed: true });
    w.deps.issuedAmong = async () => [];
    const pages: number[] = [];
    w.deps.reversedAmong = async (ids) => (pages.push(ids.length), ids.filter((id) => id.endsWith("-rev")).map((id) => ({ id })));
    expect(await runIssuedSweep(w.deps)).toBe("0 issued delivery(ies) stamped, 0 skipped, 1 reversed set aside");
    expect(asked).toEqual(["mi-z-issued-rev"]);
    // The waiting one's page, then the issued ones' two pages: one question each.
    expect(pages).toEqual([1, 500, 2]);
    expect(w.writes.filter((x) => x === "read:issued-counted")).toHaveLength(3);
  });

  it("K39 e: a declined record is handed over beside the reversed ones, asked once per page about what did not issue, and counted apart", async () => {
    const w = world({ awaitingStamp: ["mi-a", "mi-dec", "mi-own", "mi-rev", "mi-wait"], issuedCounted: ["mi-i1"] });
    const asked: string[] = [];
    w.deps.issuedDue = async (id) =>
      (asked.push(id), id === "mi-dec" ? { stamped: false, declined: true } : id === "mi-own" ? { stamped: false, disowned: true } : id === "mi-rev" ? { stamped: false, reversed: true } : { stamped: true });
    w.deps.issuedAmong = async (ids) => ids.filter((id) => id === "mi-a").map((id) => ({ id, issuedAt: "2027-03-19T06:00:00.000Z" }));
    w.deps.reversedAmong = async (ids) => ids.filter((id) => id === "mi-rev").map((id) => ({ id }));
    const declinedPages: string[][] = [];
    w.deps.declinedAmong = async (ids) => (declinedPages.push(ids), ids.filter((id) => id === "mi-dec").map((id): { id: string } => ({ id })).concat([{ id: "mi-elsewhere" }]));
    const disownedPages: string[][] = [];
    w.deps.disownedAmong = async (ids) => (disownedPages.push(ids), ids.filter((id) => id === "mi-own").map((id): { id: string } => ({ id })));
    expect(await runIssuedSweep(w.deps)).toBe("1 issued delivery(ies) stamped, 0 skipped, 1 reversed set aside, 1 declined set aside, 1 disowned set aside");
    expect(asked).toEqual(["mi-a", "mi-dec", "mi-own", "mi-rev"]);
    // Once each, about the candidates that did not issue; never the issued pass (neither record ever issued).
    expect(declinedPages).toEqual([["mi-dec", "mi-own", "mi-rev", "mi-wait"]]);
    expect(disownedPages).toEqual([["mi-dec", "mi-own", "mi-rev", "mi-wait"]]);
  });

  it("K38: without the reversed reader the issued deliveries are never read, so no issued record is read one by one", async () => {
    const w = world({ issuedCounted: ["mi-i1", "mi-z-rev"] });
    const asked: string[] = [];
    w.deps.issuedDue = async (id) => (asked.push(id), { stamped: false, reversed: true });
    w.deps.issuedAmong = async () => [];
    expect(await runIssuedSweep(w.deps)).toBe("0 issued delivery(ies) stamped, 0 skipped");
    expect(asked).toEqual([]);
    expect(w.writes).not.toContain("read:issued-counted");
  });

  it("a race lost every time waits until tomorrow after a bounded number of asks", async () => {
    const w = world({ awaitingStamp: ["mi-race"] });
    let tries = 0;
    w.deps.issuedDue = async () => {
      tries += 1;
      throw Object.assign(new Error("Deadlock found"), { code: "ER_LOCK_DEADLOCK" });
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(await runIssuedSweep(w.deps)).toBe("0 issued delivery(ies) stamped, 1 skipped");
    } finally {
      warn.mockRestore();
    }
    expect(tries).toBe(ISSUED_HEAL_TRIES);
  });
});

describe("registration", () => {
  it("registers the four jobs at their cadences, and the daily one sweeps the leases too", async () => {
    const got: Array<[string, number]> = [];
    const runs = new Map<string, () => Promise<string | void>>();
    const w = world({ awaitingLease: ["of-a"] });
    const asked: string[] = [];
    w.deps.leaseDue = async (id) => (asked.push(id), { ok: false, code: "LEASE_UNITS_SHORT" });
    registerCrowdpoolJobs((name, every, run) => { got.push([name, every]); runs.set(name, run); }, w.deps);
    expect(got).toEqual([
      [CROWDPOOL_JOBS.lapse, 3_600_000],
      [CROWDPOOL_JOBS.reminders, 3_600_000],
      [CROWDPOOL_JOBS.behind, 86_400_000],
      [CROWDPOOL_JOBS.digest, 604_800_000],
    ]);
    w.deps.scheduleDue = async (id) => (asked.push(`schedule:${id}`), { ok: true, written: 0 });
    await runs.get(CROWDPOOL_JOBS.behind)!();
    expect(asked).toEqual(["of-a"]);
  });
});

describe("K46 b: the jobs' letters for a TEST campaign say so", () => {
  it("a reminder for a TEST campaign starts TEST: and opens with the test's line; an ordinary campaign's does not", async () => {
    const w = world({ campaigns: [{ ...CAMPAIGN, test: true }], accepted: [offer("of-t")] });
    w.setNow(new Date("2027-03-13T21:00:00Z"));
    await runReminders(w.deps);
    expect(w.letters).toHaveLength(1);
    expect(w.letters[0]!.subject.startsWith("TEST: ")).toBe(true);
    expect(w.letters[0]!.text.split("\n\n")[0]).toBe(TEST_LINE.en);
    const plain = world({ accepted: [offer("of-p")] });
    plain.setNow(new Date("2027-03-13T21:00:00Z"));
    await runReminders(plain.deps);
    expect(plain.letters).toHaveLength(1);
    expect(plain.letters[0]!.subject.startsWith("TEST")).toBe(false);
  });
});

describe("K46: a TEST campaign's steward notices say so first", () => {
  it("the place-free, behind and weekly notices start TEST: and name the TEST keys; an ordinary campaign's do neither", async () => {
    const t = world({ campaigns: [{ ...CAMPAIGN, test: true }], accepted: [offer("of-late")], deliveries: [delivery()] });
    await runLapse(t.deps);
    await runBehind(t.deps);
    await runDigest(t.deps);
    expect(new Set(t.notices.map((n) => n.type))).toEqual(new Set(["crowdpool.place_free", "crowdpool.behind", "crowdpool.digest"]));
    for (const n of t.notices) {
      expect(n.title.startsWith("TEST: "), n.dedupeKey).toBe(true);
      expect(n.words?.key.endsWith("Test"), n.dedupeKey).toBe(true);
      // The same title the key's words say, with the campaign's own: the bell and the stored English agree.
      expect(n.words?.params).toMatchObject({ title: "Founding" });
    }
    const o = world({ accepted: [offer("of-late")], deliveries: [delivery()] });
    await runLapse(o.deps);
    await runBehind(o.deps);
    await runDigest(o.deps);
    expect(o.notices.length).toBe(t.notices.length);
    for (const n of o.notices) {
      expect(n.title.startsWith("TEST"), n.dedupeKey).toBe(false);
      expect(n.words?.key.endsWith("Test"), n.dedupeKey).toBe(false);
    }
  });
});
