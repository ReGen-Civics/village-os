// @vitest-environment jsdom
/**
 * Four people on the front door.
 *
 * Noor, who holds a role and wants to keep it as it is: the first way offered
 * and the shortest, her season and then send.
 * Mia, five minutes, on a phone: welcome, three questions, her words saved
 * as she typed them, then the roles.
 * Lena, the steward: straight to the seven steps, and what she typed in the
 * questions is still there when she goes back to it.
 * A role card: the linked role is added, and a sixth role is not.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router } from "wouter";
import { fixturePayload } from "@/test/playerCardFixture";
import { FRONT, fakeServer, PROPOSAL_ID, proposalWith, type DraftBody } from "@/test/roleProposalFixture";
import { AUTOSAVE } from "./useAutosave";
import { RP_WORDS } from "./proposalWords";

vi.mock("@/lib/gameApi", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/gameApi")>()), authToken: () => "t" }));
vi.mock("@/components/governance/pickSources", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/components/governance/pickSources")>();
  const { ORG } = await import("@/test/roleProposalFixture");
  return { ...actual, loadOrg: async () => ORG };
});
vi.mock("@/lib/seatPresetsRead", () => ({ useVillagePresets: () => [] }));
vi.mock("@/components/natural/useReducedMotion", () => ({ useReducedMotion: () => true, prefersReducedMotion: () => true }));

import ProposalEditor from "./ProposalEditor";

let server: ReturnType<typeof fakeServer>;

function draw(body: DraftBody, search: string, extra: Parameters<typeof proposalWith>[1] = {}) {
  // Once it is sent the page draws the card, so there is one to read.
  server = fakeServer(body, { extra, card: fixturePayload(1, "self", { mode: "proposal" }) });
  vi.stubGlobal("fetch", vi.fn(server.fetch));
  window.history.replaceState(null, "", `/role-proposals/${PROPOSAL_ID}${search}`);
  return render(
    <Router>
      <ProposalEditor initial={proposalWith(body, extra)} me="u-me" />
    </Router>,
  );
}
const bar = () => document.querySelector("[data-step-bar]") as HTMLElement | null;
const button = (name: string) => screen.findByRole("button", { name });
const steps = () => Array.from(document.querySelectorAll("[data-step-indicator] button")).map((b) => b.getAttribute("aria-label"));

beforeEach(() => {
  AUTOSAVE.delayMs = 0;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
});

describe("somebody who holds a role and wants to keep it as it is", () => {
  it("is offered that first, and sends it after one screen: her season", async () => {
    // The draft as the server starts it from her card, opened from the profile with no step named.
    draw({ roles: [{ roleId: "r1" }] }, "");
    const keep = await button(FRONT.keepRole(1));
    const buttons = screen.getAllByRole("button").map((b) => b.textContent);
    expect(buttons).toEqual([FRONT.keepRole(1), FRONT.startQuestions, FRONT.straightToSteps]);
    expect(screen.getByText(FRONT.onProposal("Kitchen keeper"))).toBeTruthy();

    fireEvent.click(keep);
    expect(await screen.findByText("Step 1 of 2")).toBeTruthy();
    expect(steps()).toEqual(["Step 1: Your season", "Step 2: Share and submit"]);
    fireEvent.change(screen.getByLabelText(new RegExp(RP_WORDS.aim)), { target: { value: "Every meal from our own land." } });
    fireEvent.change(screen.getByLabelText("Goal"), { target: { value: "A harvest supper" } });
    fireEvent.click(within(bar()!).getByRole("button", { name: RP_WORDS.next }));

    expect(await screen.findByText("Step 2 of 2")).toBeTruthy();
    fireEvent.click(within(bar()!).getByRole("button", { name: RP_WORDS.submit }));
    fireEvent.click(await button(RP_WORDS.confirm));
    expect(await screen.findByText(RP_WORDS.stateHeading)).toBeTruthy();
    // Nothing about the role was changed on the way: the season is all that was written.
    expect(server.puts().every((p) => Object.keys(p).join() === "season")).toBe(true);
  });

  it("keeps the short way over a reload, and opens all seven steps when she wants them", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "");
    fireEvent.click(await button(FRONT.keepRole(1)));
    expect(window.location.search).toBe("?path=keep&step=season");
    cleanup();
    draw({ roles: [{ roleId: "r1" }] }, window.location.search);
    expect(await screen.findByText("Step 1 of 2")).toBeTruthy();
    fireEvent.click(await button(RP_WORDS.fullControl));
    expect(await screen.findByText("Step 4 of 7")).toBeTruthy();
    expect(screen.getByText(RP_WORDS.seasonLede)).toBeTruthy();
  });

  it("goes by the terms when one paid set of terms covers several roles", async () => {
    const body: DraftBody = { roles: [{ roleId: "r1" }, { roleId: "r7" }], settings: { v: 1, pay: { kind: "fixed", currency: "XTS", amountMinor: 80_000, per: "moon" } } };
    draw(body, "");
    fireEvent.click(await button(FRONT.keepRole(2)));
    expect(await screen.findByText("Step 1 of 3")).toBeTruthy();
    expect(steps()).toEqual(["Step 1: Your season", "Step 2: Terms and review dates", "Step 3: Share and submit"]);
  });

  it.each([
    ["a role nobody holds now", { roles: [{ roleId: "r4" }] }, {}],
    ["a role with changed words", { roles: [{ roleId: "r1", words: { aim: "Feed everyone, every day." } }] }, {}],
    ["a role asked for already", { roles: [{ roleId: "r1" }] }, { askedFor: { r1: "/role-applications/sa-00000000000000d1" } }],
    ["no role at all", { roles: [] }, {}],
    // Pay is agreed for an agreement, so it is kept only where the draft is one whole agreement on its own terms.
    ["a role on another agreement's terms", { roles: [{ roleId: "r1" }] }, { held: [{ roleIds: ["r1"], sameTerms: false }, { roleIds: ["r7"], sameTerms: true }] }],
    ["one of two roles held on one agreement", { roles: [{ roleId: "r1" }] }, { held: [{ roleIds: ["r1", "r7"], sameTerms: true }] }],
    ["roles from two agreements", { roles: [{ roleId: "r1" }, { roleId: "r7" }] }, { held: [{ roleIds: ["r1"], sameTerms: true }, { roleIds: ["r7"], sameTerms: true }] }],
  ] as Array<[string, DraftBody, Parameters<typeof proposalWith>[1]]>)("CONTROL: offers no keeping for %s", async (_what, body, extra) => {
    draw(body, "", extra);
    expect(await button(FRONT.startQuestions)).toBeTruthy();
    // The chart has answered by now: the row of a role asked for, and the guide's line, are drawn from it.
    await screen.findByText(/Your guide here is/);
    expect(screen.queryByRole("button", { name: /^Keep my role/ })).toBeNull();
  });

  const TWO = { held: [{ roleIds: ["r1"], sameTerms: true }, { roleIds: ["r7"], sameTerms: false }] };

  it("names the role held on other terms, and once the first is sent leads to a proposal of its own", async () => {
    draw({ roles: [{ roleId: "r1" }], season: { aim: "Every meal from our own land.", seasonalGoals: [{ title: "A harvest supper", doneWhen: null }], servesGoals: [] } }, "", TWO);
    expect(await screen.findByText(/^You also hold Hearth keeper\. One proposal carries one set of terms/)).toBeTruthy();
    fireEvent.click(await button(FRONT.keepRole(1)));
    await screen.findByText("Step 1 of 2");
    fireEvent.click(within(bar()!).getByRole("button", { name: RP_WORDS.next }));
    await screen.findByText("Step 2 of 2");
    fireEvent.click(within(bar()!).getByRole("button", { name: RP_WORDS.submit }));
    fireEvent.click(await button(RP_WORDS.confirm));
    expect(await screen.findByText(RP_WORDS.alsoHeld("Hearth keeper"))).toBeTruthy();
    expect(screen.getByRole("link", { name: RP_WORDS.startNext }).getAttribute("href")).toBe("/role-proposals/new?season=1");
  });

  it("says so when roles held on two agreements are put on one proposal", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "?path=full&step=roles", TWO);
    fireEvent.click(await screen.findByRole("checkbox", { name: /Hearth keeper/ }));
    const said = await screen.findByText(/^You hold these roles on different terms now/);
    expect(said.getAttribute("role")).toBe("status");
    // Right under the tick that brought it up: at the top of the page nobody on a phone would have seen it.
    expect(said.closest('[data-pick-group="youHold"]')).not.toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /Hearth keeper/ }));
    expect(document.querySelector("[data-two-agreements]")).toBeNull();
  });

  it("says a role was asked for already on the first screen, with where it stands", async () => {
    draw({ roles: [] }, "", { askedFor: { r1: "/role-applications/sa-00000000000000d1" } });
    expect(await screen.findByText(new RegExp(RP_WORDS.askedFor("Kitchen keeper")))).toBeTruthy();
    expect(screen.getByRole("link", { name: RP_WORDS.profileSee }).getAttribute("href")).toBe("/role-applications/sa-00000000000000d1");
  });
});

describe("the bar and the one sign of progress", () => {
  it("says on the first screen that the season has no end day yet, so nobody finds out at the last press", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "", { target: { seasonId: "s3", name: "Season of Roots", startsOn: "2027-01-01", endsOn: null, ended: false } });
    await button("Start with three questions");
    expect(screen.getAllByText(/^This season has no end day yet\./)).toHaveLength(1);
    cleanup();
    // CONTROL: with a day set, nothing is said.
    draw({ roles: [{ roleId: "r1" }] }, "");
    await button("Start with three questions");
    expect(screen.queryByText(/no end day yet/)).toBeNull();
  });

  it("draws no bar until it holds something, and keeps the status line for a screen reader outside it", async () => {
    draw({ roles: [] }, "?path=quick");
    fireEvent.click(await button(FRONT.startQuestions));
    expect(bar()).not.toBeNull();
    fireEvent.click(await button(RP_WORDS.back));
    expect(await button(FRONT.startQuestions)).toBeTruthy();
    expect(bar()).toBeNull();
    const status = document.querySelector("[data-save-status]") as HTMLElement;
    expect(status.getAttribute("role")).toBe("status");
    expect(status.textContent).toBe("");
  });

  it("says where you are once: the circles and the step's name, with no second bar that disagrees", async () => {
    draw({ roles: [] }, "?path=full&step=season");
    expect(await screen.findByText("Step 4 of 7")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(document.querySelectorAll('[data-step-indicator] [aria-current="step"]')).toHaveLength(1);
    expect(document.querySelector('[data-step-indicator] [aria-current="step"]')?.textContent).toBe("4");
  });

  it("Back is never a grey button: from the first step it leads to the front door", async () => {
    draw({ roles: [] }, "?path=full");
    await screen.findByText("Step 1 of 7");
    fireEvent.click(await button(RP_WORDS.back));
    expect(await button(FRONT.straightToSteps)).toBeTruthy();
  });
});

describe("a reload, and a draft nobody wants any more", () => {
  /** The phone lets go of the page, and opens the same address again. */
  const reload = (body: DraftBody) => {
    cleanup();
    draw(body, window.location.search);
  };

  it("comes back to the step it was on, after the three questions too", async () => {
    draw({ roles: [] }, "");
    fireEvent.click(await button(FRONT.startQuestions));
    expect(window.location.search).toBe("?path=quick");
    reload({ roles: [] });
    expect(await screen.findByLabelText(FRONT.love)).toBeTruthy();
    fireEvent.click(await button(FRONT.onToRoles));
    fireEvent.click(await button("Step 4: Your season"));
    await screen.findByText(RP_WORDS.seasonLede);
    // The step is drawn first and the address follows in an effect, so the address is waited for.
    await waitFor(() => expect(window.location.search).toBe("?path=quick&step=season"));
    reload({ roles: [] });
    expect(await screen.findByText(RP_WORDS.seasonLede)).toBeTruthy();
    expect(screen.queryByText(FRONT.welcomeLede)).toBeNull();
  });

  it("goes for good when they say so twice, and starts again", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "?path=quick", { updatedAt: "2026-10-23T18:00:00.000Z" });
    fireEvent.click(await button("Throw this draft away"));
    fireEvent.click(await button("Keep it"));
    expect(server.asked.some((a) => a.method === "DELETE")).toBe(false);
    fireEvent.click(await button("Throw this draft away"));
    expect(screen.getByText("What you wrote on this draft goes for good.").getAttribute("role")).toBe("status");
    fireEvent.click(await button("Throw it away and start again"));
    await waitFor(() => expect(`${window.location.pathname}${window.location.search}`).toBe("/role-proposals/new?season=1"));
    expect(server.asked.filter((a) => a.method === "DELETE").map((a) => a.url)).toEqual([`/api/governance/role-proposals/${PROPOSAL_ID}`]);
  });

  it("CONTROL: a draft nobody has touched has nothing to throw away", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "");
    await button(FRONT.keepRole(1));
    expect(screen.queryByRole("button", { name: "Throw this draft away" })).toBeNull();
  });
});

