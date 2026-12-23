/**
 * WHAT A PERSON LOOKS AFTER, read out of the text their application was decided on.
 *
 * The card is written by the open form's own `cardSummary` and read back here, so a line added or reworded there shows
 * up as a duty and fails by name. The member's door is held the same way in
 * client/src/components/governance/doorDuties.test.ts.
 */
import { describe, expect, it } from "vitest";
import { cardSummary, type OpenProposalCard } from "./openProposalCard";
import { SUMMARY_MORE, summaryWithin } from "./applyLimits";
import { dutiesFrom, dutyWords } from "./roleDuties";

const AIM = "One set of numbers every member trusts, by the end of the season.";
const NAMES: Record<string, string> = { "r-money": "Money Keeper", "r-water": "Water Keeper" };
const GOALS: Record<string, string> = { "g-clear": "Clear and trusted money" };

/** Every part a card can carry, with notes on the terms that run over several lines. */
const CARD: OpenProposalCard = {
  roles: [
    {
      roleId: "r-money",
      moves: [
        { text: "A weekly view of our money", target: "every Friday" },
        { text: "Bills paid on time", target: "" },
      ],
      firstMoon: [
        { quest: "Publish the first weekly view", doneWhen: "every circle has read it", moves: "A weekly view of our money", serves: "g-clear", date: "2026-12-30" },
        { quest: "Name who signs with me", doneWhen: "" },
      ],
    },
  ],
  serves: [{ goalId: "g-clear", how: "Everyone reads the same page", roleId: "r-money" }],
  hours: "",
  commitmentPct: 100,
  agreed: { loveLetter: true, nda: true },
  timeZone: "Europe/London",
  windows: ["weekday-mornings"],
  earliestStart: "2026-12-23",
  terms: { choice: "talk", note: "Allowance: Could it cover the books?\nAnd the bank's own tools?\nBonus: How is the share worked out" },
};

const written = (card: OpenProposalCard, aim = AIM) => [aim, cardSummary(card, (id) => NAMES[id] ?? id, (id) => GOALS[id] ?? id)].filter(Boolean).join("\n\n");

describe("the duties in an application's words", () => {
  it("keeps the aim, the moves and the goals in the person's own words, and none of the small print", () => {
    const text = written(CARD);
    // CONTROL: the small print is in the text the deciders read, so its absence below is the reading's doing.
    for (const line of ["Money Keeper", "Commitment: 100%", "Time zone: Europe/London", "Usual times:", "Earliest start:", "Wants to talk about the terms:", "Bonus: How", "Serves the season goal:"]) {
      expect(text).toContain(line);
    }
    expect(dutiesFrom(text, ["Money Keeper"])).toEqual([
      AIM,
      "A weekly view of our money (every Friday)",
      "Bills paid on time",
      "Publish the first weekly view: done when every circle has read it",
      "Name who signs with me",
    ]);
  });

  it("reads the same when the terms were accepted, and for a role renamed since", () => {
    const accepted: OpenProposalCard = { ...CARD, terms: { choice: "accept", note: "" } };
    expect(written(accepted)).toContain("Accepts the terms on offer.");
    // The role is called something else today: the card's own lines under the old name still say it was a heading.
    expect(dutiesFrom(written(accepted), ["Treasurer"])).toEqual(dutiesFrom(written(CARD), ["Money Keeper"]));
  });

  it("leaves out an older card's one list of season goals, and every role's name", () => {
    const older: OpenProposalCard = {
      ...CARD,
      roles: [...CARD.roles, { roleId: "r-water", moves: [], firstMoon: [{ quest: "Walk every spring", doneWhen: "each one is on the map" }] }],
      serves: [{ goalId: "g-clear", how: "Everyone reads the same page" }],
    };
    expect(written(older)).toContain("Serves the season's goals:\n- Clear and trusted money");
    const duties = dutiesFrom(written(older), ["Money Keeper", "Water Keeper"]);
    expect(duties).toContain("Walk every spring: done when each one is on the map");
    expect(duties.join("\n")).not.toMatch(/Clear and trusted money|Keeper|Commitment|Time zone|terms/);
  });

  it("leaves out the line that says a long application was shortened", () => {
    const text = summaryWithin(`${"Tend the long orchard rows. ".repeat(20)}\n${written(CARD)}`, 900);
    expect(text).toContain(SUMMARY_MORE);
    expect(dutiesFrom(text).join("\n")).not.toContain(SUMMARY_MORE);
  });

  it("keeps a person's plain list exactly as they wrote it, bullets and blanks aside", () => {
    expect(dutiesFrom("Ship the plan\n\n- Hold the circle\n2) Walk the paths\n* Ship the plan")).toEqual(["Ship the plan", "Hold the circle", "Walk the paths"]);
    expect(dutiesFrom(null)).toEqual([]);
    expect(dutiesFrom("  \n ")).toEqual([]);
  });

  it("says a duty in its own words, and leaves a sentence with a colon alone", () => {
    expect(dutyWords("- Goal: Mend the gate: done when it closes. Moves: Safe paths. By 2026-12-30")).toBe("Mend the gate: done when it closes");
    expect(dutyWords("I'll move: Safe paths (by the rains)")).toBe("Safe paths (by the rains)");
    expect(dutyWords("Water: tested every moon")).toBe("Water: tested every moon");
  });
});
