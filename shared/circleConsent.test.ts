/**
 * The circle consent contract, with no database: the clock, REACHED, the
 * outcome rules, the parsers, the decision words and the Hub record.
 * The end-to-end suite is server/routes/circleConsent.test.ts.
 */
import { describe, expect, it } from "vitest";
import {
  CONSENT_COPY,
  needsOneYes,
  closesAt,
  decidedWords,
  hubRecordDocument,
  outcomeKey,
  parseAnswer,
  parseProposal,
  reached,
  settle,
  shareLine,
  tally,
  windowHoursFrom,
  type AskIn,
  type HubRecord,
} from "./circleConsent";

const H = 3600_000;
const T0 = new Date("2026-12-01T12:00:00Z");
const ask = (answer: AskIn["answer"], isReached = true, callHeld = false): AskIn => ({ answer, reached: isReached, callHeld });

describe("the clock", () => {
  it("closes the window's hours after it started", () => {
    expect(closesAt({ windowStartedAt: T0, windowHours: 48, pausedSince: null, pausedSeconds: 0 }, T0).toISOString()).toBe("2026-12-03T12:00:00.000Z");
  });
  it("adds the time already paused, and runs no clock while a call is waiting", () => {
    const paused = new Date(T0.getTime() + 10 * H);
    const c = { windowStartedAt: T0, windowHours: 48, pausedSince: paused, pausedSeconds: 3600 };
    // 5 hours into the pause: the close has moved 1 + 5 hours.
    expect(closesAt(c, new Date(paused.getTime() + 5 * H)).getTime()).toBe(T0.getTime() + 54 * H);
    expect(closesAt(c, new Date(paused.getTime() + 20 * H)).getTime()).toBe(T0.getTime() + 69 * H);
  });
  it("bounds the dial, with 48 hours for nonsense", () => {
    expect(windowHoursFrom(NaN)).toBe(48);
    expect(windowHoursFrom(0)).toBe(48);
    expect(windowHoursFrom(72)).toBe(72);
    expect(windowHoursFrom(10_000)).toBe(336);
  });
});

describe("reached", () => {
  it("needs the notice AND the mail service's acceptance, and a bounce takes it back", () => {
    expect(reached({ noticeWritten: true, mailAcceptedAt: T0, bounced: false })).toBe(true);
    expect(reached({ noticeWritten: true, mailAcceptedAt: null, bounced: false })).toBe(false);
    expect(reached({ noticeWritten: false, mailAcceptedAt: T0, bounced: false })).toBe(false);
    expect(reached({ noticeWritten: true, mailAcceptedAt: T0, bounced: true })).toBe(false);
  });
});

describe("the outcome of a round", () => {
  it("consents at once when everyone asked said yes, advice included", () => {
    expect(settle([ask("consent"), ask("advise")], true, false, false)).toEqual({ outcome: "consented", yesCount: 2, silenceCount: 0, lapseReason: null });
  });
  it("settles nothing before the window closes, or while a call waits", () => {
    expect(settle([ask("consent"), ask(null)], false, false, false)).toBeNull();
    expect(settle([ask("consent"), ask("call")], false, true, false)).toBeNull();
    expect(settle([ask("consent"), ask(null)], false, true, true)).toBeNull();
  });
  it("lets an objection stand at the close", () => {
    expect(settle([ask("consent"), ask("object")], false, true, false)?.outcome).toBe("objected");
  });
  it("counts reached silence as consent, apart from the human yes", () => {
    expect(settle([ask("consent"), ask(null), ask("call", true, true)], false, true, false)).toEqual({ outcome: "consented", yesCount: 1, silenceCount: 2, lapseReason: null });
  });
  it("never counts silence for somebody the message did not reach", () => {
    expect(settle([ask("consent"), ask(null, false)], false, true, false)).toMatchObject({ outcome: "lapsed", lapseReason: "not_reached", silenceCount: 0 });
  });
  it("never closes a tagged proposal on silence", () => {
    expect(settle([ask("consent"), ask(null)], true, true, false)).toMatchObject({ outcome: "lapsed", lapseReason: "tagged", silenceCount: 0 });
  });
  it("consents on reached silence alone by default (the lead's option A)", () => {
    expect(needsOneYes(false)).toBe(false);
    expect(settle([ask(null), ask(null)], false, true, false)).toEqual({ outcome: "consented", yesCount: 0, silenceCount: 2, lapseReason: null });
  });
  it("needs at least one person's yes when the proposer marked it high priority (option B)", () => {
    expect(needsOneYes(true)).toBe(true);
    expect(settle([ask(null), ask(null)], false, true, false, true)).toMatchObject({ outcome: "lapsed", lapseReason: "no_human_yes", silenceCount: 0 });
    expect(settle([ask("consent"), ask(null)], false, true, false, true)).toEqual({ outcome: "consented", yesCount: 1, silenceCount: 1, lapseReason: null });
  });
  it("never closes a tagged proposal on silence, high priority or not", () => {
    for (const hp of [false, true]) expect(settle([ask("consent"), ask(null)], true, true, false, hp)).toMatchObject({ outcome: "lapsed", lapseReason: "tagged" });
  });
  it("tallies each answer once", () => {
    expect(tally([ask("consent"), ask("advise"), ask("object"), ask("call"), ask(null), ask(null, false)])).toEqual({
      asked: 6, humanYes: 2, advised: 1, objected: 1, callsOpen: 1, silentReached: 1, silentNotReached: 1,
    });
  });
});

