// @vitest-environment jsdom
/**
 * NEXT OPENS THE NEXT PERSON CLEAN (23 Dec 2026). Each person's page in the Gate is its own, and what is written on it is
 * about them alone. Held here by pressing the real Next in the Gate's own view:
 *   - the note and a half-filled scorecard start empty for the next person, and are back on the page they were written on;
 *   - an Accept still counting down goes to the person it was pressed for, with their words, keeps its Undo, and is said by
 *     name when it lands, a refusal as plainly as a success; the page of whoever is open now is never touched by it.
 */
import { useState, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { LEVEL_WORDS, PANEL_WORDS } from "@shared/applicationReview";
import { DECIDE_WORDS, DOOR } from "@shared/openProposalDecide";
import { consentOf } from "@/test/roleProposalFixture";

const toasted = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast: toasted }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => {
  const me = { user: { id: "u-ben" } };
  return { useAuth: () => me, useOptionalAuth: () => me };
});
vi.mock("@/modules/ModuleProvider", () => ({
  useModules: () => ({ loaded: true, modules: [{ id: "governance", lifecycle: "members" }] }),
  useModule: () => ({ id: "governance", lifecycle: "members" }),
  useModuleOn: () => false,
}));
vi.mock("@/components/natural/useReducedMotion", () => ({ useReducedMotion: () => true, prefersReducedMotion: () => true }));
// The view's other pages, and the panels above the proposal that only read.
vi.mock("./Board", () => ({ default: () => null }));
vi.mock("./MyNextSteps", () => ({ default: () => null }));
vi.mock("./NextAct", () => ({ default: () => null }));
vi.mock("./CardTimeline", () => ({ default: () => null }));

import UndoBar from "@/components/UndoBar";
import { cancelUndo, holdUndo } from "@/lib/undoHold";
import { View } from "./panel";

const ROWAN = "op-rowan";
const SAM = "op-sam";
const FOR_ROWAN = "Rowan, your garden plan is lovely.";
const FOR_SAM = "Sam, thank you for the bread.";
const NAMES: Record<string, string> = { [ROWAN]: "Rowan", [SAM]: "Sam" };

const served = (id: string) => ({
  id,
  href: `/open-proposals/${id}`,
  status: "confirmed",
  statusWords: DECIDE_WORDS.status.confirmed,
  proposer: NAMES[id],
  season: { id: "s-next", name: "Season of Roots", startsOn: "2037-01-01" },
  roles: [{ id: "r-chef", name: "Chef", circle: "Kitchen Circle", note: "I cook for forty." }],
  why: "I cook.",
  aim: "",
  confirmedOn: "2026-11-01",
  decidedOn: null,
  decided: null,
  consent: consentOf("open", { you: { asked: false, answer: null, mayAnswer: false } }),
  door: { because: DOOR.aRoleHolds, words: DECIDE_WORDS.door[DOOR.aRoleHolds] },
  invitation: null,
  you: { holdsThePower: true, own: false, mayAdopt: true, mayDecline: true, mayReissue: false, readsTeamNotes: false },
});
const desk = Object.keys(NAMES).map((id, i) => ({
  id,
  name: NAMES[id],
  stage: { key: "review", who: "", next: "" },
  roles: [{ roleId: "r-chef", name: "Chef" }],
  confirmedAt: `2026-12-0${i + 1}T10:00:00.000Z`,
}));
const scorecards = {
  criteria: [{ id: "c1", text: "Feeds a crowd calmly" }],
  mayRead: false,
  mayScore: { interviewId: 7, position: 1, minutes: 30 },
  interviews: [{ position: 1, roleName: "Chef", minutes: 30, final: false, state: "open", entries: null }],
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
let posted: Array<{ to: string; body: Record<string, unknown> }>;
let decided: () => Response;

beforeEach(() => {
  posted = [];
  decided = () => json({ success: true, status: "adopted", account: false, invitation: { link: "https://village.example.test/register?invite=x", emailed: true }, message: DECIDE_WORDS.adoptedEmailed(14) });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      const at = String(url);
      if (init?.method === "POST") {
        posted.push({ to: at, body: JSON.parse(init.body ?? "{}") });
        return at.endsWith("/score") ? json({ success: true }) : decided();
      }
      if (at === "/api/admin/open-proposals") return json({ proposals: desk });
      if (at === "/api/admin/gate-cards") return json({ cards: {} });
      const proposal = /^\/api\/governance\/open-proposals\/([^/]+)$/.exec(at);
      if (proposal) return json({ proposal: served(proposal[1]) });
      if (/\/scorecards$/.test(at)) return json({ scorecards, words: null });
      return json({}, 404);
    }),
  );
});
afterEach(() => {
  cancelUndo();
  cleanup();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
  toasted.success.mockReset();
  toasted.error.mockReset();
});

/** The garden as far as this needs it: its header's Undo bar, and an address the view's own links change. */
function Garden() {
  const [params, setParams] = useState<Readonly<Record<string, string>>>({ id: ROWAN, role: "r-chef" });
  return (
    <>
      <UndoBar />
      <View view="application" params={params} token="t" onOpenTab={() => {}} onOpenView={(_view, p) => setParams(p ?? {})} />
    </>
  );
}

const pageOf = (name: string) => screen.findByRole("heading", { level: 1, name: new RegExp(`^${name}\\b`) });
const step = async (which: "Next →" | "← Previous", name: string) => {
  fireEvent.click((await screen.findAllByRole("link", { name: which }))[0]);
  await pageOf(name);
};
const noteBox = async () => (await screen.findByLabelText("A note for the applicant (they will see this)")) as HTMLTextAreaElement;
const write = async (words: string) => fireEvent.change(await noteBox(), { target: { value: words } });
const accept = async () => fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.adopt }));
/** The ten seconds are over, with no clock to race: an act held after another sends the one that waited (lib/undoHold.ts). */
const theWaitEnds = () =>
  act(() => {
    holdUndo("Another act.", () => {}, "another");
    cancelUndo();
  });

