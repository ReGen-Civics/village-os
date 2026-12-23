// @vitest-environment jsdom
/**
 * "WHAT I CAN SEE" IS TRUE (../admin/helperPieces.tsx, `WhatICanSee`). For three weeks the guide told every admin, on every
 * page, that she did not read proposals or interviews, after she had begun to read them (Rye, 30 Nov and 11 Dec 2026). So
 * each sentence is held here to the code that makes it so: her readers, what they leave out, the settings she may see and
 * prepare, the changes she may draft and the acts she may prepare. A reader or an act added there without its words here
 * fails by name.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { VARIABLES } from "@shared/gameVariables";
import { DOCK_SWITCH, FREE_TEXT_MONEY, HANDS_OFF_CATEGORIES, HELPER_SWITCH, MONEY_SWITCH, guideMaySee, mayPropose, proposalRefusal, type GuideRules } from "@shared/adminHelper";
import { GUIDE_ACT_KINDS, type GuideActKind } from "@shared/guideActs";
import { WhatICanSee, type GuideSight } from "./helperPieces";

afterEach(cleanup);

const source = (f: string) => fs.readFileSync(path.join(process.cwd(), f), "utf8").replace(/\r\n/g, "\n");
const HELPER = source("server/routes/adminHelper.ts");
const APPLICATIONS = source("server/lib/guideApplications.ts");

/** The lists as a person reads them, by list. */
function sight(over: Partial<GuideSight> & { quiet?: boolean } = {}) {
  const { container, unmount } = render(<WhatICanSee wide money sera={false} {...over} />);
  const of = (key: string) => Array.from(container.querySelectorAll(`[data-guide-sight="${key}"] li`), (li) => li.textContent ?? "");
  const all = { reads: of("reads"), never: of("never"), prepares: of("prepares"), yours: of("yours"), text: screen.getByTestId("guide-reads").textContent ?? "" };
  unmount();
  return all;
}

