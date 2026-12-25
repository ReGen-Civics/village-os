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
import { describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { CALENDAR_CLOCK, LUNAR_CLOCK, type CycleClock } from "../../shared/cycleClock";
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
