/**
 * WHEN A FIX MAKES THINGS WORSE, on a real schema (docs/FIX_DESK_SPEC.md section 7c; the job `fix-desk-watch`).
 *
 * The crashes are written through the crash route's own write (`recordSighting`), and where a page carries an id the
 * crash's page is cleaned by the crash route's own cleaner (`sanitizeCrash`), so the watch is proved against what the
 * table really holds:
 *
 *   - rose: 2 before and 9 after is flagged, with both numbers and the page; 0 and 3 is; 0 and 2 is not; 5 and 9 is not
 *     (not double); 5 and 10 is;
 *   - windows: a crash 49 hours before live_at, one 49 hours after, and one on another page are not counted;
 *   - which page: a report's path is matched exactly as the crash route stores a path (`crashRouteOf`);
 *   - once: a flagged fix is never written again; after "Seen" it is never flagged again, whatever arrives;
 *   - scope: a repeat, a report that is not live, a fix live more than seven days, a report with no page, and the dial
 *     off write nothing;
 *   - nothing else changes: the whole row is the same but watch_note and watch_at, and the status never moves.
 *
 * Every time is relative to the run, on a whole hour, in the past: the job is handed `now`, and live_at sits hours
 * before it. No calendar date is written here (a fixed date against the database's clock failed every branch once).
 *
 * No TEST_DATABASE_URL: skips loudly, never passes hollowly (house rule).
 */
import type mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const dials = new Map<string, string>();
vi.mock("./variables", async (importOriginal) => {
  const real = await importOriginal<typeof import("./variables")>();
  return {
    ...real,
    boolVar: (key: string) => (dials.has(key) ? dials.get(key) === "true" : real.boolVar(key)),
  };
});

import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import { recordSighting } from "../repos/clientCrashes";
import { sanitizeCrash } from "../routes/clientCrash";
import { TRIAGE_DEFAULTS } from "./crashTriage";
import { crashRouteOf, runFixDeskWatch, seeWatch } from "./fixDeskWatch";
import { readWatchNote } from "../../shared/fixDeskWatch";

const configured = testDbConfigured();
if (!configured) console.warn("[fixDeskWatch.db] TEST_DATABASE_URL not set - the watch's cases SKIPPED. A skip is not a pass.");

const HOUR = 3_600_000;
/** The job's "now": the last whole hour before the run, so every time below is in the past. */
const NOW = Math.floor(Date.now() / HOUR) * HOUR - HOUR;

