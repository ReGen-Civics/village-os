// @vitest-environment jsdom
/**
 * The walkthrough on an application's page: the stage track, who acts next, one act per stage,
 * the references with their owners and notes, and the gathered view. It renders nothing for a
 * reader the door answers 404, and it ranks nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { ONBOARDING_WORDS, TRACK, TRACK_WORDS } from "@shared/applicantOnboarding";
import type { Said } from "@shared/said";

let served: { status: number; body: unknown } = { status: 404, body: {} };
let posts: Array<{ url: string; body: any }> = [];
/** Answers held back, oldest first, when a test wants to choose the order they come in. */
let held: Array<() => void> | null = null;
/** What an act names beside its English, as the server does (shared/said.ts). */
let named: { said?: Said[] } = {};
/** The language each read of the panel asked for. */
let langs: Array<string | undefined> = [];
vi.mock("@/lib/gameApi", () => ({
  gameFetch: async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push({ url, body: JSON.parse(String(init.body ?? "{}")) });
      return new Response(JSON.stringify({ success: true, message: "Done.", ...named }), { status: 200, headers: { "content-type": "application/json" } });
    }
    langs.push((init?.headers as Record<string, string> | undefined)?.["X-Village-Locale"]);
    const now = new Response(JSON.stringify(served.body), { status: served.status, headers: { "content-type": "application/json" } });
    if (held) await new Promise<void>((go) => held?.push(go));
    return now;
  },
}));

import Walkthrough from "./Walkthrough";

const stages = (now: string) => TRACK.map((key, i) => ({ key, label: TRACK_WORDS[key], state: TRACK.indexOf(now as any) > i ? "done" : key === now ? "now" : "later" }));
const you = { mayShortlist: false, mayAskReferences: false, mayAddFinal: false, isFinalCall: false, holdsPower: false };
const walk = (over: Record<string, unknown> = {}) => ({
  walkthrough: {
    track: { stages: stages("review"), now: "review", who: "the holders of the power to place people in roles", next: "Shortlist this application, or say it is not shortlisted.", primary: "shortlist" },
    shortlist: null,
    references: { asked: false, given: false, list: [], total: 0, mayAssign: false },
    roles: [],
    members: [],
    scorecards: null,
    roleNames: { followup: "People and Operations", finalCall: "Lead Steward" },
    you,
    ...over,
  },
});

const REF = {
  id: 7,
  position: 1,
  name: "Ana Reference",
  contact: "ana@example.test",
  how: "We built a garden.",
  ally: "Runs the seed library.",
  owner: { roleId: "r-hr", roleName: "People and Operations", userId: null, userName: null, isDefault: true },
  notes: null,
  notesOn: null,
  followedUp: false,
  mine: false,
};

beforeEach(() => {
  posts = [];
  named = {};
  held = null;
});
afterEach(() => cleanup());

