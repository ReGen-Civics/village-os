// @vitest-environment jsdom
/**
 * "CARRY ON", FOR SOMEBODY WHO SIGNS IN WITH GOOGLE.
 *
 * A paid renewal asks who is sending it, at the wizard's last step. They come back from Google to that draft at that step:
 * the words are read again, "Propose and align" is the one press left, and only that press sends it, once. Opening the
 * draft, or opening it again, sends nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { i18n } from "@lingui/core";
import ProposalWizard from "./ProposalWizard";
import { problemsFor, walkFor } from "./wizardWalk";
import { backFromGoogle, endTrip, googleServer, json, leaveForGoogle, settle, standsReady } from "@/test/googleTrip";

vi.mock("@/components/natural", () => ({ BreathingLoader: () => null }));
vi.mock("@/components/natural/useReducedMotion", () => ({ useReducedMotion: () => true, prefersReducedMotion: () => true }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ user: { id: "u-ana" } }), useAuth: () => ({ user: { id: "u-ana" } }) }));
vi.mock("@/lib/gameApi", async (orig) => ({ ...(await orig<typeof import("@/lib/gameApi")>()), authToken: () => "a-member" }));

i18n.load("en", {});
i18n.activate("en");

const PAGE = "/propose?draft=pd-renewal-1";
const CONFIRM = "POST /api/profile/alignments/confirm";
const PUBLISH = "POST /api/governance/role-applications";
const YOU = "It's you. One press left.";
const ANSWERS = {
  seatIds: ["seat-1"],
  supersedesId: "sa-00000000000000a1",
  seasonId: "s-next",
  fitStatement: "I kept the orchard ledger last season and I would carry it on.",
  goals: [{ title: "Close the ledger each week", doneWhen: "Every circle has read it", moves: "", serves: "", date: "", roleId: "" }],
  seatSettings: { v: 1, pay: { kind: "fixed", currency: "USD", amountMinor: 100000, per: "month" } },
};
const DRAFT = {
  id: "pd-renewal-1",
  wizardType: "role_application",
  payload: ANSWERS,
  stepIndex: walkFor("role_application", ANSWERS).findIndex((s) => s.key === "review"),
  createdAt: "2026-12-20T10:00:00Z",
  updatedAt: "2026-12-20T10:05:00Z",
};

let server: ReturnType<typeof googleServer>;
let published: unknown[];
let drafts: unknown[];

const serve = (confirmWith?: "google" | "password") => {
  server = googleServer(confirmWith);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      const answered = await server.answer(url, init);
      if (answered) return answered;
      if (url === "/api/governance/wizard") return json({ conductable: ["role_application"], advisory: [], mayOpenAdvisory: false, supportThreshold: 0, draftCap: 5 });
      if (url === "/api/governance/drafts" && init?.method === "POST") return json({ success: true, draft: DRAFT, created: false });
      if (url === "/api/governance/drafts") return json({ cap: 5, drafts });
      if (url.startsWith("/api/governance/drafts/")) {
        drafts = [];
        return json({ success: true });
      }
      if (url === "/api/org") return json({ roles: [{ id: "seat-1", name: "Orchard keeper", state: "open", holders: [] }], circles: [] });
      if (url === "/api/governance/role-applications/words") return json({ title: "Terms", body: "Terms for Orchard keeper\n", money: true, intent: "I align with these terms for Orchard keeper." });
      if (url === "/api/governance/role-applications") {
        return server.guarded(() => {
          published.push(JSON.parse(init?.body ?? "{}"));
          return json({ id: "sa-2" }, 201);
        });
      }
      return json({});
    }),
  );
};
/** What would change something, leaving out reading the words and keeping the draft. */
const sent = () => server.sent.filter((s) => s === CONFIRM || s === PUBLISH);

const outToGoogle = async () => {
  window.history.replaceState(null, "", PAGE);
  render(<ProposalWizard />);
  await leaveForGoogle();
  cleanup();
  server.sent.length = 0;
};

beforeEach(() => {
  published = [];
  drafts = [DRAFT];
  serve();
});
afterEach(() => {
  cleanup();
  endTrip();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/propose");
});

