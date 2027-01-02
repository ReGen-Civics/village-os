// @vitest-environment jsdom
/**
 * The proposal steps 5 and 6, and where a submitted proposal stands (role
 * proposals PR C), over a fake of the routes.
 *
 *   5 the preview is the real player card in proposal mode, with the changed
 *     words in gold and a new role marked New;
 *   6 the share link: made, switched between members and anyone, made anew
 *     and turned off; the owner reads every comment by first name; submit
 *     confirms who approves it, shows the words aligned with, and sends them;
 *   after submit, each consent state in plain words, and adopted with the
 *     decision record.
 *
 * Every name is made up.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router } from "wouter";
import { CONSENT_STATES, type ConsentState } from "@shared/roleProposalConsent";
import { fixturePayload } from "@/test/playerCardFixture";
import { consentOf, fakeServer, ORG, PROPOSAL_ID, proposalWith, type DraftBody } from "@/test/roleProposalFixture";

vi.mock("@/lib/gameApi", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/gameApi")>()), authToken: () => "t" }));
vi.mock("@/components/governance/pickSources", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/governance/pickSources")>()),
  loadOrg: async () => ORG,
}));
vi.mock("@/lib/seatPresetsRead", () => ({ useVillagePresets: () => [] }));
vi.mock("@/components/natural/useReducedMotion", () => ({ useReducedMotion: () => true, prefersReducedMotion: () => true }));

import ProposalEditor from "./ProposalEditor";
import ProposalState from "./ProposalState";
import { SENDING } from "./StepShare";
import { AUTOSAVE } from "./useAutosave";
import { ADOPTED_HEADING, RP_WORDS, STATE_HEADINGS, stepTitle } from "./proposalWords";
import { PROPOSAL_WORDS } from "@shared/roleProposals";

/** The confirm-it-is-you control is the village's own (AlignButton.tsx): here it is one button that says yes. */
vi.mock("@/components/alignment/AlignButton", () => ({
  ReconfirmPanel: ({ onConfirmed, reason }: { onConfirmed: () => void; reason?: string }) => (
    <div data-reconfirm="">
      <p>{reason}</p>
      <input aria-label="Your password" />
      <button type="button" onClick={onConfirmed}>
        Confirm it is you
      </button>
    </div>
  ),
}));

let server: ReturnType<typeof fakeServer>;

/** The card the preview reads: the card fixture's roles r1 and r2, in proposal mode. */
const CARD = fixturePayload(2, "self", { mode: "proposal" });

function draw(body: DraftBody, step: string, opts: Parameters<typeof fakeServer>[1] = {}) {
  server = fakeServer(body, { card: CARD, ...opts });
  vi.stubGlobal("fetch", vi.fn(server.fetch));
  window.history.replaceState(null, "", `/role-proposals/${PROPOSAL_ID}?step=${step}`);
  return render(
    <Router>
      <ProposalEditor initial={proposalWith(body, opts.extra)} me="u-me" />
    </Router>,
  );
}

