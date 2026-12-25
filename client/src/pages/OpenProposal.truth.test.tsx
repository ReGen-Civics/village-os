// @vitest-environment jsdom
/**
 * EVERY LINE IS TRUE AFTER A PRESS (23 Dec 2026). "Where this proposal stands", the scorecards and the buddy list each ask
 * the server themselves, so each is told when anything on the page has been done. A small village stands behind these tests:
 * a press changes it, and what the panel should then say comes from the server's own rule (`trackOf`), never from this file.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { ONBOARDING_WORDS, trackOf, type TrackFacts } from "@shared/applicantOnboarding";
import { PANEL_WORDS } from "@shared/applicationReview";
import { DECIDE_WORDS, DOOR } from "@shared/openProposalDecide";
import { renewalQuestion, type RenewalRisk } from "@shared/renewalPay";
import { consentOf } from "@/test/roleProposalFixture";

const ID = "op-0123456789abcdef0123";
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => {
  const me = { user: { id: "u-wren" } };
  return { useAuth: () => me, useOptionalAuth: () => me };
});
vi.mock("@/modules/ModuleProvider", () => ({
  useModules: () => ({ loaded: true, modules: [{ id: "governance", lifecycle: "members" }] }),
  useModule: () => ({ id: "governance", lifecycle: "members" }),
  useModuleOn: () => false,
}));
vi.mock("@/components/natural/useReducedMotion", () => ({ useReducedMotion: () => true, prefersReducedMotion: () => true }));
vi.mock("wouter", async (orig) => ({ ...(await orig<typeof import("wouter")>()), useParams: () => ({ id: ID }) }));

import OpenProposal from "./OpenProposal";
import { cancelUndo, holdUndo, setUndoWaitMs } from "@/lib/undoHold";

type Stands = "review" | "invited" | "adopted" | "not_invited";
let stands: Stands;
/** The terms and the things to settle that a test puts on the page; most need none. */
let terms: unknown;
let before: unknown;
let mayStartNow: boolean;
/** The circle asked this reader; the panel is there to say so; the role names conversations; and what kind of proposal it is. */
let circleAsks: boolean;
let panelIsThere: boolean;
let talks: boolean;
let kind: "conversation" | null;
/** This reader holds the power to accept or decline. */
let decides: boolean;
/** What a press does to the village before it answers: another person can be quicker. */
let press: (act: string) => Response;
let readsBack: boolean;
let cardsBreak: boolean;
let gets: string[];
let sent: Array<{ act: string; body: unknown }>;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** What the server's own rule says about where the application stands. */
function track(at: Stands = stands) {
  const facts: TrackFacts = {
    decided: at === "adopted" ? "adopted" : at === "not_invited" ? "declined" : null,
    reviewStage: at === "invited" || at === "adopted" ? "invited" : at,
    firstReplied: false,
    shortlist: null,
    refsAsked: false,
    refsGiven: false,
    references: [],
    interviews: [{ state: at === "invited" ? "open" : "waiting", final: false, role: "Kitchen Steward" }],
    sentToCircle: false,
    finalExpected: false,
    jumpedTo: null,
  };
  return trackOf(facts, { welcome: "Welcome Steward", followup: null, finalCall: null, anchorCircle: "Anchor Circle", placing: "Operations" });
}

