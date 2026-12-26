// @vitest-environment jsdom
/**
 * The "Honour what came before" stone as a page: it waits for an answer and never holds the vote back, so nothing on it
 * may say "0 things hold the vote back", say one sentence twice, or call the list a setting a later vote can change.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { RoadView } from "@shared/roadView";

vi.mock("./StoneControls", () => ({ default: () => null }));
vi.mock("./ContributionsPanel", () => ({ default: () => <p>the founders' list</p> }));

import StonePage from "./StonePage";
import { useRoadWords, type RoadWords } from "./roadWords";

const stone = (over: object = {}) => ({ id: "honour", n: 11, state: "current", blocking: 0, recommended: 0, seedsOpen: 0, items: [], conditions: [], ...over });
const view = (over: object, answered = false): RoadView =>
  ({
    stones: [stone({ conditions: [{ id: "honour", title: "What people gave before the Game is answered", met: answered, blocks: false, holdsStone: true, proof: "Not answered yet. The vote can open without it.", brief: "", fixAt: null }], ...over })],
    walked: 0, total: 14, current: "honour", blocking: 0, recommended: 0, frozen: false,
    rows: { blockingOpen: 0, recommendedOpen: 0, carriedByVote: 0 },
    vote: { carried: false, open: false, canOpen: true },
  }) as unknown as RoadView;

let words: RoadWords;
function Page({ of, isFounder = true }: { of: RoadView; isFounder?: boolean }) {
  words = useRoadWords();
  return <StonePage token="t" view={of} stone="honour" words={words} village="Wealden" isFounder={isFounder} onChanged={() => {}} />;
}
afterEach(cleanup);

describe("the stone of what people gave before", () => {
  it("says its one stance once, and what is open without a count of nothing", () => {
    render(<Page of={view({})} />);
    expect(screen.getAllByText(/This list is yours to fill until the launch vote opens/)).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/only a village vote can change it/);
    expect(words.oneThing(view({}))).toBe("Next is Honour what came before. Something there is still open, and it does not hold the vote back.");
    // Control: a stone that does hold the vote back still counts what does.
    expect(words.oneThing(view({ blocking: 2 }))).toMatch(/2 things there hold the vote back/);
  });

  it("says what leaving it open means while it is open, and leaves the rest to the founders' list once it is answered", async () => {
    const { rerender } = render(<Page of={view({})} />);
    expect(screen.getByText("Not answered yet. The vote can open without it.")).toBeTruthy();
    expect(await screen.findByText("the founders' list")).toBeTruthy();
    rerender(<Page of={view({ state: "walked" }, true)} />);
    expect(screen.queryByText("What people gave before the Game is answered")).toBeNull();
  });

  it("gives an admin who is no founder the answer without the list", () => {
    render(<Page of={view({ state: "walked" }, true)} isFounder={false} />);
    expect(screen.getByText("What people gave before the Game is answered")).toBeTruthy();
    expect(screen.getByText("Only a founder can open and change this list. In the launch vote, everyone who can vote in this village sees each person's name and what they receive. Nothing on this stone holds the vote back.")).toBeTruthy();
    expect(screen.queryByText("the founders' list")).toBeNull();
  });
});