beforeEach(() => {
  AUTOSAVE.delayMs = 0;
  Object.assign(navigator, { clipboard: { writeText: vi.fn(async () => undefined) } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const called = (method: string, tail: string) => server.asked.filter((a) => a.method === method && a.url.endsWith(tail));

describe("step 5, preview", () => {
  it("is the real player card in proposal mode, gold on the words that changed", async () => {
    draw({ roles: [{ roleId: "r1", words: { aim: "Feed everyone, every day." } }, { roleId: "r2" }] }, "preview");
    await waitFor(() => expect(document.querySelector("[data-player-card]")).not.toBeNull());
    expect(document.querySelector("[data-player-card]")!.getAttribute("data-card-mode")).toBe("proposal");
    const r1 = document.getElementById("role-r1")!;
    expect(within(r1).getByText("Changed from the posted role")).toBeTruthy();
    expect(r1.querySelector('[data-changed-mark="purpose"]')).not.toBeNull();
    // Only the field that changed: r1's domain and the whole of r2 carry no mark.
    expect(r1.querySelector('[data-changed-mark="decide"]')).toBeNull();
    expect(document.getElementById("role-r2")!.querySelector("[data-changed-mark]")).toBeNull();
    // A proposal card is never edited in place.
    expect(screen.queryByRole("button", { name: "Edit my card" })).toBeNull();
  });
});

describe("step 6, share", () => {
  it("makes a link to fill open terms with the operations role, and says that nothing is sent by it", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "share");
    const link = await screen.findByRole("button", { name: RP_WORDS.makeLinkFor("the village's operations role") });
    // One button turns the link on. It said "Send to ..." in gold and answered "Sent.", while nobody was told and the proposal was still a draft.
    expect(screen.queryByRole("button", { name: RP_WORDS.makeLink })).toBeNull();
    expect(link.className).not.toContain("bg-dash-gold ");
    fireEvent.click(link);
    await waitFor(() => expect(called("POST", "/share")[0].body).toEqual({ audience: "members" }));
    expect((await screen.findByText(RP_WORDS.linkForOps("the village's operations role"))).textContent).toContain("not sent yet");
    expect(called("POST", "/submit")).toHaveLength(0);
  });

  it("makes a link, switches who reads it, copies it, makes a new one and turns it off", async () => {
    draw({ roles: [{ roleId: "r1" }], settings: { v: 1, pay: { kind: "honorary" } } }, "share");
    fireEvent.click(await screen.findByRole("button", { name: RP_WORDS.makeLink }));
    const link = (await screen.findByLabelText(RP_WORDS.theLink)) as HTMLInputElement;
    expect(link.value).toBe(`${window.location.origin}/role-proposals/shared/${"T".repeat(32)}`);
    expect(called("POST", "/share")[0].body).toEqual({ audience: "members" });
    expect((screen.getByLabelText(new RegExp(RP_WORDS.membersOnlyTier)) as HTMLInputElement).checked).toBe(true);

    fireEvent.click(screen.getByLabelText(new RegExp(RP_WORDS.anyoneTier)));
    await waitFor(() => expect(called("POST", "/share")[1]?.body).toEqual({ audience: "anyone" }));
    await waitFor(() => expect((screen.getByLabelText(new RegExp(RP_WORDS.anyoneTier)) as HTMLInputElement).checked).toBe(true));

    fireEvent.click(screen.getByRole("button", { name: RP_WORDS.copyLink }));
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(link.value));

    fireEvent.click(screen.getByRole("button", { name: RP_WORDS.regenerate }));
    expect(await screen.findByText(RP_WORDS.regenerated)).toBeTruthy();
    expect(called("POST", "/share/regenerate")[0].body).toEqual({ audience: "anyone" });
    expect(((await screen.findByLabelText(RP_WORDS.theLink)) as HTMLInputElement).value).toContain("N".repeat(32));

    fireEvent.click(screen.getByRole("button", { name: RP_WORDS.turnOff }));
    expect(await screen.findByText(RP_WORDS.shareOff)).toBeTruthy();
    expect(called("DELETE", "/share")).toHaveLength(1);
  });

  it("says where anyone with the link cannot reach yet", async () => {
    const share = { on: true, audience: "anyone" as const, link: `/role-proposals/shared/${"T".repeat(32)}`, token: "T".repeat(32), anyoneReaches: false, anyoneNote: "Anyone with the link can read it once the village shows its governance to the public." };
    draw({ roles: [{ roleId: "r1" }] }, "share", { extra: { share } });
    expect(await screen.findByText(share.anyoneNote)).toBeTruthy();
  });

  it("lists every comment for the owner, by first name and day", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "share", {
      comments: [
        { id: "rpc-1", text: "Add the bakery to what you look after.", mine: false, from: "Ana", writtenOn: "2026-10-23" },
        { id: "rpc-2", text: "Looks right to me.", mine: false, from: "A former member", writtenOn: "2026-10-24" },
      ],
    });
    const feedback = (await screen.findByText("Add the bakery to what you look after.")).closest("[data-feedback]") as HTMLElement;
    expect(within(feedback).getByText("Ana, 2026-10-23")).toBeTruthy();
    expect(within(feedback).getByText("A former member, 2026-10-24")).toBeTruthy();
  });
});

