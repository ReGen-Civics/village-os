/**
 * CHANGING A SENT APPLICATION ON ITS OWN FORM (the lead, 8 Dec 2026): every answer that was sent comes back in the
 * place the form asked it, read through the form's own draft reader, so opening the form and saving without a change
 * changes nothing. The doors follow the way the applicant came: the emailed link, or signed in, or their visit.
 */
import { describe, expect, it } from "vitest";
import { draftFromSent } from "./applyEdit";
import { editDoors, editPath, ownAnswersOf, type OwnAnswers } from "./editDoors";
import { fromDraft } from "./applyDraft";

const NOW = new Date("2026-12-08T12:00:00Z");
const LAST = 5;

const sent: OwnAnswers = {
  open: true,
  name: "TEST Ana",
  email: "test+ana@example.invalid",
  files: [{ id: "pf-0123456789abcdef", name: "plan.pdf", size: 1200 }],
  voice: { transcript: "TEST spoken words", recordings: 2 },
  termsFixed: false,
  edits: [],
  answers: {
    roles: [
      { roleId: "r-gate", commitmentPct: 60, early: true },
      { roleId: "r-latch", commitmentPct: 20, payAsk: { kind: "negotiate" }, paySplit: { commitmentPct: 20, offered: { total: null, shares: [] }, proposed: { total: null, shares: [{ label: "Tokens", pct: 100 }] } } },
    ],
    why: "TEST why me",
    aim: "TEST my aim",
    knowUs: ["Read the vision", "Came to a visit"],
    about: { based: "Up the road", languages: "Spanish, English", story: "TEST my story", location: "nearby", experienceYears: 5, wouldLive: "yes" },
    references: [{ name: "TEST Ref", how: "We farmed together", contact: "ref@example.invalid" }],
    checkConsent: true,
    selfKnowledge: "TEST Projector",
    links: [{ label: "TEST log", url: "https://example.invalid/log" }],
    pieceSuggestions: [{ roleId: "r-gate", piece: "purpose", kind: "change", text: "TEST a clearer purpose" }],
    payAsk: { kind: "amount", monthly: 900 },
    paySplit: { commitmentPct: 60, offered: { total: null, shares: [] }, proposed: { total: null, shares: [{ label: "Money", pct: 70 }, { label: "Tokens", pct: 30 }] } },
    rampUp: true,
    card: {
      roles: [{ roleId: "r-gate", moves: [], firstMoon: [{ quest: "TEST new latch", doneWhen: "It closes", serves: "g-pages" }] }],
      serves: [{ goalId: "g-pages", how: "TEST new latch", roleId: "r-gate" }],
      hours: "",
      commitmentPct: 60,
      agreed: { loveLetter: false, nda: true },
      timeZone: "America/Costa_Rica",
      windows: ["mornings"],
      earliestStart: "2027-01-04",
      terms: { choice: "accept", note: "", answers: { rhythm: { kind: "accept" } } },
    },
  },
};

describe("a sent application, back on its own form", () => {
  it("brings every answer back to the place the form asked it", () => {
    const { opened, extras } = draftFromSent(sent, LAST, NOW);
    expect(opened.roleId).toBe("r-gate");
    const d = fromDraft(opened.draft, NOW, LAST);
    expect(d).not.toBeNull();
    expect(d).toMatchObject({
      step: LAST,
      reached: LAST,
      name: "TEST Ana",
      email: "test+ana@example.invalid",
      why: "TEST why me",
      aim: "TEST my aim",
      knowUs: ["Read the vision", "Came to a visit"],
      about: { based: "Up the road", languages: "Spanish, English", story: "TEST my story", location: "nearby", experienceYears: 5, wouldLive: "yes" },
      selfKnowledge: "TEST Projector",
      links: [{ label: "TEST log", url: "https://example.invalid/log" }],
      rampUp: true,
      practical: { timeZone: "America/Costa_Rica", windows: ["mornings"], earliestStart: "2027-01-04" },
      terms: { answers: { rhythm: { kind: "accept" } }, commitmentPct: 60, payAsk: { kind: "amount", monthly: 900 }, paySplit: [{ label: "Money", pct: 70 }, { label: "Tokens", pct: 30 }] },
      extras: [{ roleId: "r-latch", terms: { commitmentPct: 20, payAsk: { kind: "negotiate" }, paySplit: [{ label: "Tokens", pct: 100 }] } }],
    });
    expect(d!.items.map((g) => [g.title, g.doneWhen, g.serves])).toEqual([["TEST new latch", "It closes", "g-pages"]]);
    expect(d!.pieceSuggestions).toHaveLength(1);
    // What the draft never holds comes as the server's extras, as a resumed draft's do.
    expect(extras).toEqual({ references: [{ name: "TEST Ref", how: "We farmed together", contact: "ref@example.invalid" }], consent: true, agreed: { nda: true }, early: true });
  });

  it("opens even on an application sent long ago: the draft is dated now", () => {
    const { opened } = draftFromSent(sent, LAST, NOW);
    expect(fromDraft(opened.draft, new Date(NOW.getTime() + 60_000), LAST)).not.toBeNull();
  });

  it("a short conversation opens with what it has and the rest empty", () => {
    const { opened, extras } = draftFromSent({ ...sent, answers: { kind: "conversation", roles: [{ roleId: "r-gate" }], why: "TEST a few lines", aim: "" } }, LAST, NOW);
    const d = fromDraft(opened.draft, NOW, LAST)!;
    expect(d.why).toBe("TEST a few lines");
    expect(d.items).toEqual([]);
    expect(d.terms).toMatchObject({ commitmentPct: null, answers: {} });
    expect(extras).toEqual({ references: [], consent: false, agreed: { nda: false }, early: false });
  });
});

describe("the doors an edit uses", () => {
  it("the emailed link's door with its token, else the signed-in door, else the visit's", () => {
    expect(editDoors("op-1", "tok/1", false)).toEqual({ answers: "/api/application-status/op-1/answers?token=tok%2F1", save: "/api/application-status/op-1/edit?token=tok%2F1" });
    expect(editDoors("op-1", null, true)).toEqual({ answers: "/api/governance/applications/op-1/answers", save: "/api/governance/applications/op-1/edit" });
    expect(editDoors("op-1", null, false)).toEqual({ answers: "/api/application-status/op-1/answers", save: "/api/application-status/op-1/edit" });
    expect(editPath("op-1")).toBe("/propose-a-role?edit=op-1");
    expect(editPath("op-1", "a b")).toBe("/propose-a-role?edit=op-1&token=a%20b");
  });

  it("reads the door's reply leniently", () => {
    expect(ownAnswersOf(null)).toBeNull();
    expect(ownAnswersOf({ answers: {}, files: [{ id: "pf-1", name: "a.pdf", size: 3 }, { nope: true }] })).toMatchObject({ open: false, files: [{ id: "pf-1", name: "a.pdf", size: 3 }], voice: null, edits: [] });
    // Their links and whether a photo is there reach the form (the lead, 8 Dec 2026); none when the server kept them back.
    expect(ownAnswersOf({ answers: {}, faces: { socials: ["https://social.example.test/fern", 7], photo: true } })?.faces).toEqual({ socials: ["https://social.example.test/fern"], photo: true });
    expect(ownAnswersOf({ answers: {}, faces: null })?.faces).toBeNull();
  });
});
