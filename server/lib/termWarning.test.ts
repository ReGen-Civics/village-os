/**
 * THE TERM WARNING ARRIVES ONE CYCLE AHEAD, measured on the village's clock.
 *
 * Rye, 2026-09-14: warn a holder one lunar cycle before their term ends. The
 * job used to warn 14 days out on both planes, a literal nobody could tune and
 * half the time a village needs to run a seat vote.
 *
 * No database: the watch reads holdings through a pool, and a pool that
 * returns rows is all it needs. The rows it returns deliberately include ones
 * the horizon would have excluded, so the assertion is about the due check
 * and not about the query happening to be narrow.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { CALENDAR_CLOCK, LUNAR_CLOCK, type CycleClock } from "../../shared/cycleClock";
import { seatVoteLandsAt } from "./seatTermLanding";
import type { SeatVoteWatch } from "./seatVoteWatch";
import { wireReaders } from "./villageReaders";
import {
  runTermWatch,
  termEndsAtFromCycles,
  termWarningDue,
  termWarningOpensAt,
  termWatchHorizon,
  termWatchLookaheadDays,
} from "./stewardship";

const DAY = 86_400_000;
const at = (iso: string) => new Date(iso);

describe("when the warning opens, on the lunar clock", () => {
  it("opens at the new moon before a term that ends on a new moon", () => {
    const ends = termEndsAtFromCycles(3, at("2026-09-14T12:00:00Z"));
    const opens = termWarningOpensAt(ends, LUNAR_CLOCK);
    const previous = LUNAR_CLOCK.startOf(LUNAR_CLOCK.cycleNumberAt(ends) - 1);
    expect(Math.abs(opens.getTime() - previous.getTime())).toBeLessThanOrEqual(1);
    // One lunation, whatever its length that month. Never a flat 14 or 30.
    const lead = (ends.getTime() - opens.getTime()) / DAY;
    expect(lead).toBeGreaterThan(29.2);
    expect(lead).toBeLessThan(29.9);
  });

  it("is due from that instant and not a minute before", () => {
    const ends = termEndsAtFromCycles(2, at("2026-10-02T00:00:00Z"));
    const opens = termWarningOpensAt(ends, LUNAR_CLOCK);
    expect(termWarningDue(ends, new Date(opens.getTime() - 60_000), LUNAR_CLOCK)).toBe(false);
    expect(termWarningDue(ends, new Date(opens.getTime() + 60_000), LUNAR_CLOCK)).toBe(true);
  });

  it("warns a term 20 days out, which the old 14-day window stayed silent on", () => {
    const ends = termEndsAtFromCycles(3, at("2026-09-14T12:00:00Z"));
    expect(termWarningDue(ends, new Date(ends.getTime() - 20 * DAY), LUNAR_CLOCK)).toBe(true);
    expect(termWarningDue(ends, new Date(ends.getTime() - 35 * DAY), LUNAR_CLOCK)).toBe(false);
  });
});

describe("when the warning opens, on the calendar clock", () => {
  it("opens on the first of the month before a term that ends on the first", () => {
    expect(termWarningOpensAt(at("2026-03-01T00:00:00Z"), CALENDAR_CLOCK).toISOString()).toBe("2026-02-01T00:00:00.000Z");
  });

  it("keeps a typed date's place in its month", () => {
    expect(termWarningOpensAt(at("2026-03-15T12:00:00Z"), CALENDAR_CLOCK).toISOString()).toBe("2026-02-15T12:00:00.000Z");
  });

  it("opens at the start of the term's own month when the month before is too short", () => {
    // There is no 31st of February. The start of March is still more than a
    // whole February before the 31st of March.
    expect(termWarningOpensAt(at("2026-03-31T00:00:00Z"), CALENDAR_CLOCK).toISOString()).toBe("2026-03-01T00:00:00.000Z");
  });
});

describe("the horizon the watch queries", () => {
  it("never leaves out a term whose warning is due, on either clock", () => {
    const clocks: CycleClock[] = [LUNAR_CLOCK, CALENDAR_CLOCK];
    let dueSeen = 0;
    for (const clock of clocks) {
      for (let d = 0; d < 400; d += 1) {
        const now = new Date(Date.UTC(2026, 0, 1) + d * DAY + 7 * 3_600_000);
        const horizon = termWatchHorizon(now, clock);
        const c = clock.cycleNumberAt(now);
        // Terms on the next four boundaries, and a typed date inside each.
        for (let k = 1; k <= 4; k += 1) {
          const boundary = clock.startOf(c + k);
          for (const ends of [new Date(Math.ceil(boundary.getTime())), new Date(boundary.getTime() + 10 * DAY)]) {
            if (!termWarningDue(ends, now, clock)) continue;
            dueSeen += 1;
            expect(ends.getTime(), `${clock.mode} ${now.toISOString()} ${ends.toISOString()}`).toBeLessThanOrEqual(horizon.getTime());
          }
        }
      }
    }
    // A control: a property that held over zero cases would prove nothing.
    expect(dueSeen).toBeGreaterThan(300);
  });

  it("gives the seatings query a day count at least as long as the horizon", () => {
    const now = at("2026-09-14T12:00:00Z");
    const days = termWatchLookaheadDays(now, LUNAR_CLOCK);
    expect(now.getTime() + days * DAY).toBeGreaterThanOrEqual(termWatchHorizon(now, LUNAR_CLOCK).getTime());
    expect(days).toBeGreaterThan(14);
  });
});

describe("the watch itself, both planes", () => {
  const now = at("2026-09-14T00:00:00Z");
  const holdingRow = (id: string, ends: string) => ({
    id,
    role_id: "steward",
    user_id: `u-${id}`,
    term_ends_at: at(ends),
    role_name: "Steward",
  });

  it("tells a holder one cycle ahead, once per holding, and names the renewal", async () => {
    const cutoffs: unknown[] = [];
    const pool = {
      query: async (_sql: string, params: unknown[]) => {
        cutoffs.push(params[0]);
        return [[
          holdingRow("soon", "2026-10-01T00:00:00Z"), // 17 days out, warning opened 1 September
          holdingRow("later", "2026-11-01T00:00:00Z"), // warning opens 1 October
          holdingRow("gone", "2026-09-12T00:00:00Z"), // already ended
        ]];
      },
    } as unknown as Pool;
    const told: Array<{ userId: string; key: string; title: string; body: string; link: string }> = [];

    const r = await runTermWatch({
      pool,
      clock: CALENDAR_CLOCK,
      now,
      season: { current: { id: "s-1" } },
      seatings: [
        { id: "as-soon", orgRoleId: "seat-host", holderKind: "member", userId: "m-soon", roleName: "Host", daysLeft: 17, termEndsAt: at("2026-10-01T00:00:00Z") },
        { id: "as-later", holderKind: "member", userId: "m-later", roleName: "Host", daysLeft: 48, termEndsAt: at("2026-11-01T00:00:00Z") },
        { id: "as-lapsed", holderKind: "member", userId: "m-lapsed", roleName: "Host", daysLeft: null, lapsed: true },
        { id: "as-undated", holderKind: "member", userId: "m-undated", roleName: "Host", daysLeft: null },
        { id: "as-agent", holderKind: "agent", userId: null, roleName: "Host", daysLeft: 17, termEndsAt: at("2026-10-01T00:00:00Z") },
      ],
      notify: async (n) => {
        told.push({ userId: n.userId, key: n.dedupeKey, title: n.title, body: String(n.body), link: String(n.link) });
        return { fresh: true };
      },
      notifyAdmins: async () => {
        throw new Error("a running season is not loud");
      },
    });

    expect(cutoffs[0], "the query is bounded by the clock's horizon").toEqual(termWatchHorizon(now, CALENDAR_CLOCK));
    expect(told.map((t) => t.key).sort()).toEqual([
      "perm-term-ended:gone",
      "perm-term-soon:soon",
      "term-ended:as-lapsed",
      "term-soon:as-soon",
    ]);
    expect(r.holdersTold).toBe(4);
    expect(r.lapsed).toBe(1);

    const perm = told.find((t) => t.key === "perm-term-soon:soon")!;
    expect(perm.title).toContain("17 day(s)");
    // Never extended automatically, and no limit on repeat terms: both said.
    expect(perm.body).toContain("Nothing renews on its own");
    expect(perm.body).toContain("no limit on terms");
    expect(told.find((t) => t.key === "term-soon:as-soon")!.body).toContain("no limit on terms");
    // Season plans: a seating opens the member's season page on that seat, a
    // permission holding (no org seat to name) and an undated row open it plain.
    expect(told.find((t) => t.key === "term-soon:as-soon")!.link).toBe("/season-plans/mine?renew=seat-host");
    expect(told.find((t) => t.key === "term-ended:as-lapsed")!.link).toBe("/season-plans/mine");
    expect(told.find((t) => t.key === "perm-term-soon:soon")!.link).toBe("/season-plans/mine");
    // THE STORED ENGLISH, word for word (notices carry `words` beside it; this holds the title and body each branch writes).
    const said = (key: string) => {
      const t = told.find((x) => x.key === key)!;
      return { title: t.title, body: t.body };
    };
    expect(said("term-soon:as-soon")).toEqual({ title: "Your term on Host ends in 17 day(s)", body: "This is the nudge to say whether you want to carry on, while there is a whole cycle left to arrange it. Nothing renews on its own, and there is no limit on terms, so the village can seat you again." });
    expect(said("term-ended:as-lapsed")).toEqual({ title: "Your term on Host has ended", body: "The agreement to keep holding this role unasked has run out. This role carries no permissions of its own, so nothing has been switched off, and it is the moment to say whether you want to carry on." });
    expect(said("perm-term-ended:gone")).toEqual({ title: "Your term as Steward has ended", body: "The role has ended, and the powers that came with it have ended with it. Nothing was taken from you by anybody; the term simply reached its date. The village seats you again if it wants you to carry on." });
    expect(said("perm-term-soon:soon")).toEqual({ title: "Your term as Steward ends in 17 day(s)", body: "When the date arrives the role ends, and the powers that came with it end too. Nothing renews on its own. There is no limit on terms, so the village can vote to seat you again before the date." });
  });

  it("a one-moon term is asked whether to carry on into the next moon, in its own words", async () => {
    const told: Array<{ key: string; title: string; body: string }> = [];
    await runTermWatch({
      pool: { query: async () => [[]] } as unknown as Pool,
      clock: CALENDAR_CLOCK,
      now,
      season: { current: { id: "s-1" } },
      seatings: [{ id: "as-short", orgRoleId: "seat-host", holderKind: "member", userId: "m-short", roleName: "Host", daysLeft: 4, termEndsAt: at("2026-09-18T00:00:00Z"), startedAt: at("2026-09-10T00:00:00Z") }],
      notify: async (n) => {
        told.push({ key: n.dedupeKey, title: n.title, body: String(n.body) });
        return { fresh: true };
      },
      notifyAdmins: async () => {},
    });
    expect(told).toEqual([{ key: "term-soon:as-short:2026-09-18", title: "Carry on into the next moon? Your term on Host ends in 4 day(s)", body: "This is the nudge to say whether you want to carry on, while there is a whole cycle left to arrange it. Nothing renews on its own, and there is no limit on terms, so the village can seat you again." }]);
  });

  it("a short term that ends with its season is not told about the next moon: its holder carries on for the season", async () => {
    const told: Array<{ key: string; title: string; words: unknown }> = [];
    const short = { orgRoleId: "seat-host", holderKind: "member", roleName: "Host", daysLeft: 4, termEndsAt: at("2026-09-18T00:00:00Z"), startedAt: at("2026-09-10T00:00:00Z") };
    await runTermWatch({
      // Only the read of which seatings end with their season answers a row.
      pool: { query: async (sql: string) => [/term_follows_season = 1/.test(sql) ? [{ id: "as-season" }] : []] } as unknown as Pool,
      clock: CALENDAR_CLOCK,
      now,
      season: { current: { id: "s-1" } },
      seatings: [
        { ...short, id: "as-season", userId: "m-season" },
        { ...short, id: "as-moon", userId: "m-moon" },
      ],
      notify: async (n) => {
        told.push({ key: n.dedupeKey, title: n.title, words: n.words });
        return { fresh: true };
      },
      notifyAdmins: async () => {},
    });
    expect(told).toEqual([
      { key: "term-soon:as-season:2026-09-18", title: "Your term on Host ends in 4 day(s)", words: { key: "term.endsSoon", params: { roleName: "Host", daysLeft: 4 } } },
      { key: "term-soon:as-moon:2026-09-18", title: "Carry on into the next moon? Your term on Host ends in 4 day(s)", words: { key: "term.endsSoonCarryOn", params: { roleName: "Host", daysLeft: 4 } } },
    ]);
  });

  it("a season that turned while the term runs on is no end: the holder is asked, and nobody is asked to take access back", async () => {
    const told: Array<{ key: string; title: string; body: string; link: string }> = [];
    const asked: string[] = [];
    const watch = (when: string) =>
      runTermWatch({
        pool: { query: async (sql: string) => (/FROM org_role_assignments a LEFT JOIN/.test(sql) && asked.push(sql), [[]]) } as unknown as Pool,
        clock: CALENDAR_CLOCK,
        now: at(when),
        season: { current: { id: "s-2" }, timezone: "UTC" },
        // The season it was given in had its end moved past the turn, and the role moved with it.
        seatings: [
          { id: "as-runs", orgRoleId: "seat-host", holderKind: "member", userId: "m-runs", roleName: "Host", daysLeft: 78, lapsed: true, termEndsAt: at("2026-12-01T00:00:00Z"), startedAt: at("2026-03-01T00:00:00Z") },
        ],
        notify: async (n) => {
          told.push({ key: n.dedupeKey, title: n.title, body: String(n.body), link: String(n.link) });
          return { fresh: true };
        },
        notifyAdmins: async () => {},
      });
    await watch("2026-09-14T00:00:00Z");
    expect(told).toEqual([
      {
        key: "term-season:as-runs:s-2",
        title: "A new season has begun. Say whether you carry on as Host",
        body: "Your term runs until 2026-12-01, and this role is ready to be re-chosen for the new season. Nothing renews on its own. Open your season page to carry on, or to hand the role back.",
        link: "/season-plans/mine?renew=seat-host",
      },
    ]);
    expect(asked, "a reminder to take access back reads the seating first").toEqual([]);
    // One cycle before its own date it is told that date, as any term is, and on the date that it ended: then the access is asked for.
    told.length = 0;
    await watch("2026-11-05T00:00:00Z");
    await watch("2026-12-02T00:00:00Z");
    expect(told.map((t) => t.key)).toEqual(["term-soon:as-runs", "term-ended:as-runs"]);
    expect(asked).toHaveLength(1);
  });

  it("points the stopped-calendar notice at an admin tab that exists", async () => {
    const links: string[] = [];
    await runTermWatch({
      pool: { query: async () => [[]] } as unknown as Pool,
      clock: LUNAR_CLOCK,
      now,
      season: { current: null },
      seatings: [],
      notify: async () => ({ fresh: true }),
      notifyAdmins: async (_type, _title, _key, link) => {
        links.push(String(link));
      },
    });
    expect(links).toEqual(["/admin?tab=season"]);
  });
});

/*
 * A PLACE ONLY A VOTE OF THE VILLAGE CAN CARRY ON (the lead, 24 Dec 2026). The watch runs once a day over a whole season's
 * end, with a table of what was sent, the way the bell keeps one. The village lives in Costa Rica, keeps the moon, and
 * the place ends on 21 March 2027, so the last good day is 28 February (server/lib/seatVoteWarning.test.ts works it out).
 */