const proposal = () => ({
  id: ID,
  href: `/open-proposals/${ID}`,
  status: stands === "adopted" ? "adopted" : stands === "not_invited" ? "declined" : "confirmed",
  statusWords: { review: "Waiting for our review", invited: "Invited to the conversations", adopted: "Accepted on 23 Dec", not_invited: "Not invited, on 23 Dec" }[stands],
  proposer: "Rowan",
  season: { id: "s-next", name: "Season of Roots", startsOn: "2037-01-01" },
  roles: [{ id: "r-chef", name: "Chef", circle: "Kitchen Circle", note: "" }],
  why: "I cook.",
  aim: "",
  confirmedOn: "2026-11-01",
  decidedOn: stands === "adopted" || stands === "not_invited" ? "2026-12-23" : null,
  decided: stands === "adopted" ? "Adopted by Operations" : null,
  kind,
  consent: consentOf("open", { you: { asked: circleAsks, answer: null, mayAnswer: circleAsks } }),
  door: { because: DOOR.aRoleHolds, words: "The server's own English." },
  invitation: stands === "adopted" ? { state: "open", sentAt: new Date().toISOString(), emailed: true, askedAt: null } : null,
  founding: { knowUs: [], rampUp: false },
  offer: terms,
  beforeAdopt: before,
  review: { stage: stands === "review" ? "review" : "invited", conversations: talks ? [{ roleId: "r-lead", role: "Kitchen Steward", holders: ["Ana"], minutes: 30, booking: true }] : [] },
  you: { holdsThePower: decides, own: false, mayAdopt: decides && stands === "invited", mayDecline: decides && stands === "invited", mayReview: decides && stands === "review", mayReissue: false, readsTeamNotes: false },
});
const walkthrough = () => ({
  track: track(),
  shortlist: null,
  references: { asked: false, given: false, list: [], total: 0, mayAssign: false },
  roles: [],
  members: stands === "review" || stands === "invited" ? [{ id: "u-ana", name: "Ana" }] : [],
  scorecards: null,
  roleNames: { followup: null, finalCall: null },
  // Nobody has talked with them while our review waits, so nothing is written yet.
  guide: { items: [{ key: "q:1", kind: "quality", text: "Calm hands" }, { key: "q:2", kind: "quality", text: "Early riser" }], notes: stands === "review" ? [] : [{ key: "q:1", by: "Wren", note: "Steady at the stove.", mine: true }] },
  yourSteps: stands === "review" ? ["review"] : [],
  you: { mayShortlist: false, mayAskReferences: false, mayAddFinal: false, isFinalCall: false, holdsPower: true, mayStartNow },
});
const scorecards = () => ({
  criteria: [{ id: "c1", text: "Feeds a crowd calmly" }],
  mayRead: false,
  mayScore: stands === "invited" ? { interviewId: 7, position: 1, minutes: 30 } : null,
  interviews: [{ position: 1, roleName: "Kitchen Steward", minutes: 30, final: false, state: stands === "invited" ? "open" : "waiting", entries: null }],
});

