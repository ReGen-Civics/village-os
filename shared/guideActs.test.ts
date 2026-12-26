/**
 * WHAT THE GUIDE MAY PREPARE FOR THE PERSON TO PRESS (Rye, 11 Dec 2026; shared/guideActs.ts). The controls: an act on an
 * application not read this turn, an act this person may not do there, and a decision with no basis are all refused;
 * an edit changes only the words.
 */
import { describe, expect, it } from "vitest";
import { askedFor, buildAct, GUIDE_ACT_WORDS, readEdit, readGuideAct, type ActContext, type ActPermits } from "./guideActs";
import { inventedCall } from "./wholeCall.fixture";

const REF = "op-0123456789abcdef0123";
const ALL: ActPermits = { mayReview: true, mayDecline: true, mayShortlist: true, mayAskReferences: true, mayWrite: true, mayNote: true };
const NONE: ActPermits = { mayReview: false, mayDecline: false, mayShortlist: false, mayAskReferences: false, mayWrite: false, mayNote: false };
const ctx = (may: ActPermits): Map<string, ActContext> =>
  new Map([[REF, { ref: REF, name: "Ana", language: "es", may, comments: new Map([[`${REF}#1`, { by: "Bea", at: "2026-12-09T10:00:00.000Z", text: "We agreed to invite Ana." }]]) }]]);

describe("readGuideAct", () => {
  it("refuses an application the comments reader did not read this turn", () => {
    expect(readGuideAct({ kind: "note", ref: "op-ffffffffffffffffffff", text: "hi" }, ctx(ALL), "")).toEqual({ ok: false, error: GUIDE_ACT_WORDS.notRead });
  });

  it("refuses every act to a person the Gate's reads gave no power there (a non-decider cannot act)", () => {
    for (const kind of ["invite", "not_invited", "decline", "shortlist", "ask_references", "letter", "note"]) {
      const out = readGuideAct({ kind, ref: REF, subject: "Hola", text: "Hola Ana", because: `${REF}#1` }, ctx(NONE), "invite and decline and shortlist her references");
      expect(out, kind).toEqual({ ok: false, error: GUIDE_ACT_WORDS.notYours });
    }
  });

  it("draws a decision only with a basis: the person's ask, or a member's comment read this turn", () => {
    expect(readGuideAct({ kind: "invite", ref: REF }, ctx(ALL), "what follow-ups are open?")).toEqual({ ok: false, error: GUIDE_ACT_WORDS.noBasis });
    expect(readGuideAct({ kind: "invite", ref: REF, because: "made-up" }, ctx(ALL), "do the follow-ups")).toEqual({ ok: false, error: GUIDE_ACT_WORDS.noBasis });
    const asked = readGuideAct({ kind: "invite", ref: REF }, ctx(ALL), "Please invite Ana to the conversations");
    expect(asked.ok && asked.basis).toEqual({ kind: "asked" });
    const cited = readGuideAct({ kind: "invite", ref: REF, because: `${REF}#1` }, ctx(ALL), "do the follow-ups we mentioned");
    expect(cited.ok && cited.basis).toEqual({ kind: "comment", by: "Bea", at: "2026-12-09T10:00:00.000Z", text: "We agreed to invite Ana." });
    // A letter or a note decides nothing, so it needs no basis.
    expect(readGuideAct({ kind: "note", ref: REF, text: "Bea, could you write up your conversation with Ana?" }, ctx(ALL), "follow-ups").ok).toBe(true);
  });

  it("quotes a whole call by its opening, word for word, so the card stays a card", () => {
    const call = inventedCall(65_000);
    const contexts = ctx(ALL);
    contexts.get(REF)!.comments = new Map([[`${REF}#1`, { by: "Bea", at: "2026-12-20T10:00:00.000Z", text: call }]]);
    const cited = readGuideAct({ kind: "invite", ref: REF, because: `${REF}#1` }, contexts, "do the follow-ups");
    if (!cited.ok || cited.basis?.kind !== "comment") throw new Error("the comment is the basis");
    expect(cited.basis.text.length).toBeLessThan(500);
    expect(cited.basis.text.endsWith("…")).toBe(true);
    expect(call.startsWith(cited.basis.text.slice(0, -1))).toBe(true);
  });

  it("reads Spanish asks too", () => {
    expect(askedFor("not_invited", "por favor rechazar a Ana")).toBe(true);
    expect(askedFor("ask_references", "pide sus referencias")).toBe(true);
    expect(askedFor("decline", "tell me what the comments say")).toBe(false);
  });

  it("checks a letter's subject and words", () => {
    expect(buildAct("letter", REF, { text: "Hola" })).toEqual({ ok: false, error: GUIDE_ACT_WORDS.subject });
    expect(buildAct("letter", REF, { subject: "Hola" })).toEqual({ ok: false, error: GUIDE_ACT_WORDS.body });
    const ok = buildAct("letter", REF, { subject: "Su conversación", text: "Estimada Ana, ..." });
    expect(ok.ok && ok.act.kind === "letter" && ok.act.nonce).toMatch(/^[A-Za-z0-9_-]{8,32}$/);
  });
});

describe("readEdit", () => {
  it("changes only the words, never the act or the application", () => {
    const built = buildAct("note", REF, { text: "first" });
    if (!built.ok) throw new Error("built");
    const out = readEdit(built.act, { text: "second", kind: "decline", ref: "op-ffffffffffffffffffff" });
    expect(out).toEqual({ ok: true, act: { kind: "note", ref: REF, body: "second" } });
    const invite = buildAct("invite", REF, {});
    if (!invite.ok) throw new Error("invite");
    expect(readEdit(invite.act, { text: "Nos alegra conocerle." })).toEqual({ ok: true, act: { kind: "invite", ref: REF, note: "Nos alegra conocerle." } });
  });
});