describe("the three questions and the steps", () => {
  it("Mia writes the three answers and they are saved as she typed them", async () => {
    draw({ roles: [] }, "?path=quick");
    expect(await screen.findByText(FRONT.welcomeLede)).toBeTruthy();
    expect(await screen.findByText(/Your guide here is .*guide\. Anything left open, you fill in together with the village's operations role/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: FRONT.startQuestions }));
    const love = "I love the bread,  the early oven";
    fireEvent.change(screen.getByLabelText(FRONT.love), { target: { value: love } });
    fireEvent.change(screen.getByLabelText(FRONT.offer), { target: { value: "loaves on Fridays" } });
    fireEvent.change(screen.getByLabelText(FRONT.whyHere), { target: { value: "the kitchen asked" } });
    expect(screen.getByText(FRONT.yourWordsKept)).toBeTruthy();
    await waitFor(() => {
      const put = server.puts().at(-1);
      expect(put?.season?.ownWords).toEqual({ love, offer: "loaves on Fridays", why: "the kitchen asked" });
    });
  });

  it("Lena goes straight to the steps, and the words she wrote before are there when she edits them", async () => {
    draw({ roles: [] }, "?path=quick");
    fireEvent.click(await screen.findByRole("button", { name: FRONT.startQuestions }));
    fireEvent.change(screen.getByLabelText(FRONT.love), { target: { value: "The seed lists" } });
    fireEvent.click(screen.getByRole("button", { name: RP_WORDS.back }));
    fireEvent.click(await screen.findByRole("button", { name: FRONT.straightToSteps }));
    expect(await screen.findByText(RP_WORDS.rolesLede)).toBeTruthy();
    expect(screen.getByText("Step 1 of 7")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: RP_WORDS.editYourWords }));
    expect(screen.getByLabelText(FRONT.love)).toHaveValue("The seed lists");
  });

  it("offers no words to edit to somebody who wrote none", async () => {
    draw({ roles: [] }, "?path=full");
    expect(await screen.findByText(RP_WORDS.rolesLede)).toBeTruthy();
    expect(screen.queryByRole("button", { name: RP_WORDS.editYourWords })).toBeNull();
    expect(screen.queryByText(RP_WORDS.noSuggestions)).toBeNull();
  });

  it("Mia can step back from the roles to her own words, and from there to the front door", async () => {
    draw({ roles: [] }, "?path=quick");
    fireEvent.click(await screen.findByRole("button", { name: FRONT.startQuestions }));
    fireEvent.click(screen.getByRole("button", { name: FRONT.onToRoles }));
    expect(await screen.findByText(RP_WORDS.rolesLede)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: RP_WORDS.back }));
    expect(screen.getByLabelText(FRONT.love)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: RP_WORDS.back }));
    expect(await screen.findByText(FRONT.welcomeLede)).toBeTruthy();
  });

  it("comes back to the step it left when the profile link names no step", async () => {
    draw({ roles: [] }, "?path=full");
    fireEvent.click(await screen.findByRole("button", { name: "Step 4: Your season" }));
    expect(await screen.findByText(RP_WORDS.seasonLede)).toBeTruthy();
    cleanup();
    window.history.replaceState(null, "", `/role-proposals/${PROPOSAL_ID}`);
    render(
      <Router>
        <ProposalEditor initial={proposalWith({ roles: [] })} me="u-me" />
      </Router>,
    );
    expect(await screen.findByText(RP_WORDS.seasonLede)).toBeTruthy();
    expect(screen.getByText("Step 4 of 7")).toBeTruthy();
  });

  it("a role card adds that role, and stops at five", async () => {
    draw({ roles: [] }, "?role=r4&path=quick");
    await waitFor(() => expect(server.puts().some((p) => p.roles?.some((r) => r.roleId === "r4"))).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: FRONT.straightToSteps }));
    expect(await screen.findByRole("checkbox", { name: /Water keeper/ })).toBeChecked();
  });

  it("a role card says so when the proposal already holds five, and does not add a sixth", async () => {
    draw({ roles: ["r1", "r2", "r3", "r4", "r5"].map((roleId) => ({ roleId })) }, "?role=r6&path=quick");
    expect(await screen.findByText(RP_WORDS.atMost(5))).toBeTruthy();
    expect(server.puts().some((p) => p.roles?.some((r) => r.roleId === "r6"))).toBe(false);
  });

  it("a role card says so when that role is not on the chart", async () => {
    draw({ roles: [] }, "?role=missing&path=quick");
    expect(await screen.findByText(RP_WORDS.roleNotOnChart)).toBeTruthy();
    expect(server.puts()).toEqual([]);
  });

  it("a submitted proposal is not opened for editing, even from a role card", async () => {
    const submitted = proposalWith({ roles: [{ roleId: "r1" }] }, { status: "submitted" });
    server = fakeServer({ roles: [{ roleId: "r1" }] }, { extra: { status: "submitted" }, card: fixturePayload(1, "self", { mode: "proposal" }) });
    vi.stubGlobal("fetch", vi.fn(server.fetch));
    window.history.replaceState(null, "", `/role-proposals/${PROPOSAL_ID}?role=r4&path=quick`);
    render(
      <Router>
        <ProposalEditor initial={submitted} me="u-me" />
      </Router>,
    );
    expect(await screen.findByText(RP_WORDS.stateHeading)).toBeTruthy();
    expect(screen.queryByText(RP_WORDS.rolesLede)).toBeNull();
    expect(server.puts()).toEqual([]);
  });
});