beforeEach(() => {
  setUndoWaitMs(0);
  stands = "review";
  readsBack = true;
  cardsBreak = false;
  gets = [];
  sent = [];
  terms = null;
  before = null;
  mayStartNow = false;
  circleAsks = false;
  panelIsThere = true;
  talks = true;
  kind = null;
  decides = true;
  press = (act) => {
    if (act === "invite") stands = "invited";
    if (act === "adopt") stands = "adopted";
    if (act === "not-invited") stands = "not_invited";
    return json({ success: true, message: `${act} went through.` });
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      const at = String(url);
      const act = at.split("/").at(-1) ?? "";
      if (init?.method === "POST") {
        sent.push({ act, body: JSON.parse(init.body ?? "{}") });
        return press(act);
      }
      gets.push(at);
      if (at === `/api/governance/open-proposals/${ID}`) return readsBack ? json({ proposal: proposal() }) : json({ error: "down" }, 503);
      if (at.endsWith("/walkthrough")) return panelIsThere ? json({ walkthrough: walkthrough() }) : json({ error: "not_found" }, 404);
      if (at.endsWith("/scorecards")) return cardsBreak ? json({ error: "down" }, 503) : json({ scorecards: scorecards(), words: null });
      return json({}, 404);
    }),
  );
});
afterEach(() => {
  cancelUndo();
  setUndoWaitMs(10_000);
  cleanup();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

const says = () => document.querySelector("[data-walk-what]")?.textContent;
const asks = (end: string) => gets.filter((g) => g.endsWith(end)).length;
/** At our review the reader's own step says what the panel would, so the panel does not say it again. */
const opened = async () => {
  render(<OpenProposal />);
  await waitFor(() => expect(document.querySelector('[data-walk-your-step="review"]')).not.toBeNull());
};

describe("the application's page, after each press", () => {
  it("INVITED: the panel says what is next now, the first conversation opens for its scorecard, and each is asked once", async () => {
    await opened();
    expect(screen.queryByRole("button", { name: PANEL_WORDS.submit })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.review.invite }));
    await waitFor(() => expect(says()).toBe(track("invited").next));
    expect(track("invited").next).not.toBe(track("review").next);
    expect(await screen.findByRole("button", { name: PANEL_WORDS.submit })).toBeTruthy();
    // Nothing is left of the step that is over.
    expect(document.querySelector("[data-walk-yours]")).toBeNull();
    expect(screen.queryByRole("link", { name: ONBOARDING_WORDS.primary.review })).toBeNull();
    // One read when the page opened and one after the act, the buddy's list among them (it comes with the panel's read).
    expect([asks("/walkthrough"), asks("/scorecards"), asks(ID)]).toEqual([2, 2, 2]);
    expect(await screen.findByRole("option", { name: "Ana" })).toBeTruthy();
  });

  it("ACCEPTED: it looks decided. What happened, who welcomes them and what is next; no act, and no box for a step that is over", async () => {
    stands = "invited";
    render(<OpenProposal />);
    await waitFor(() => expect(says()).toBe(track("invited").next));
    expect(screen.getAllByRole("button", { name: "Save my note" })).toHaveLength(2);
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.adopt }));
    await waitFor(() => expect(says()).toBe(track("adopted").next));
    const panel = document.querySelector("[data-walkthrough]") as HTMLElement;
    expect(panel.querySelector("[data-walk-decided]")?.getAttribute("data-walk-decided")).toBe("welcome");
    expect(panel.querySelector("[data-walk-outcome]")?.textContent).toBe("Accepted on 23 Dec");
    expect(panel.querySelector("[data-walk-who]")?.textContent).toBe("Welcome Steward");
    expect(panel.querySelector("[data-walk-act]")).toBeNull();
    expect(panel.querySelectorAll("textarea, input, select, button")).toHaveLength(0);
    // What was written is still there to read; the question nobody answered is gone.
    expect(panel.textContent).toContain("Steady at the stove.");
    expect(panel.textContent).not.toContain("Early riser");
    expect(screen.getByRole("link", { name: "The decision" })).toBeTruthy();
  });

  it("NOT INVITED: one calm line on what happened and that nothing is left, and nobody is asked to do anything", async () => {
    await opened();
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.review.notInvite }));
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.review.notInviteYes }));
    await waitFor(() => expect(says()).toBe(track("not_invited").next));
    const tile = document.querySelector("[data-walk-decided]") as HTMLElement;
    expect(tile.textContent).toBe(`Not invited, on 23 Dec${track("not_invited").next}`);
    expect(screen.queryByText(ONBOARDING_WORDS.whoActs)).toBeNull();
  });

  it("REFUSED because somebody else was quicker: the refusal is said, and the page shows what they decided", async () => {
    stands = "invited";
    render(<OpenProposal />);
    await waitFor(() => expect(says()).toBe(track("invited").next));
    press = () => {
      stands = "adopted";
      return json({ error: "raced", message: DECIDE_WORDS.raced }, 409);
    };
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.adopt }));
    await waitFor(() => expect(says()).toBe(track("adopted").next));
    expect(screen.getByRole("alert").textContent).toContain(DECIDE_WORDS.raced);
    expect(screen.queryByRole("button", { name: DECIDE_WORDS.adopt })).toBeNull();
  });

  it("ONE PART NOT READ AGAIN: the scorecards say they may be old, keep a half-written one, and a press tries again", async () => {
    stands = "invited";
    render(<OpenProposal />);
    const heard = (await screen.findByLabelText(PANEL_WORDS.evidenceLabel)) as HTMLInputElement;
    fireEvent.change(heard, { target: { value: "Cooked for sixty." } });
    cardsBreak = true;
    press = () => json({ error: "raced", message: DECIDE_WORDS.raced }, 409);
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.adopt }));
    const old = await waitFor(() => document.querySelector('[data-review-panel] [data-did-not-load="old"]') ?? Promise.reject(new Error("the scorecards do not say it")));
    expect((screen.getByLabelText(PANEL_WORDS.evidenceLabel) as HTMLInputElement).value).toBe("Cooked for sixty.");
    cardsBreak = false;
    fireEvent.click(old.querySelector("button") as HTMLElement);
    await waitFor(() => expect(document.querySelector("[data-did-not-load]")).toBeNull());
  });

  it("THE SCORECARD speaks to the people who hold the talks, never with the applicant's own sentence", async () => {
    stands = "invited";
    render(<OpenProposal />);
    await screen.findByRole("button", { name: PANEL_WORDS.submit });
    expect(document.querySelector("[data-talk-order]")?.textContent).toBe("They talk with Kitchen Steward.");
    // Its button is the page's own, which is seen by night as by day; a fixed teal was dark on dark.
    expect(screen.getByRole("button", { name: PANEL_WORDS.submit }).className).toMatch(/\bbg-notice\b/);
    expect(document.querySelector("[data-review-panel]")?.textContent).not.toMatch(/you book/i);
  });

  it("NOT READ AGAIN: the page stays, says it may be old, and a press tries again", async () => {
    await opened();
    readsBack = false;
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.review.invite }));
    const old = await waitFor(() => document.querySelector("[data-op-old]") ?? Promise.reject(new Error("nothing says it is old")));
    expect(old.getAttribute("role")).toBe("alert");
    expect(screen.getByText("invite went through.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    readsBack = true;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(says()).toBe(track("invited").next));
    expect(document.querySelector("[data-op-old]")).toBeNull();
  });
});

