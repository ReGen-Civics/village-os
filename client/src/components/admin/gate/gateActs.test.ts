// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { i18n } from "@lingui/core";
import { beforeAll, describe, expect, it } from "vitest";
import { stageLetter } from "@shared/applicantStageLetters";
import { wordsIn } from "@shared/applicantWords";
import { PRIMARY_ACTIONS } from "@shared/applicantOnboarding";
import { actForPrimary, GATE_ACTS, mayPress, type ActFacts } from "./gateActs";

beforeAll(() => {
  i18n.loadAndActivate({ locale: "en", messages: {} });
});

const FACTS: ActFacts = { village: "Hollow Oak", first: "Maya", roles: "Seed Librarian", circle: "Community Life Council", nextCallRole: "Community Steward", finalCallRole: "Visionary" };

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
    expect(by("first_reply").does(FACTS)).toBe("Tells Maya that a person has their application. The first reply's clock stops.");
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
    for (const typed of ["We've picked up your proposal", "Next up:", "Thank you for applying", "An invitation to talk with", "accepted your proposal", "Your proposal is with", "Your proposal to "]) {
      expect(src, typed).not.toContain(typed);
    }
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