describe("step 6, submit", () => {
  it("confirms who approves it, shows the words aligned with, sends them, and then shows where it stands", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "share", { extra: { submitBlocked: null, readyToSubmit: true } });
    fireEvent.click((await screen.findAllByRole("button", { name: RP_WORDS.submit }))[0]);
    const confirm = (await screen.findByText(RP_WORDS.whoApproves)).closest("[data-submit-confirm]") as HTMLElement;
    // A server that names nobody (an older one) leaves the plain line, which promises no particular power.
    expect(RP_WORDS.whoApproves).toBe("The circle consents within 2 business days, or a founder or steward role adopts it.");
    expect(within(confirm).getByText("I hold Kitchen keeper on these terms.")).toBeTruthy();
    expect(called("POST", "/submit")).toHaveLength(0);

    fireEvent.click(within(confirm).getByRole("button", { name: RP_WORDS.confirm }));
    expect(await screen.findByText(STATE_HEADINGS.open)).toBeTruthy();
    expect(called("POST", "/submit")[0].body).toEqual({ alignedWords: "I hold Kitchen keeper on these terms." });
    // The heading says who reads it next and by when, so the panel under it does not say the same day again.
    expect(screen.getAllByText(/6 November 2026/).map((e) => e.textContent)).toEqual([RP_WORDS.sentCircle("6 November 2026")]);
    expect(screen.getByRole("link", { name: RP_WORDS.seeApplication }).getAttribute("href")).toBe("/role-applications/sa-00000000000000b1");
  });

  it("E8: names who adopts in this village, as the server read it from who holds the power, and never promises a power nobody holds", async () => {
    const who = "The circle consents within 2 business days, or Steward Circle (Hal) adopts it.";
    draw({ roles: [{ roleId: "r1" }] }, "share", { extra: { submitBlocked: null, readyToSubmit: true }, whoApproves: who });
    fireEvent.click((await screen.findAllByRole("button", { name: RP_WORDS.submit }))[0]);
    const confirm = (await screen.findByText(who)).closest("[data-submit-confirm]") as HTMLElement;
    expect(confirm).toBeTruthy();
    expect(screen.queryByText(RP_WORDS.whoApproves)).toBeNull();
    // The old line promised the founder, steward or organisation power whatever the village held.
    expect(document.body.textContent).not.toContain("organisation power");
  });

  /*
   * RX-3, 23 Dec 2026: a member answered three questions and seven steps and met two grey "Submit for next season"
   * buttons, with the reason in the last box on the page and nothing that led to where a goal is written.
   */
  const AIM = { aim: "Every meal from our own land.", seasonalGoals: [], servesGoals: [] };
  const bar = () => document.querySelector("[data-step-bar]") as HTMLElement;

  it("a draft with no goal has no grey button: the reason is said where the button is, and the button leads to the goal's box and back", async () => {
    draw({ roles: [{ roleId: "r1" }], season: AIM }, "share");
    await screen.findByRole("heading", { name: RP_WORDS.submit });
    // In the panel and in the pinned bar alike, with nothing to press that does nothing.
    expect(screen.getAllByText(PROPOSAL_WORDS.noSeasonalGoal)).toHaveLength(2);
    expect(within(bar()).getByText(PROPOSAL_WORDS.noSeasonalGoal)).toBeTruthy();
    expect(screen.queryByRole("button", { name: RP_WORDS.submit })).toBeNull();
    for (const b of screen.getAllByRole("button")) expect((b as HTMLButtonElement).disabled, b.textContent ?? "").toBe(false);

    fireEvent.click(within(bar()).getByRole("button", { name: "Add a seasonal goal" }));
    const goal = await screen.findByLabelText("Goal");
    await waitFor(() => expect(goal).toHaveFocus());
    fireEvent.change(goal, { target: { value: "A harvest supper" } });
    // Straight back to the last step, past the three between.
    fireEvent.click(within(bar()).getByRole("button", { name: "Share and submit" }));
    await waitFor(() => expect((screen.getAllByRole("button", { name: RP_WORDS.submit })[0] as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText(PROPOSAL_WORDS.noSeasonalGoal)).toBeNull();
  });

  it("says when what is asked for begins where it is sent, and speaks of this season once it has begun", async () => {
    const ready = { roles: [{ roleId: "r1" }], season: { ...AIM, seasonalGoals: [{ title: "A harvest supper", doneWhen: null }] } };
    draw(ready, "share");
    fireEvent.click((await screen.findAllByRole("button", { name: RP_WORDS.submit }))[0]);
    expect(await screen.findByText("Your new terms start on 1 January 2027, or the day they are accepted if that is later.")).toBeTruthy();
    cleanup();
    draw(ready, "share", { extra: { target: { seasonId: "s3", name: "Season of Roots", startsOn: "2027-01-01", endsOn: "2027-03-31", begun: true, ended: false } } });
    fireEvent.click((await screen.findAllByRole("button", { name: "Submit for this season" }))[0]);
    expect(await screen.findByText("Your new terms start the day they are accepted.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Propose my roles for this season");
    expect(screen.getByText("For Season of Roots, which began on 1 January 2027.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/next season/i);
  });

  it("names both halves of an unwritten season at once, and leads to the aim", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "share");
    expect((await screen.findAllByText(PROPOSAL_WORDS.noSeason)).length).toBe(2);
    fireEvent.click(within(bar()).getByRole("button", { name: RP_WORDS.writeAim }));
    await waitFor(() => expect(screen.getByLabelText(new RegExp(RP_WORDS.aim))).toHaveFocus());
  });

  it("a role asked for before is said before the last press, and leads to taking it off", async () => {
    draw({ roles: [{ roleId: "r1" }], season: { ...AIM, seasonalGoals: [{ title: "A harvest supper", doneWhen: null }] } }, "share", {
      extra: { askedFor: { r1: "/role-applications/sa-00000000000000d1" } },
    });
    expect((await screen.findAllByText(RP_WORDS.askedTakeOff("Kitchen keeper"))).length).toBe(2);
    expect(screen.queryByRole("button", { name: RP_WORDS.submit })).toBeNull();
    fireEvent.click(within(bar()).getByRole("button", { name: "Pick your roles" }));
    // Ticked before it was asked for elsewhere, so it can be taken off.
    const kitchen = (await screen.findByLabelText(/Kitchen keeper/)) as HTMLInputElement;
    expect(kitchen.checked).toBe(true);
    expect(kitchen.disabled).toBe(false);
  });

  it("a season with no end day yet is said where the button would be, and leads to the terms", async () => {
    const ready = { roles: [{ roleId: "r1" }], season: { ...AIM, seasonalGoals: [{ title: "A harvest supper", doneWhen: null }] } };
    const extra = { target: { seasonId: "s3", name: "Season of Roots", startsOn: "2027-01-01", endsOn: null, ended: false } };
    const said = /^This season has no end day yet\. Write your proposal now, and send it once the village sets one/;
    // In the panel and in the bar, as every other reason is, and not a third time at the top.
    draw(ready, "share", { extra });
    expect(await screen.findAllByText(said)).toHaveLength(2);
    expect(document.querySelector("[data-no-end]")).toBeNull();
    expect(screen.queryByRole("button", { name: RP_WORDS.submit })).toBeNull();
    fireEvent.click(within(bar()).getByRole("button", { name: stepTitle("terms") }));
    expect(await screen.findByRole("heading", { name: RP_WORDS.termsHeading })).toBeTruthy();
    cleanup();

    // CONTROL: terms with an end day of their own are taken, so nothing is said and it can be sent.
    draw({ ...ready, settings: { v: 1, term: { endsOn: "2027-03-15" } } }, "share", { extra });
    expect((await screen.findAllByRole("button", { name: RP_WORDS.submit })).length).toBeGreaterThan(0);
    expect(screen.queryByText(said)).toBeNull();
  });

  it("a reason there is nothing to do about is said with no button at all", async () => {
    draw({ roles: [{ roleId: "r1" }], season: AIM }, "share", { extra: { target: null, targetWords: PROPOSAL_WORDS.noTarget, submitBlocked: PROPOSAL_WORDS.noTargetSubmit, submitBlockedBy: "noTargetSubmit" } });
    expect((await screen.findAllByText(PROPOSAL_WORDS.noTargetSubmit)).length).toBe(2);
    expect(within(bar()).getAllByRole("button").map((b) => b.textContent)).toEqual([RP_WORDS.back]);
  });

  /*
   * Terms that carry money are refused until the member confirms it is them. This page printed the sentence and had
   * nowhere to answer it, so everybody whose role is paid stopped at the last press.
   */
  it("asks who is sending terms that carry money right there, and sends them once it is said", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "share", {
      extra: { submitBlocked: null, readyToSubmit: true },
      refuseSubmit: [{ status: 403, body: { error: "reconfirm_required", message: "These terms carry money." } }],
    });
    fireEvent.click((await screen.findAllByRole("button", { name: RP_WORDS.submit }))[0]);
    fireEvent.click(await screen.findByRole("button", { name: RP_WORDS.confirm }));
    expect(await screen.findByText(RP_WORDS.confirmYou)).toBeTruthy();
    expect(screen.getByLabelText("Your password")).toHaveFocus();
    // One way on: the press they made already is not asked for again.
    expect(screen.queryByRole("button", { name: RP_WORDS.confirm })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Confirm it is you" }));
    expect(await screen.findByText(STATE_HEADINGS.open)).toBeTruthy();
    expect(called("POST", "/submit")).toHaveLength(2);
    expect(called("POST", "/submit")[1].body).toEqual({ alignedWords: "I hold Kitchen keeper on these terms." });
  });

  it("a refusal about the terms leads to the terms, and one about a role asked for before to its page", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "share", {
      extra: { submitBlocked: null, readyToSubmit: true },
      refuseSubmit: [
        { status: 409, body: { error: "You already have an application waiting on a decision for one of these roles.", applicationId: "sa-00000000000000d1" } },
        { status: 409, body: { error: "That end date has already passed.", field: "seatSettings" } },
      ],
    });
    fireEvent.click((await screen.findAllByRole("button", { name: RP_WORDS.submit }))[0]);
    fireEvent.click(await screen.findByRole("button", { name: RP_WORDS.confirm }));
    expect((await screen.findByRole("link", { name: RP_WORDS.profileSee })).getAttribute("href")).toBe("/role-applications/sa-00000000000000d1");
    fireEvent.click(screen.getByRole("button", { name: RP_WORDS.confirm }));
    expect(await screen.findByText("That end date has already passed.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Terms and review dates" }));
    expect(await screen.findByText(RP_WORDS.termsLede)).toBeTruthy();
  });

  it("moves the focus to the confirm when it opens, and leaves one button that sends", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "share", { extra: { submitBlocked: null, readyToSubmit: true } });
    await screen.findByRole("heading", { name: RP_WORDS.submit });
    fireEvent.click(within(bar()).getByRole("button", { name: RP_WORDS.submit }));
    const confirm = (await screen.findByText(RP_WORDS.whoApproves)).closest("[data-submit-confirm]") as HTMLElement;
    await waitFor(() => expect(confirm).toHaveFocus());
    expect(screen.queryByRole("button", { name: RP_WORDS.submit })).toBeNull();
    expect(screen.getAllByRole("button", { name: RP_WORDS.confirm })).toHaveLength(1);
  });

  /*
   * 23 Dec 2026: "Yes, submit it" only went dim. On a slow line that was seconds of silence at the most important press
   * of the way, and a screen reader heard nothing.
   */
  describe("while it is being sent", () => {
    const READY = { extra: { submitBlocked: null, readyToSubmit: true } };
    const press = async (opts: Parameters<typeof fakeServer>[1]) => {
      draw({ roles: [{ roleId: "r1" }] }, "share", { ...READY, ...opts });
      fireEvent.click((await screen.findAllByRole("button", { name: RP_WORDS.submit }))[0]);
      const yes = await screen.findByRole("button", { name: RP_WORDS.confirm });
      yes.focus();
      fireEvent.click(yes);
      return yes;
    };
    const aloud = () => document.querySelector("[data-send-status]") as HTMLElement;
    const waits = { ...SENDING };
    beforeEach(() => Object.assign(SENDING, { againMs: 5 }));
    afterEach(() => Object.assign(SENDING, waits));

    it("says so on the button and once aloud, keeps the focus, and takes no second press", async () => {
      let answer = () => {};
      const yes = await press({ submitWaits: new Promise<void>((done) => (answer = done)) });
      expect(await screen.findByRole("button", { name: "Sending…" })).toBe(yes);
      expect(aloud().getAttribute("role")).toBe("status");
      expect(aloud().textContent).toBe("Sending…");
      expect(yes).toHaveFocus();
      expect(yes.getAttribute("aria-disabled")).toBe("true");
      fireEvent.click(yes);
      expect(called("POST", "/submit")).toHaveLength(1);
      // Both labels take their room, so the button is as wide as before and nothing jumps.
      expect(yes.textContent).toBe(`${RP_WORDS.confirm}Sending…`);
      answer();
      expect(await screen.findByText(STATE_HEADINGS.open)).toBeTruthy();
    });

    /*
     * Measured on a phone the same day: the answer came at once and was drawn 1,134 px above what the person saw, with
     * the focus fallen to the page. Nothing they could see or hear said that it had worked.
     */
    it("once it is sent, says so where they are looking: the heading takes the focus and is asked into view", async () => {
      const into = vi.fn();
      Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, writable: true, value: into });
      try {
        await press({});
        const said = await screen.findByRole("heading", { level: 1, name: "Sent. The circle reads it next, and is asked to answer by 6 November 2026." });
        await waitFor(() => expect(said).toHaveFocus());
        expect(into.mock.contexts[into.mock.contexts.length - 1]).toBe(said);
        // At once for everybody, so nobody who asked for less motion gets a glide.
        expect(into).toHaveBeenLastCalledWith({ block: "start", behavior: "instant" });
        expect(screen.getByText("You get a notice when it is accepted, or if somebody objects.")).toBeTruthy();
      } finally {
        delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
      }
    });

    it("says it is still going when it takes long", async () => {
      SENDING.slowMs = 5;
      let answer = () => {};
      await press({ submitWaits: new Promise<void>((done) => (answer = done)) });
      await waitFor(() => expect(aloud().textContent).toBe("Still sending. What you wrote is saved."));
      expect(aloud().className).not.toContain("sr-only");
      answer();
      expect(await screen.findByText(STATE_HEADINGS.open)).toBeTruthy();
    });

    it("no answer, and the server says it is still a draft: it was not sent, and it can be pressed again", async () => {
      const yes = await press({ submitLoses: "request" });
      expect((await screen.findByRole("alert")).textContent).toBe("It was not sent. What you wrote is saved. Try again.");
      expect(aloud().textContent).toBe("");
      expect(yes.getAttribute("aria-disabled")).toBeNull();
      expect(yes).toHaveFocus();
      fireEvent.click(yes);
      await waitFor(() => expect(called("POST", "/submit")).toHaveLength(2));
    });

    it("no answer, but it had arrived: it is never said to have failed", async () => {
      await press({ submitLoses: "answer" });
      expect(await screen.findByText(STATE_HEADINGS.open)).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("an answer cut off halfway is no answer: it asks where the proposal stands, and leaves nobody on Sending", async () => {
      await press({ submitLoses: "half" });
      expect(await screen.findByText(STATE_HEADINGS.open)).toBeTruthy();
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("one that is just landing still reads as a draft: it asks once more before saying it was not sent", async () => {
      await press({ submitLoses: "answer", sentShowsAfter: 1 });
      expect(await screen.findByText(STATE_HEADINGS.open)).toBeTruthy();
      expect(called("POST", "/submit")).toHaveLength(1);
      // CONTROL: said at once, it would have read "It was not sent", over a proposal the circle was already reading.
      expect(server.asked.filter((a) => a.method === "GET" && a.url.endsWith(PROPOSAL_ID))).toHaveLength(2);
    });

    it("nothing can be reached: it says what is not known", async () => {
      await press({ submitLoses: "request", thenOffline: true });
      expect((await screen.findByRole("alert")).textContent).toBe("No answer came, so we cannot say if it was sent. What you wrote is saved. Try again: it is never sent twice.");
    });

    it("stops waiting for a line that never answers", async () => {
      SENDING.giveUpMs = 20;
      draw({ roles: [{ roleId: "r1" }] }, "share", READY);
      const answers = server.fetch;
      // The browser's own way: a request called off rejects.
      vi.stubGlobal("fetch", (url: string, init?: { method?: string; body?: string; signal?: AbortSignal }) =>
        url.endsWith("/submit") ? new Promise((_, no) => init?.signal?.addEventListener("abort", () => no(new DOMException("Aborted", "AbortError")))) : answers(url, init),
      );
      fireEvent.click((await screen.findAllByRole("button", { name: RP_WORDS.submit }))[0]);
      fireEvent.click(await screen.findByRole("button", { name: RP_WORDS.confirm }));
      expect((await screen.findByRole("alert")).textContent).toBe("It was not sent. What you wrote is saved. Try again.");
    });
  });

  it("Not yet closes the confirm and submits nothing", async () => {
    draw({ roles: [{ roleId: "r1" }] }, "share", { extra: { submitBlocked: null, readyToSubmit: true } });
    fireEvent.click((await screen.findAllByRole("button", { name: RP_WORDS.submit }))[0]);
    fireEvent.click(await screen.findByRole("button", { name: RP_WORDS.notYet }));
    expect(screen.queryByText(RP_WORDS.whoApproves)).toBeNull();
    expect(called("POST", "/submit")).toHaveLength(0);
  });
});

