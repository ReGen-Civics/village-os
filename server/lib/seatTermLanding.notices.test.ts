import type { Pool } from "mysql2/promise";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GAME_CONFIG } from "../../shared/gameConfig";
import { civilDateInstant } from "../../shared/seatTerms";
import { civilDateKey } from "../../shared/lunar";
import { normalizeSeasonConfig } from "./seasonCalendar";

/**
 * THE STORED ENGLISH OF THE TWO TERM-MOVED NOTICES, word for word (type, title, body, link, dedupe key). Notices carry `words` beside
 * this English; this test holds the English itself, so a change to a title, a body or a key shows here, not only in a read of the diff.
 */
const org = vi.hoisted(() => ({ seatings: [] as any[] }));
vi.mock("../repos/orgSeatTerms", () => ({ followingOrgSeatings: async () => org.seatings, restampOrgSeating: async () => {} }));
vi.mock("../repos/roleHolderTerms", () => ({ restampOpenTerm: async () => {} }));
import { restampSeatsToCalendar } from "./seatTermLanding";

const cfg = normalizeSeasonConfig(GAME_CONFIG.season as any);
const seasons = cfg.seasons.filter((s) => s.startsOn).sort((a, b) => a.startsOn.localeCompare(b.startsOn));
const season = seasons[1];
const seasonEnd = civilDateInstant(season.endsOn, cfg.timezone)!;
const was = new Date(seasonEnd.getTime() + 86_400_000);
const TZ = cfg.timezone || "UTC";
const day = (d: Date) => civilDateKey(d, TZ);
const body = (from: Date) => `This role ends with the season, and the season's end date moved, so the role moved with it. It used to end on ${day(from)}.`;

describe("a seat moved with its season's end tells its holder, in these words", () => {
  const told: any[] = [];
  beforeEach(() => {
    told.length = 0;
    org.seatings = [];
  });
  const run = (holdings: any[]) =>
    restampSeatsToCalendar({
      pool: {} as unknown as Pool,
      calendar: { seasons: seasons as any[], currentSeasonId: season.id, timezone: cfg.timezone },
      permissionHoldings: () => holdings,
      writePermissionTerms: async () => {},
      roleName: (id: string) => (id === "role-steward" ? "Steward" : id),
      notify: async (n: any) => {
        const { words: _words, ...english } = n; // `words` is held by the gate; this holds the English
        told.push(english);
        return { fresh: true };
      },
    } as any);

  it("a permission holding", async () => {
    await run([{ id: "hold-1", roleId: "role-steward", userId: "member-1", seasonId: season.id, termEndsAt: was, termFollowsSeason: true }]);
    expect(told).toEqual([
      {
        userId: "member-1",
        type: "term_expiring",
        title: `Your term as Steward now ends on ${day(seasonEnd)}`,
        body: body(was),
        link: "/roles",
        dedupeKey: `seat-restamp:hold-1:${seasonEnd.toISOString().slice(0, 10)}`,
      },
    ]);
  });

  it("an org-chart seating", async () => {
    org.seatings = [{ id: "as-1", userId: "member-2", holderKind: "member", roleName: "Host", seasonId: season.id, termEndsAt: was }];
    await run([]);
    expect(told).toEqual([
      {
        userId: "member-2",
        type: "term_expiring",
        title: `Your term on Host now ends on ${day(seasonEnd)}`,
        body: body(was),
        link: "/roles",
        dedupeKey: `org-seat-restamp:as-1:${seasonEnd.toISOString().slice(0, 10)}`,
      },
    ]);
  });
});
