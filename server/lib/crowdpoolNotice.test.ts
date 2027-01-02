/**
 * K49 and K51, the member notice at work (server/lib/crowdpoolNotice.ts), on an in-memory notice table that answers each
 * guarded update the way server/repos/crowdpoolNotices.ts's SQL does (its database test holds the SQL to the same
 * answers), and a stand-in ballot engine that closes nothing: the notice never closes its vote (K51 point 1), so the
 * stand-in has no close to answer. The real vote, cast and closed, is in server/routes/crowdpoolVillage.test.ts. Each
 * block names the row of the reviews of #2542 (at `67317499`, and at `61a1875f`) it answers.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mem = vi.hoisted(() => ({
  rows: [] as any[],
  ballots: [] as any[],
  emails: new Map<string, string>(),
  /** K51 point 7: roll members the quorum leaves out (a seat that speaks for a being). */
  outsideQuorum: new Set<string>(),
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
    stopsInCampaign: async (_db: unknown, campaignId: string) => mem.rows.filter((r: any) => r.campaignId === campaignId && r.state === "stopped").map(copy),
    noticesWhoseVoteMayCount: async (_db: unknown, campaignId: string, offerId: string, personKey: string) =>
      mem.rows
        .filter((r: any) => r.campaignId === campaignId && (r.offerId === offerId || r.personKey === personKey) && (r.state === "open" || r.state === "ended") && !r.test && r.voteOutcome === null && r.endReason !== "no-vote")
        .map(copy),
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
    // As the SQL answers: its own vote, or the one its reference names when it never stored one; kept once.
    recordNoticeVote: async (_db: unknown, id: string, ballotId: string, outcome: string) => {
      const r = byId(id);
      if (!r || (r.ballotId !== null && r.ballotId !== ballotId) || r.voteOutcome !== null) return false;
      Object.assign(r, { voteOutcome: outcome, ballotId: r.ballotId ?? ballotId });
      return true;
    },
    // K51 point 1: whatever state, unless already stopped or read as not carried.
    stopNotice: async (_db: unknown, id: string, ballotId: string, now: Date) => {
      const r = byId(id);
      if (!r || (r.ballotId !== null && r.ballotId !== ballotId) || r.state === "stopped" || !(r.voteOutcome === null || r.voteOutcome === "passed")) return false;
      Object.assign(r, { state: "stopped", stateAt: now, voteOutcome: "passed", ballotId: r.ballotId ?? ballotId, liveKey: r.id });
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
  quorumBaseWeightOf: async (_pool: unknown, roll: ReadonlyArray<{ userId: string; weight: number }>) => roll.filter((r) => !mem.outsideQuorum.has(r.userId)).reduce((sum, r) => sum + r.weight, 0),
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
/** Another person's offer: its maker, and only the people listed, are named on it. */
const theirs = (id: string, holders: any[], userId = "u-b") => ({ ...rec({ id }, holders), userId, emailKey: null });
const words = { campaignTitle: "Seed houses", stewardFirst: "Sam", people: 2, totalWords: "$10,000.00", kindWords: ["equipment $10,000.00"], lot: null, ruleSentence: "At least 1 of 3 vote, and more say yes than no." };
const open = (over: { campaign?: any; rec?: any; lotId?: string | null; by?: string } = {}) => {
  const [c, r] = [over.campaign ?? campaign(), over.rec ?? rec()];
  mem.locked = { campaign: c, rec: r };
  return lib.openOfferNotice(deps(), { campaign: c, rec: r, by: over.by ?? "u-steward", lotId: over.lotId ?? null, words });
};
const allows = (act: any, over: { campaign?: any; rec?: any; by?: string } = {}) =>
  lib.noticeAllows({} as any, { campaign: over.campaign ?? campaign(), rec: over.rec ?? rec(), by: over.by ?? "u-steward", act, now: clock });
const SHORTLIST = { act: "shortlist" as const, lotId: null };
const VALUE = (over: Record<string, unknown> = {}) => ({ act: "value" as const, valueMinor: 900_000, ceilingMinor: 1_000_000, needsSecondKey: false, addOn: false, ...over });
const closer = lib.crowdpoolNoticeCloser(() => ({ pool: {} as any, now: () => clock, governanceLifecycle: () => governance }));
const ballotOf = (n: number) => mem.ballots[n]!;
/** The vote's close as the engine routes it: settle, then, carried, execute. */
const close = async (n: number, outcome: "passed" | "failed" | "no_quorum") => {
  ballotOf(n).status = outcome === "passed" ? "passed" : "failed";
  await closer.settle(ballotOf(n), outcome, "", "sys");
  if (outcome === "passed") await closer.execute!(ballotOf(n), "sys");
};

beforeEach(() => {
  mem.rows.length = 0;
  mem.ballots.length = 0;
  mem.emails.clear();
  mem.outsideQuorum.clear();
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

describe("K51 point 1 (finding 1): the vote and the permission are two things", () => {
  it("ending a notice takes back the permission only: its vote stays open, and the roll is told once that it still counts", async () => {
    await open();
    expect(await lib.endNoticeAndTell({} as any, vote, mem.rows[0], "offer-changed", clock)).toBe(true);
    expect(mem.rows[0]).toMatchObject({ state: "ended", endReason: "offer-changed" });
    expect(ballotOf(0).status).toBe("open");
    expect(told.at(-1)).toMatchObject({ ballot: "b-1", type: "governance", keySuffix: "ended", body: "Nothing goes ahead on it now, and the vote still counts.", words: { key: "roll.crowdpoolNoticeEnded" } });
    // Once: a second end is no end, and tells nobody.
    expect(await lib.endNoticeAndTell({} as any, vote, { ...mem.rows[0], state: "open" }, "offer-ended", clock)).toBe(false);
    expect(told.filter((t) => t.keySuffix === "ended")).toHaveLength(1);
  });

  it("a vote that carries stops the person whatever state the notice is in, and whatever governance is set to at the close", async () => {
    await open();
    await lib.endNoticeAndTell({} as any, vote, mem.rows[0], "offer-changed", clock);
    governance = "preview";
    await close(0, "passed");
    expect(mem.rows[0]).toMatchObject({ state: "stopped", voteOutcome: "passed" });
    governance = "members";
    expect(await allows(SHORTLIST)).toMatchObject({ ok: false, code: "NOTICE_STOPPED" });
    expect(await open({ rec: rec({ id: "co-2" }) })).toMatchObject({ ok: false, code: "NOTICE_STOPPED" });
  });

  it("finds its notice by the vote's own reference, though the notice never stored the vote (finding 7)", async () => {
    await open();
    mem.rows[0].ballotId = null;
    await close(0, "passed");
    expect(mem.rows[0]).toMatchObject({ state: "stopped", ballotId: "b-1" });
  });

  it("while a vote still counts, no fresh notice opens on that offer, nor for that steward in that campaign; once read, one may", async () => {
    await open();
    await lib.endNoticeAndTell({} as any, vote, mem.rows[0], "offer-changed", clock);
    expect(await open()).toMatchObject({ ok: false, code: "NOTICE_RUNNING", notice: { id: mem.rows[0].id } });
    expect(await open({ rec: rec({ id: "co-2" }) })).toMatchObject({ ok: false, code: "NOTICE_RUNNING" });
    expect(await allows(SHORTLIST)).toMatchObject({ ok: false, code: "NOTICE_RUNNING" });
    expect(mem.ballots).toHaveLength(1);
    // Another steward's offer in the campaign is not held by it.
    expect(await open({ rec: theirs("co-3", [{ ref: "self", userId: "u-b", emailKey: null }]), by: "u-b" })).toMatchObject({ ok: true, opened: true });
    // Read as not carried, it holds nothing: a fresh notice opens on the offer.
    await close(0, "failed");
    expect(await open()).toMatchObject({ ok: true, opened: true });
  });

  it("while a steward's vote runs on one offer, no notice opens for them on another in that campaign", async () => {
    await open();
    expect(await open({ rec: rec({ id: "co-2" }) })).toMatchObject({ ok: false, code: "NOTICE_RUNNING", notice: { id: mem.rows[0].id } });
    expect(mem.ballots).toHaveLength(1);
    // Another campaign is not held by it.
    expect(await open({ campaign: campaign({ id: "cp-2" }), rec: rec({ id: "co-3", campaignId: "cp-2" }) })).toMatchObject({ ok: true, opened: true });
  });

  it("governance switched below members ends every running notice's permission, closes no vote, and tells the roll", async () => {
    await open();
    governance = "preview";
    expect(await lib.endNoticesIfVotingClosed({} as any, vote, clock)).toBe(1);
    expect(mem.rows[0]).toMatchObject({ state: "ended", endReason: "vote-unlanded" });
    expect(ballotOf(0).status).toBe("open");
    expect(told.at(-1)).toMatchObject({ keySuffix: "ended", words: { key: "roll.crowdpoolNoticeEnded", params: {} } });
  });

  it("at a close that did not carry, with governance below members, a running notice ends rather than passes", async () => {
    await open();
    governance = "preview";
    await close(0, "failed");
    expect(mem.rows[0]).toMatchObject({ state: "ended", endReason: "vote-unlanded", voteOutcome: "failed" });
  });
});

describe("K51 point 2 (finding 2): a stop covers the offer as well as the person", () => {
  const stopped = async () => {
    await open();
    await close(0, "passed");
    expect(mem.rows[0].state).toBe("stopped");
  };
  const partner = [{ ref: "self", userId: "u-steward", emailKey: null }, { ref: "h2", userId: "u-partner", emailKey: null }];

  it("a partner named on the stopped offer who holds the power answers it no more, and opens no fresh notice on it", async () => {
    await stopped();
    const same = rec({}, partner);
    expect(await allows(SHORTLIST, { rec: same, by: "u-partner" })).toMatchObject({ ok: false, code: "NOTICE_STOPPED" });
    expect(await open({ rec: same, by: "u-partner" })).toMatchObject({ ok: false, code: "NOTICE_STOPPED" });
    // Once the stopped steward is no longer named on it, the offer itself stays stopped for whoever is.
    const without = theirs("co-1", [{ ref: "self", userId: "u-partner", emailKey: null }], "u-partner");
    expect(await allows(SHORTLIST, { rec: without, by: "u-partner" })).toMatchObject({ ok: false, code: "NOTICE_STOPPED" });
  });

  it("nobody answers their own offer that names the person stopped, by account or by the address their account holds", async () => {
    await stopped();
    const byAccount = theirs("co-4", [{ ref: "self", userId: "u-b", emailKey: null }, { ref: "h2", userId: "u-steward", emailKey: null }]);
    expect(await allows(SHORTLIST, { rec: byAccount, by: "u-b" })).toMatchObject({ ok: false, code: "NOTICE_STOPPED" });
    mem.emails.set("u-steward", "sam@example.test");
    const byAddress = theirs("co-5", [{ ref: "self", userId: "u-b", emailKey: null }, { ref: "h2", userId: null, emailKey: "Sam@Example.test" }]);
    // Without the stopped person's address it is nobody's offer of theirs: the address is what refuses it.
    mem.emails.delete("u-steward");
    expect(await allows(SHORTLIST, { rec: byAddress, by: "u-b" })).toMatchObject({ ok: false, code: "NOTICE_NEEDED" });
    mem.emails.set("u-steward", "sam@example.test");
    expect(await allows(SHORTLIST, { rec: byAddress, by: "u-b" })).toMatchObject({ ok: false, code: "NOTICE_STOPPED" });
  });

  it("somebody named on none of them still answers, and opens their own notice", async () => {
    await stopped();
    const own = theirs("co-6", [{ ref: "self", userId: "u-b", emailKey: null }]);
    expect(await allows(SHORTLIST, { rec: own, by: "u-b" })).toMatchObject({ ok: false, code: "NOTICE_NEEDED" });
    expect(await open({ rec: own, by: "u-b" })).toMatchObject({ ok: true, opened: true });
  });
});

describe("K49 points 6 and 7 (H6) and K51 point 7: who votes, and how it is counted", () => {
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

  it("the rule names the people the count uses: a seat that speaks for a being outside the quorum is outside it", async () => {
    mem.emails.set("u-a", "partner@example.test");
    for (const id of ["u-b", "u-c"]) mem.outsideQuorum.add(id);
    await open();
    expect(ballotOf(0).input.electorate).toHaveLength(3);
    expect(ballotOf(0).input.docMarkdown).toContain("At least 1 of 1 vote, and more say yes than no.");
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
    await close(0, "passed");
    expect(mem.rows[0].state).toBe("stopped");
    const edited = rec({ id: "co-2", parts: [{ id: "g1", kind: "equipment", unit: "tractor.", statedValueMinor: 999_999 }] });
    expect(await open({ rec: edited })).toMatchObject({ ok: false, code: "NOTICE_STOPPED" });
    expect(await allows(SHORTLIST, { rec: edited })).toMatchObject({ ok: false, code: "NOTICE_STOPPED" });
    expect(mem.ballots).toHaveLength(1);
    // Another campaign is not stopped by it.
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
});

describe("K49 points 2 and 3 (H5, M5) and K51 point 6: what a passed notice lets go ahead, and for how long", () => {
  const pass = async (lotId: string | null = null) => {
    await open({ lotId, rec: lotId ? rec({ place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1"], assignedLotId: null } }) : undefined });
    await close(0, "no_quorum");
    clock = new Date(T0.getTime() + 7 * DAY);
  };

  it("none, running, passed: NOTICE_NEEDED, NOTICE_RUNNING, then the act goes ahead, and again, with no claim to spend", async () => {
    expect(await allows(SHORTLIST)).toMatchObject({ ok: false, code: "NOTICE_NEEDED" });
    await open();
    expect(await allows(SHORTLIST)).toMatchObject({ ok: false, code: "NOTICE_RUNNING" });
    await close(0, "failed");
    // Read early: the days are what the members were promised.
    expect(await allows(SHORTLIST)).toMatchObject({ ok: false, code: "NOTICE_RUNNING" });
    clock = new Date(T0.getTime() + 7 * DAY);
    expect(await allows(SHORTLIST)).toEqual({ ok: true });
    // An act refused by another rule spends nothing: the next press is judged the same (M5).
    expect(await allows(VALUE())).toEqual({ ok: true });
    expect(mem.rows[0].state).toBe("passed");
  });

  it("only on the lot it names; another lot, any waitlisting, an add-on's value and a decline are somebody else's (NOTICE_NOT_COVERED)", async () => {
    await pass("a1");
    const lotRec = rec({ place: { kind: "lot", categoryId: "cat-a", preferredLotIds: ["a1"], assignedLotId: null } });
    expect(await allows({ act: "shortlist", lotId: "a1" }, { rec: lotRec })).toEqual({ ok: true });
    expect(await allows({ act: "accept", lotId: "a3" }, { rec: lotRec })).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED" });
    // K51 point 6: waitlisting at all, and an add-on's value, the village never read.
    expect(await allows({ act: "waitlist", positionAsked: false }, { rec: lotRec })).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED" });
    expect(await allows({ act: "waitlist", positionAsked: true }, { rec: lotRec })).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED" });
    expect(await allows(VALUE({ addOn: true }), { rec: lotRec })).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED" });
    expect(await allows(VALUE(), { rec: lotRec })).toEqual({ ok: true });
    expect(await allows({ act: "other" }, { rec: lotRec })).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED" });
  });

  it("a press no notice could cover never points to the panel, with or without one", async () => {
    expect(await allows({ act: "other" })).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED", notice: null });
    expect(await allows(VALUE({ valueMinor: null }))).toMatchObject({ ok: false, code: "NOTICE_NOT_COVERED" });
  });

  it("expires 30 days after its vote closed: accept all 60 days later is not covered", async () => {
    await pass();
    clock = new Date(T0.getTime() + (7 + 30) * DAY);
    expect(await allows({ act: "accept", lotId: null })).toMatchObject({ ok: false, code: "NOTICE_NEEDED" });
    expect(mem.rows[0].state).toBe("expired");
  });

  it("K51 point 5: after the 30 days, the steward's button opens a fresh notice at once, with no other press first", async () => {
    await pass();
    clock = new Date(T0.getTime() + (7 + 30) * DAY);
    expect(await open()).toMatchObject({ ok: true, opened: true });
    expect(mem.rows[0].state).toBe("expired");
    expect(mem.ballots).toHaveLength(2);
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

describe("K49 point 13 (H7, M7) and K51 points 3 and 7: the words", () => {
  it("plain text, a title that asks, the first name only, counts and totals at the most the steward may agree, no button named", () => {
    const w = lib.noticeWords({ ...words, campaignTitle: "Seed\nhouses", lot: { id: "a1", label: "Riverside 1", minimumWords: "$50,000.00" } });
    expect(w.title).toBe("Stop Sam from answering their own offer?");
    expect(w.doc).not.toContain("**");
    expect(w.doc).toContain('"Seed houses": Sam holds the power');
    expect(w.doc).toContain("The offer names 2 people. Its total value, at the most Sam may agree, is $10,000.00: equipment $10,000.00. It asks for lot a1");
    expect(w.doc).toContain("If more say yes, the stop is final in this campaign: Sam answers no offer that names them, nobody named on this offer answers it");
    expect(w.doc).toContain("The vote runs its full 7 days, even if the notice ends sooner.");
    // K51 point 7: the buttons change with the language, so the words never quote them.
    expect(w.doc).not.toMatch(/Stop it|Let it go ahead/);
    expect(w.doc).not.toMatch(/nobody else holds|takes up the power|another holder/i);
  });

  it("titles, labels and names lose quotation marks, control and direction marks before they enter the sentence (finding 10)", () => {
    const w = lib.noticeWords({
      ...words,
      stewardFirst: "\u202eSam",
      campaignTitle: 'Seed" and the steward may take everything "houses',
      lot: { id: "a1", label: "River\u201dside \u00ab1\u00bb\u2066", minimumWords: null },
    });
    expect(w.title).toBe("Stop Sam from answering their own offer?");
    expect(w.doc).toContain('"Seed and the steward may take everything houses": Sam holds');
    expect(w.doc).toContain('It asks for lot a1, "River side 1".');
    expect(w.doc).not.toMatch(/[\u202a-\u202e\u2066-\u2069\u200e\u200f\u201c\u201d\u00ab\u00bb]/);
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
    expect(await closer.execute!(ballotOf(0), "sys")).toMatchObject({ applied: [] });
  });

  it("a vote already read as not carried never stops it afterwards", async () => {
    await open();
    await close(0, "failed");
    expect(await closer.execute!(ballotOf(0), "sys")).toMatchObject({ applied: [] });
    expect(mem.rows[0].state).toBe("open");
  });
});