describe("Previous and Next in the Gate", () => {
  it("the note typed for one person is not in the next one's box, and is back on the page it was written on", async () => {
    render(<Garden />);
    await pageOf("Rowan");
    await write(FOR_ROWAN);
    await step("Next →", "Sam");
    expect((await noteBox()).value).toBe("");
    await write(FOR_SAM);
    await step("← Previous", "Rowan");
    expect((await noteBox()).value).toBe(FOR_ROWAN);
    await step("Next →", "Sam");
    expect((await noteBox()).value).toBe(FOR_SAM);
  });

  it("a scorecard half filled in stays with its own person until it is sent", async () => {
    render(<Garden />);
    await pageOf("Rowan");
    const card = () => within(document.querySelector("[data-review-panel]") as HTMLElement);
    const level = () => card().getByRole("radio", { name: LEVEL_WORDS.strong }) as HTMLInputElement;
    const evidence = () => card().getByLabelText(PANEL_WORDS.evidenceLabel) as HTMLInputElement;
    await waitFor(() => expect(level()).toBeTruthy());
    fireEvent.click(level());
    fireEvent.change(evidence(), { target: { value: "Cooked for sixty with one pan." } });
    fireEvent.click(card().getAllByRole("radio").at(-1) as HTMLElement);

    await step("Next →", "Sam");
    await waitFor(() => expect(level()).toBeTruthy());
    expect([level().checked, evidence().value]).toEqual([false, ""]);

    await step("← Previous", "Rowan");
    await waitFor(() => expect(evidence().value).toBe("Cooked for sixty with one pan."));
    expect(level().checked).toBe(true);
    fireEvent.click(card().getByRole("button", { name: PANEL_WORDS.submit }));
    await screen.findByText(PANEL_WORDS.submitted);
    expect(posted).toHaveLength(1);
    expect(posted[0].to).toContain(`/${ROWAN}/`);

    // Sent, so it is a draft no longer.
    await step("Next →", "Sam");
    await step("← Previous", "Rowan");
    await waitFor(() => expect(evidence().value).toBe(""));
  });
});

describe("an Accept still counting down when somebody presses Next", () => {
  it("goes to the person it was pressed for, with their words, keeps its Undo, and is said by name when it lands", async () => {
    render(<Garden />);
    await pageOf("Rowan");
    await write(FOR_ROWAN);
    await accept();
    await step("Next →", "Sam");
    expect(posted).toEqual([]);
    expect(screen.getByText("Accepting Rowan. You have 10 seconds.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
    await write(FOR_SAM);

    theWaitEnds();
    await waitFor(() => expect(toasted.success).toHaveBeenCalledTimes(1));
    expect(posted).toEqual([{ to: `/api/governance/open-proposals/${ROWAN}/adopt`, body: { note: FOR_ROWAN } }]);
    expect(toasted.success.mock.calls[0]).toEqual(["On Rowan's page", expect.objectContaining({ description: DECIDE_WORDS.adoptedEmailed(14) })]);
    // The page in front of the reader is still Sam's, with Sam's words, and says nothing of Rowan's answer.
    expect(await pageOf("Sam")).toBeTruthy();
    expect((await noteBox()).value).toBe(FOR_SAM);
    expect(document.querySelector("[data-decision-said]")).toBeNull();
  });

  it("Undo pressed on the next person's page sends nothing, and the words are still on the first one's", async () => {
    render(<Garden />);
    await pageOf("Rowan");
    await write(FOR_ROWAN);
    await accept();
    await step("Next →", "Sam");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    theWaitEnds();
    expect(posted).toEqual([]);
    expect(toasted.success).not.toHaveBeenCalled();
    await step("← Previous", "Rowan");
    expect((await noteBox()).value).toBe(FOR_ROWAN);
  });

  it("a refusal is said by name too, and stands on that person's page when the reader goes back", async () => {
    decided = () => json({ error: "raced", message: DECIDE_WORDS.raced }, 409);
    render(<Garden />);
    await pageOf("Rowan");
    await write(FOR_ROWAN);
    await accept();
    await step("Next →", "Sam");
    theWaitEnds();
    await waitFor(() => expect(toasted.error).toHaveBeenCalledTimes(1));
    expect(toasted.error.mock.calls[0]).toEqual(["On Rowan's page", expect.objectContaining({ description: DECIDE_WORDS.raced })]);
    expect(toasted.success).not.toHaveBeenCalled();
    await step("← Previous", "Rowan");
    expect((await screen.findByRole("alert")).textContent).toContain(DECIDE_WORDS.raced);
    // Nothing went, so the words are kept.
    expect((await noteBox()).value).toBe(FOR_ROWAN);
  });

  it("control: with the reader back on that page it is said there, not in a toast, and the box is empty again", async () => {
    render(<Garden />);
    await pageOf("Rowan");
    await write(FOR_ROWAN);
    await accept();
    await step("Next →", "Sam");
    await step("← Previous", "Rowan");
    theWaitEnds();
    expect(await screen.findByText(DECIDE_WORDS.adoptedEmailed(14))).toBeTruthy();
    expect(posted.map((p) => p.to)).toEqual([`/api/governance/open-proposals/${ROWAN}/adopt`]);
    expect(toasted.success).not.toHaveBeenCalled();
    expect((await noteBox()).value).toBe("");
  });
});
