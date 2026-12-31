// @vitest-environment jsdom
/**
 * THE CARD MAKES NO PROMISE TO A VILLAGE THAT CANNOT OPEN ITS VOTE.
 *
 * The composed review of train 149 (finding B1) stood an issuing village's
 * last founder down, then took the way through the card named: a vote at the
 * highest tier changed the roll to every member. Nobody could open the vote
 * after it either, because opening it is a founder's act whoever the roll is,
 * and the card had shown the way through, a greyed "Ask the village" button
 * whose reason was only a hover title, and then "4 people are on its roll
 * today" beside the same dead button.
 *
 * With `nobodyCanOpen` set (server/lib/launchRoll.ts) the card says plainly
 * that nobody can open the vote today and why, and draws no button, no way
 * through, no roll count and no steward picker.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import type { ReactElement } from "react";

vi.mock("@/hooks/useAppWords", () => ({ useAppWords: () => () => null }));
vi.mock("@/hooks/useTokenNames", () => ({ useTokensWord: () => "Village Tokens" }));

import { launchRuleSentence } from "@shared/ballotSubjects";
import { FOUNDERS_COUNT_ONCE } from "../../../../server/lib/launchRoll";
import StartTheGame, { type LaunchVote } from "./StartTheGame";

i18n.loadAndActivate({ locale: "en", messages: {} });
const draw = (ui: ReactElement) => render(<I18nProvider i18n={i18n}>{ui}</I18nProvider>);
afterEach(cleanup);

const WAY_THROUGH = "The way through: nobody new can be given the founder role now that this village is issuing";

/** An issuing village that never held its vote: what `/api/admin/launch` answers for it. */
const vote = (over: Partial<LaunchVote>): LaunchVote => ({
  governanceOn: true,
  onTheRoll: 0,
  tooFew: null,
  yesNeeded: 3,
  ratifying: true,
  issuingSince: "2026-03-14T09:26:53Z",
  unityPct: 100,
  quorumPct: 100,
  minElectorate: 3,
  why: "It carries the moment three of them have said yes, unless one of them has said no.",
  openBallot: null,
  past: [],
  ...over,
});

const card = (v: LaunchVote, isFounder = false) =>
  draw(
    <StartTheGame
      status={{ readyToLaunch: true, blockingOpen: 0 }}
      vote={v}
      facts={null}
      isFounder={isFounder}
      busy={false}
      onAsk={() => undefined}
      candidates={[{ id: "u-1", name: "Wren Ashby" } as never]}
      powerCount={3}
      slate={[]}
      onToggleSlate={() => undefined}
      refusal=""
    />,
  );

const NO_FOUNDER = "Nobody can open this vote today. Opening it is a founder's act, and nobody in this village holds the founder role. Only a founder can give that role, so nobody can be made one now, and changing who the launch asks does not change who may open it.";

describe("a village with no founder left", () => {
  it("BEFORE THE ROLL CHANGE: one plain line, no way through, no button", () => {
    card(vote({ onTheRoll: 0, tooFew: `No founding member is on the roll today. 3 more founding members and the village can hold its launch vote. ${WAY_THROUGH}.`, nobodyCanOpen: { waitingOn: [], issuing: true } }));
    expect(screen.getByTestId("start-nobody-can-open").textContent).toBe(NO_FOUNDER);
    expect(screen.queryByRole("button", { name: /Ask the village/ })).toBeNull();
    expect(document.body.textContent).not.toContain("The way through");
    expect(document.body.textContent).not.toContain("3 more founding members");
    // What does not restart is still said, and nothing about a birthday the village cannot reach today.
    expect(screen.getByTestId("start-already-issuing").textContent).toContain("does not restart");
    expect(document.body.textContent).not.toContain("Game's birthday");
    // And the card does not take the ready tint.
    expect(document.querySelector("section")?.className).not.toContain("border-notice");
  });

  it("AFTER THE ROLL WAS CHANGED TO EVERY MEMBER: no roll count beside a button nobody can press, because there is no button", () => {
    card(vote({ onTheRoll: 4, tooFew: null, nobodyCanOpen: { waitingOn: [], issuing: true } }));
    expect(screen.getByTestId("start-nobody-can-open").textContent).toBe(NO_FOUNDER);
    expect(document.body.textContent).not.toContain("people are on its roll today");
    expect(screen.queryByRole("button", { name: /Ask the village/ })).toBeNull();
    // Even for a person whose own role reads founder on a stale page, no picker is offered.
    cleanup();
    card(vote({ onTheRoll: 4, tooFew: null, nobodyCanOpen: { waitingOn: [], issuing: true } }), true);
    expect(screen.queryByRole("button", { name: /Ask the village/ })).toBeNull();
    expect(document.body.textContent).not.toContain("Wren Ashby");
  });

  it("founders who never signed in are named, and signing in once is the way", () => {
    card(vote({ nobodyCanOpen: { waitingOn: ["Wren", "Ida"], issuing: true } }));
    expect(screen.getByTestId("start-nobody-can-open").textContent).toBe(
      "Nobody can open this vote until Wren or Ida signs in. Opening it is a founder's act, and no founder has signed in yet. Signing in puts that founder on the roll and lets them open it once the roll has enough people.",
    );
  });
});

describe("THE CONTROL: a village whose founders can open the vote reads as it did", () => {
  it("the roll count and the button are there, and the plain line is not", () => {
    card(vote({ onTheRoll: 4, nobodyCanOpen: null }), true);
    expect(screen.queryByTestId("start-nobody-can-open")).toBeNull();
    expect(document.body.textContent).toContain("4 people are on its roll today");
    expect(screen.getByRole("button", { name: /Ask the village/ })).toBeTruthy();
  });

  it("a past vote that carried and was refused at the carry says so, with the reason", () => {
    card(vote({ past: [{ id: "b-1", status: "passed", closedAt: "2026-11-28T00:00:00Z", outcomeNote: "this carried at that moment", held: "The calendar moved. So the Game has not started." }] }), true);
    expect(document.body.textContent).toContain("carried, and the Game has not started. The calendar moved. So the Game has not started.");
    expect(document.body.textContent).not.toContain("this carried at that moment");
  });

  it("an older server, with no field at all, reads the same", () => {
    card(vote({ onTheRoll: 4 }), true);
    expect(screen.queryByTestId("start-nobody-can-open")).toBeNull();
    expect(screen.getByRole("button", { name: /Ask the village/ })).toBeTruthy();
  });
});

describe("the launch's rule on the card, in the reader's language", () => {
  const ready = (over: Partial<LaunchVote>) => vote({ ratifying: false, issuingSince: null, onTheRoll: 4, nobodyCanOpen: null, why: "What the server wrote.", ...over });

  it("says in English, word for word, what the server's own sentence says", () => {
    for (const roll of ["founders", "members"] as const) {
      card(ready({ roll }), true);
      expect(document.body.textContent).toContain(`${launchRuleSentence({ yesNeeded: 3, roll })} ${FOUNDERS_COUNT_ONCE}`);
      expect(document.body.textContent).not.toContain("What the server wrote.");
      cleanup();
    }
    card(ready({ roll: "founders", yesNeeded: 5 }), true);
    expect(document.body.textContent).toContain("It carries the moment 5 of them have said yes");
  });

  it("keeps the server's sentence when an older server sends no roll", () => {
    card(ready({}), true);
    expect(document.body.textContent).toContain("What the server wrote.");
  });
});
