/**
 * K49, the member notice at work (server/lib/crowdpoolNotice.ts), on an in-memory notice table that answers each guarded
 * update the way server/repos/crowdpoolNotices.ts's SQL does (its database test holds the SQL to the same answers), and a
 * stand-in ballot engine. Each block names the row of the review of #2542 at `67317499` it answers.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mem = vi.hoisted(() => ({
  rows: [] as any[],
  ballots: [] as any[],
  closed: [] as any[],
  emails: new Map<string, string>(),
  refuseBallot: null as null | string,
  n: 0,
  /** K50 finding 4: the campaign and the offer as the notice's write reads them under its lock, or the row gone there. */
  locked: { campaign: null as any, rec: null as any },
  changeUnderLock: null as null | ((rec: any) => any),
  goneUnderLock: null as null | "campaign" | "offer",
}));

vi.mock("../repos/crowdpoolOffers", async (importOriginal) => ({
  ...(await importOriginal<any>()),
  underCampaignLock: async (db: unknown, _campaignId: string, _offerId: string | null, fn: (conn: unknown) => Promise<unknown>) =>
    mem.goneUnderLock ? { ok: false, gone: mem.goneUnderLock } : { ok: true, value: await fn(db) },
  offerById: async () => (mem.changeUnderLock ? mem.changeUnderLock(mem.locked.rec) : mem.locked.rec),
}));
vi.mock("../repos/crowdpool", async (importOriginal) => ({ ...(await importOriginal<any>()), campaignById: async () => mem.locked.campaign }));