const TERMS = {
  revision: 1,
  rows: [
    { key: "allowance", label: "Allowance", suggested: "Paid for.", current: "Tools each moon.", theirs: { choice: "talk", note: "" }, state: "waiting", changed: true },
    { key: "ending", label: "Ending", suggested: "One moon's notice.", current: "Two moons' notice.", theirs: { choice: "accept", note: "" }, state: "accept", changed: true },
  ],
  theirCommitment: 60,
  roleCommitment: 100,
  ourCommitment: 60,
  history: [{ n: 1, at: "2025-11-30T09:00:00.000Z", by: "Wren", changes: [] }],
  openTalks: ["Allowance"],
};
const FULL = { ask: "", roles: [{ roleId: "r-chef", name: "Chef", used: 100, adding: 100, target: 100, words: "" }] };

describe("what to settle before accepting (23 Dec 2026)", () => {
  it("stands together above the buddy and the buttons, and a grey Accept says what it waits for until each is ticked", async () => {
    stands = "invited";
    terms = TERMS;
    before = { conversations: [], seatsFull: [], seatsWords: null, overLimit: FULL };
    render(<OpenProposal />);
    const accept = (await screen.findByRole("button", { name: DECIDE_WORDS.adopt })) as HTMLButtonElement;
    const box = document.querySelector("[data-settle-first]") as HTMLElement;
    expect(box.querySelector("[data-open-talks]")).not.toBeNull();
    expect(box.querySelector("[data-over-limit]")).not.toBeNull();
    const buddy = await waitFor(() => document.querySelector("[data-buddy-picker]") ?? Promise.reject(new Error("no buddy yet")));
    for (const after of [buddy, accept]) expect(box.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const why = () => document.querySelector("[data-what-waits]");
    expect(why()?.textContent).toBe("To settle first: the open terms and a role above its limit.");
    expect(why()?.getAttribute("href")).toBe("#op-settle");
    expect([accept.disabled, accept.getAttribute("aria-describedby")]).toEqual([true, why()?.id]);
    fireEvent.click(screen.getByRole("checkbox", { name: "I know. Accept anyway" }));
    expect([accept.disabled, why()?.textContent]).toEqual([true, "To settle first: a role above its limit."]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Yes, continue above the limit" }));
    expect([accept.disabled, why()]).toEqual([false, null]);
    fireEvent.click(accept);
    await waitFor(() => expect(sent).toEqual([{ act: "adopt", body: { confirmOpenTalks: true, confirmOverLimit: true } }]));
  });
});

describe("somebody who holds the role now (23 Dec 2026; shared/renewalPay.ts)", () => {
  const renewal: RenewalRisk = {
    name: "Rowan", roles: ["Chef"], only: true, endsOn: "2037-03-23", today: true, vote: false,
    moon: { firstDay: "2037-03-08", lastDay: "2037-04-06", running: true }, days: 15, dueOn: "2037-04-04", acceptBy: "2037-04-07",
  };

  it("is asked about on the press, before the ten seconds of Undo; Wait sends nothing, Accept anyway says so to the server", async () => {
    stands = "invited";
    before = { conversations: [], seatsFull: [], seatsWords: null, renewal };
    setUndoWaitMs(10_000);
    render(<OpenProposal />);
    const accept = await screen.findByRole("button", { name: DECIDE_WORDS.adopt });
    accept.focus();
    fireEvent.click(accept);
    expect(await screen.findByText(renewalQuestion(renewal))).toBeTruthy();
    // One question at a time: no second Accept stands under it.
    expect(accept.closest("[hidden]")).not.toBeNull();
    expect(screen.queryByRole("button", { name: /^Undo/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Wait" }));
    await waitFor(() => expect(document.querySelector("[data-renewal-ask]")).toBeNull());
    expect([sent, screen.queryByRole("button", { name: /^Undo/ })]).toEqual([[], null]);
    await waitFor(() => expect([accept.closest("[hidden]"), document.activeElement]).toEqual([null, accept]));

    setUndoWaitMs(0);
    fireEvent.click(accept);
    fireEvent.click(await screen.findByRole("button", { name: "Accept anyway" }));
    await waitFor(() => expect(sent).toEqual([{ act: "adopt", body: { confirmRenewal: true } }]));
  });
});

describe("a decided application reads as decided (23 Dec 2026)", () => {
  it("ACCEPTED: the heading, the terms as recorded with nobody waiting, and when the invitation went as a person says it", async () => {
    stands = "adopted";
    terms = TERMS;
    render(<OpenProposal />);
    expect(await screen.findByRole("heading", { level: 1, name: "Rowan, accepted for Chef" })).toBeTruthy();
    const panel = document.querySelector("[data-terms-we-offer]") as HTMLElement;
    expect(panel.querySelector("[data-terms-line]")?.textContent).toMatch(/^Recorded as worded on 23 December( \d{4})?\.$/);
    // "Agreed" stands; what was still open waits for nobody any more, and no word says we "would" agree.
    expect(Array.from(panel.querySelectorAll("[data-term-state]")).map((e) => e.textContent)).toEqual(["Agreed"]);
    expect(panel.textContent).not.toMatch(/Waiting for their answer|We'd agree|We agree it together/);
    expect(panel.textContent).toContain("Our side: 60%");
    expect(panel.querySelector("[data-terms-history]")?.textContent).toContain("Revision 1, 30 November 2025, by Wren");
    expect(document.querySelector("[data-invitation-sent]")?.textContent).toMatch(/^The invitation went to them by email today at \d{1,2}:\d{2}\.$/);
    expect(document.querySelector("[data-open-proposal-lede]")).toBeNull();
  });

  it("NOT INVITED: the heading is past, and the terms were not taken on", async () => {
    stands = "not_invited";
    terms = TERMS;
    render(<OpenProposal />);
    expect(await screen.findByRole("heading", { level: 1, name: "Rowan applied for Chef" })).toBeTruthy();
    expect(document.querySelector("[data-terms-line]")?.textContent).toMatch(/They were not taken on\.$/);
  });

  it("control: while it waits, it applies, the terms are offered and an answer is waited for", async () => {
    stands = "invited";
    terms = TERMS;
    render(<OpenProposal />);
    expect(await screen.findByRole("heading", { level: 1, name: "Rowan applies for Chef" })).toBeTruthy();
    const panel = document.querySelector("[data-terms-we-offer]") as HTMLElement;
    expect(panel.textContent).toContain("Waiting for their answer");
    expect(panel.textContent).toContain("We'd agree 60%");
  });
});

describe("the not-invited letter waits for Undo, as every letter that ends an application does (23 Dec 2026)", () => {
  it("sends nothing while the bar shows, and Undo keeps the application open", async () => {
    setUndoWaitMs(10_000);
    await opened();
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.review.notInvite }));
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.review.notInviteYes }));
    expect(await screen.findByText("Sending Rowan the not-invited letter. You have 10 seconds.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    // The wait is over for whatever was still held: nothing was.
    act(() => {
      holdUndo("Another act.", () => {}, "another");
      cancelUndo();
    });
    expect(sent).toEqual([]);
    expect(screen.getByRole("button", { name: DECIDE_WORDS.review.invite })).toBeTruthy();
  });
});

describe("the person first, and one clear step (23 Dec 2026)", () => {
  const order = (...marks: string[]) => {
    const at = marks.map((m) => document.querySelector(m));
    expect(at.map((el, i) => (el ? null : marks[i])).filter(Boolean)).toEqual([]);
    return at.every((el, i) => i === 0 || !!((at[i - 1] as Node).compareDocumentPosition(el as Node) & Node.DOCUMENT_POSITION_FOLLOWING));
  };

  it("while our review waits: who it is, their own words, then where it stands, with no question about a talk nobody has had", async () => {
    await opened();
    const header = document.querySelector("[data-person-header]") as HTMLElement;
    expect(header.querySelector("h1")?.textContent).toBe("Rowan applies for Chef");
    expect(header.querySelector("[data-person-stands]")?.textContent).toMatch(/^Waiting for our review · arrived 1 November/);
    expect(order("[data-person-header]", "#op-part-words", "[data-walkthrough]", "[data-op-parts]")).toBe(true);
    // Their words are the very next thing, so no line of them is said twice.
    expect(document.querySelector("[data-person-why]")).toBeNull();
    const panel = document.querySelector("[data-walkthrough]") as HTMLElement;
    expect(panel.querySelectorAll("textarea")).toHaveLength(0);
    expect(panel.querySelector("[data-walk-gathered]")).toBeNull();
    // The step leads to the buttons themselves, and says once what the panel would have said again.
    expect(panel.querySelector('[data-walk-your-step="review"] a')?.getAttribute("href")).toBe("#op-decide-panel");
    expect(screen.queryByRole("link", { name: ONBOARDING_WORDS.primary.review })).toBeNull();
    expect(document.body.textContent?.match(/Read the application/g)).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Your decision" })).toBeTruthy();
  });

  it("once it moves on: one line of why them under their name, their words folded in their place, and the guide opens with the talk", async () => {
    stands = "invited";
    render(<OpenProposal />);
    await waitFor(() => expect(says()).toBe(track("invited").next));
    expect(document.querySelector("[data-person-why]")?.textContent).toBe("I cook.");
    expect(order("[data-person-header]", "[data-walkthrough]", "[data-op-parts]", "#op-part-words")).toBe(true);
    expect(screen.getAllByRole("button", { name: "Save my note" })).toHaveLength(2);
    // Nothing is written up yet, so no heading stands over nothing.
    expect(screen.queryByText(ONBOARDING_WORDS.gatheredHeading)).toBeNull();
  });

  it("the invitation waits for Undo too, since a thumb now reaches it from anywhere on the page", async () => {
    setUndoWaitMs(10_000);
    await opened();
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.review.invite }));
    expect(await screen.findByText("Inviting Rowan to the conversations. You have 10 seconds.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    act(() => {
      holdUndo("Another act.", () => {}, "another");
      cancelUndo();
    });
    expect(sent).toEqual([]);
  });

  it("choosing the day they start is an edged button at the foot of the panel, and says what it records", async () => {
    mayStartNow = true;
    await opened();
    const panel = document.querySelector("[data-walkthrough]") as HTMLElement;
    const choice = screen.getByRole("button", { name: "Start them the day they are accepted" });
    expect(choice.closest("[data-walk-next]")).toBeNull();
    expect(panel.lastElementChild?.contains(choice)).toBe(true);
    expect(choice.className).not.toContain("bg-notice");
    // The invitation is the one gold act on the page.
    expect(Array.from(document.querySelectorAll("button.bg-notice, a.bg-notice")).map((b) => b.textContent)).toEqual([DECIDE_WORDS.review.invite]);
  });

  it("one place says what waits on the reader: the circle's question is a step like the others, with no bar pinned over the page", async () => {
    stands = "invited";
    circleAsks = true;
    render(<OpenProposal />);
    const step = await waitFor(() => document.querySelector('[data-walk-your-step="consent"] a') ?? Promise.reject(new Error("the circle's question is not a step")));
    expect([step.textContent, step.getAttribute("href")]).toEqual(["Say whether you consent, or object", "#op-round"]);
    expect(document.getElementById("op-round")).not.toBeNull();
    expect(document.querySelector("[data-walk-yours]")?.textContent).toMatch(/^Your next step/);
    expect(document.querySelector("[data-your-turn]")).toBeNull();
  });

  it("where no panel is there to say it, the lit door to the circle's question still stands", async () => {
    stands = "invited";
    circleAsks = true;
    panelIsThere = false;
    render(<OpenProposal />);
    expect((await screen.findByRole("link", { name: "Go to the circle's answer" })).getAttribute("href")).toBe("#op-round");
  });
});