describe("what a member sends", () => {
  it("needs a title, the what and a seat; keeps only known kinds, once", () => {
    expect(parseProposal({})).toMatchObject({ ok: false, field: "title" });
    expect(parseProposal({ title: "T" })).toMatchObject({ ok: false, field: "what" });
    expect(parseProposal({ title: "T", what: "W" })).toMatchObject({ ok: false, field: "proposerRoleId" });
    expect(parseProposal({ title: "T", what: "W", proposerRoleId: "r", clearYes: ["bribes"] })).toMatchObject({ ok: false, field: "clearYes" });
    expect(parseProposal({ title: " T ", what: "W", proposerRoleId: "r", clearYes: ["money", "money", "legal"] })).toMatchObject({ ok: true, title: "T", clearYes: ["money", "legal"], why: null, highPriority: false });
    expect(parseProposal({ title: "T", what: "W", proposerRoleId: "r", highPriority: true })).toMatchObject({ ok: true, highPriority: true });
    // Only a real true marks it: a string from a careless client does not.
    expect(parseProposal({ title: "T", what: "W", proposerRoleId: "r", highPriority: "yes" })).toMatchObject({ ok: true, highPriority: false });
  });
  it("asks a reason of an objection and words of advice", () => {
    expect(parseAnswer({ answer: "yes" })).toMatchObject({ ok: false, field: "answer" });
    expect(parseAnswer({ answer: "object" })).toMatchObject({ ok: false, field: "comment", error: CONSENT_COPY.reasonNeeded });
    expect(parseAnswer({ answer: "advise", comment: "  " })).toMatchObject({ ok: false, field: "comment" });
    expect(parseAnswer({ answer: "consent" })).toEqual({ ok: true, answer: "consent", comment: null });
    expect(parseAnswer({ answer: "call", comment: "Can we talk Thursday?" })).toMatchObject({ ok: true, answer: "call" });
  });
});

describe("the words", () => {
  it("keep the human yes and the silence apart, name the circle and never a person", () => {
    const w = decidedWords("consented", T0, "UTC", "Anchor Circle", 4, 2, false);
    expect(w).toBe("Consented on 1 Dec by Anchor Circle: 4 people said yes, 2 people by silence");
    expect(decidedWords("consented", T0, "UTC", "Anchor Circle", 1, 0, true)).toBe("Trial: Consented on 1 Dec by Anchor Circle: 1 person said yes");
    for (const o of ["objected", "amended", "withdrawn", "lapsed"] as const) expect(decidedWords(o, T0, "UTC", "Anchor Circle", 0, 0, false)).toContain("1 Dec");
  });
  it("compose the one line for a group chat", () => {
    expect(shareLine("Fence the orchard", "Anchor Circle", new Date("2026-12-03T12:00:00Z"), "UTC", "https://example.test/governance/consent/x")).toBe(
      "Fence the orchard: consent asked of Anchor Circle by 3 Dec, 12:00. https://example.test/governance/consent/x",
    );
  });
  it("carry no dashes a reader would see", () => {
    const all = JSON.stringify(CONSENT_COPY) + decidedWords("lapsed", T0, "UTC", "C", 0, 0, true);
    expect(all).not.toMatch(/[–—]/);
  });
});

describe("the Hub record", () => {
  const record: HubRecord = {
    schema: "village.consent_outcome.v1",
    key: outcomeKey("cpabc", 2, "consented"),
    proposalId: "cpabc",
    round: 2,
    circle: { id: "c1", name: "Anchor Circle" },
    proposerRole: "Operations Steward",
    title: "Fence the orchard",
    what: "w",
    why: null,
    changes: null,
    clearYesTags: ["money"],
    highPriority: true,
    outcome: "consented",
    counts: { asked: 3, humanYes: 2, advised: 1, bySilence: 1, objected: 0, notReached: 0 },
    answersByRole: [],
    decidedWords: "Consented",
    trial: true,
    openedAt: T0.toISOString(),
    closedAt: T0.toISOString(),
    link: "/governance/consent/cpabc",
  };
  it("is keyed once per proposal, round and outcome", () => {
    expect(record.key).toBe("cp:cpabc:2:consented");
  });
  it("becomes a Governance document with the yes and the silence on separate lines", () => {
    const doc = hubRecordDocument(record);
    expect(doc.args.category).toBe("Governance");
    expect(doc.args.title).toBe("Trial consent: Fence the orchard (consented)");
    const points = String(doc.args.key_points);
    expect(points).toContain("Said yes (people): 2");
    expect(points).toContain("Counted by silence (reached, untagged): 1");
    expect(points).toContain("Needs a clear yes: Money");
    expect(points).toContain("binds nothing");
    expect(points).toContain("High priority");
  });
});