describe("a paid renewal, confirmed with Google", () => {
  it("this file's draft is complete, so Review is all that is left", () => {
    expect(problemsFor("role_application", ANSWERS)).toEqual([]);
    expect(DRAFT.stepIndex).toBeGreaterThan(0);
  });

  it("comes back to the draft at its last step, with the focus on the press they left for, and nothing sent", async () => {
    await outToGoogle();
    server.cookie = true;
    expect(backFromGoogle("yes")).toBe(PAGE);
    render(<ProposalWizard />);
    const button = await standsReady("Propose and align");
    expect((button as HTMLButtonElement).disabled).toBe(false);
    expect(document.getElementById(button.getAttribute("aria-describedby")!)!.textContent).toBe(YOU);
    expect(screen.queryByRole("link", { name: "Confirm with Google" })).toBeNull();
    await settle();
    expect(sent()).toEqual([]);
    // And the same on a reload.
    cleanup();
    render(<ProposalWizard />);
    await standsReady("Propose and align");
    await settle();
    expect(sent()).toEqual([]);
  });

  it("is sent by that press, once, with the words they read", async () => {
    await outToGoogle();
    server.cookie = true;
    backFromGoogle("yes");
    render(<ProposalWizard />);
    fireEvent.click(await standsReady("Propose and align"));
    await waitFor(() => expect(published).toHaveLength(1));
    expect(published[0]).toMatchObject({ alignedWords: "Terms for Orchard keeper\n", supersedesId: ANSWERS.supersedesId });
    expect(sent()).toEqual([CONFIRM, PUBLISH]);
    // The answer is where they look, and not above a footer they were left at.
    const answer = await screen.findByRole("heading", { name: /It is in front of the village/ });
    await waitFor(() => expect(document.activeElement).toBe(answer));
    // Back at the same address after it has gone: the draft is not there, and nothing is ready or sent.
    cleanup();
    server.sent.length = 0;
    window.history.replaceState(null, "", PAGE);
    render(<ProposalWizard />);
    await settle();
    expect(screen.queryByText(YOU)).toBeNull();
    expect(screen.queryByRole("button", { name: "Propose and align" })).toBeNull();
    expect(sent()).toEqual([]);
  });

  it("says it is them when something else at that step is still missing, and promises no last press", async () => {
    drafts = [{ ...DRAFT, payload: { ...ANSWERS, goals: [] } }];
    await outToGoogle();
    server.cookie = true;
    backFromGoogle("yes");
    render(<ProposalWizard />);
    expect(await screen.findByText("It's you.")).toBeTruthy();
    expect(screen.queryByText(YOU)).toBeNull();
    expect((screen.getByRole("button", { name: "Propose and align" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("says why at the same step when Google did not confirm, and the press waits", async () => {
    await outToGoogle();
    backFromGoogle("cancelled");
    render(<ProposalWizard />);
    expect((await screen.findByRole("alert")).textContent).toBe("The Google confirmation was cancelled. Nothing has changed.");
    await waitFor(() => expect((screen.getByRole("button", { name: "Propose and align" }) as HTMLButtonElement).disabled).toBe(true));
    expect(sent()).toEqual([]);
  });

  it("asks again with the reason when the confirmation no longer holds, and sends nothing", async () => {
    await outToGoogle();
    backFromGoogle("yes");
    render(<ProposalWizard />);
    fireEvent.click(await standsReady("Propose and align"));
    expect((await screen.findByRole("alert")).textContent).toBe("The Google confirmation took too long to finish. Start again.");
    expect(await screen.findByRole("link", { name: "Confirm with Google" })).toBeTruthy();
    expect(sent()).toEqual([CONFIRM]);
    expect(published).toEqual([]);
  });
});

describe("a member with a password", () => {
  it("sees what they always saw: the password at the last step, then the press", async () => {
    serve("password");
    window.history.replaceState(null, "", PAGE);
    render(<ProposalWizard />);
    fireEvent.change(await screen.findByLabelText("Your password"), { target: { value: "right horse battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm it is you" }));
    const button = await screen.findByRole("button", { name: "Propose and align" });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    expect(sent()).toEqual([CONFIRM]);
    expect(screen.queryByText(YOU)).toBeNull();
    fireEvent.click(button);
    await waitFor(() => expect(published).toHaveLength(1));
    expect(sent()).toEqual([CONFIRM, PUBLISH]);
  });
});
