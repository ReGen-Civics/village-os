import { describe, expect, it } from "vitest";
import { launchSilenced } from "./launchSilenced";

const facts = (over: Partial<Parameters<typeof launchSilenced>[0]> = {}) => ({
  roll: ["mara", "wren", "tam"],
  answers: new Map<string, string>(),
  agents: new Set<string>(),
  yesNeeded: 3,
  ...over,
});

describe("who on an open launch vote's roll can no longer answer", () => {
  it("nobody, on a roll of people: the vote can carry", () => {
    expect(launchSilenced(facts())).toEqual({ silenced: [], canStillAnswer: 3, yesSoFar: 0, cannotCarry: false });
  });

  it("an account marked an agent's after the roll froze: named, and a three-founder launch can no longer carry", () => {
    expect(launchSilenced(facts({ agents: new Set(["wren"]) }))).toEqual({ silenced: ["wren"], canStillAnswer: 2, yesSoFar: 0, cannotCarry: true });
  });

  it("counts the yeses already given: with four on the roll and one silenced, three yeses are still in reach", () => {
    const r = launchSilenced(facts({ roll: ["mara", "wren", "tam", "ida"], agents: new Set(["wren"]), answers: new Map([["mara", "yes"]]) }));
    expect(r).toEqual({ silenced: ["wren"], canStillAnswer: 2, yesSoFar: 1, cannotCarry: false });
  });

  it("a no counts as answered and never toward the yeses", () => {
    const r = launchSilenced(facts({ roll: ["mara", "wren", "tam", "ida"], agents: new Set(["wren"]), answers: new Map([["mara", "no"]]) }));
    expect(r).toEqual({ silenced: ["wren"], canStillAnswer: 2, yesSoFar: 0, cannotCarry: true });
  });
});
