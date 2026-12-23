/**
 * K14, the member notices' table (0474) on a real schema: every move is one guarded update, so two presses open one
 * notice, a notice passes only when its days are over and its vote closed without stopping it, goes ahead once, is
 * stopped only by its own vote, and frees its act's slot when it ends. The gate's decisions on top of these are
 * server/lib/crowdpoolNotice.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import {
  claimNotice,
  endNotice,
  endNoticesOfOffer,
  liveNotice,
  noticeById,
  noticesOfOffer,
  openNotice,
  passNoticeIfDue,
  recordNoticeVote,
  setNoticeBallot,
  stopNotice,
  unclaimNotice,
} from "./crowdpoolNotices";
import type { NoticeAsk } from "../../shared/crowdpoolNotice";

const T0 = new Date("2026-12-22T12:00:00.000Z");
const DAY = 86_400_000;
const MOVE: NoticeAsk = { act: "move", params: { to: "shortlisted", lotId: null } };
const LOT: NoticeAsk = { act: "lot", params: { lotId: "a1" } };
const open = (pool: mysql.Pool, ask: NoticeAsk = MOVE, o: { offerId?: string; test?: boolean; fingerprint?: string } = {}) =>
  openNotice(pool, { campaignId: "cp-1", offerId: o.offerId ?? "co-1", ask, fingerprint: o.fingerprint ?? "f".repeat(64), by: "u-steward", test: o.test ?? false }, T0);

describe.skipIf(!testDbConfigured())("the crowdpool's member notices (K14)", () => {
  let db: TestDb;
  let pool: mysql.Pool;
  beforeAll(async () => {
    db = await provisionTestDb();
    pool = testPool(db, { connectionLimit: 6 });
  }, 180_000);
  afterAll(async () => {
    await pool?.end();
    await db?.drop();
  });
  beforeEach(async () => {
    await pool.query("DELETE FROM `crowdpool_notices`"); // module-review-ok: fixture SQL empties the scratch schema's notices
  });

  it("two presses at once open ONE notice for one act; another act or another offer opens its own", async () => {
    const [a, b] = await Promise.all([open(pool), open(pool)]);
    expect([a.opened, b.opened].sort()).toEqual([false, true]);
    expect(a.notice.id).toBe(b.notice.id);
    expect(a.notice).toMatchObject({ act: "move", state: "open", ballotId: null, test: false, endsAt: new Date(T0.getTime() + 7 * DAY) });
    expect((await open(pool, LOT)).opened).toBe(true);
    expect((await open(pool, MOVE, { offerId: "co-2" })).opened).toBe(true);
    expect((await noticesOfOffer(pool, "co-1")).map((n) => n.act).sort()).toEqual(["lot", "move"]);
  });

  it("passes only once its days are over and its own vote closed without stopping it; never with no vote outside a TEST campaign", async () => {
    const { notice } = await open(pool);
    const after = new Date(T0.getTime() + 7 * DAY);
    expect(await passNoticeIfDue(pool, notice.id, after)).toBe(false);
    expect(await setNoticeBallot(pool, notice.id, "b-1", after)).toBe(true);
    expect(await setNoticeBallot(pool, notice.id, "b-2", after)).toBe(false);
    expect(await passNoticeIfDue(pool, notice.id, after)).toBe(false);
    expect(await recordNoticeVote(pool, notice.id, "b-other", "failed")).toBe(false);
    expect(await recordNoticeVote(pool, notice.id, "b-1", "failed")).toBe(true);
    expect(await recordNoticeVote(pool, notice.id, "b-1", "passed")).toBe(false);
    expect(await passNoticeIfDue(pool, notice.id, new Date(after.getTime() - 1))).toBe(false);
    expect(await passNoticeIfDue(pool, notice.id, after)).toBe(true);
    expect(await passNoticeIfDue(pool, notice.id, after)).toBe(false);
    expect((await noticeById(pool, notice.id))!.state).toBe("passed");
    const test = await open(pool, LOT, { test: true });
    expect(await passNoticeIfDue(pool, test.notice.id, after)).toBe(true);
  });

  it("a carried vote stops it, and only the notice's own vote, and only while it runs", async () => {
    const { notice } = await open(pool);
    await setNoticeBallot(pool, notice.id, "b-1", new Date(T0.getTime() + 7 * DAY));
    expect(await stopNotice(pool, notice.id, "b-other", T0)).toBe(false);
    expect(await stopNotice(pool, notice.id, "b-1", T0)).toBe(true);
    expect(await stopNotice(pool, notice.id, "b-1", T0)).toBe(false);
    expect(await noticeById(pool, notice.id)).toMatchObject({ state: "stopped", voteOutcome: "passed" });
    // Stopped, the act's slot is free: the gate decides whether the same press may ask again (only on a changed offer).
    expect(await liveNotice(pool, "co-1", MOVE)).toBeNull();
  });

  it("goes ahead once: two claims at once, one wins; a put-back notice is passed again, unless a fresh one took its slot", async () => {
    const { notice } = await open(pool, MOVE, { test: true });
    await passNoticeIfDue(pool, notice.id, new Date(T0.getTime() + 7 * DAY));
    const claims = await Promise.all([claimNotice(pool, notice.id, T0), claimNotice(pool, notice.id, T0)]);
    expect(claims.sort()).toEqual([false, true]);
    expect(await liveNotice(pool, "co-1", MOVE)).toBeNull();
    const row = (await noticeById(pool, notice.id))!;
    expect(await unclaimNotice(pool, row)).toBe(true);
    expect((await liveNotice(pool, "co-1", MOVE))!.state).toBe("passed");
    expect(await claimNotice(pool, notice.id, T0)).toBe(true);
    const fresh = await open(pool);
    expect(fresh.opened).toBe(true);
    expect(await unclaimNotice(pool, row)).toBe(false);
    expect((await noticeById(pool, notice.id))!.state).toBe("acted");
  });

  it("ends what runs or has passed, with its reason, and frees the slot; what is done stays as it is", async () => {
    const a = await open(pool);
    const b = await open(pool, LOT, { test: true });
    await passNoticeIfDue(pool, b.notice.id, new Date(T0.getTime() + 7 * DAY));
    const c = await open(pool, { act: "offer-place", params: {} }, { test: true });
    await passNoticeIfDue(pool, c.notice.id, new Date(T0.getTime() + 7 * DAY));
    await claimNotice(pool, c.notice.id, T0);
    expect(await endNoticesOfOffer(pool, "co-1", "offer-ended", T0)).toBe(2);
    expect((await noticesOfOffer(pool, "co-1")).map((n) => [n.act, n.state, n.endReason]).sort()).toEqual([
      ["lot", "ended", "offer-ended"],
      ["move", "ended", "offer-ended"],
      ["offer-place", "acted", null],
    ]);
    expect(await endNotice(pool, a.notice.id, "offer-changed", T0)).toBe(false);
    expect((await open(pool)).opened).toBe(true);
  });
});
