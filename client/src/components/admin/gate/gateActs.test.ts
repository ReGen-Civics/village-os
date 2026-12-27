// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { i18n } from "@lingui/core";
import { beforeAll, describe, expect, it } from "vitest";
import { stageLetter } from "@shared/applicantStageLetters";
import { wordsIn } from "@shared/applicantWords";
import { PRIMARY_ACTIONS } from "@shared/applicantOnboarding";
import { actForPrimary, GATE_ACTS, inviteIs, isNamedByAct, mayPress, type ActFacts, type TalkFacts } from "./gateActs";

beforeAll(() => {
  i18n.loadAndActivate({ locale: "en", messages: {} });
});

const FACTS: ActFacts = { village: "Hollow Oak", first: "Maya", roles: "Seed Librarian", circle: "Community Life Council", finalCallRole: "Visionary" };

describe("every press on an application's path says what it does and who is told", () => {
  it("names a route, a power, a form and a 'who is told' for each act, and a kind that is drawn in full", () => {
    expect(GATE_ACTS.map((a) => a.key)).toEqual(["first_reply", "invite", "not_invited", "shortlist", "ask_references", "add_final", "send_to_circle", "adopt", "decline"]);
    for (const a of GATE_ACTS) {
      expect(a.route, a.key).toMatch(/^POST \/api\/governance\//);
      expect(a.power, a.key).toMatch(/^may[A-Z]/);
      expect(["sends", "lets-in", "cannot-undo"], a.key).toContain(a.kind);
      expect(a.does(FACTS).length, a.key).toBeGreaterThan(20);
      expect(a.told(FACTS).length, a.key).toBeGreaterThan(0);
      for (const line of a.told(FACTS)) expect(line.trim().length, a.key).toBeGreaterThan(5);
      expect(a.does(FACTS), a.key).not.toMatch(/undefined|null|\{|\}/);
    }
  });

  it("asks first exactly where the page asks first today", () => {
    expect(GATE_ACTS.filter((a) => a.asksFirst).map((a) => a.key)).toEqual(["not_invited", "send_to_circle", "decline"]);
  });

  it("says the applicant's first name and the role's own words, in the act's own sentence", () => {
    const by = (k: string) => GATE_ACTS.find((a) => a.key === k)!;
    expect(by("first_reply").does(FACTS)).toBe("Tells Maya that a person has their proposal. The first reply's clock stops.");
    expect(by("add_final").does(FACTS)).toContain("Visionary");
    expect(by("send_to_circle").does(FACTS)).toContain("Community Life Council");
    expect(by("adopt").does(FACTS)).toContain("Maya is accepted for Seed Librarian");
  });
});

describe("the letter's subject is read from the letter files, never typed twice", () => {
  const w = wordsIn("en");
  const stage = (kind: "references" | "final_interview" | "agreement", circle = FACTS.circle) =>
    stageLetter({ kind, firstName: null, roleNames: [], booking: null, followupRole: null, finalCallRole: FACTS.finalCallRole, anchorCircle: circle, referencesOpen: false, refineOpen: false, statusLink: null, lang: "en" }).subject;
  const subjectOf = (key: string, facts = FACTS) => GATE_ACTS.find((a) => a.key === key)!.subject(facts);

  it("equals the very subject each email goes out with", () => {
    expect(subjectOf("first_reply")).toBe(w.update.firstReplyTitle);
    expect(subjectOf("invite")).toBe(w.invite.subject("Hollow Oak"));
    expect(subjectOf("not_invited")).toBe(w.notInvited.subject("Hollow Oak"));
    expect(subjectOf("shortlist")).toBe(stage("references"));
    expect(subjectOf("ask_references")).toBe(stage("references"));
    expect(subjectOf("add_final")).toBe(stage("final_interview"));
    expect(subjectOf("send_to_circle")).toBe(stage("agreement"));
    expect(subjectOf("adopt")).toBe(w.adopt.subject("Hollow Oak", "Community Life Council"));
    expect(subjectOf("decline")).toBe(w.declined.subject("Hollow Oak"));
  });

  it("shows each subject in the line that says who is told", () => {
    for (const a of GATE_ACTS) expect(a.told(FACTS).join("\n"), a.key).toContain(a.subject(FACTS)!);
  });

  it("changes when the letter file's inputs do: the village's and the circle's names flow through", () => {
    const other = { ...FACTS, village: "Wren Hill", circle: "the Steward Circle" };
    expect(subjectOf("decline", other)).toBe(w.declined.subject("Wren Hill"));
    expect(subjectOf("send_to_circle", other)).toBe(stage("agreement", "the Steward Circle"));
  });

  it("types none of them in gateActs.ts", () => {
    const src = readFileSync(path.resolve(__dirname, "gateActs.ts"), "utf8");
    for (const typed of ["We've picked up your proposal", "Next up:", "Thank you for proposing", "An invitation to talk with", "accepted your proposal", "Your proposal is with", "Your proposal to "]) {
      expect(src, typed).not.toContain(typed);
    }
  });
});

describe("our review's yes says which of its three things it does (RT-8, 23 Dec 2026)", () => {
  const talk = (role: string, booking: boolean): TalkFacts => ({ roleId: role, role, minutes: 30, booking, final: false });
  const by = (k: string) => GATE_ACTS.find((a) => a.key === k)!;

  it("opens the first conversation, by its role: for them to book, or, with no link, for that role to write to them", () => {
    const f = (booking: boolean) => ({ ...FACTS, talks: [talk("Operations Steward", booking), talk("Community Steward", !booking)] });
    expect(inviteIs(f(true))).toBe("talks");
    expect(by("invite").does(f(true))).toBe("Opens the conversation with Operations Steward for them to book.");
    expect(by("invite").does(f(false))).toBe("Opens the conversation with Operations Steward, who writes to them with times.");
    // CONTROL: where the conversations did not load, it names none and promises what every invitation does.
    expect(inviteIs(FACTS)).toBe("talks");
    expect(by("invite").does(FACTS)).toBe("Opens the first conversation for them to book.");
  });

  it("for a role that names no conversations it is the send to the circle, with that act's own words, letter and people told", () => {
    const f = { ...FACTS, talks: [] };
    expect(inviteIs(f)).toBe("circle");
    for (const say of ["does", "subject", "told"] as const) expect(by("invite")[say](f), say).toEqual(by("send_to_circle")[say](f));
  });

  it("for somebody who asked only to talk it is an invitation to talk: there is nothing for a circle to read", () => {
    const f = { ...FACTS, talks: [], onlyTalk: true };
    expect(inviteIs(f)).toBe("talk");
    expect(by("invite").does(f)).toBe("Invites them to talk. We write to them with times.");
    expect(by("invite").told(f)).toHaveLength(1);
  });

  it("an act that leaves the card where it stands is named by itself on the board; one that moves it is a move", () => {
    expect(PRIMARY_ACTIONS.filter((p) => isNamedByAct(p))).toEqual(["first_reply", "shortlist", "ask_references"]);
    expect(isNamedByAct(null)).toBe(false);
  });
});

describe("which act the walkthrough is at, and who may press it", () => {
  it("maps each primary action that has a press to its act, and the rest to none", () => {
    const withAct = PRIMARY_ACTIONS.filter((p) => actForPrimary(p));
    expect(withAct).toEqual(["review", "first_reply", "shortlist", "ask_references", "add_final", "send_to_circle", "decide"]);
    expect(actForPrimary(undefined)).toBeNull();
    expect(actForPrimary("wait_applicant")).toBeNull();
  });

  it("lets a reader press only when their flag says so; an absent flag says no", () => {
    const act = actForPrimary("first_reply")!;
    expect(mayPress(act, { mayFirstReply: true })).toBe(true);
    expect(mayPress(act, { mayFirstReply: false })).toBe(false);
    expect(mayPress(act, {})).toBe(false);
    expect(mayPress(act, { mayShortlist: true })).toBe(false);
  });
});
