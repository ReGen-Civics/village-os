/**
 * K49, the member notices' table (0474) and the stop vote's guards on a real schema. Every move is one guarded update:
 * one live notice an offer, a pass only once its days are over and its vote closed without stopping it, a stop only by
 * its own vote, and the stop final for that person in that campaign. And the ballot engine never lets anybody but the
 * system close the vote early, nor anybody call it off (the review of #2542, H1 and H2).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type mysql from "mysql2/promise";
import { provisionTestDb, testDbConfigured, testPool, type TestDb } from "../db/testDb";
import {
  endNotice,
  expireNoticeIfDue,
  liveNoticeOfOffer,
  liveNoticesOfCampaign,
  noticeById,
  openNotice,
  passNoticeIfDue,
  recordNoticeVote,
  noticesWhoseVoteMayCount,
  noticeView,
  setNoticeBallot,
  stopNotice,
  stopsInCampaign,
  userEmailKeys,
} from "./crowdpoolNotices";
import { closeBallot, openBallot, withdrawBallot } from "../lib/ballots";
import { CROWDPOOL_NOTICE, NOTICE_SYSTEM } from "../../shared/crowdpoolNotice";

const T0 = new Date("2026-12-22T12:00:00.000Z");
const DAY = 86_400_000;
const open = (pool: mysql.Pool, o: { offerId?: string; campaignId?: string; personKey?: string; test?: boolean; lotId?: string | null } = {}) =>
  openNotice(pool, { campaignId: o.campaignId ?? "cp-1", offerId: o.offerId ?? "co-1", personKey: o.personKey ?? "u-steward", lotId: o.lotId ?? null, fingerprint: "f".repeat(64), test: o.test ?? false }, T0);

describe.skipIf(!testDbConfigured())("the crowdpool's member notices (K49)", () => {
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

  it("two presses at once open ONE notice an offer, whatever they asked for; another offer opens its own", async () => {
    const [a, b] = await Promise.all([open(pool, { lotId: "a1" }), open(pool, { lotId: "a3" })]);
    expect([a.opened, b.opened].sort()).toEqual([false, true]);
    expect(a.notice.id).toBe(b.notice.id);
    expect(a.notice).toMatchObject({ state: "open", ballotId: null, test: false, endsAt: new Date(T0.getTime() + 7 * DAY) });
    expect((await open(pool, { offerId: "co-2" })).opened).toBe(true);
    expect((await liveNoticesOfCampaign(pool, "cp-1")).map((n) => n.offerId).sort()).toEqual(["co-1", "co-2"]);
  });

  it("passes only once its days are over and its own vote closed without stopping it, and then covers 30 days", async () => {
    const { notice } = await open(pool);
    const after = new Date(T0.getTime() + 7 * DAY);
    expect(await passNoticeIfDue(pool, notice, after)).toBe(false);
    expect(await setNoticeBallot(pool, notice.id, "b-1", after)).toBe(true);
    expect(await setNoticeBallot(pool, notice.id, "b-2", after)).toBe(false);
    expect(await recordNoticeVote(pool, notice.id, "b-other", "failed")).toBe(false);
    expect(await recordNoticeVote(pool, notice.id, "b-1", "failed")).toBe(true);
    expect(await recordNoticeVote(pool, notice.id, "b-1", "passed")).toBe(false);
    expect(await passNoticeIfDue(pool, { id: notice.id, endsAt: after }, new Date(after.getTime() - 1))).toBe(false);
    expect(await passNoticeIfDue(pool, { id: notice.id, endsAt: after }, after)).toBe(true);
    const passed = (await noticeById(pool, notice.id))!;
    expect([passed.state, passed.coversUntil?.toISOString()]).toEqual(["passed", new Date(after.getTime() + 30 * DAY).toISOString()]);
    expect(await expireNoticeIfDue(pool, notice.id, new Date(after.getTime() + 30 * DAY - 1))).toBe(false);
    expect(await expireNoticeIfDue(pool, notice.id, new Date(after.getTime() + 30 * DAY))).toBe(true);
    expect(await liveNoticeOfOffer(pool, "co-1")).toBeNull();
    // A TEST campaign's notice, with no vote, passes on its days alone; one outside a TEST campaign never does.
    const test = await open(pool, { offerId: "co-t", test: true });
    expect(await passNoticeIfDue(pool, test.notice, new Date(T0.getTime() + 7 * DAY))).toBe(true);
    const bare = await open(pool, { offerId: "co-b" });
    expect(await passNoticeIfDue(pool, bare.notice, new Date(T0.getTime() + 7 * DAY))).toBe(false);
  });

  it("a carried vote stops it, only its own vote, and the stop is found in that campaign", async () => {
    const { notice } = await open(pool);
    await setNoticeBallot(pool, notice.id, "b-1", new Date(T0.getTime() + 7 * DAY));
    expect(await stopNotice(pool, notice.id, "b-other", T0)).toBe(false);
    expect(await stopNotice(pool, notice.id, "b-1", T0)).toBe(true);
    expect(await stopNotice(pool, notice.id, "b-1", T0)).toBe(false);
    expect(await liveNoticeOfOffer(pool, "co-1")).toBeNull();
    expect((await stopsInCampaign(pool, "cp-1")).map((n) => [n.id, n.personKey, n.offerId])).toEqual([[notice.id, "u-steward", "co-1"]]);
    expect(await stopsInCampaign(pool, "cp-2")).toEqual([]);
    expect(await endNotice(pool, notice.id, "offer-changed", T0)).toBe(false);
  });

  it("K51 point 1: a carried vote stops a notice that ended meanwhile, and one that never stored its vote takes the vote that names it", async () => {
    // Ended by a save while its vote ran: the vote still counts, and carried, it stops the person.
    const ended = (await open(pool)).notice;
    await setNoticeBallot(pool, ended.id, "b-1", new Date(T0.getTime() + 7 * DAY));
    // Running, its vote counts already: it holds the steward's other offers in the campaign.
    expect((await noticesWhoseVoteMayCount(pool, "cp-1", "co-9", "u-steward")).map((n) => n.id)).toEqual([ended.id]);
    expect(await endNotice(pool, ended.id, "offer-changed", T0)).toBe(true);
    const counting = (await noticeById(pool, ended.id))!;
    expect(noticeView(counting, T0).voteStillCounts).toBe(true);
    expect((await noticesWhoseVoteMayCount(pool, "cp-1", "co-9", "u-steward")).map((n) => n.id)).toEqual([ended.id]);
    expect(await stopNotice(pool, ended.id, "b-1", T0)).toBe(true);
    expect((await noticeById(pool, ended.id))!).toMatchObject({ state: "stopped", voteOutcome: "passed" });
    // A notice that never stored its vote: its close is recorded, and the ballot kept, once.
    const bare = (await open(pool, { offerId: "co-2" })).notice;
    expect(await recordNoticeVote(pool, bare.id, "b-2", "passed")).toBe(true);
    expect(await recordNoticeVote(pool, bare.id, "b-3", "failed")).toBe(false);
    expect(await stopNotice(pool, bare.id, "b-2", T0)).toBe(true);
    expect((await noticeById(pool, bare.id))!).toMatchObject({ state: "stopped", ballotId: "b-2" });
    // A vote already read as not carried never stops it afterwards.
    const read = (await open(pool, { offerId: "co-3" })).notice;
    await setNoticeBallot(pool, read.id, "b-4", new Date(T0.getTime() + 7 * DAY));
    expect(await recordNoticeVote(pool, read.id, "b-4", "failed")).toBe(true);
    expect(await stopNotice(pool, read.id, "b-4", T0)).toBe(false);
    // Read, it no longer counts; nor does one whose vote never opened.
    expect(await noticesWhoseVoteMayCount(pool, "cp-1", "co-3", "u-nobody")).toEqual([]);
    const never = (await open(pool, { offerId: "co-4" })).notice;
    await endNotice(pool, never.id, "no-vote", T0);
    expect(await noticesWhoseVoteMayCount(pool, "cp-1", "co-4", "u-nobody")).toEqual([]);
  });

  it("reads each voter's address as the person it names", async () => {
    await pool.query("INSERT INTO `users` (`id`, `name`, `email`, `password_hash`) VALUES ('u-np1', 'A', 'Partner+cp@Example.test', 'x'), ('u-np2', 'B', '', 'x')"); // module-review-ok: fixture SQL, two voters
    const keys = await userEmailKeys(pool, ["u-np1", "u-np2", "u-none"]);
    expect([keys.get("u-np1"), keys.has("u-np2"), keys.has("u-none")]).toEqual(["partner@example.test", false, false]);
  });

  describe("the stop vote on the ballot engine (H1, H2)", () => {
    const vote = () =>
      openBallot(pool, {
        subjectType: CROWDPOOL_NOTICE,
        subjectRef: `u-steward@cn-${Math.random().toString(36).slice(2, 10)}`,
        title: "Stop Sam from answering their own offer?",
        docMarkdown: "The words.",
        method: "majority",
        weightMode: "equal",
        unityPct: 51,
        quorumPct: 20,
        durationDays: 7,
        openedBy: NOTICE_SYSTEM,
        electorate: [{ userId: "u-np1", weight: 1 }],
        timing: "at_acceptance",
        quorumFallback: false,
      });

    it("nobody closes it before its time, an admin or the system itself (K51 point 1: ending a notice never ends its vote)", async () => {
      const opened = await vote();
      if (!opened.ok) throw new Error(opened.error);
      for (const by of ["u-admin", NOTICE_SYSTEM]) {
        const early = await closeBallot(pool, { ballotId: opened.ballot.id, closedBy: by, outcomeNote: "closing it", closerMayCloseEarly: true });
        expect(early, by).toMatchObject({ ok: false });
        expect(String((early as { error: string }).error), by).toContain("runs its whole time");
      }
    });

    it("nobody calls it off, whoever they are and however few have voted", async () => {
      const opened = await vote();
      if (!opened.ok) throw new Error(opened.error);
      for (const by of ["u-admin", NOTICE_SYSTEM]) {
        const off = await withdrawBallot(pool, { ballotId: opened.ballot.id, withdrawnBy: by, reason: "calling it off", withdrawerMayDiscardVotes: true });
        expect(off, by).toMatchObject({ ok: false });
      }
    });
  });
});