/** A page that has just read the application again raises `version` (OpenProposal.tsx, SeatApplication.tsx). */
describe("told that something on the page was done (23 Dec 2026)", () => {
  const REFERENCE = "op-0123456789abcdef0123";
  const at = (next: string, over: Record<string, unknown> = {}) => ({ status: 200, body: walk({ track: { stages: stages("review"), now: "review", who: "Operations", next, primary: "shortlist" }, ...over }) });
  const what = () => document.querySelector("[data-walk-what]")?.textContent;

  it("asks again on each version, and an older answer that comes back late changes nothing", async () => {
    served = at("Before the act.");
    const page = render(<Walkthrough applicationRef={REFERENCE} version={1} />);
    await waitFor(() => expect(what()).toBe("Before the act."));
    held = [];
    served = at("After the first act.");
    page.rerender(<Walkthrough applicationRef={REFERENCE} version={2} />);
    served = at("After the second act.");
    page.rerender(<Walkthrough applicationRef={REFERENCE} version={3} />);
    await waitFor(() => expect(held).toHaveLength(2));
    const [first, second] = held;
    second();
    await waitFor(() => expect(what()).toBe("After the second act."));
    first();
    await new Promise((r) => setTimeout(r, 20));
    expect(what()).toBe("After the second act.");
  });

  it("leaves the reading to a page that raises a version, and reads for itself on one that does not", async () => {
    served = at("Before.", { you: { ...you, mayShortlist: true } });
    const told = vi.fn();
    render(<Walkthrough applicationRef={REFERENCE} version={1} onChanged={told} />);
    served = at("After.");
    fireEvent.click(await screen.findByRole("button", { name: ONBOARDING_WORDS.primary.shortlist }));
    await waitFor(() => expect(told).toHaveBeenCalledTimes(1));
    expect(what()).toBe("Before.");
    cleanup();

    served = at("Before.", { you: { ...you, mayShortlist: true } });
    render(<Walkthrough applicationRef={REFERENCE} onChanged={told} />);
    const button = await screen.findByRole("button", { name: ONBOARDING_WORDS.primary.shortlist });
    served = at("After.");
    fireEvent.click(button);
    await waitFor(() => expect(what()).toBe("After."));
    expect(told).toHaveBeenCalledTimes(2);
  });

  it("keeps saying for the whole visit what had changed since the last one: the first read marks it read", async () => {
    served = at("One.", { changedSinceRead: ["why"] });
    const page = render(<Walkthrough applicationRef={REFERENCE} version={1} />);
    const changed = () => document.querySelector("[data-walk-changed-since]")?.textContent;
    await waitFor(() => expect(changed()).toBeTruthy());
    const said = changed();
    served = at("Two.", { changedSinceRead: [] });
    page.rerender(<Walkthrough applicationRef={REFERENCE} version={2} />);
    await waitFor(() => expect(what()).toBe("Two."));
    expect(changed()).toBe(said);
  });

  it("a step that is the stage's own sentence stands alone; a later stage keeps what follows from its act", async () => {
    const first = { stages: stages("review"), now: "review", who: "Operations", next: "Send the applicant a first reply.", primary: "first_reply" };
    served = at("", { track: first, yourSteps: ["first_reply"], you: { ...you, mayFirstReply: true, holdsPower: true } });
    const page = render(<Walkthrough applicationRef={REFERENCE} version={1} />);
    await screen.findByRole("button", { name: ONBOARDING_WORDS.primary.first_reply });
    expect(what()).toBeUndefined();
    // CONTROL: said to somebody whose step it is not.
    served = at("", { track: first, yourSteps: [] });
    page.rerender(<Walkthrough applicationRef={REFERENCE} version={2} />);
    await waitFor(() => expect(what()).toBe("Send the applicant a first reply."));
    served = at("Shortlist this application. Shortlisting begins References and proposal.", { yourSteps: ["shortlist"], you: { ...you, mayShortlist: true, holdsPower: true } });
    page.rerender(<Walkthrough applicationRef={REFERENCE} version={3} />);
    await waitFor(() => expect(what()).toContain("Shortlisting begins References and proposal."));
  });

  it("a read that breaks is said, with a way to try again; the old lines do not stand on", async () => {
    served = at("Before the act.");
    const page = render(<Walkthrough applicationRef={REFERENCE} version={1} />);
    await waitFor(() => expect(what()).toBe("Before the act."));
    served = { status: 503, body: {} };
    page.rerender(<Walkthrough applicationRef={REFERENCE} version={2} />);
    expect((await screen.findByRole("alert")).textContent).toBe("This part did not load.");
    expect(what()).toBeUndefined();
    served = at("After the act.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(what()).toBe("After the act."));
  });

  it("asks in the reader's language, and again when it changes: the server says whose move it is", async () => {
    served = at("Before.");
    langs = [];
    // Under the provider, as on the site: a change of language draws the page again.
    render(<I18nProvider i18n={i18n}><Walkthrough applicationRef={REFERENCE} version={1} /></I18nProvider>);
    await waitFor(() => expect(what()).toBe("Before."));
    try {
      served = at("Lea la solicitud.");
      act(() => i18n.loadAndActivate({ locale: "es", messages: {} }));
      await waitFor(() => expect(what()).toBe("Lea la solicitud."));
      expect(langs).toEqual([undefined, "es"]);
    } finally {
      act(() => i18n.loadAndActivate({ locale: "en", messages: {} }));
    }
  });

  it("decided: a reference is read and no longer asked for", async () => {
    served = {
      status: 200,
      body: walk({
        track: { stages: stages("start"), now: "start", who: "Welcome Steward", next: "Welcome them on their start day.", primary: "welcome" },
        references: { asked: true, given: true, list: [{ ...REF, mine: true, notes: "Called her: warm and clear." }], total: 1, mayAssign: false },
      }),
    };
    render(<Walkthrough applicationRef={REFERENCE} outcome="Accepted on 23 Dec" />);
    expect(await screen.findByText("Called her: warm and clear.")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect((document.querySelector("[data-walk-references]") as HTMLDetailsElement).open).toBe(false);
    expect(document.querySelector("[data-walk-outcome]")?.textContent).toBe("Accepted on 23 Dec");
  });
});

describe("the walkthrough", () => {
  it("renders nothing for a reader the door answers 404", async () => {
    served = { status: 404, body: { error: "not_found" } };
    const { container } = render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.innerHTML).toBe("");
  });

  it("draws every stage, says who acts next by role, and offers the one act: shortlist or not", async () => {
    served = { status: 200, body: walk({ you: { ...you, mayShortlist: true, holdsPower: true } }) };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    expect(await screen.findByRole("heading", { level: 2, name: ONBOARDING_WORDS.heading })).toBeTruthy();
    expect(document.querySelectorAll("[data-walk-stage]")).toHaveLength(TRACK.length);
    // D2: the card is the `#walkthrough` a member application's notices land on (server/lib/applicationReview.ts `scorecardHref`).
    expect(document.getElementById("walkthrough")?.hasAttribute("data-walkthrough")).toBe(true);
    expect(document.querySelector('[data-walk-stage="review"]')?.getAttribute("aria-current")).toBe("step");
    expect(screen.getByText("the holders of the power to place people in roles")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: ONBOARDING_WORDS.primary.shortlist }));
    await screen.findByText("Done.");
    expect(posts).toEqual([{ url: "/api/governance/applications/op-0123456789abcdef0123/shortlist", body: { answer: "yes" } }]);
  });

  it("QA round 2: who acts next and the act come before the stage track, so the act is on a phone's first screen", async () => {
    served = { status: 200, body: walk({ you: { ...you, mayShortlist: true, holdsPower: true } }) };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    await screen.findByRole("heading", { level: 2, name: ONBOARDING_WORDS.heading });
    const next = document.querySelector("[data-walk-next]")!;
    const track = document.querySelector("[data-walk-track]")!;
    expect(next.compareDocumentPosition(track) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(next.querySelector("[data-walk-shortlist]")).toBeTruthy();
    // QA round 3: who acts, then the act, then what happens next; the intro waits below sm.
    const who = next.querySelector("[data-walk-who]")!;
    const act = next.querySelector("[data-walk-act]")!;
    const what = next.querySelector("[data-walk-what]")!;
    expect(who.compareDocumentPosition(act) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(act.compareDocumentPosition(what) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText(ONBOARDING_WORDS.intro).className.split(" ")).toEqual(expect.arrayContaining(["hidden", "sm:block"]));
    // The track is trail stones, the one you stand on gold, with every stage's name kept for a screen reader.
    expect(document.querySelector('[data-walk-stage="review"] .jw-stone')?.getAttribute("data-state")).toBe("here");
    expect(document.querySelector('[data-walk-stage="received"] .jw-stone')?.getAttribute("data-state")).toBe("done");
    for (const key of TRACK) expect(document.querySelector(`[data-walk-stage="${key}"]`)?.textContent).toContain(TRACK_WORDS[key]);
  });

  it("QA round 3: 'Go to the decision' is gold-edged when the decide panel and its gold act are on the page", async () => {
    served = { status: 200, body: walk({ track: { stages: stages("agreement"), now: "agreement", who: "the circle", next: "Decide.", primary: "decide" } }) };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" decideOnPage />);
    expect((await screen.findByRole("link", { name: ONBOARDING_WORDS.primary.decide })).getAttribute("data-walk-decide")).toBe("edged");
    // QA rounds 4 and 5: below md the floating panel holds Adopt and Decline, so the words point there; from md up
    // (no floating bar) the link shows.
    expect(screen.getByText(ONBOARDING_WORDS.decideBelow).className.split(" ")).toContain("md:hidden");
    expect(screen.getByRole("link", { name: ONBOARDING_WORDS.primary.decide }).parentElement?.className.split(" ")).toEqual(expect.arrayContaining(["hidden", "md:block"]));
    cleanup();
    // CONTROL: with no decide panel on the page, the link is the page's gold act.
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    expect((await screen.findByRole("link", { name: ONBOARDING_WORDS.primary.decide })).getAttribute("data-walk-decide")).toBe("gold");
  });

  it("QA round 2: a bell's link to a part of the card lands there once the card has loaded", async () => {
    const seen: string[] = [];
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      seen.push(this.id);
    } as typeof was;
    window.history.replaceState(null, "", "#walk-heading");
    try {
      served = { status: 200, body: walk() };
      render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
      await screen.findByRole("heading", { level: 2, name: ONBOARDING_WORDS.heading });
      await new Promise((r) => setTimeout(r, 0));
      expect(seen).toEqual(["walk-heading"]);
      // QA round 4: the page grows after the jump, so it lands again once it settles...
      await new Promise((r) => setTimeout(r, 400));
      expect(seen).toEqual(["walk-heading", "walk-heading"]);
      // ...and never again once the reader has moved the page themselves.
      window.dispatchEvent(new Event("wheel"));
      await new Promise((r) => setTimeout(r, 700));
      expect(seen).toEqual(["walk-heading", "walk-heading"]);
    } finally {
      Element.prototype.scrollIntoView = was;
      window.history.replaceState(null, "", "#");
    }
  });

  it("D1: on the default path the first reply has its own button, which says what it does and who is told before the press", async () => {
    const firstReply = { track: { stages: stages("review"), now: "review", who: "the holders of the power to place people in roles", next: "Send the applicant a first reply.", primary: "first_reply" } };
    served = { status: 200, body: walk({ ...firstReply, you: { ...you, mayFirstReply: true, mayShortlist: true, holdsPower: true } }) };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" decideOnPage />);
    const button = await screen.findByRole("button", { name: ONBOARDING_WORDS.primary.first_reply });
    // The consequence is said above the control, inside the act, before anything is pressed.
    const tells = screen.getByText(ONBOARDING_WORDS.firstReplyTells);
    expect(tells.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tells.closest("[data-walk-act]")).toBeTruthy();
    expect(posts).toEqual([]);
    // It is the stage's act: no "Go to our review" link to a panel holding only Adopt and Decline.
    expect(screen.queryByRole("link", { name: ONBOARDING_WORDS.primary.review })).toBeNull();
    fireEvent.click(button);
    await new Promise((r) => setTimeout(r, 20));
    expect(posts).toEqual([{ url: "/api/governance/applications/op-0123456789abcdef0123/first-reply", body: {} }]);
    cleanup();
    // CONTROL: a reader the route would refuse sees the stage and no button.
    served = { status: 200, body: walk({ ...firstReply, you: { ...you, mayFirstReply: false } }) };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    await screen.findByRole("heading", { level: 2, name: ONBOARDING_WORDS.heading });
    expect(screen.queryByRole("button", { name: ONBOARDING_WORDS.primary.first_reply })).toBeNull();
    expect(screen.queryByText(ONBOARDING_WORDS.firstReplyTells)).toBeNull();
  });

  it("a reader who may not shortlist sees the stage and no button", async () => {
    served = { status: 200, body: walk() };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    await screen.findByRole("heading", { level: 2, name: ONBOARDING_WORDS.heading });
    expect(screen.queryByRole("button", { name: ONBOARDING_WORDS.primary.shortlist })).toBeNull();
  });

  it("shows each reference with its default owner role, and the owner writes notes", async () => {
    served = {
      status: 200,
      body: walk({
        track: { stages: stages("references"), now: "references", who: "People and Operations and the other follow-up owners, and the conversation roles", next: "x", primary: "follow_up" },
        references: { asked: true, given: true, list: [{ ...REF, mine: true }], total: 1, mayAssign: false },
      }),
    };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    expect(await screen.findByText("ana@example.test")).toBeTruthy();
    expect(screen.getByText(ONBOARDING_WORDS.ownerDefault("People and Operations"))).toBeTruthy();
    fireEvent.change(screen.getByLabelText(ONBOARDING_WORDS.notes), { target: { value: "Called her." } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: ONBOARDING_WORDS.notesSave }));
    await screen.findByText("Done.");
    expect(posts).toEqual([{ url: "/api/governance/applications/op-0123456789abcdef0123/references/7/notes", body: { notes: "Called her.", followedUp: true } }]);
  });

  it("QA round 5: at our review the founder's 'Go to our review' shows at every width, and never says 'Adopt or decline below'", async () => {
    for (const now of ["received", "review"] as const) {
      served = { status: 200, body: walk({ track: { stages: stages(now), now, who: "the holders of the power to place people in roles", next: "Read it.", primary: "review" } }) };
      render(<Walkthrough applicationRef="op-0123456789abcdef0123" decideOnPage />);
      const link = await screen.findByRole("link", { name: ONBOARDING_WORDS.primary.review });
      // Gold-edged beside the panel's own gold act, and nothing hides it at any width.
      expect(link.getAttribute("data-walk-decide")).toBe("edged");
      for (let el: HTMLElement | null = link; el && !el.hasAttribute("data-walkthrough"); el = el.parentElement) {
        expect(el.className.split(" ").filter((c) => /(^|:)hidden$/.test(c)), `${now}: ${el.tagName}`).toEqual([]);
      }
      expect(screen.queryByText(ONBOARDING_WORDS.decideBelow)).toBeNull();
      cleanup();
    }
  });

  it("QA round 4: a section reads a kicker, one line of privacy with the rest behind a disclosure, and the follow-up day in words", async () => {
    served = {
      status: 200,
      body: walk({
        track: { stages: stages("references"), now: "references", who: "People and Operations", next: "x", primary: "follow_up" },
        references: { asked: true, given: true, list: [{ ...REF, notes: "Called her.", notesOn: "2026-11-27", followedUp: true }], total: 1, mayAssign: false },
      }),
    };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    const section = (await screen.findByText(ONBOARDING_WORDS.referencesHeading)).closest("[data-walk-references]")!;
    expect((section as HTMLDetailsElement).open).toBe(true);
    expect(section.textContent).toContain(ONBOARDING_WORDS.referencesKicker);
    const note = section.querySelector("[data-privacy-note]")!;
    expect(note.querySelector("p")?.textContent).toBe(ONBOARDING_WORDS.referencesShort);
    // The long words are kept, behind "Who reads these".
    expect(note.querySelector("details summary")?.textContent).toBe(ONBOARDING_WORDS.whoReads);
    expect(note.querySelector("details")?.textContent).toContain(ONBOARDING_WORDS.referencesPrivate);
    expect(section.textContent).toContain("November 27, 2026");
    expect(section.textContent).not.toContain("(2026-11-27)");
  });

  it("on a phone the six stones stand alone: the stage's name is above them, and still said to a screen reader (23 Dec 2026)", async () => {
    served = { status: 200, body: walk({ track: { stages: stages("references"), now: "references", who: "Operations", next: "x", primary: "follow_up" } }) };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    const now = await waitFor(() => document.querySelector('[data-walk-stage="references"]') ?? Promise.reject(new Error("no stones yet")));
    expect(now.getAttribute("aria-current")).toBe("step");
    const names = Array.from(document.querySelectorAll("[data-walk-stage] > span:nth-child(2)"));
    expect(names.map((n) => n.textContent)).toEqual(TRACK.map((k) => TRACK_WORDS[k]));
    for (const n of names) expect(n.className, n.textContent ?? "").toMatch(/^sr-only sm:not-sr-only /);
  });

  it("a fold looks like a fold and says what is inside, a scorecard still kept from this reader too (23 Dec 2026)", async () => {
    served = {
      status: 200,
      body: walk({
        track: { stages: stages("references"), now: "references", who: "People and Operations", next: "x", primary: "follow_up" },
        references: { asked: true, given: true, list: [{ ...REF, notes: "Called her." , followedUp: true }, { ...REF, id: 8, position: 2 }], total: 2, mayAssign: false },
        scorecards: { criteria: [], mayRead: false, interviews: [{ position: 1, roleName: "Kitchen Steward", minutes: 30, final: false, state: "scored", entries: null, gut: null }] },
        you: { ...you, holdsPower: true },
      }),
    };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    await screen.findAllByText("Ana Reference");
    const heading = (part: string) => document.querySelector(`${part} > summary`) as HTMLElement;
    expect(heading("[data-walk-references]").textContent).toBe(`${ONBOARDING_WORDS.referencesHeading} · 1 of 2 followed up`);
    expect(heading("[data-walk-gathered]").textContent).toBe(`${ONBOARDING_WORDS.gatheredHeading} · 2 notes`);
    // Laid out as a row, a summary loses the browser's triangle, and reads as a heading over nothing.
    for (const part of ["[data-walk-references]", "[data-walk-gathered]", "[data-walk-reference-fold]"]) expect(heading(part).className, part).not.toMatch(/(^| )(flex|grid|block|inline|list-none)( |$)/);
    // What is inside never breaks in the middle: it goes to the next line whole, from the space before it.
    for (const [part, inside] of [["[data-walk-references]", "· 1 of 2 followed up"], ["[data-walk-gathered]", "· 2 notes"]]) {
      expect(Array.from(heading(part).querySelectorAll("span")).find((s) => s.className.includes("whitespace-nowrap"))?.textContent, part).toBe(inside);
    }
  });

  it("an act's answer is said from the panel's own words, which are in its reader's language (23 Dec 2026)", async () => {
    named = { said: [{ says: "shortlisted" }] };
    served = { status: 200, body: walk({ you: { ...you, mayShortlist: true, holdsPower: true } }) };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    fireEvent.click(await screen.findByRole("button", { name: ONBOARDING_WORDS.primary.shortlist }));
    expect(await screen.findByText(ONBOARDING_WORDS.shortlisted)).toBeTruthy();
    expect(screen.queryByText("Done.")).toBeNull();
  });

  it("the choice of the day they start is named for where the proposal stands (23 Dec 2026)", async () => {
    const offered = async (primary: string) => {
      served = { status: 200, body: walk({ track: { stages: stages(primary === "welcome" ? "start" : "agreement"), now: primary === "welcome" ? "start" : "agreement", who: "Operations", next: "x", primary }, you: { ...you, mayStartNow: true } }) };
      const { unmount } = render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
      const text = (await waitFor(() => document.querySelector("[data-walk-start-now] button") ?? Promise.reject(new Error("no choice yet")))).textContent;
      unmount();
      return text;
    };
    expect(await offered("decide")).toBe(ONBOARDING_WORDS.startNow.button);
    // Accepted already: "the day they are accepted" would speak of a day that is over.
    expect(await offered("welcome")).toBe(ONBOARDING_WORDS.startNow.yes);
  });

  it("gathers the notes and the scorecards, as written, for the final call", async () => {
    served = {
      status: 200,
      body: walk({
        track: { stages: stages("agreement"), now: "agreement", who: "Lead Steward", next: "x", primary: "decide" },
        references: { asked: true, given: true, list: [{ ...REF, notes: "Warm and keen.", followedUp: true }], total: 1, mayAssign: false },
        scorecards: {
          criteria: [{ id: "c1", text: "Keeps the pace" }],
          mayRead: true,
          interviews: [{ position: 1, roleName: "Channel Role", minutes: 30, final: false, state: "scored", entries: [{ criterionId: "c1", level: "solid", evidence: "Heard it." }], gut: { answer: "yes", note: "" } }],
        },
        you: { ...you, isFinalCall: true },
      }),
    };
    render(<Walkthrough applicationRef="op-0123456789abcdef0123" />);
    expect(await screen.findByText(ONBOARDING_WORDS.gatheredHeading)).toBeTruthy();
    const gathered = document.querySelector("[data-walk-gathered]")!;
    // QA pass 2: past stages fold to one line, the current one opens.
    expect((gathered as HTMLDetailsElement).open).toBe(true);
    expect((document.querySelector("[data-walk-references]") as HTMLDetailsElement).open).toBe(false);
    expect(gathered.textContent).toContain("Warm and keen.");
    expect(gathered.textContent).toContain("Keeps the pace");
    expect(gathered.textContent).toContain("Heard it.");
    // Nothing is totalled: no count of levels or answers is drawn.
    expect(gathered.textContent).not.toMatch(/\b\d+\s*(points|score|total)/i);
    expect(screen.getByRole("link", { name: ONBOARDING_WORDS.primary.decide }).getAttribute("href")).toBe("#op-decide-panel");
  });
});
