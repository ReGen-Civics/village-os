// @vitest-environment jsdom
/**
 * WHICH WORDS A ROLE OPENS WITH, AND WHOSE (applyStart.ts, unfinished.ts, applyCarry.ts): nobody is offered what somebody
 * else wrote, and the newest words win, dated by when they last changed.
 */
import { afterEach, describe, expect, it } from "vitest";
import { writeCarry } from "./applyCarry";
import { draftKey, toDraft, type ApplyDraft } from "./applyDraft";
import { startFor } from "./applyStart";
import { keptForSomebody } from "./draftKeyStart";
import { forgetDraft, unfinishedOnDevice } from "./unfinished";

const NOW = new Date("2026-12-20T09:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);
const draft = (why: string, over: Partial<ApplyDraft> = {}, at = daysAgo(1)) =>
  toDraft({ step: 1, reached: 2, knowUs: [], why, name: "", email: "", about: { based: "", languages: "", story: "" }, selfKnowledge: "", links: [], aim: "", items: [], marks: {}, terms: { answers: {}, commitmentPct: null, payAsk: null }, rampUp: false, practical: { timeZone: "", windows: [], earliestStart: "" }, pieceSuggestions: [], ...over }, at);
const keep = (id: string, d: ApplyDraft, by = "", link = "") => window.localStorage.setItem(draftKey(id, link, by), JSON.stringify(d));
const open = (id: string, reader = "", server: { draft: ApplyDraft; savedAt: string } | null = null) =>
  startFor(id, { link: "", reader, lastStep: 5, now: NOW, held: new Map(), justSent: null, server: server && { ...server, draft: { ...server.draft } } });
const why = (id: string, reader = "") => open(id, reader)?.draft.why ?? null;
const offered = (reader = "") => unfinishedOnDevice(5, reader, NOW).map((u) => u.draft.why);

const ANA = "ana@example.test";
const BEN = "ben@example.test";
afterEach(() => window.localStorage.clear());

describe("whose words", () => {
  it("somebody known is offered what they wrote signed in, and what was written with their address on it, however it was typed", () => {
    keep("r-gate", draft("Ana, signed in"), ANA);
    keep("r-host", draft("Ana, before signing in", { email: " Ana@Example.test " }));
    expect(offered(ANA).sort()).toEqual(["Ana, before signing in", "Ana, signed in"]);
    expect([why("r-gate", ANA), why("r-host", ANA)]).toEqual(["Ana, signed in", "Ana, before signing in"]);
  });

  it("another person signed in on the same browser is offered none of it: not the role's own words, not on another role, not from one already sent", () => {
    keep("r-gate", draft("Ana, signed in", { email: ANA }), ANA);
    keep("r-host", draft("Ana, before signing in", { email: ANA }));
    writeCarry("", { name: "Ana", email: ANA, about: { based: "", languages: "", story: "Ana's story" } as never, selfKnowledge: "", links: [], knowUs: [], items: [], marks: {}, transcript: "" }, daysAgo(1));
    expect(offered(BEN)).toEqual([]);
    for (const role of ["r-gate", "r-host", "r-well"]) expect(open(role, BEN), role).toBeNull();
    // Control: what Ana sent does start her own next role.
    expect(open("r-well", ANA)?.kind).toBe("unsent");
  });

  it("signed out, nobody is offered what a signed-in person wrote, and the page can say to sign in for it", () => {
    keep("r-gate", draft("Ana, signed in", { email: ANA }), ANA);
    expect(offered()).toEqual([]);
    expect([why("r-gate"), why("r-host")]).toEqual([null, null]);
    expect(keptForSomebody()).toBe(true);
    // Control: words nobody signed in for are offered to a reader nobody knows, and call for no sign-in.
    window.localStorage.clear();
    keep("r-gate", draft("Written signed out"));
    expect(offered()).toEqual(["Written signed out"]);
    expect(why("r-host")).toBe("Written signed out");
    expect(keptForSomebody()).toBe(false);
  });

  it("taking one out of this browser takes every copy that reader may see, and nobody else's", () => {
    keep("r-gate", draft("Ana, signed in"), ANA);
    keep("r-gate", draft("Ana, before signing in", { email: ANA }));
    keep("r-gate", draft("Ben, signed in"), BEN);
    keep("r-gate", draft("On a personal link", { email: ANA }), "", "abc");
    forgetDraft("r-gate", "", ANA);
    expect(offered(ANA)).toEqual(["On a personal link"]);
    expect(offered(BEN)).toEqual(["Ben, signed in"]);
  });
});

describe("which is newest", () => {
  it("a saved copy opened from a link and this browser's own words are weighed by when each last changed", () => {
    keep("r-gate", draft("Changed on this device", {}, daysAgo(2)));
    // Saved to the server later, with words that last changed earlier: the later save does not make them newer.
    const copy = (at: Date) => ({ draft: draft("On the saved copy", {}, at), savedAt: NOW.toISOString() });
    expect(open("r-gate", "", copy(daysAgo(3)))).toMatchObject({ kind: "draft", draft: { why: "Changed on this device" } });
    expect(open("r-gate", "", copy(daysAgo(1)))).toMatchObject({ kind: "server", draft: { why: "On the saved copy" } });
  });

  it("a saved copy opens for as long as the server keeps it, however long ago its words were written", () => {
    expect(open("r-gate", "", { draft: draft("Written in the autumn", {}, daysAgo(50)), savedAt: daysAgo(10).toISOString() })).toMatchObject({ kind: "server", draft: { why: "Written in the autumn" } });
    // Control: this browser lets go of its own after thirty days.
    keep("r-host", draft("Written in the autumn", {}, daysAgo(50)));
    expect(why("r-host")).toBeNull();
  });
});