describe("a place only a vote of the village can carry on", () => {
  const ZONE = "America/Costa_Rica";
  beforeAll(() => wireReaders({ moduleIsOn: () => false, boolVar: () => false, timezone: () => ZONE }));
  afterAll(() => wireReaders({ moduleIsOn: () => false, boolVar: () => false }));

  const ENDS = "2027-03-21T06:00:00.000Z";
  const place = { id: "rh-ana", role_id: "game-steward", user_id: "u-ana", term_ends_at: at(ENDS), role_name: "Game Steward" };
  const votes = (days = 7, onlyByVote: SeatVoteWatch["onlyByVote"] = () => true): SeatVoteWatch => ({
    timezone: ZONE, mayOpen: () => true, onlyByVote,
    landsAt: (openedAt) => seatVoteLandsAt({ vetoHours: () => 72, nextBoundaryAfter: (after) => LUNAR_CLOCK.nextBoundaryAfter(after) }, days, openedAt),
  });

  type Told = { on: string; key: string; title: string; body: string; link: string; words: unknown };
  /** One sweep a day at noon UTC. `day` says what the village is like on that day. */
  async function sweep(from: string, to: string, day: (iso: string) => { votes?: SeatVoteWatch | null; asked?: boolean; ends?: string }): Promise<Told[]> {
    const told: Told[] = [];
    for (let now = at(`${from}T12:00:00Z`); now <= at(`${to}T12:00:00Z`); now = new Date(now.getTime() + DAY)) {
      const on = now.toISOString().slice(0, 10);
      const { votes: seatVotes = null, asked = false, ends = ENDS } = day(on);
      const pool = {
        query: async (sql: string, params: any[] = []) => {
          if (/FROM ballots/.test(sql)) return [asked ? [{ id: "bal-1", subject_ref: "u-ana@game-steward" }] : []];
          if (/FROM notifications/.test(sql)) return [told.filter((n) => params[0].includes(n.key)).map((n) => ({ dedupe_key: n.key }))];
          return [/FROM role_holders|role_holders/.test(sql) && at(ends) <= params[0] ? [{ ...place, term_ends_at: at(ends) }] : []];
        },
      } as unknown as Pool;
      await runTermWatch({
        pool, clock: LUNAR_CLOCK, now, season: { current: { id: "s-1" } }, seatings: [], seatVotes,
        notify: async (n) => {
          const fresh = !told.some((x) => x.key === n.dedupeKey);
          if (fresh) told.push({ on, key: n.dedupeKey, title: n.title, body: String(n.body), link: String(n.link), words: n.words });
          return { fresh };
        },
        notifyAdmins: async () => {},
      });
    }
    return told;
  }
  const keys = (told: Told[]) => told.map((n) => `${n.on} ${n.key}`);

  it("is told the last good day, then when a vote opened now would take effect, then that it has ended, each once", async () => {
    const told = await sweep("2026-12-22", "2027-03-25", () => ({ votes: votes() }));
    expect(keys(told)).toEqual([
      "2027-02-20 perm-term-open-by:rh-ana:2027-03-21", // one moon ahead, the usual time
      "2027-03-01 perm-term-gap:rh-ana:2027-03-21", // the day after the last good one
      "2027-03-21 perm-term-ended:rh-ana",
    ]);
    expect(told[0]).toMatchObject({
      title: "Your term as Game Steward ends on 21 March 2027. Open a vote by 28 February 2027",
      body: "Only a vote of the village can carry this on, and a vote needs time to take effect. Open it by 28 February 2027 and there is no gap.",
      link: "/propose?type=role_seat&role=game-steward&member=me",
      words: { key: "term.voteBy", params: { roleName: "Game Steward", endsOn: ENDS, openBy: at("2027-03-01T05:59:59Z") } },
    });
    expect(told[1]).toMatchObject({
      title: "Your term as Game Steward ends on 21 March 2027. A vote opened now takes effect on 6 April 2027",
      body: "Only a vote of the village can carry this on. A vote opened now takes effect on 6 April 2027. From 21 March 2027 until then nobody holds this place.",
      link: "/propose?type=role_seat&role=game-steward&member=me",
      words: { key: "term.voteTooLate", params: { roleName: "Game Steward", endsOn: ENDS, landsOn: at("2027-04-06T23:52:00Z") } },
    });
  });

  it("is told a week before the last good day when that is sooner than the usual time", async () => {
    // A vote of fourteen days has to be open by 21 February.
    expect(keys(await sweep("2026-12-22", "2027-02-25", () => ({ votes: votes(14) })))).toEqual(["2027-02-15 perm-term-open-by:rh-ana:2027-03-21", "2027-02-22 perm-term-gap:rh-ana:2027-03-21"]);
    // One of a single day by 6 March: the usual time comes first.
    expect(keys(await sweep("2026-12-22", "2027-03-10", () => ({ votes: votes(1) })))).toEqual(["2027-02-20 perm-term-open-by:rh-ana:2027-03-21", "2027-03-07 perm-term-gap:rh-ana:2027-03-21"]);
  });

  it("hears nothing about a place the village has been asked to give them again, and only of its end", async () => {
    expect(keys(await sweep("2026-12-22", "2027-03-25", () => ({ votes: votes(), asked: true })))).toEqual(["2027-03-21 perm-term-ended:rh-ana"]);
    // Asked for in time, and the vote did not carry on 10 March: what is true from then on is said once.
    const told = await sweep("2026-12-22", "2027-03-15", (on) => ({ votes: votes(), asked: on >= "2027-02-25" && on < "2027-03-10" }));
    expect(keys(told)).toEqual(["2027-02-20 perm-term-open-by:rh-ana:2027-03-21", "2027-03-10 perm-term-gap:rh-ana:2027-03-21"]);
  });

  it("nor does somebody with the usual words, once they have been asked for again", async () => {
    expect(await sweep("2027-02-01", "2027-03-15", () => ({ asked: true }))).toEqual([]);
    expect(keys(await sweep("2027-02-01", "2027-03-15", () => ({}))), "control").toEqual(["2027-02-20 perm-term-soon:rh-ana"]);
  });

  it("never reads two warnings that say the same: the usual words stay away once a day was named", async () => {
    // Somebody else may seat people from 25 February on, so a vote is no longer the only way.
    const told = await sweep("2026-12-22", "2027-03-15", (on) => ({ votes: votes(7, () => on < "2027-02-25") }));
    expect(keys(told)).toEqual(["2027-02-20 perm-term-open-by:rh-ana:2027-03-21"]);
  });

  it("is told the day when a vote becomes the only way after the usual words went out", async () => {
    const told = await sweep("2026-12-22", "2027-02-28", (on) => ({ votes: votes(7, () => on >= "2027-02-24") }));
    expect(keys(told)).toEqual(["2027-02-20 perm-term-soon:rh-ana", "2027-02-24 perm-term-open-by:rh-ana:2027-03-21"]);
  });

  it("is told what is true for the new end when the season's end moves", async () => {
    // From 21 to 5 March, on 21 February: the last good day is no longer 28 February, it has passed.
    const told = await sweep("2026-12-22", "2027-02-25", (on) => ({ votes: votes(), ends: on < "2027-02-21" ? ENDS : "2027-03-05T06:00:00.000Z" }));
    expect(keys(told)).toEqual(["2027-02-20 perm-term-open-by:rh-ana:2027-03-21", "2027-02-21 perm-term-gap:rh-ana:2027-03-05"]);
    expect(told[1].body).toBe("Only a vote of the village can carry this on. A vote opened now takes effect on 8 March 2027. From 5 March 2027 until then nobody holds this place.");
  });

  it("keeps the words everybody has always read when the village holds no votes", async () => {
    const told = await sweep("2027-02-01", "2027-03-15", () => ({ votes: null }));
    expect(keys(told)).toEqual(["2027-02-20 perm-term-soon:rh-ana"]);
    expect(told[0].link).toBe("/season-plans/mine");
  });
});
