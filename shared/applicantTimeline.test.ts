/** One applicant's timeline: the order a story is told in, and the letters named by their keys. */
import { describe, expect, it } from "vitest";
import { inOrder, letterKindOf, type TimelineEntry } from "./applicantTimeline";

const e = (event: TimelineEntry["event"], at: string): TimelineEntry => ({ event, at, actor: "system", by: null });

describe("inOrder", () => {
  it("keeps a letter after the act that sent it, though the post office rounded its time to the nearest second", () => {
    // The reply at :13.623 and its letter written a moment later, kept as a whole second: rounded down to :13.000 in the
    // first case and up to :14.000 in the second. Either way the reply comes first.
    const down = [e("first_reply", "2026-11-30T06:37:13.623Z"), e("letter", "2026-11-30T06:37:13.000Z")];
    expect(inOrder(down).map((x) => x.event)).toEqual(["first_reply", "letter"]);
    const up = [e("first_reply", "2026-11-30T06:37:13.623Z"), e("letter", "2026-11-30T06:37:14.000Z")];
    expect(inOrder(up).map((x) => x.event)).toEqual(["first_reply", "letter"]);
  });

  it("orders by time across seconds, and keeps the given order within one second", () => {
    const xs = [e("commented", "2026-11-30T08:00:02.100Z"), e("confirmed", "2026-11-30T08:00:01.900Z"), e("first_reply", "2026-11-30T08:00:01.100Z")];
    expect(inOrder(xs).map((x) => x.event)).toEqual(["confirmed", "first_reply", "commented"]);
  });
});

describe("letterKindOf", () => {
  it("names each letter by its key", () => {
    expect(letterKindOf("open-proposal:op-1:update:first_reply")).toEqual({ kind: "first_reply" });
    expect(letterKindOf("open-proposal:op-1:stage:references:r1")).toEqual({ kind: "stage", stage: "references" });
    expect(letterKindOf("open-proposal:op-1:not-invited")).toEqual({ kind: "not_invited" });
    expect(letterKindOf("open-proposal:op-1:personal:nonce-1")).toEqual({ kind: "personal" });
    expect(letterKindOf("open-proposal:op-1:adopted:abcdef0123456789")).toEqual({ kind: "adopted" });
    expect(letterKindOf("open-proposal:op-1:confirm-again:abc")).toEqual({ kind: "confirm" });
    expect(letterKindOf("open-proposal:op-1:something-new")).toEqual({ kind: "other" });
  });
});