describe("where a submitted proposal stands", () => {
  const submitted = (consent: ConsentState | null, extra = {}) =>
    proposalWith({ roles: [{ roleId: "r1" }] }, {
      status: "submitted",
      consent: consent ? consentOf(consent, consent === "objected" ? { objections: ["The kitchen needs a second keeper first."] } : {}) : null,
      application: { id: "sa-00000000000000b1", href: "/role-applications/sa-00000000000000b1" },
      submittedAt: "2026-11-04T15:00:00.000Z",
      ...extra,
    });

  it("right after it is sent, promises only what this village's round does", () => {
    const sent = (consent: Partial<ReturnType<typeof consentOf>> | null, state: ConsentState = "open") => {
      const p = submitted(state);
      render(
        <Router>
          <ProposalState proposal={{ ...p, consent: consent ? { ...p.consent!, ...consent } : null }} justSent />
        </Router>,
      );
      const said = document.querySelector("[data-just-sent]")!.textContent;
      cleanup();
      return said;
    };
    // Nobody else holds a role in the circle: nobody there reads it, and nobody can object.
    expect(sent({}, "no-other-holders")).toBe("Sent. Whoever may place people in roles reads it next.You get a notice when it is accepted.");
    // A village that counts yeses gives its round no last day.
    expect(sent({ closesOn: null, needs: 3 })).toBe("Sent. The circle reads it next.You get a notice when it is accepted, or if somebody objects.");
    expect(sent(null)).toBe("Sent.");
    // CONTROL: opened later, it says where it stands and nothing about sending.
    render(
      <Router>
        <ProposalState proposal={submitted("open")} />
      </Router>,
    );
    expect(document.querySelector("[data-just-sent]")).toBeNull();
  });

  it.each(CONSENT_STATES.map((s) => [s]))("says %s in plain words, with the server's sentence", (state) => {
    render(
      <Router>
        <ProposalState proposal={submitted(state)} />
      </Router>,
    );
    expect(screen.getByText(STATE_HEADINGS[state])).toBeTruthy();
    expect(screen.getByText(consentOf(state).words)).toBeTruthy();
    expect(document.querySelector("[data-proposal-state]")!.getAttribute("data-proposal-state")).toBe(state);
  });

  it("names the objection's reason and where it goes", () => {
    render(
      <Router>
        <ProposalState proposal={submitted("objected")} />
      </Router>,
    );
    expect(screen.getByText("An objection goes to the circle's next meeting")).toBeTruthy();
    expect(screen.getByText("The kitchen needs a second keeper first.")).toBeTruthy();
  });

  it("counts who was asked, consented and objected, by role title, never a name (PR D)", () => {
    const roles = { asked: ["Gate keeper", "Orchard keeper"], consented: ["Gate keeper"], objected: [] };
    render(
      <Router>
        <ProposalState proposal={submitted("open", { consent: consentOf("open", { consented: 1, roles }) })} />
      </Router>,
    );
    expect((document.querySelector('[data-tally="asked"]') as HTMLElement).textContent).toBe("Asked2 (Gate keeper, Orchard keeper)");
    expect((document.querySelector('[data-tally="consented"]') as HTMLElement).textContent).toBe("Consented1 (Gate keeper)");
    expect((document.querySelector('[data-tally="objected"]') as HTMLElement).textContent).toBe("ObjectedNone");
  });

  it("consented says it waits for a holder of the power to record it", () => {
    render(
      <Router>
        <ProposalState proposal={submitted("consented")} />
      </Router>,
    );
    expect(screen.getByText("Consented by the circle, waiting for a holder of the power to record it")).toBeTruthy();
  });

  it("adopted shows the decision record, which names a role", () => {
    render(
      <Router>
        <ProposalState proposal={submitted("consented", { decided: "Adopted on 9 Nov after the circle consented" })} />
      </Router>,
    );
    expect(screen.getByText(ADOPTED_HEADING)).toBeTruthy();
    expect(screen.getByText("Adopted on 9 Nov after the circle consented")).toBeTruthy();
  });

  it("keeps a way to the shared view while the link is on", () => {
    const share = { on: true, audience: "members" as const, link: `/role-proposals/shared/${"T".repeat(32)}`, token: "T".repeat(32), anyoneReaches: true, anyoneNote: null };
    render(
      <Router>
        <ProposalState proposal={submitted("open", { share })} />
      </Router>,
    );
    expect(screen.getByRole("link", { name: RP_WORDS.openShared }).getAttribute("href")).toBe(`/role-proposals/shared/${"T".repeat(32)}`);
  });

  it("the page draws the state, not the steps, once submitted", async () => {
    server = fakeServer({ roles: [{ roleId: "r1" }] }, { card: CARD });
    vi.stubGlobal("fetch", vi.fn(server.fetch));
    render(
      <Router>
        <ProposalEditor initial={submitted("open")} me="u-me" />
      </Router>,
    );
    expect(screen.getByText(STATE_HEADINGS.open)).toBeTruthy();
    expect(screen.queryByRole("button", { name: RP_WORDS.next })).toBeNull();
    await waitFor(() => expect(document.querySelector("[data-player-card]")).not.toBeNull());
  });
});
