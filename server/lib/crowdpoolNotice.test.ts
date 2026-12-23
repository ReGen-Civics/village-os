/**
 * K14, the member notice at work (server/lib/crowdpoolNotice.ts), on an in-memory notice table that answers each guarded
 * update the way server/repos/crowdpoolNotices.ts's SQL does (its database test holds the SQL to the same answers).
 *
 * What a press by a steward named on the offer gets when nobody else holds the power: a fresh notice and its stop vote;
 * a wait while it runs; the act once it has passed (claimed once, put back when another rule refuses the act); the
 * village's stop, which holds while the offer is unchanged; an end when the offer changed. And what the vote's close
 * does to the notice.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = {
  id: string; campaignId: string; offerId: string; act: string; actKey: string; liveKey: string; fingerprint: string; openedBy: string;
  openedAt: Date; endsAt: Date; ballotId: string | null; voteOutcome: string | null; state: string; stateAt: Date | null; endReason: string | null; test: boolean;
};
const mem = vi.hoisted(() => ({ rows: [] as any[], ballots: [] as any[], refuseBallot: null as null | string, n: 0 }));

vi.mock("../repos/crowdpoolNotices", async (importOriginal) => {
  const m: any = await importOriginal();
  const { noticeActKey } = await import("../../shared/crowdpoolNotice");
  m.noticeActKeyOf = noticeActKey;
  const live = (offerId: string, actKey: string) => mem.rows.find((r: Row) => r.liveKey === m.liveKeyOf(offerId, actKey)) ?? null;
  const byId = (id: string) => mem.rows.find((r: Row) => r.id === id) ?? null;
  const copy = (r: Row | null) => (r ? { ...r } : null);
  return {
    ...m,
    liveNotice: async (_db: unknown, offerId: string, ask: any) => copy(live(offerId, m.noticeActKeyOf(ask))),
    latestNotice: async (_db: unknown, offerId: string, ask: any) => copy([...mem.rows].reverse().find((r: Row) => r.offerId === offerId && r.actKey === m.noticeActKeyOf(ask)) ?? null),
    noticeById: async (_db: unknown, id: string) => copy(byId(id)),
    openNotice: async (_db: unknown, n: any, now: Date) => {
      const actKey = m.noticeActKeyOf(n.ask);
      const held = live(n.offerId, actKey);
      if (held) return { notice: { ...held }, opened: false };
      const row: Row = {
        id: `cn-${++mem.n}`, campaignId: n.campaignId, offerId: n.offerId, act: n.ask.act, actKey, liveKey: m.liveKeyOf(n.offerId, actKey), fingerprint: n.fingerprint, openedBy: n.by,
        openedAt: now, endsAt: new Date(now.getTime() + 7 * 86_400_000), ballotId: null, voteOutcome: null, state: "open", stateAt: now, endReason: null, test: n.test,
      };
      mem.rows.push(row);
      return { notice: { ...row }, opened: true };
    },
    setNoticeBallot: async (_db: unknown, id: string, ballotId: string, endsAt: Date) => {
      const r = byId(id);
      if (!r || r.ballotId !== null || r.state !== "open") return false;
      Object.assign(r, { ballotId, endsAt });
      return true;
    },
    recordNoticeVote: async (_db: unknown, id: string, ballotId: string, outcome: string) => {
      const r = byId(id);
      if (!r || r.ballotId !== ballotId || r.voteOutcome !== null) return false;
      r.voteOutcome = outcome;
      return true;
    },
    stopNotice: async (_db: unknown, id: string, ballotId: string, now: Date) => {
      const r = byId(id);
      if (!r || r.ballotId !== ballotId || r.state !== "open") return false;
      Object.assign(r, { state: "stopped", stateAt: now, voteOutcome: "passed", liveKey: r.id });
      return true;
    },
    endNotice: async (_db: unknown, id: string, reason: string, now: Date) => {
      const r = byId(id);
      if (!r || !["open", "passed"].includes(r.state)) return false;
      Object.assign(r, { state: "ended", stateAt: now, endReason: reason, liveKey: r.id });
      return true;
    },
    passNoticeIfDue: async (_db: unknown, id: string, now: Date) => {
      const r = byId(id);
      if (!r || r.state !== "open" || r.endsAt.getTime() > now.getTime()) return false;
      if (!((r.ballotId === null && r.test) || (r.ballotId !== null && ["failed", "no_quorum"].includes(r.voteOutcome ?? "")))) return false;
      Object.assign(r, { state: "passed", stateAt: now });
      return true;
    },
    claimNotice: async (_db: unknown, id: string, now: Date) => {
      const r = byId(id);
      if (!r || r.state !== "passed") return false;
      Object.assign(r, { state: "acted", stateAt: now, liveKey: r.id });
      return true;
    },
    unclaimNotice: async (_db: unknown, n: { id: string; offerId: string; actKey: string }) => {
      const r = byId(n.id);
      const key = m.liveKeyOf(n.offerId, n.actKey);
      if (!r || r.state !== "acted" || mem.rows.some((x: Row) => x.liveKey === key)) return false;
      Object.assign(r, { state: "passed", liveKey: key });
      return true;
    },
  };
});
vi.mock("./ballots", () => ({
  openBallot: async (_pool: unknown, input: any) => {
    if (mem.refuseBallot) return { ok: false, error: mem.refuseBallot };
    const b = { id: `b-${mem.ballots.length + 1}`, subjectType: input.subjectType, subjectRef: input.subjectRef, closesAt: new Date(Date.parse("2026-12-22T12:00:00.000Z") + input.durationDays * 86_400_000).toISOString(), input };
    mem.ballots.push(b);
    return { ok: true, ballot: b };
  },
}));

const { actSentence, crowdpoolNoticeCloser, noticeGate, stopVoteDoc } = await import("./crowdpoolNotice");

const T0 = new Date("2026-12-22T12:00:00.000Z");
const DAY = 86_400_000;
let clock = T0;
const told: any[] = [];
let governance = true;
const vote = {
  governanceOn: () => governance,
  ballotSetup: async () => ({ method: "majority" as const, dials: { unityPct: 51, quorumPct: 30 }, snapshot: { mode: "equal", token: null } as any, tokenProblem: null, electorate: [{ userId: "u-a", weight: 1 }, { userId: "u-b", weight: 1 }], durationDays: 7 }),
  notifyRoll: async (b: { id: string }, input: any) => (told.push({ ballot: b.id, ...input }), 2),
};
const deps = () => ({ pool: {} as any, now: () => clock, stopVote: vote });
const campaign = (over: Record<string, unknown> = {}) => ({ id: "cp-1", title: "Seed houses", status: "open", test: false, ...over }) as any;
const rec = (over: Record<string, unknown> = {}) =>
  ({ offer: { id: "co-1", campaignId: "cp-1", state: "submitted", seatKind: "person", place: { kind: "seat" }, parts: [{ id: "g1", kind: "equipment", unit: "tractor", statedValueMinor: 1_000_000 }], ...over }, holders: [{ ref: "self", userId: "u-steward", emailKey: null }] }) as any;
const MOVE = { act: "move" as const, params: { to: "shortlisted", lotId: null } };
const words = { campaignTitle: "Seed houses", stewardName: "Sam", actWords: "Move the offer to shortlisted." };
const gate = (over: { campaign?: any; rec?: any; ask?: any } = {}) => noticeGate(deps(), { campaign: over.campaign ?? campaign(), rec: over.rec ?? rec(), ask: over.ask ?? MOVE, by: "u-steward", words });
const closer = crowdpoolNoticeCloser(() => ({ pool: {} as any, now: () => clock }));
const ballotOf = (noticeId: string) => ({ id: mem.ballots.find((b) => b.subjectRef === noticeId)!.id, subjectRef: noticeId }) as any;

beforeEach(() => {
  mem.rows.length = 0;
  mem.ballots.length = 0;
  mem.refuseBallot = null;
  told.length = 0;
  governance = true;
  clock = T0;
});

describe("K14: the first press opens a notice and its stop vote", () => {
  it("answers NOTICE_RUNNING with the notice, opens ONE village vote on the notice for 7 days, and tells the roll", async () => {
    const r = await gate();
    expect(r).toMatchObject({ go: false, status: 409, code: "NOTICE_RUNNING", body: { opened: true, notice: { act: "move", state: "open", params: { to: "shortlisted", lotId: null }, test: false } } });
    expect(mem.ballots).toHaveLength(1);
    expect(mem.ballots[0].input).toMatchObject({ subjectType: "crowdpool_notice", subjectRef: mem.rows[0].id, durationDays: 7, openedBy: "sys:crowdpool-notice", timing: "at_acceptance", quorumFallback: false });
    expect(mem.ballots[0].input.electorate.map((e: any) => e.userId)).toEqual(["u-a", "u-b"]);
    expect(mem.rows[0]).toMatchObject({ ballotId: "b-1", endsAt: new Date(T0.getTime() + 7 * DAY) });
    expect(told).toEqual([expect.objectContaining({ ballot: "b-1", type: "ballot_opened", keySuffix: "open", words: { key: "roll.crowdpoolNotice", params: { campaignTitle: "Seed houses" } }, roll: ["u-a", "u-b"] })]);
    // A second press, or the same one again, waits on that notice: no second notice, no second vote.
    expect(await gate()).toMatchObject({ go: false, code: "NOTICE_RUNNING", body: { opened: false } });
    expect([mem.rows.length, mem.ballots.length]).toEqual([1, 1]);
  });

  it("names the steward, the act, and what each answer does, for the members", () => {
    const d = stopVoteDoc(words);
    expect(d.title).toBe("Seed houses: stop a steward's act on their own offer");
    expect(d.doc).toContain("Sam holds the power to answer offers in Seed houses and is named on this offer.");
    expect(d.doc).toContain("**The act.** Move the offer to shortlisted.");
    expect(d.doc).toContain("Yes stops the act");
    expect(stopVoteDoc({ ...words, stewardName: null }).doc).toContain("A steward holds the power");
    expect(actSentence({ act: "agree", params: { partId: "g1", valueMinor: 800_000, addOn: null, secondKey: false } }, { partLabel: 'the equipment part "tractor"', figure: "$8,000.00" })).toBe('Agree the value of the equipment part "tractor" at $8,000.00.');
    expect(actSentence({ act: "lot", params: { lotId: null } })).toBe("Clear the offer's lot.");
  });

  it("opens no vote in a TEST campaign (nothing of it reaches the members), and one with voting off or no vote opens nothing", async () => {
    expect(await gate({ campaign: campaign({ test: true }) })).toMatchObject({ go: false, code: "NOTICE_RUNNING", body: { opened: true, notice: { test: true, ballotId: null } } });
    expect([mem.ballots.length, told.length]).toEqual([0, 0]);
    mem.rows.length = 0;
    governance = false;
    expect(await gate()).toMatchObject({ go: false, code: "OWN_OFFER_NO_OTHER_HOLDER", body: { noticeRefused: "voting is off in this village" } });
    expect(mem.rows).toHaveLength(0);
    governance = true;
    mem.refuseBallot = "Nobody on the roll holds a voice";
    expect(await gate()).toMatchObject({ go: false, code: "OWN_OFFER_NO_OTHER_HOLDER", body: { noticeRefused: "Nobody on the roll holds a voice" } });
    // Opened, then ended for want of a vote: it can never pass on its own.
    expect(mem.rows[0]).toMatchObject({ state: "ended", endReason: "no-vote" });
    expect(await noticeGate({ pool: {} as any, now: () => clock }, { campaign: campaign(), rec: rec(), ask: { act: "lot", params: { lotId: "a1" } }, by: "u-steward", words })).toMatchObject({ code: "OWN_OFFER_NO_OTHER_HOLDER", body: { noticeRefused: "the village vote is not wired here" } });
  });
});

describe("K14: after the vote", () => {
  it("a vote voted down lets the same press go ahead once its 7 days are over, once; a refused act puts the notice back", async () => {
    await gate();
    const id = mem.rows[0].id;
    await closer.settle(ballotOf(id), "failed", "", "sys");
    // Closed early: the days are what the members were promised.
    expect(await gate()).toMatchObject({ go: false, code: "NOTICE_RUNNING" });
    clock = new Date(T0.getTime() + 7 * DAY);
    const first = await gate();
    expect(first.go).toBe(true);
    expect(mem.rows[0].state).toBe("acted");
    // Another rule refused the act: the notice is passed again, for the same press.
    if (first.go) await first.release();
    expect(mem.rows[0].state).toBe("passed");
    const again = await gate();
    expect(again.go).toBe(true);
    // Used: a press for another act on the same offer opens its own notice; this one is spent.
    expect(mem.rows[0].state).toBe("acted");
    expect(await gate({ ask: { act: "lot", params: { lotId: "a1" } } })).toMatchObject({ code: "NOTICE_RUNNING", body: { opened: true } });
  });

  it("too few votes stops nothing either", async () => {
    await gate();
    await closer.settle(ballotOf(mem.rows[0].id), "no_quorum", "", "sys");
    clock = new Date(T0.getTime() + 7 * DAY + 1);
    expect((await gate()).go).toBe(true);
  });

  it("a vote still open, or one that never closed, keeps it waiting past its days", async () => {
    await gate();
    clock = new Date(T0.getTime() + 30 * DAY);
    expect(await gate()).toMatchObject({ go: false, code: "NOTICE_RUNNING" });
  });

  it("a carried vote stops it, and the stop holds while the offer is unchanged; a changed offer may ask again", async () => {
    await gate();
    const id = mem.rows[0].id;
    await closer.settle(ballotOf(id), "passed", "", "sys");
    expect(await closer.execute!(ballotOf(id), "sys")).toMatchObject({ applied: [`crowdpool_notice:${id}:stopped`], held: null });
    // Run twice, it changes nothing (AT_CLOSE_RETRY_SAFE_SUBJECTS).
    expect(await closer.execute!(ballotOf(id), "sys")).toMatchObject({ applied: [], held: "the notice had already ended" });
    clock = new Date(T0.getTime() + 8 * DAY);
    expect(await gate()).toMatchObject({ go: false, code: "NOTICE_STOPPED", body: { notice: { state: "stopped" } } });
    expect(mem.ballots).toHaveLength(1);
    const edited = rec({ parts: [{ id: "g1", kind: "equipment", unit: "tractor", statedValueMinor: 900_000 }] });
    expect(await gate({ rec: edited })).toMatchObject({ go: false, code: "NOTICE_RUNNING", body: { opened: true } });
    expect(mem.ballots).toHaveLength(2);
  });

  it("a vote withdrawn or never landed ends it, and only its own ballot can", async () => {
    await gate();
    const id = mem.rows[0].id;
    await closer.onWithdraw!({ id: "b-other", subjectRef: id } as any);
    expect(mem.rows[0].state).toBe("open");
    await closer.onWithdraw!(ballotOf(id));
    expect(mem.rows[0]).toMatchObject({ state: "ended", endReason: "vote-withdrawn" });
    await gate();
    await closer.onUnlanded!(ballotOf(mem.rows[1].id), "written_off");
    expect(mem.rows[1]).toMatchObject({ state: "ended", endReason: "vote-unlanded" });
  });
});

describe("K14: an offer that changed while its notice ran", () => {
  it("ends the notice (offer-changed) and opens a fresh one on the offer as it now stands", async () => {
    await gate();
    await closer.settle(ballotOf(mem.rows[0].id), "failed", "", "sys");
    clock = new Date(T0.getTime() + 7 * DAY);
    const edited = rec({ parts: [{ id: "g1", kind: "equipment", unit: "a bigger tractor", statedValueMinor: 1_000_000 }] });
    expect(await gate({ rec: edited })).toMatchObject({ go: false, code: "NOTICE_RUNNING", body: { opened: true } });
    expect(mem.rows[0]).toMatchObject({ state: "ended", endReason: "offer-changed" });
    // A steward's own figure on a part is not a change the village was told about.
    const valued = rec({ parts: [{ id: "g1", kind: "equipment", unit: "a bigger tractor", statedValueMinor: 1_000_000, agreedValueMinor: 500_000, agreedBy: "u-steward" }] });
    expect(await gate({ rec: valued })).toMatchObject({ go: false, code: "NOTICE_RUNNING", body: { opened: false } });
  });

  it("a TEST campaign's notice passes once its days are over, with no vote", async () => {
    await gate({ campaign: campaign({ test: true }) });
    clock = new Date(T0.getTime() + 7 * DAY);
    expect((await gate({ campaign: campaign({ test: true }) })).go).toBe(true);
  });
});