describe.skipIf(!configured)("fix-desk-watch: a fix whose page's errors rose (MySQL)", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  const q = async (sql: string, params: unknown[] = []) => (await pool.query(sql, params))[0] as any[]; // module-review-ok: fixture SQL against the S5 scratch schema this suite provisioned, never a production table
  const row = async (id: string) => (await q("SELECT * FROM `feedback_items` WHERE `id` = ?", [id]))[0];
  const run = (now = NOW) => runFixDeskWatch({ getPool: () => pool, now: () => new Date(now) });
  let n = 0;

  /** A report that went live `liveAgoH` hours before NOW, from `path` (null: no page at all). */
  async function fix(id: string, liveAgoH: number, path: string | null, o: { status?: string; workState?: string | null; duplicateOf?: string | null; pageUrlOnly?: boolean } = {}): Promise<number> {
    const liveAt = NOW - liveAgoH * HOUR;
    const context = path && !o.pageUrlOnly ? JSON.stringify({ v: 1, path, viewport: { w: 390, h: 844, dpr: 3 }, touch: true, theme: "dark", locale: "en", browser: "Safari 17 iOS", bundle: "", scrollY: 0, errors: [], failed: [], trail: [], capturedAt: new Date(liveAt - 72 * HOUR).toISOString() }) : null;
    await q(
      "INSERT INTO `feedback_items` (`id`, `kind`, `title`, `detail`, `fingerprint`, `status`, `work_state`, `live_at`, `page_url`, `context_json`, `duplicate_of`, `accepted_how`, `judge_lane`) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [id, "bug", `The page ${path ?? "none"} is broken`, "It breaks when I press it.", `fp-${id}`, o.status ?? "done", o.workState === undefined ? "live" : o.workState, new Date(liveAt), path && o.pageUrlOnly ? `https://village.example${path}` : null, context, o.duplicateOf ?? null, "person", "green"],
    );
    return liveAt;
  }

  /** `count` crashes on `route`, the first at `atMs`, one minute apart, each from its own visitor. */
  async function crashes(route: string, atMs: number, count = 1): Promise<void> {
    for (let i = 0; i < count; i++) {
      n++;
      await recordSighting(pool, { message: `boom ${route}`, frames: [], browser: "Safari 17 iOS", route, visitor: `v${n}`.padEnd(16, "0").slice(0, 16), now: new Date(atMs + i * 60_000) }, TRIAGE_DEFAULTS);
    }
  }

  const note = async (id: string) => readWatchNote((await row(id)).watch_note);
  const watchedAt = async (id: string) => (await q("SELECT UNIX_TIMESTAMP(`watch_at`) AS s FROM `feedback_items` WHERE `id` = ?", [id]))[0]?.s ?? null;

  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 4 });
  }, 240_000);

  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });

  beforeEach(async () => {
    dials.clear();
    dials.set("feedback.fix_desk", "true");
    await q("DELETE FROM `feedback_items` WHERE `id` IS NOT NULL");
    await q("DELETE FROM `client_crash_sightings` WHERE `id` IS NOT NULL");
    await q("DELETE FROM `client_crash_signatures` WHERE `id` IS NOT NULL");
  });

  describe("rose: at least three more, and at least double", () => {
    it("flags 2 before and 9 after with both numbers and the page; 0 and 3; 5 and 10. Leaves 0 and 2, and 5 and 9 (not double)", async () => {
      const cases: Array<[string, number, number, boolean]> = [
        ["/roles", 2, 9, true],
        ["/zero-three", 0, 3, true],
        ["/zero-two", 0, 2, false],
        ["/five-nine", 5, 9, false],
        ["/five-ten", 5, 10, true],
      ];
      for (const [path, before, after] of cases) {
        const live = await fix(`fb${path.replace(/\W/g, "-")}`, 24, path);
        await crashes(path, live - 40 * HOUR, before);
        await crashes(path, live + HOUR, after);
      }
      const summary = await run();
      expect(summary).toMatchObject({ off: false, looked: 5, flagged: 3 });
      for (const [path, before, after, flagged] of cases) {
        const id = `fb${path.replace(/\W/g, "-")}`;
        if (flagged) {
          expect(await note(id), path).toEqual({ v: 1, page: path, before, after });
          expect(await watchedAt(id), path).toBe(NOW / 1000);
        } else {
          const r = await row(id);
          expect([r.watch_note, r.watch_at], path).toEqual([null, null]);
        }
      }
    });

    it("flags before the two days are up, because the count after only grows", async () => {
      const live = await fix("fb-early", 3, "/early");
      await crashes("/early", live + 30 * 60_000, 4);
      await run();
      expect(await note("fb-early")).toEqual({ v: 1, page: "/early", before: 0, after: 4 });
    });
  });

  describe("windows: two days on each side of live_at, on that page only", () => {
    it("does not count a crash 49 hours before live_at (0 before and 3 after is flagged; counted, it would be 1 and 3, and not)", async () => {
      const live = await fix("fb-w1", 60, "/w1");
      await crashes("/w1", live - 49 * HOUR);
      await crashes("/w1", live + HOUR, 3);
      await run();
      expect(await note("fb-w1")).toEqual({ v: 1, page: "/w1", before: 0, after: 3 });
    });

    it("does not count a crash 49 hours after live_at (two inside the window are not enough; counted, it would be three)", async () => {
      const live = await fix("fb-w2", 60, "/w2");
      await crashes("/w2", live + HOUR, 2);
      await crashes("/w2", live + 49 * HOUR);
      await run();
      expect((await row("fb-w2")).watch_note).toBeNull();
    });

    it("does not count crashes on another page, a longer path, a trailing slash or another case", async () => {
      const live = await fix("fb-w3", 24, "/w3");
      await crashes("/w3", live + HOUR, 2);
      for (const other of ["/w4", "/w3/more", "/w3/", "/W3"]) await crashes(other, live + 2 * HOUR, 3);
      await run();
      expect((await row("fb-w3")).watch_note).toBeNull();
    });
  });

  describe("which page: the report's path as the crash route stores a path", () => {
    it("matches a page whose id the crash route reduced to <number>, and keeps the report's own path in the note", async () => {
      const stored = sanitizeCrash({ source: "error", message: "boom", route: "/quests/123456?tab=mine#top" }, "build", new Date(NOW))!.route;
      expect(stored).toBe("/quests/<number>");
      expect(crashRouteOf("/quests/123456")).toBe(stored);
      const live = await fix("fb-q", 24, "/quests/123456");
      await crashes(stored, live + HOUR, 3);
      await run();
      expect(await note("fb-q")).toEqual({ v: 1, page: "/quests/123456", before: 0, after: 3 });
    });

    it("keeps a short id whole, so two quests' pages are never mixed", async () => {
      const stored = sanitizeCrash({ source: "error", message: "boom", route: "/quests/q-12" }, "build", new Date(NOW))!.route;
      expect(stored).toBe("/quests/q-12");
      const live = await fix("fb-q12", 24, "/quests/q-12");
      await crashes("/quests/q-13", live + HOUR, 5);
      await run();
      expect((await row("fb-q12")).watch_note).toBeNull();
    });

    it("reads the page from the stored address when no page state came with the report", async () => {
      const live = await fix("fb-url", 24, "/map", { pageUrlOnly: true });
      await crashes("/map", live + HOUR, 3);
      await run();
      expect(await note("fb-url")).toEqual({ v: 1, page: "/map", before: 0, after: 3 });
    });
  });

  describe("once", () => {
    it("never writes a flagged fix again, whatever arrives after", async () => {
      const live = await fix("fb-once", 24, "/once");
      await crashes("/once", live + HOUR, 3);
      await run();
      const first = await row("fb-once");
      await crashes("/once", live + 2 * HOUR, 10);
      expect(await run(NOW)).toMatchObject({ looked: 0, flagged: 0 });
      const second = await row("fb-once");
      expect(second.watch_note).toBe(first.watch_note);
      expect(readWatchNote(second.watch_note)?.after).toBe(3);
      expect(second.watch_at).toEqual(first.watch_at);
    });

    it("after Seen the note is gone, watch_at stays, and the fix is never flagged again even as crashes keep coming", async () => {
      const live = await fix("fb-seen", 24, "/seen");
      await crashes("/seen", live + HOUR, 3);
      await run();
      const at = await watchedAt("fb-seen");
      expect(await seeWatch(pool, "fb-seen")).toBe("seen");
      expect((await row("fb-seen")).watch_note).toBeNull();
      expect(await watchedAt("fb-seen")).toBe(at);
      await crashes("/seen", live + 3 * HOUR, 20);
      await run();
      expect((await row("fb-seen")).watch_note).toBeNull();
      expect(await seeWatch(pool, "fb-seen")).toBe("nothing");
      expect(await seeWatch(pool, "fb-nope")).toBe("not_found");
    });
  });

  describe("scope: only live root reports with a page, live in the last seven days, while the desk is on", () => {
    it("writes nothing on a repeat, a report that is not live, a fix live more than seven days, or a report with no page", async () => {
      const rising = async (id: string, liveAgoH: number, path: string | null, o: Parameters<typeof fix>[3] = {}) => {
        const live = await fix(id, liveAgoH, path, o);
        if (path) {
          await crashes(path, live + HOUR, 6);
        } else {
          // A report with no page: every page's crashes rise, and none of them is its own.
          await crashes("/", live + HOUR, 6);
        }
      };
      await fix("fb-root", 24, "/root-quiet");
      await rising("fb-repeat", 24, "/repeat", { duplicateOf: "fb-root" });
      await rising("fb-planned", 24, "/planned", { status: "planned", workState: "queued" });
      await rising("fb-old", 7 * 24 + 1, "/old");
      await rising("fb-nopage", 24, null);
      const summary = await run();
      expect(summary).toMatchObject({ flagged: 0, noPage: 1 });
      for (const id of ["fb-root", "fb-repeat", "fb-planned", "fb-old", "fb-nopage"]) {
        const r = await row(id);
        expect([r.watch_note, r.watch_at], id).toEqual([null, null]);
      }
      // Control: the same rising page, as a live root within the week, is flagged by the same run.
      await rising("fb-control", 24, "/repeat");
      expect(await run()).toMatchObject({ flagged: 1 });
      expect((await note("fb-control"))?.after).toBe(12);
    });

    it("reads nothing and writes nothing while feedback.fix_desk is off", async () => {
      const live = await fix("fb-off", 24, "/off");
      await crashes("/off", live + HOUR, 9);
      dials.set("feedback.fix_desk", "false");
      expect(await run()).toMatchObject({ off: true, looked: 0, flagged: 0 });
      expect((await row("fb-off")).watch_note).toBeNull();
      dials.set("feedback.fix_desk", "true");
      expect(await run()).toMatchObject({ off: false, flagged: 1 });
    });
  });

  describe("nothing else changes", () => {
    it("changes no column but watch_note and watch_at, and never the status", async () => {
      const live = await fix("fb-whole", 24, "/whole");
      await crashes("/whole", live + HOUR, 5);
      const before = await row("fb-whole");
      await run();
      const after = await row("fb-whole");
      expect(after.watch_note).not.toBeNull();
      expect(after.watch_at).not.toBeNull();
      const rest = (r: Record<string, unknown>) => {
        const { watch_note: _n, watch_at: _a, ...others } = r;
        return others;
      };
      expect(rest(after)).toEqual(rest(before));
      expect(after.status).toBe("done");
      expect(after.work_state).toBe("live");
      // Seen too: only watch_note moves.
      await seeWatch(pool, "fb-whole");
      const seen = await row("fb-whole");
      const { watch_note: _n, ...seenRest } = seen;
      const { watch_note: _m, ...afterRest } = after;
      expect(seenRest).toEqual(afterRest);
    });
  });
});