describe("What I can see", () => {
  it("is folded behind one press, so it opens on no page by itself", () => {
    render(<WhatICanSee wide money sera={false} />);
    const fold = screen.getByTestId("guide-sight") as HTMLDetailsElement;
    expect(fold.tagName).toBe("DETAILS");
    expect(fold.open).toBe(false);
    expect(fold.querySelector("summary")?.textContent).toBe("What I can see");
    // Everything she says about herself is inside the fold.
    expect(fold.contains(screen.getByTestId("guide-reads"))).toBe(true);
  });

  it("names every reader she is handed, and claims no other", () => {
    // Each tool the server gives her, and the words that stand for it.
    const SAID: Record<string, RegExp> = {
      admin_find: /^Settings, help text/,
      org_chart: /the shape of the org chart\. Never who holds a role/,
      applications: /^The proposals you can open at the Gate/,
      application_notes: /^Your team's comments and written notes on them/,
    };
    const tools = Array.from(HELPER.slice(HELPER.indexOf("export const HELPER_TOOLS"), HELPER.indexOf("export const DENIED_READS")).matchAll(/^\s+name: "([a-z_]+)",$/gm), (m) => m[1]);
    expect(tools.sort()).toEqual(Object.keys(SAID).sort());
    const { reads } = sight();
    for (const [tool, words] of Object.entries(SAID)) expect(reads.some((l) => words.test(l)), tool).toBe(true);
    expect(reads).toHaveLength(3);
    // The comments reader exists only while the dock is on, and Sera is handed neither proposals nor comments.
    expect(HELPER).toContain("tools: dock ? [...HELPER_TOOLS, COMMENTS_TOOL] : HELPER_TOOLS");
    expect(HELPER).toContain('for (const name of asksAboutOrg(query) ? ["admin_find", "org_chart"] : ["admin_find"])');
    expect(sight({ wide: false, money: false }).reads.join(" ")).not.toMatch(/comments/);
    expect(sight({ sera: true }).reads).toHaveLength(1);
    expect(sight({ sera: true }).never[0]).toBe("Proposals, or your team's comments on them.");
  });

  it("never reads what it says she never reads: the keys her readers drop, at any depth", () => {
    const list = (name: string) => new RegExp(new RegExp(`export const ${name} = /(.+)/i;`).exec(APPLICATIONS)![1], "i");
    const [voices, pay, theirs] = [list("NEVER_TO_THE_GUIDE"), list("NO_PAY_TO_THE_GUIDE"), list("NOTHING_OF_THEIRS_TO_THE_GUIDE")];
    for (const key of ["voiceNotes", "transcript", "score", "voteDirection"]) expect(voices.test(key), key).toBe(true);
    for (const key of ["terms", "pay", "allowance"]) expect(pay.test(key), key).toBe(true);
    expect(theirs.test("references")).toBe(true);
    // An applicant's address is not among the fields she is handed, which are named one by one.
    const shape = APPLICATIONS.slice(APPLICATIONS.indexOf("export const GUIDE_APPLICATION_SHAPE"), APPLICATIONS.indexOf("const never ="));
    expect(shape).not.toMatch(/\b(?:email|phone|contact)\b/);
    expect(shape).toMatch(/\bname: true/);
    expect(shape).toMatch(/\bwhy: true/);
    expect(sight().never).toEqual([
      "A setting that can hold a key or somebody's private details.",
      "A voice recording, a score, or how anybody voted.",
      "The terms or pay of a role or a proposal.",
      "The contact details or references on a proposal.",
    ]);
  });

  it("sees and prepares the settings it says, and no other", () => {
    const rules = (wide: boolean, moneyDials: boolean): GuideRules => ({ wide, moneyDials });
    const money = VARIABLES.filter((d) => HANDS_OFF_CATEGORIES.includes(d.category));
    expect(money.length).toBeGreaterThan(20);
    for (const r of [rules(false, false), rules(true, false), rules(true, true)]) {
      // Sealed and withheld settings are seen under no rule; her own switches and the agents' are never hers to prepare.
      for (const d of VARIABLES.filter((x) => x.movedToSecret || x.withheld)) expect(guideMaySee(d, r), d.key).toBe(false);
      for (const d of VARIABLES.filter((x) => [HELPER_SWITCH, DOCK_SWITCH, MONEY_SWITCH].includes(x.key) || x.key.startsWith("agents."))) expect(mayPropose(d, r), d.key).toBe(false);
      expect(VARIABLES.some((d) => mayPropose(d, r)), "a change to a setting").toBe(true);
    }
    // Money settings: seen with the dock on, prepared only with the village's money dial on too.
    expect(money.some((d) => guideMaySee(d, rules(true, false)))).toBe(true);
    expect(money.some((d) => guideMaySee(d, rules(false, false)))).toBe(false);
    expect(money.some((d) => mayPropose(d, rules(true, false)))).toBe(false);
    expect(money.some((d) => mayPropose(d, rules(true, true)))).toBe(true);
    // Where money goes (an address, an account, a token's name) stays a person's under every rule, the widest too.
    const destinations = VARIABLES.filter((d) => FREE_TEXT_MONEY[d.key] && FREE_TEXT_MONEY[d.key].names !== "nothing");
    expect(destinations.length).toBeGreaterThan(3);
    for (const d of destinations) expect(mayPropose(d, rules(true, true)), d.key).toBe(false);
    // And so does choosing people.
    expect(VARIABLES.some((d) => /about choosing people/.test(proposalRefusal(d, rules(true, true)) ?? ""))).toBe(true);
    expect(sight().prepares[0]).toBe("A change to a setting, money settings among them. Not where money goes, choosing people, agents or my own switches.");
    expect(sight({ money: false }).prepares[0]).toBe("A change to a setting. Not one about money, choosing people, agents or my own switches.");
    expect(sight({ wide: false, money: false }).reads[0]).toMatch(/^Settings that are not about money or choosing people/);
  });

  it("names every act she may prepare on a proposal, and every change she may draft for review", () => {
    const line = sight().prepares.find((l) => l.startsWith("On a proposal"))!;
    const SAID: Record<GuideActKind, string> = { invite: "an invitation", not_invited: "a refusal", decline: "a refusal", shortlist: "the next step", ask_references: "the next step", letter: "a letter", note: "a note" };
    for (const kind of GUIDE_ACT_KINDS) expect(line, kind).toContain(SAID[kind]);
    const FILING = source("server/lib/guideFiling.ts");
    const drafts = Array.from(FILING.slice(FILING.indexOf("export const GUIDE_MAY_FILE"), FILING.indexOf("export const GUIDE_FILING_WORDS")).matchAll(/^\s+(\w+): true,$/gm), (m) => m[1]);
    expect(drafts).toEqual(["faq_add", "module_lifecycle"]);
    expect(sight().prepares).toContain("For your review page: a new question and answer, or a module's switch. Not a module that carries money.");
    expect(FILING).toContain("if (def.legalReview) return { ok: false, error: GUIDE_FILING_WORDS.money(def.name) };");
    // With the dock off, and through Sera, no act on a proposal is offered.
    expect(sight({ wide: false, money: false }).prepares.join(" ")).not.toMatch(/proposal|review page/);
    expect(sight({ sera: true }).prepares.join(" ")).not.toMatch(/proposal/);
    // Whatever she may prepare, a person presses, and choosing people is never hers.
    for (const over of [{}, { wide: false, money: false }, { sera: true }]) {
      expect(sight(over).prepares.at(-1)).toBe("Nothing is saved, sent or moved until you press.");
      expect(sight(over).yours[0]).toBe("Choosing people. I never rank, score or recommend anybody.");
    }
  });

  it("says the same facts in brief, with no sentence about herself", () => {
    for (const over of [{}, { money: false }, { wide: false, money: false }, { sera: true }]) {
      const warm = sight(over);
      const brief = sight({ ...over, quiet: true });
      expect(brief.text).not.toMatch(/\b(?:I|my)\b/);
      for (const key of ["reads", "never", "prepares", "yours"] as const) expect(brief[key], key).toHaveLength(warm[key].length);
      expect(brief.reads).toEqual(warm.reads);
      expect(brief.never).toEqual(warm.never);
    }
  });
});
