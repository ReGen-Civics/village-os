// @vitest-environment jsdom
/** THE LAUNCH VOTE SAYS WHAT THE LAST ANSWER DOES, before the press (shared/launchVotePress.ts). Every other vote keeps its words. */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { VoteChoice } from "@shared/governanceEngine";

vi.mock("@/components/natural/BreathingLoader", () => ({ default: () => null }));

import type { Ballot } from "./governanceApi";
import VoteWidget from "./VoteWidget";

afterEach(cleanup);

const drawn = (o: { subjectType?: string; yes?: number; no?: number; mine?: VoteChoice | null; onVote?: (choice: VoteChoice) => Promise<void> }) => {
  const ballot = {
    id: "b-1", subjectType: o.subjectType ?? "village_launch", method: "custom", status: "open", closesAt: new Date(Date.now() + 86_400_000).toISOString(),
    unityPct: 100, quorumPct: 60, electorateCount: 5, totalWeight: 5, myWeight: 1, tallies: { yesW: o.yes ?? 0, noW: o.no ?? 0, abstainW: 0 },
    myVote: o.mine ? { choice: o.mine, reason: null } : null, votes: [], silent: [], objections: [],
  } as unknown as Ballot;
  const { container } = render(<VoteWidget ballot={ballot} onVote={o.onVote ?? (async () => {})} busy={false} />);
  return { container, text: container.textContent!.replace(/\s+/g, " "), line: container.querySelector("[data-launch-press]") };
};

describe("the launch vote, before a press", () => {
  it("never says nothing is final, and says it above the buttons", () => {
    for (const o of [{ yes: 0 }, { yes: 2 }, { yes: 2, no: 1 }, { yes: 3, no: 1, mine: "no" as const }]) {
      const { container, text, line } = drawn(o);
      expect(text).not.toContain("Nothing is final");
      expect(text).toContain("that can't be taken back or done twice");
      const buttons = screen.getByRole("group", { name: "Your vote" });
      expect(line!.compareDocumentPosition(buttons) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(container.querySelectorAll("[data-launch-press]")).toHaveLength(1);
      cleanup();
    }
  });

  it("tells the founder whose yes is the last one that it starts the Game", () => {
    expect(drawn({ yes: 2 }).line!.textContent).toBe("Yeses so far: 2 of the 3 needed. A yes from you starts the Game right away, and that can't be taken back or done twice.");
  });

  it("tells a founder who is not the last what the last one does", () => {
    expect(drawn({ yes: 1 }).line!.textContent).toBe("Yeses so far: 1 of the 3 needed. The last one starts the Game right away, and that can't be taken back or done twice.");
  });

  it("tells the founder whose no holds it that abstaining starts it too, and anybody else that a no holds it", () => {
    expect(drawn({ yes: 3, no: 1, mine: "no" }).line!.textContent).toContain("if you change it to yes or abstain, the Game starts right away");
    cleanup();
    expect(drawn({ yes: 3, no: 1, mine: "yes" }).line!.textContent).toContain("A no is holding the vote");
  });

  it("lets a founder who voted change it until the Game starts", () => {
    expect(drawn({ yes: 1, mine: "yes" }).text).toContain("You voted yes. You can change it until the Game starts or the voting period closes.");
  });

  it("asks once more before a yes, or before an abstain that takes back a no, whatever the count on the page says", () => {
    const ask = vi.spyOn(window, "confirm");
    const sent = vi.fn(async (_choice: VoteChoice) => {});
    const press = (o: { subjectType?: string; yes?: number; no?: number; mine?: VoteChoice | null }, name: RegExp, answer: boolean) => {
      ask.mockClear().mockReturnValue(answer);
      sent.mockClear();
      drawn({ ...o, onVote: sent });
      fireEvent.click(screen.getByRole("button", { name }));
      const out = [ask.mock.calls.length, sent.mock.calls.map(([choice]) => choice)];
      cleanup();
      return out;
    };
    expect(press({ yes: 2 }, /^Yes/, false), "a mistaken press starts nothing").toEqual([1, []]);
    expect(press({ yes: 2 }, /^Yes/, true)).toEqual([1, ["yes"]]);
    expect(press({ yes: 0 }, /^Yes/, false), "the count may be old").toEqual([1, []]);
    expect(press({ yes: 3, no: 1, mine: "no" }, /^Abstain/, false)).toEqual([1, []]);
    expect(press({ yes: 2 }, /^No/, false), "a no starts nothing").toEqual([0, ["no"]]);
    expect(press({ yes: 2 }, /^Abstain/, false)).toEqual([0, ["abstain"]]);
    expect(press({ subjectType: "mechanics", yes: 2 }, /^Yes/, false), "any other vote").toEqual([0, ["yes"]]);
    ask.mockRestore();
  });

  it("changes nothing on any other vote", () => {
    const { text, line } = drawn({ subjectType: "mechanics", yes: 2 });
    expect(line).toBeNull();
    expect(text).toContain("Nothing is final here. You can change your vote as often as you like until the voting period closes.");
  });
});