describe("what a press answered, in the reader's language (23 Dec 2026)", () => {
  afterEach(() => act(() => i18n.loadAndActivate({ locale: "en", messages: {} })));

  it("who decides, and what is left before accepting, are said by the page from what the server names", async () => {
    stands = "invited";
    before = {
      skipped: ["conversations", "newerStep"],
      skippedWords: ["The server's own English.", "A step this page does not know."],
      conversations: [{ roleId: "r-lead", role: "Kitchen Steward", unheld: false, words: "The server's own English." }],
      seatsFull: [{ name: "Chef", seats: 1, taken: 1 }],
      seatsWords: "The server's own English.",
      overLimit: null,
    };
    const { unmount } = render(<OpenProposal />);
    await screen.findByText(DECIDE_WORDS.skips.conversations);
    const left = document.querySelector("[data-before-adopt]")?.textContent ?? "";
    for (const line of [DECIDE_WORDS.conversationMissing("Kitchen Steward"), DECIDE_WORDS.seatsFull([{ name: "Chef", seats: 1, taken: 1 }]), "A step this page does not know."]) expect(left).toContain(line);
    expect(left).not.toContain("The server's own English.");
    unmount();
    // Somebody who holds the conversation and may not decide reads who does.
    decides = false;
    render(<OpenProposal />);
    await waitFor(() => expect(document.querySelector("[data-door]")?.textContent).toBe(DECIDE_WORDS.door[DOOR.aRoleHolds]));
  });

  it("the page says each sentence itself, and shows the server's English only for one it does not hold", async () => {
    act(() => i18n.loadAndActivate({ locale: "es", messages: {} }));
    await opened();
    press = () => {
      stands = "invited";
      return json({ success: true, message: "The server's own English.", said: [{ says: "review.invitedEmailed" }] });
    };
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.review.invite }));
    const answer = () => document.querySelector("[data-decision-said]")?.textContent;
    await waitFor(() => expect(answer()).toBe(DECIDE_WORDS.review.invitedEmailed));
    press = () => json({ success: true, message: "A newer server says this.", said: [{ says: "notHereYet" }] });
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.decline }));
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.declineYes }));
    await waitFor(() => expect(answer()).toBe("A newer server says this."));
  });
});