vi.mock("../repos/crowdpoolNotices", async (importOriginal) => {
  const m: any = await importOriginal();
  const byId = (id: string) => mem.rows.find((r: any) => r.id === id) ?? null;
  const copy = (r: any) => (r ? { ...r } : null);
  const DAY = 86_400_000;
  return {
    ...m,
    liveNoticeOfOffer: async (_db: unknown, offerId: string) => copy(mem.rows.find((r: any) => r.liveKey === offerId) ?? null),
    noticeById: async (_db: unknown, id: string) => copy(byId(id)),
    stopFor: async (_db: unknown, campaignId: string, personKey: string) => copy(mem.rows.find((r: any) => r.campaignId === campaignId && r.personKey === personKey && r.state === "stopped") ?? null),
    runningNotices: async () => mem.rows.filter((r: any) => r.state === "open").map(copy),
    userEmailKeys: async (_db: unknown, ids: readonly string[]) => new Map(ids.filter((id) => mem.emails.has(id)).map((id) => [id, mem.emails.get(id)!])),
    openNotice: async (_db: unknown, n: any, now: Date) => {
      const held = mem.rows.find((r: any) => r.liveKey === n.offerId);
      if (held) return { notice: { ...held }, opened: false };
      const row = { id: `cn-${++mem.n}`, campaignId: n.campaignId, offerId: n.offerId, personKey: n.personKey, lotId: n.lotId, liveKey: n.offerId, fingerprint: n.fingerprint, openedAt: now, endsAt: new Date(now.getTime() + 7 * DAY), coversUntil: null, ballotId: null, voteOutcome: null, state: "open", stateAt: now, endReason: null, test: n.test };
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
    passNoticeIfDue: async (_db: unknown, n: any, now: Date) => {
      const r = byId(n.id);
      if (!r || !m.noticeDue(r, now)) return false;
      Object.assign(r, { state: "passed", stateAt: now, coversUntil: new Date(r.endsAt.getTime() + 30 * DAY) });
      return true;
    },
    expireNoticeIfDue: async (_db: unknown, id: string, now: Date) => {
      const r = byId(id);
      if (!r || r.state !== "passed" || r.coversUntil.getTime() > now.getTime()) return false;
      Object.assign(r, { state: "expired", stateAt: now, liveKey: r.id });
      return true;
    },
  };
});
vi.mock("./ballots", () => ({
  openBallot: async (_pool: unknown, input: any) => {
    if (mem.refuseBallot) return { ok: false, error: mem.refuseBallot };
    const b = { id: `b-${mem.ballots.length + 1}`, subjectType: input.subjectType, subjectRef: input.subjectRef, status: "open", closesAt: new Date(Date.parse("2026-12-22T12:00:00.000Z") + input.durationDays * 86_400_000).toISOString(), input };
    mem.ballots.push(b);
    return { ok: true, ballot: b };
  },
  openBallotFor: async (_pool: unknown, subjectType: string, subjectRef: string) => mem.ballots.find((b) => b.subjectType === subjectType && b.subjectRef === subjectRef && b.status === "open") ?? null,
  closeBallot: async (_pool: unknown, input: any) => {
    const b = mem.ballots.find((x) => x.id === input.ballotId);
    if (!b || b.status !== "open") return { ok: false, error: "closed" };
    b.status = "failed";
    mem.closed.push(input);
    return { ok: true, ballot: b };
  },
}));

const lib = await import("./crowdpoolNotice");
const { NOTICE_SYSTEM } = await import("../../shared/crowdpoolNotice");
const { SUBJECTS_ABOUT_A_MEMBER } = await import("../repos/ballotWords");

const T0 = new Date("2026-12-22T12:00:00.000Z");
const DAY = 86_400_000;
let clock = T0;
let governance: "off" | "preview" | "members" | "public" = "members";
const told: any[] = [];
const vote = {
  governanceLifecycle: () => governance,
  ballotSetup: async () => ({ method: "consensus" as const, dials: { unityPct: 80, quorumPct: 30 }, snapshot: { mode: "token", token: "voice" } as any, tokenProblem: null, electorate: ["u-steward", "u-partner", "u-a", "u-b", "u-c"].map((userId) => ({ userId, weight: 9 })), durationDays: 3 }),
  notifyRoll: async (b: { id: string }, input: any) => (told.push({ ballot: b.id, ...input }), 2),
};
const deps = () => ({ pool: {} as any, now: () => clock, stopVote: vote });
const campaign = (over: Record<string, unknown> = {}) =>
  ({ id: "cp-1", title: "Seed houses", status: "open", test: false, table: { tokensPerUnit: 1, guides: {}, cashVoicePct: 10 }, settings: { lots: [{ id: "a1", label: "Riverside 1", categoryId: "cat-a", minimumMinor: null, placeRef: null }], categories: [{ id: "cat-a", label: "A", minimumMinor: 50_000_00 }] }, ...over }) as any;
const rec = (over: Record<string, unknown> = {}, holders: any[] = [{ ref: "self", userId: "u-steward", emailKey: null }, { ref: "h2", userId: null, emailKey: "partner@example.test" }]) =>
  ({ userId: "u-steward", emailKey: "sam@example.test", offer: { id: "co-1", campaignId: "cp-1", state: "submitted", seatKind: "household", place: { kind: "seat" }, parts: [{ id: "g1", kind: "equipment", unit: "tractor", statedValueMinor: 1_000_000 }], ...over }, holders }) as any;
const words = { campaignTitle: "Seed houses", stewardFirst: "Sam", people: 2, totalWords: "$10,000.00", kindWords: ["equipment $10,000.00"], lot: null, ruleSentence: "At least 1 of 3 vote, and more say yes than no." };
const open = (over: { campaign?: any; rec?: any; lotId?: string | null; by?: string } = {}) => {
  const [c, r] = [over.campaign ?? campaign(), over.rec ?? rec()];
  mem.locked = { campaign: c, rec: r };
  return lib.openOfferNotice(deps(), { campaign: c, rec: r, by: over.by ?? "u-steward", lotId: over.lotId ?? null, words });
};
const allows = (act: any, over: { campaign?: any; rec?: any } = {}) => lib.noticeAllows({} as any, { campaign: over.campaign ?? campaign(), rec: over.rec ?? rec(), by: "u-steward", act, now: clock });
const SHORTLIST = { act: "shortlist" as const, lotId: null };
const closer = lib.crowdpoolNoticeCloser(() => ({ pool: {} as any, now: () => clock, governanceLifecycle: () => governance }));
const ballotOf = (n: number) => mem.ballots[n]!;

beforeEach(() => {
  mem.rows.length = 0;
  mem.ballots.length = 0;
  mem.closed.length = 0;
  mem.emails.clear();
  mem.refuseBallot = null;
  mem.changeUnderLock = null;
  mem.goneUnderLock = null;
  told.length = 0;
  governance = "members";
  clock = T0;
});

describe("K49 point 1: one notice an offer, opened on purpose, one vote, one bell", () => {
  it("opens one notice and one vote; pressing again answers the same notice and rings nobody twice", async () => {
    expect(await open()).toMatchObject({ ok: true, opened: true, notice: { offerId: "co-1", ballotId: "b-1" } });
    expect(await open()).toMatchObject({ ok: true, opened: false, notice: { id: mem.rows[0].id } });
    expect([mem.rows.length, mem.ballots.length, told.length]).toEqual([1, 1, 1]);
    expect(told[0]).toMatchObject({ type: "ballot_opened", keySuffix: "open", words: { key: "roll.crowdpoolNotice", params: { stewardFirst: "Sam", campaignTitle: "Seed houses", voteDays: 7 } } });
  });
});

describe("K50 finding 4: the notice is written under the campaign's lock and the offer's", () => {
  it("an offer that changed between the words' read and the lock opens nothing: no notice, no vote, no bell", async () => {
    mem.changeUnderLock = (r) => ({ ...r, offer: { ...r.offer, parts: [{ ...r.offer.parts[0], statedValueMinor: 2_000_000 }] } });
    expect(await open()).toEqual({ ok: false, code: "NOTICE_WORDS_CHANGED" });
    expect([mem.rows.length, mem.ballots.length, told.length]).toEqual([0, 0, 0]);
  });

  it("a campaign or an offer a removal took meanwhile writes nothing, and says which", async () => {
    for (const gone of ["campaign", "offer"] as const) {
      mem.goneUnderLock = gone;
      expect(await open()).toEqual({ ok: false, code: "GONE", gone });
    }
    expect([mem.rows.length, mem.ballots.length, told.length]).toEqual([0, 0, 0]);
  });
});

describe("K49 points 6 and 7 (H6): who votes, and how it is counted", () => {
  it("leaves out everyone the offer names, by account AND by address, one person one vote, more yes than no at the lower turnout", async () => {
    mem.emails.set("u-a", "partner@example.test");
    await open();
    const input = ballotOf(0).input;
    // u-steward by account, u-a by the address the offer names (a holder with no account); u-partner is just a member.
    expect(input.electorate).toEqual([{ userId: "u-partner", weight: 1 }, { userId: "u-b", weight: 1 }, { userId: "u-c", weight: 1 }]);
    expect(told[0].roll).toEqual(["u-partner", "u-b", "u-c"]);
    expect([input.method, input.weightMode, input.quorumPct, input.durationDays, input.openedBy, input.quorumFallback, input.timing]).toEqual(["majority", "equal", 20, 7, NOTICE_SYSTEM, false, "at_acceptance"]);
    // The words say the rule as the roll stands at the open.
    expect(input.docMarkdown).toContain("At least 1 of 3 vote, and more say yes than no.");
  });

  it("refuses to open when nobody who is not named can vote", async () => {
    const everyone = rec({}, ["u-steward", "u-partner", "u-a", "u-b", "u-c"].map((userId, i) => ({ ref: `h${i}`, userId, emailKey: null })));
    expect(await open({ rec: everyone })).toMatchObject({ ok: false, code: "NOTICE_UNAVAILABLE" });
    expect(mem.rows[0]).toMatchObject({ state: "ended", endReason: "no-vote" });
  });
});

describe("K49 point 4 (H3): a stop is final for that person in that campaign", () => {
  it("whatever they change or resend: no second notice, no second vote, and every press answers NOTICE_STOPPED", async () => {
    await open();
    await closer.settle(ballotOf(0), "passed", "", "sys");
    await closer.execute!(ballotOf(0), "sys");
    expect(mem.rows[0].state).toBe("stopped");
    const edited = rec({ id: "co-2", parts: [{ id: "g1", kind: "equipment", unit: "tractor.", statedValueMinor: 999_999 }] });
    expect(await open({ rec: edited })).toMatchObject({ ok: false, code: "NOTICE_STOPPED" });
    expect(await allows(SHORTLIST, { rec: edited })).toMatchObject({ ok: false, code: "NOTICE_STOPPED" });
    expect(mem.ballots).toHaveLength(1);
    // Another campaign, or another steward, is not stopped by it.
    expect(await open({ campaign: campaign({ id: "cp-2" }), rec: rec({ id: "co-3", campaignId: "cp-2" }) })).toMatchObject({ ok: true, opened: true });
  });
});

describe("K49 point 8 (H4): members must be able to vote", () => {
  it("opens nothing while governance is in preview or off", async () => {
    for (const lc of ["preview", "off"] as const) {
      governance = lc;
      expect(await open()).toMatchObject({ ok: false, code: "NOTICE_UNAVAILABLE", why: "voting is not open to members in this village" });
    }
    expect(mem.rows).toHaveLength(0);
  });

  it("governance switched below members ends every running notice, closes its vote as the system, and tells the roll", async () => {
    await open();
    governance = "preview";
    expect(await lib.endNoticesIfVotingClosed({} as any, vote, clock)).toBe(1);
    expect(mem.rows[0]).toMatchObject({ state: "ended", endReason: "vote-unlanded" });
    expect(mem.closed).toEqual([expect.objectContaining({ ballotId: "b-1", closedBy: NOTICE_SYSTEM, closerMayCloseEarly: true })]);
    expect(told.at(-1)).toMatchObject({ words: { key: "roll.crowdpoolNoticeEnded", params: {} } });
  });

  it("and at the close: a vote that closes with governance below members ends the notice, whatever it said", async () => {
    await open();
    governance = "preview";
    await closer.settle(ballotOf(0), "failed", "", "sys");
    expect(mem.rows[0]).toMatchObject({ state: "ended", endReason: "vote-unlanded" });
    await closer.execute!(ballotOf(0), "sys");
    expect(mem.rows[0].state).toBe("ended");
  });
});

describe("K49 points 2 and 3 (H5, M5): what a passed notice lets go ahead, and for how long", () => {
  const pass = async (lotId: string | null = null) => {
    await open({ lotId, rec: lotId ? rec({ place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1"], assignedLotId: null } }) : undefined });
    await closer.settle(ballotOf(0), "no_quorum", "", "sys");
    clock = new Date(T0.getTime() + 7 * DAY);
  };

  it("none, running, passed: NOTICE_NEEDED, NOTICE_RUNNING, then the act goes ahead, and again, with no claim to spend", async () => {
    expect(await allows(SHORTLIST)).toMatchObject({ ok: false, code: "NOTICE_NEEDED" });
    await open();
    expect(await allows(SHORTLIST)).toMatchObject({ ok: false, code: "NOTICE_RUNNING" });
    await closer.settle(ballotOf(0), "failed", "", "sys");
    // Closed early: the days are what the members were promised.
    expect(await allows(SHORTLIST)).toMatchObject({ ok: false, code: "NOTICE_RUNNING" });
    clock = new Date(T0.getTime() + 7 * DAY);
    expect(await allows(SHORTLIST)).toEqual({ ok: true });
    // An act refused by another rule spends nothing: the next press is judged the same (M5).
    expect(await allows({ act: "value", valueMinor: 900_000, ceilingMinor: 1_000_000, needsSecondKey: false })).toEqual({ ok: true });
    expect(mem.rows[0].state).toBe("passed");
  });

  it("only on the lot it names; another lot, a waitlist position, a decline are somebody else's (NOTICE_NOT_COVERED)", async () => {
    await pass("a1");
    const lotRec = rec({ place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1"], assignedLotId: null } });
    expect(await allows({ act: "shortlist", lotId: "a1" }, { rec: lotRec })).toEqual({ ok: true });
    expect(await allows({ act: "accept", lotId: "a3" }, { rec: lotRec })).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED" });
    expect(await allows({ act: "waitlist", positionAsked: true }, { rec: lotRec })).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED" });
    expect(await allows({ act: "other" }, { rec: lotRec })).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED" });
  });

  it("a press no notice could cover never points to the panel, with or without one", async () => {
    expect(await allows({ act: "other" })).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED", notice: null });
    expect(await allows({ act: "value", valueMinor: null, ceilingMinor: 1_000_000, needsSecondKey: false })).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED" });
  });

  it("expires 30 days after its vote closed: accept all 60 days later is not covered", async () => {
    await pass();
    clock = new Date(T0.getTime() + (7 + 30) * DAY);
    expect(await allows({ act: "accept", lotId: null })).toMatchObject({ ok: false, code: "NOTICE_NEEDED" });
    expect(mem.rows[0].state).toBe("expired");
  });

  it("ends when the rate, the named lot's row or the category's minimum moves under it (offer-changed)", async () => {
    await pass("a1");
    const lotRec = rec({ place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1"], assignedLotId: null } });
    expect(await allows({ act: "shortlist", lotId: "a1" }, { rec: lotRec, campaign: campaign({ table: { tokensPerUnit: 2, guides: {}, cashVoicePct: 10 } }) })).toMatchObject({ ok: false, code: "NOTICE_NEEDED" });
    expect(mem.rows[0]).toMatchObject({ state: "ended", endReason: "offer-changed" });
  });
});

describe("K49 point 11 (M4): a half-opened notice heals", () => {
  it("adopts the open vote that names it after 5 minutes, or ends", async () => {
    mem.refuseBallot = "the engine fell over";
    await open();
    mem.refuseBallot = null;
    // As a crash between the row and the vote would leave it: open, no vote.
    Object.assign(mem.rows[0], { state: "open", endReason: null, liveKey: "co-1", ballotId: null });
    mem.ballots.push({ id: "b-orphan", subjectType: "crowdpool_notice", subjectRef: `u-steward@${mem.rows[0].id}`, status: "open", closesAt: new Date(T0.getTime() + 7 * DAY).toISOString() });
    clock = new Date(T0.getTime() + 4 * 60 * 1000);
    expect(await allows(SHORTLIST)).toMatchObject({ code: "NOTICE_RUNNING" });
    expect(mem.rows[0].ballotId).toBeNull();
    clock = new Date(T0.getTime() + 6 * 60 * 1000);
    expect(await allows(SHORTLIST)).toMatchObject({ code: "NOTICE_RUNNING" });
    expect(mem.rows[0].ballotId).toBe("b-orphan");
    // With no vote to adopt, it ends, and the press may ask again.
    mem.rows[0].ballotId = null;
    mem.ballots.length = 0;
    expect(await allows(SHORTLIST)).toMatchObject({ code: "NOTICE_NEEDED" });
    expect(mem.rows[0]).toMatchObject({ state: "ended", endReason: "no-vote" });
  });
});

describe("K49 point 13 (H7, M7): the words", () => {
  it("plain text, a title that asks, the first name only, counts and totals, and no claim about who else holds the power", () => {
    const w = lib.noticeWords({ ...words, campaignTitle: "Seed\nhouses", lot: { id: "a1", label: "Riverside 1", minimumWords: "$50,000.00" } });
    expect(w.title).toBe("Stop Sam from answering their own offer?");
    expect(w.doc).not.toContain("**");
    expect(w.doc).toContain('"Seed houses": Sam holds the power');
    expect(w.doc).toContain("The offer names 2 people. Its total value is $10,000.00: equipment $10,000.00. It asks for lot a1");
    expect(w.doc).toContain('"Stop it" stops it for good in this campaign. "Let it go ahead", a tie, or too few votes let it go ahead');
    expect(w.doc).not.toMatch(/nobody else holds|takes up the power|another holder/i);
  });

  it("names the steward in the vote's reference, so erasure finds the vote by the person it is about", async () => {
    await open();
    expect(ballotOf(0).subjectRef).toBe(`u-steward@${mem.rows[0].id}`);
    expect(SUBJECTS_ABOUT_A_MEMBER).toContain("crowdpool_notice");
  });
});

describe("K49: the closer", () => {
  it("carried stops it, run twice changes nothing, and only the notice's own vote moves it", async () => {
    await open();
    expect(await closer.execute!({ id: "b-other", subjectRef: ballotOf(0).subjectRef } as any, "sys")).toMatchObject({ applied: [] });
    expect(mem.rows[0].state).toBe("open");
    expect(await closer.execute!(ballotOf(0), "sys")).toMatchObject({ applied: [`crowdpool_notice:${mem.rows[0].id}:stopped`] });
    expect(await closer.execute!(ballotOf(0), "sys")).toMatchObject({ applied: [], held: "the notice had already ended" });
  });
});
