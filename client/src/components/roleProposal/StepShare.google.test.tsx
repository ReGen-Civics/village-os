// @vitest-environment jsdom
/**
 * THE LAST PRESS OF A DRAFT, FOR SOMEBODY WHO SIGNS IN WITH GOOGLE.
 *
 * A proposal that carries pay asks who is sending it. They come back from Google to that draft at its last step, with the
 * confirm open and its words read again; their own press sends it, once. The confirm is the village's own here, not a
 * stand-in, so this file sees the whole way round.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Router } from "wouter";
import { i18n } from "@lingui/core";
import { fixturePayload } from "@/test/playerCardFixture";
import { fakeServer, ORG, PROPOSAL_ID, proposalWith } from "@/test/roleProposalFixture";
import { backFromGoogle, endTrip, googleServer, leaveForGoogle, settle, standsReady } from "@/test/googleTrip";

vi.mock("@/lib/gameApi", async (orig) => ({ ...(await orig<typeof import("@/lib/gameApi")>()), authToken: () => "t" }));
vi.mock("@/components/governance/pickSources", async (orig) => ({ ...(await orig<typeof import("@/components/governance/pickSources")>()), loadOrg: async () => ORG }));
vi.mock("@/lib/seatPresetsRead", () => ({ useVillagePresets: () => [] }));
vi.mock("@/components/natural/useReducedMotion", () => ({ useReducedMotion: () => true, prefersReducedMotion: () => true }));

import ProposalEditor from "./ProposalEditor";
import { AUTOSAVE } from "./useAutosave";
import { RP_WORDS, STATE_HEADINGS } from "./proposalWords";

i18n.load("en", {});
i18n.activate("en");

const CONFIRM = "POST /api/profile/alignments/confirm";
const YOU = "It's you. One press left.";
const BODY = { roles: [{ roleId: "r1" }] };
const READY = { submitBlocked: null, readyToSubmit: true };

let google: ReturnType<typeof googleServer>;
let village: ReturnType<typeof fakeServer>;

const serve = (confirmWith?: "google" | "password") => {
  google = googleServer(confirmWith);
  village = fakeServer(BODY, { card: fixturePayload(2, "self", { mode: "proposal" }), extra: READY });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      const answered = await google.answer(url, init);
      if (answered) return answered;
      return url.endsWith("/submit") ? google.guarded(() => village.fetch(url, init)) : village.fetch(url, init);
    }),
  );
};
/** Who they are, and the proposal itself: everything else on this page reads, or keeps the draft. */
const sent = () => google.sent.filter((s) => s === CONFIRM || s.endsWith("/submit")).map((s) => (s === CONFIRM ? "confirm" : "submit"));

/** The page as the server has the proposal now. */
const open = async () => {
  const { proposal } = await (await village.fetch(`/api/governance/role-proposals/${PROPOSAL_ID}`)).json();
  return render(
    <Router>
      <ProposalEditor initial={proposal ?? proposalWith(BODY, READY)} me="u-me" />
    </Router>,
  );
};
const outToGoogle = async (): Promise<string> => {
  window.history.replaceState(null, "", `/role-proposals/${PROPOSAL_ID}?step=share`);
  await open();
  fireEvent.click((await screen.findAllByRole("button", { name: RP_WORDS.submit }))[0]);
  fireEvent.click(await screen.findByRole("button", { name: RP_WORDS.confirm }));
  expect(await screen.findByText(RP_WORDS.confirmYou)).toBeTruthy();
  const from = window.location.pathname + window.location.search;
  await leaveForGoogle();
  cleanup();
  google.sent.length = 0;
  return from;
};

beforeEach(() => {
  AUTOSAVE.delayMs = 0;
  serve();
});
afterEach(() => {
  cleanup();
  endTrip();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("a paid proposal, confirmed with Google", () => {
  it("comes back to the draft's last step with the confirm open, the focus on its button, and nothing sent", async () => {
    const from = await outToGoogle();
    google.cookie = true;
    expect(backFromGoogle("yes")).toBe(from);
    // Drawn twice, as a reload draws it.
    for (let i = 0; i < 2; i++) {
      cleanup();
      await open();
      await standsReady(RP_WORDS.confirm);
      expect(document.querySelector("[data-aligned-words]")!.textContent).toBe("I hold Kitchen keeper on these terms.");
      expect(document.querySelector("[data-send-status]")!.textContent).toBe(YOU);
      expect(screen.queryByText(RP_WORDS.confirmYou)).toBeNull();
      await settle();
      expect(sent()).toEqual([]);
    }
  });

  it("is sent by that press, once, and not offered again", async () => {
    await outToGoogle();
    google.cookie = true;
    backFromGoogle("yes");
    await open();
    fireEvent.click(await standsReady(RP_WORDS.confirm));
    expect(await screen.findByText(STATE_HEADINGS.open)).toBeTruthy();
    expect(sent()).toEqual(["confirm", "submit"]);
    cleanup();
    await open();
    await settle();
    expect(screen.queryByText(YOU)).toBeNull();
    expect(screen.queryByRole("button", { name: RP_WORDS.confirm })).toBeNull();
    expect(sent()).toEqual(["confirm", "submit"]);
  });

  it("says why at the same step when Google did not confirm, with the way to try again and the way out", async () => {
    const from = await outToGoogle();
    expect(backFromGoogle("cancelled")).toBe(from);
    await open();
    expect((await screen.findByRole("alert")).textContent).toBe("The Google confirmation was cancelled. Nothing has changed.");
    const again = await screen.findByRole("link", { name: "Confirm with Google" });
    await waitFor(() => expect(document.activeElement).toBe(again));
    expect(screen.getByRole("button", { name: RP_WORDS.notYet })).toBeTruthy();
    expect(sent()).toEqual([]);
  });

  it("asks again with the reason when the confirmation no longer holds, and nothing has gone", async () => {
    await outToGoogle();
    backFromGoogle("yes");
    await open();
    fireEvent.click(await standsReady(RP_WORDS.confirm));
    expect((await screen.findByRole("alert")).textContent).toBe("The Google confirmation took too long to finish. Start again.");
    expect(await screen.findByRole("link", { name: "Confirm with Google" })).toBeTruthy();
    expect(screen.queryByText(STATE_HEADINGS.open)).toBeNull();
  });
});

describe("a member with a password", () => {
  it("sees what they always saw: the password where the button was, and the proposal goes on by itself", async () => {
    serve("password");
    window.history.replaceState(null, "", `/role-proposals/${PROPOSAL_ID}?step=share`);
    await open();
    fireEvent.click((await screen.findAllByRole("button", { name: RP_WORDS.submit }))[0]);
    fireEvent.click(await screen.findByRole("button", { name: RP_WORDS.confirm }));
    fireEvent.change(await screen.findByLabelText("Your password"), { target: { value: "right horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm it is you" }));
    expect(await screen.findByText(STATE_HEADINGS.open)).toBeTruthy();
    expect(sent()).toEqual(["submit", "confirm", "submit"]);
    expect(screen.queryByText(YOU)).toBeNull();
  });
});