describe("a role that names no conversations (23 Dec 2026)", () => {
  it("our yes goes to the circle, and the button, the step, the line above it and the Undo all say so", async () => {
    talks = false;
    setUndoWaitMs(10_000);
    await opened();
    expect(screen.queryByRole("button", { name: DECIDE_WORDS.review.invite })).toBeNull();
    expect(screen.getByText(DECIDE_WORDS.review.noConversations)).toBeTruthy();
    expect(document.querySelector('[data-walk-your-step="review"]')?.textContent).toBe("Read the application, then send it to the circle or send the not-invited letter");
    fireEvent.click(screen.getByRole("button", { name: "Send it to the circle" }));
    expect(await screen.findByText("Sending Rowan's proposal to the circle. You have 10 seconds.")).toBeTruthy();
  });

  it("after the press the page says what the server answered, word for word", async () => {
    talks = false;
    await opened();
    press = () => {
      stands = "invited";
      return json({ success: true, stage: "agreement", emailed: true, message: "Sent to the circle. One letter went by email." });
    };
    fireEvent.click(screen.getByRole("button", { name: "Send it to the circle" }));
    expect((await screen.findByText("Sent to the circle. One letter went by email.")).closest("[data-decision-said]")).not.toBeNull();
    expect(sent.map((x) => x.act)).toEqual(["invite"]);
  });

  it("somebody who asked only to talk is invited, never sent to a circle, and the page says who writes with times", async () => {
    talks = false;
    kind = "conversation";
    await opened();
    expect(screen.getByRole("button", { name: DECIDE_WORDS.review.invite })).toBeTruthy();
    expect(screen.queryByText(DECIDE_WORDS.review.noConversations)).toBeNull();
    expect(document.querySelector("[data-our-review]")?.textContent).toContain("They asked to talk first, and this role names no conversations.");
  });
});
