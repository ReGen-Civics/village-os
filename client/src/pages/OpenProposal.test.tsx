// @vitest-environment jsdom
/**
 * `/open-proposals/:id`: a role proposal from somebody with no account yet
 * (open proposals part B), as members read it.
 *
 *   - members read the proposer by first name, the roles and their words, and
 *     where the circle stands; an asked holder answers on this proposal's own
 *     route;
 *   - a holder of the power adopts or declines (declining asks first); after an
 *     adoption with no account behind the address, the invitation's link is
 *     shown with the sentence saying whether it went;
 *   - after a handover the card says so plainly and offers nothing;
 *   - a visitor is told it is for members.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router } from "wouter";
import { CONSENT_WORDS, type ConsentState } from "@shared/roleProposalConsent";
import { DECIDE_WORDS, DOOR } from "@shared/openProposalDecide";
import { OPEN_WORDS } from "@shared/openProposals";
import { consentOf } from "@/test/roleProposalFixture";

const ID = "op-0123456789abcdef0123";
let signedIn: { id: string } | null = { id: "u-ben" };
/** The proposal the address names; another one below is another person's. */
let address = ID;

vi.mock("@/components/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: signedIn }),
  useOptionalAuth: () => ({ user: signedIn }),
}));
vi.mock("@/modules/ModuleProvider", () => ({
  useModules: () => ({ loaded: true, modules: [{ id: "governance", lifecycle: "members" }] }),
  useModule: () => ({ id: "governance", lifecycle: "members" }),
  useModuleOn: () => false,
}));
vi.mock("@/components/modules/ModuleGate", () => ({
  default: () => <p>Module gate</p>,
  SignInDoors: ({ next }: { next?: string }) => <a href={`/login?next=${next}`}>Sign in</a>,
}));
vi.mock("@/components/natural/useReducedMotion", () => ({
  useReducedMotion: () => true,
  prefersReducedMotion: () => true,
}));
vi.mock("wouter", async (orig) => ({
  ...(await orig<typeof import("wouter")>()),
  useParams: () => ({ id: address }),
}));

import OpenProposal from "./OpenProposal";
import { cancelUndo, holdUndo, setUndoWaitMs } from "@/lib/undoHold";
import { resetUnsavedForTests, unsavedCount } from "@/lib/unsavedChanges";

const READER = { holdsThePower: false, own: false, mayAdopt: false, mayDecline: false, mayReissue: false, readsTeamNotes: true };
const POWER = { holdsThePower: true, own: false, mayAdopt: true, mayDecline: true, mayReissue: false, readsTeamNotes: true };

function served(over: Record<string, unknown> = {}, state: ConsentState = "open", consentYou = { asked: false, answer: null as string | null, mayAnswer: false }) {
  return {
    id: ID,
    href: `/open-proposals/${ID}`,
    status: "confirmed",
    statusWords: DECIDE_WORDS.status.confirmed,
    proposer: "Rowan",
    season: { id: "s-next", name: "Season of Roots", startsOn: "2037-01-01" },
    roles: [{ id: "role-gate", name: "Gate Keeper", circle: "Land Circle", note: "I open gates for a living." }],
    why: "I live up the road and the gate is always shut.",
    aim: "The gate opens at dawn every day.",
    confirmedOn: "2026-11-01",
    decidedOn: null,
    decided: null,
    consent: consentOf(state, { you: consentYou }),
    door: { because: DOOR.aRoleHolds, words: DECIDE_WORDS.door[DOOR.aRoleHolds] },
    invitation: null,
    you: READER,
    ...over,
  };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const LINK = "https://village.example.test/register?invite=abcdefghijklmnopqrstuvwxyz0123456789";

let answer: () => Response;
let adopted: () => Response;
let notes: () => Response;
let aiNote: () => Response;
const asked: string[] = [];

beforeEach(() => {
  // An accept or a decline waits for Undo (lib/undoHold.ts); the suites below read what it sends, so the wait is nothing
  // here. The Undo itself is held by its own describe at the foot of this file.
  setUndoWaitMs(0);
  signedIn = { id: "u-ben" };
  address = ID;
  asked.length = 0;
  answer = () => json({ proposal: served() });
  notes = () => json({ error: "forbidden" }, 403);
  aiNote = () => json({ error: "off" }, 404);
  adopted = () => json({ success: true, status: "adopted", account: false, invitation: { link: LINK, emailed: false }, message: DECIDE_WORDS.adoptedNotEmailed("not_set_up") });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; headers?: Record<string, string> }) => {
      asked.push(`${init?.method ?? "GET"} ${url}`);
      if (url === `/api/governance/open-proposals/${ID}`) return answer();
      if (url === `/api/governance/open-proposals/${ID}/adopt`) return adopted();
      if (url === `/api/admin/gate-cards/${ID}/comments`) return notes();
      if (url.startsWith(`/api/admin/open-proposals/${ID}/ai-note?`)) return aiNote();
      if (url === `/api/governance/open-proposals/${ID}/decline`) return json({ success: true, status: "declined", emailed: true, message: DECIDE_WORDS.declinedEmailed });
      if (url === `/api/governance/open-proposals/${ID}/consent`) {
        return json({ answer: "consent", carried: false, carriedWords: null, consent: consentOf("open", { consented: 1, you: { asked: true, answer: "consent", mayAnswer: false } }) });
      }
      return json({});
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

const heading = () => screen.findByRole("heading", { name: "Rowan proposes to hold Gate Keeper next season" });

describe("the open proposal page", () => {
  it("members read the proposer by first name, the roles, their words and where the circle stands, and nothing to decide", async () => {
    render(<OpenProposal />);
    await heading();
    expect(screen.getByText("I open gates for a living.")).toBeTruthy();
    // Under their name in short, and whole among their words (23 Dec 2026).
    const why = screen.getAllByText("I live up the road and the gate is always shut.");
    expect(why.map((el) => [el.closest("[data-person-header]") !== null, el.closest("#op-part-words") !== null])).toEqual([[true, false], [false, true]]);
    expect(screen.getByRole("heading", { name: CONSENT_WORDS.heading })).toBeTruthy();
    expect(screen.queryByRole("button", { name: DECIDE_WORDS.adopt })).toBeNull();
    expect(screen.getByText(DECIDE_WORDS.door[DOOR.aRoleHolds])).toBeTruthy();
  });

  it("a decider reads the links as text to open off-site and the files as downloads; anybody else reads neither (Rye, 10 Nov 2026)", async () => {
    answer = () =>
      json({
        proposal: served({
          attached: {
            links: [{ label: "Gates I built", url: "https://gates.example.org/rowan" }],
            files: [{ id: "pf-0123456789abcdef", kind: "pdf", name: "Gates portfolio.pdf", size: 2048, href: `/api/governance/open-proposals/${ID}/files/pf-0123456789abcdef` }],
          },
        }),
      });
    render(<OpenProposal />);
    await heading();
    expect(screen.getByRole("heading", { name: "Links and files" })).toBeTruthy();
    const link = screen.getByRole("link", { name: "Gates I built" });
    expect(link.getAttribute("href")).toBe("https://gates.example.org/rowan");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer nofollow");
    expect(link.getAttribute("target")).toBe("_blank");
    // The file opens through a fetch that carries the sign-in (components/openProposal/PrivateFile.tsx): a plain link to
    // the private door would go without it and be answered 401 (the Gate lane, 8 Dec 2026; AttachedView.test.tsx).
    expect(screen.getByRole("button", { name: "Gates portfolio.pdf" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Gates portfolio.pdf" })).toBeNull();
    // The page never fetches a link or a file by itself: the decider opens them.
    // Each entry is "METHOD url": the URL is parsed and its host and path compared, never searched as text.
    const fetched = asked.map((a) => new URL(a.slice(a.indexOf(" ") + 1), "http://local"));
    expect(fetched.some((u) => u.hostname === "gates.example.org")).toBe(false);
    expect(fetched.some((u) => /\/files\/[^/]+$/.test(u.pathname))).toBe(false);
    cleanup();
    // Anybody else: the server sends no attachments, and the page shows no section.
    answer = () => json({ proposal: served({ attached: null }) });
    render(<OpenProposal />);
    await heading();
    expect(screen.queryByRole("heading", { name: "Links and files" })).toBeNull();
  });

  it("SHAPE THE ROLE: a decider reads each suggestion under the piece of the role card it is about, read-only (Rye, 14 Nov 2026)", async () => {
    const gateSeat = { id: "role-gate", name: "Gate Keeper", circleId: "land", state: "open", aim: "The gate is open when it should be.", accountabilities: ["Open the gate at dawn"], archetypes: [], card: {} };
    const base = (globalThis.fetch as unknown as (u: string, i?: unknown) => Promise<Response>);
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: unknown) => (url === "/api/org" ? json({ roles: [gateSeat], circles: [{ id: "land", name: "Land Circle" }] }) : base(url, init))));
    answer = () =>
      json({
        proposal: served({
          pieceSuggestions: [
            { roleId: "role-gate", piece: "accountabilities", kind: "deliver", text: "A dawn rota, posted every Sunday." },
            { roleId: "role-gate", piece: "purpose", kind: "missing", text: "Who the gate keeps out, and why." },
          ],
        }),
      });
    render(<OpenProposal />);
    await heading();
    const review = await screen.findByTestId("piece-suggestions-review");
    const card = await waitFor(() => {
      const el = review.querySelector('[data-full-role-card="role-gate"]') as HTMLElement | null;
      if (!el) throw new Error("no card yet");
      return el;
    });
    // Every piece open, and each suggestion inside the piece it is about.
    const delivers = card.querySelector('[data-piece="accountabilities"]') as HTMLElement;
    expect(delivers.hidden).toBe(false);
    expect(delivers.textContent).toContain("A dawn rota, posted every Sunday.");
    expect((card.querySelector('[data-piece="purpose"]') as HTMLElement).textContent).toContain("Who the gate keeps out, and why.");
    // Read-only: nothing to add or remove, and no Apply act on a card read by the people deciding.
    expect(within(review).queryByRole("button", { name: /Remove this suggestion|I'd change this/ })).toBeNull();
    expect(within(review).queryByRole("link", { name: /Make a proposal for this role/ })).toBeNull();
  });

  it("COMMITMENT: a decider reads what they propose, what the role pays at it, their ask and the coverage, in plain arithmetic (Rye, 14 Nov 2026)", async () => {
    answer = () =>
      json({
        proposal: served({
          commitment: { pct: 50, ask: { kind: "amount", monthly: 7000, why: "Two of my changes add a monthly legal review." }, suggestionCount: 4, roles: [{ roleId: "role-gate", full: { amount: 13000, currency: "USD", per: "month" }, atCommitment: 6500, heldPct: 40, targetPct: 100, withThisPct: 90 }] },
        }),
      });
    render(<OpenProposal />);
    await heading();
    const box = await screen.findByTestId("commitment-review");
    expect(box.querySelector("[data-commitment-pct]")?.textContent).toBe("50%");
    expect(box.querySelector("[data-pay-ask-shown]")?.textContent).toBe("$7,000 a month");
    // Suggested, proposed and the difference, the reason and the count of role-card changes (Rye, 14 Nov 2026).
    expect(box.querySelector("[data-price-compare]")?.textContent).toBe("Suggested $6,500 a month; they propose $7,000 (+8%).");
    expect(box.querySelector("[data-price-why]")?.textContent).toContain("Two of my changes add a monthly legal review.");
    expect(box.querySelector("[data-suggestion-count]")?.textContent).toBe("They suggested 4 changes to the role card.");
    expect(box.querySelector("[data-commitment-ceiling]")?.textContent).toBe("At 50%, the role pays up to $6,500 a month (the full role: $13,000).");
    expect(box.querySelector("[data-commitment-coverage]")?.textContent).toBe("Held now: 40% of 100%. With this application: 90% of 100%.");
    // Facts only: nothing ranks or scores anyone.
    expect(box.textContent).not.toMatch(/score|rank|rating|match/i);
  });

  it("COMMITMENT: a yearly ask reads as a year, each role is compared on its own, and no suggestion means no difference (QA F7)", async () => {
    answer = () =>
      json({
        proposal: served({
          commitment: {
            pct: 50,
            ask: { kind: "amount", monthly: 78000, per: "year" },
            roles: [
              { roleId: "role-gate", full: { amount: 120000, currency: "USD", per: "year" }, atCommitment: 60000, heldPct: 0, targetPct: 100, withThisPct: 50 },
              { roleId: "role-well", full: { amount: 160000, currency: "USD", per: "year" }, atCommitment: 80000, heldPct: 0, targetPct: 100, withThisPct: 50 },
              { roleId: "role-free", full: { amount: 0, currency: "USD", per: "year" }, atCommitment: 0, heldPct: 0, targetPct: 100, withThisPct: 50 },
              { roleId: "role-monthly", full: { amount: 13000, currency: "USD", per: "month" }, atCommitment: 6500, heldPct: 0, targetPct: 100, withThisPct: 50 },
            ],
          },
        }),
      });
    render(<OpenProposal />);
    await heading();
    const box = await screen.findByTestId("commitment-review");
    expect(box.querySelector("[data-pay-ask-shown]")?.textContent).toBe("$78,000 a year");
    expect(box.textContent).not.toContain("$78,000 a month");
    const compare = (id: string) => box.querySelector(`[data-commitment-role="${id}"] [data-price-compare]`)?.textContent ?? null;
    expect(compare("role-gate")).toBe("Suggested $60,000 a year; they propose $78,000 (+30%).");
    expect(compare("role-well")).toBe("Suggested $80,000 a year; they propose $78,000 (-2%).");
    // A suggestion of 0 has nothing to compare against, and a role paid by the month is not compared with a yearly price.
    expect(compare("role-free")).toBeNull();
    expect(compare("role-monthly")).toBeNull();
    expect(box.textContent).not.toContain("(0%)");
  });

  it("COMMITMENT: nothing is drawn for a reader who does not decide (control)", async () => {
    answer = () => json({ proposal: served({ commitment: null }) });
    render(<OpenProposal />);
    await heading();
    expect(screen.queryByTestId("commitment-review")).toBeNull();
  });

  it("SHAPE THE ROLE: nothing is drawn when the reader is served no suggestions (control)", async () => {
    answer = () => json({ proposal: served({ pieceSuggestions: null }) });
    render(<OpenProposal />);
    await heading();
    expect(screen.queryByTestId("piece-suggestions-review")).toBeNull();
  });

  it("an asked holder consents on the proposal's own route", async () => {
    answer = () => json({ proposal: served({}, "open", { asked: true, answer: null, mayAnswer: true }) });
    render(<OpenProposal />);
    fireEvent.click(await screen.findByRole("button", { name: CONSENT_WORDS.consentButton }));
    expect(await screen.findByText(CONSENT_WORDS.youConsented)).toBeTruthy();
    expect(asked).toContain(`POST /api/governance/open-proposals/${ID}/consent`);
    expect(asked.some((a) => a.includes("role-applications"))).toBe(false);
  });

  it("a holder of the power adopts, and with email off reads that nothing went and gets the link to copy", async () => {
    answer = () => json({ proposal: served({ you: POWER }) });
    render(<OpenProposal />);
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.adopt }));
    expect(await screen.findByText(DECIDE_WORDS.adoptedNotEmailed("not_set_up"))).toBeTruthy();
    expect(screen.getByText(LINK)).toBeTruthy();
    expect(screen.getByRole("button", { name: DECIDE_WORDS.copy })).toBeTruthy();
    expect(asked).toContain(`POST /api/governance/open-proposals/${ID}/adopt`);
  });

  it("with the email gone, the adopter reads that it went and is handed no link to copy (audit, 15 Nov 2026)", async () => {
    adopted = () => json({ success: true, status: "adopted", account: false, invitation: { link: null, emailed: true }, message: DECIDE_WORDS.adoptedEmailed(14) });
    answer = () => json({ proposal: served({ you: POWER }) });
    render(<OpenProposal />);
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.adopt }));
    expect(await screen.findByText(DECIDE_WORDS.adoptedEmailed(14))).toBeTruthy();
    expect(screen.queryByText(LINK)).toBeNull();
    expect(screen.queryByRole("button", { name: DECIDE_WORDS.copy })).toBeNull();
  });

  it("ACCEPTED AT ANY STEP (the lead, 30 Nov 2026): Accept names the steps it skips and waits for a deliberate tick; the chart for a role nobody holds", async () => {
    const conversations = [
      { roleId: "r-a", role: "Channel Role", unheld: false, words: DECIDE_WORDS.conversationMissing("Channel Role") },
      { roleId: "r-b", role: "Data Role", unheld: true, words: DECIDE_WORDS.conversationUnheld("Data Role") },
    ];
    const skipped = ["conversations", "anchor_circle"];
    const skippedWords = [DECIDE_WORDS.skips.conversations, DECIDE_WORDS.skips.anchor_circle];
    answer = () => json({ proposal: served({ you: POWER, beforeAdopt: { skipped, skippedWords, conversations, seatsFull: [], seatsWords: null } }) });
    render(<OpenProposal />);
    const adopt = (await screen.findByRole("button", { name: DECIDE_WORDS.adopt })) as HTMLButtonElement;
    expect(adopt.disabled).toBe(true);
    expect(screen.getByText(DECIDE_WORDS.skips.conversations)).toBeTruthy();
    expect(screen.getByText(DECIDE_WORDS.skipsAsk)).toBeTruthy();
    expect(screen.getByText(DECIDE_WORDS.conversationMissing("Channel Role"))).toBeTruthy();
    expect(screen.getByRole("link", { name: DECIDE_WORDS.chartLink }).getAttribute("href")).toBe("/map/circles");
    // The deliberate tick: Accept opens, and the press carries the yes.
    fireEvent.click(screen.getByRole("checkbox", { name: DECIDE_WORDS.skipsYes }));
    expect(adopt.disabled).toBe(false);
    fireEvent.click(adopt);
    await waitFor(() => expect(asked).toContain(`POST /api/governance/open-proposals/${ID}/adopt`));
  });

  it("audit B3: every place filled says the count, and Adopt goes only for when a place opens, chosen on purpose", async () => {
    const seatsWords = DECIDE_WORDS.seatsFull([{ name: "Gate Keeper", seats: 1, taken: 1 }]);
    answer = () => json({ proposal: served({ you: POWER, beforeAdopt: { conversations: [], seatsFull: [{ name: "Gate Keeper", seats: 1, taken: 1 }], seatsWords } }) });
    render(<OpenProposal />);
    const adopt = (await screen.findByRole("button", { name: DECIDE_WORDS.adoptWhenASeatOpens })) as HTMLButtonElement;
    expect(screen.getByText(seatsWords)).toBeTruthy();
    expect(adopt.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Accept them for when a place opens" }));
    expect(adopt.disabled).toBe(false);
    fireEvent.click(adopt);
    await waitFor(() => expect(asked).toContain(`POST /api/governance/open-proposals/${ID}/adopt`));
    const call = (fetch as unknown as { mock: { calls: Array<[string, { body?: string }]> } }).mock.calls.find(([u]) => u.endsWith("/adopt"));
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({ whenASeatOpens: true });
  });

  it("verify B153 B8: an agent's proposal never shows a person's terms (pay, allowance, commitment), a person's does", async () => {
    const offer = {
      revision: 0,
      rows: [{ key: "allowance", label: "Allowance", suggested: "Paid for.", current: null, theirs: null, state: "waiting", changed: false }],
      theirCommitment: 60,
      roleCommitment: 100,
      ourCommitment: null,
      history: [],
      openTalks: ["Allowance"],
    };
    const agent = { name: "Scribe", what: "Keeps the minutes.", keeper: "Kai", reach: [], stillAnAgent: true, switchOff: "Revoke its token.", switchOffPlatform: "An admin can end it." };
    answer = () => json({ proposal: served({ you: { ...POWER, mayEditTerms: true }, offer, agent }) });
    const { container, unmount } = render(<OpenProposal />);
    const adopt = (await screen.findByRole("button", { name: DECIDE_WORDS.adopt })) as HTMLButtonElement;
    expect(container.querySelector("[data-terms-we-offer]")).toBeNull();
    expect(container.querySelector("[data-open-talks]")).toBeNull();
    // Nothing about terms holds Adopt back for an agent.
    expect(adopt.disabled).toBe(false);
    unmount();
    answer = () => json({ proposal: served({ you: { ...POWER, mayEditTerms: true }, offer }) });
    const person = render(<OpenProposal />);
    await screen.findByRole("button", { name: DECIDE_WORDS.adopt });
    expect(person.container.querySelector("[data-terms-we-offer]")).not.toBeNull();
  });

  it("the decision sits in one side panel, with one set of buttons, beside the proposal", async () => {
    answer = () => json({ proposal: served({ you: POWER }) });
    const { container } = render(<OpenProposal />);
    await screen.findByRole("button", { name: DECIDE_WORDS.adopt });
    const panel = container.querySelector("[data-decide-panel]");
    expect(panel?.tagName).toBe("ASIDE");
    expect(panel?.querySelector("[data-decider-card]")).not.toBeNull();
    expect(screen.getAllByRole("button", { name: DECIDE_WORDS.adopt })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: DECIDE_WORDS.decline })).toHaveLength(1);
  });

  it("once the circle has consented, the same click still reads Accept the proposal (the lead, 30 Nov 2026)", async () => {
    answer = () => json({ proposal: served({ you: POWER }, "consented") });
    render(<OpenProposal />);
    expect(await screen.findByRole("button", { name: DECIDE_WORDS.adopt })).toBeTruthy();
    expect(screen.getByText(DECIDE_WORDS.consentedLine)).toBeTruthy();
    expect(screen.queryByRole("button", { name: CONSENT_WORDS.record })).toBeNull();
  });

  it("4b: the Gate card's notes, with their step, are on this page for the card's readers, and nothing for anyone else", async () => {
    notes = () => json({ comments: [{ id: 3, by: "Mara", body: "Ask about the harvest dates.", at: "2026-11-20T10:00:00.000Z", mine: false, stage: "review" }] });
    const { container, unmount } = render(<OpenProposal />);
    await waitFor(() => expect(container.querySelector("[data-op-team-notes]")?.textContent).toContain("Mara, at Our review"));
    expect(container.querySelector("[data-op-team-notes]")?.textContent).toContain("The team's notes");
    expect(container.querySelector("[data-op-team-notes] textarea[data-gate-comment-box]")).toBeTruthy();
    unmount();
    // CONTROL: a reader the cards refuse sees no heading, no notes and no box.
    notes = () => json({ error: "forbidden" }, 403);
    const again = render(<OpenProposal />);
    await screen.findAllByText(DECIDE_WORDS.wordsHeading);
    await waitFor(() => expect(asked).toContain(`GET /api/admin/gate-cards/${ID}/comments`));
    expect(again.container.querySelector("[data-op-team-notes]")?.textContent ?? "").toBe("");
    again.unmount();
    // REHEARSAL FINDING 10: a reviewer the page says cannot read the notes (an interviewer without the desk's key) is
    // never refused, because nothing is asked: no comments, no factual note, no saved split.
    asked.length = 0;
    answer = () => json({ proposal: served({ you: { ...READER, readsTeamNotes: false } }) });
    render(<OpenProposal />);
    await screen.findAllByText(DECIDE_WORDS.wordsHeading);
    expect(asked.some((a) => a.includes("/comments"))).toBe(false);
    expect(asked.some((a) => a.includes("/ai-note?"))).toBe(false);
    expect(asked.some((a) => a.includes("/proposal-compare/held/"))).toBe(false);
  });

  it("the factual note stands first in the team's notes, marked as written by AI, with the comment box open below (the lead, 9 Dec 2026)", async () => {
    notes = () => json({ comments: [{ id: 3, by: "Mara", body: "Ask about the harvest dates.", at: "2026-11-20T10:00:00.000Z", mine: false, stage: "review" }] });
    aiNote = () =>
      json({
        disclaimer: "A factual summary to help reviewers. It does not judge or rank anyone; people decide.",
        notRead: "where they live",
        role: { id: "role-gate", name: "Gate Keeper" },
        note: { note: { facts: [{ fact: "availability", status: "stated", words: '"every dawn"' }], missing: [], questions: [] }, version: "v-0011223344556677", at: "2026-12-08T12:00:00Z" },
        table: [{ ref: ID, name: "Rowan", arrivedAt: "2026-11-01T00:00:00Z", facts: [{ fact: "availability", status: "stated", words: "" }] }],
      });
    const { container, unmount } = render(<OpenProposal />);
    const notesBox = await waitFor(() => {
      const box = container.querySelector("[data-op-team-notes]") as HTMLElement;
      expect(box.querySelector('[data-gate-note-role="role-gate"] [data-gate-note-disclaimer]')).toBeTruthy();
      return box;
    });
    expect(asked).toContain(`GET /api/admin/open-proposals/${ID}/ai-note?role=role-gate`);
    expect(notesBox.querySelector("[data-gate-note-ai]")?.textContent).toBe("Written by AI");
    await waitFor(() => expect(notesBox.textContent).toContain("Mara, at Our review"));
    const order = Array.from(notesBox.querySelectorAll("[data-gate-note], [data-gate-comment], [data-gate-comment-box]")).map((el) =>
      el.hasAttribute("data-gate-note") ? "note" : el.hasAttribute("data-gate-comment") ? "comment" : "box",
    );
    expect(order).toEqual(["note", "comment", "box"]);
    unmount();
    // CONTROL: the setting off (said with a 200 since rehearsal finding 10), and the notes stand as they did, with no note and no error.
    aiNote = () => json({ off: true });
    const again = render(<OpenProposal />);
    await waitFor(() => expect(again.container.querySelector("[data-op-team-notes]")?.textContent).toContain("Mara, at Our review"));
    await waitFor(() => expect(asked.filter((a) => a.includes("/ai-note?")).length).toBe(2));
    expect(again.container.querySelector("[data-gate-note]")).toBeNull();
    expect(again.container.querySelector("[data-op-team-notes] [role=alert]")).toBeNull();
  });

  it("REHEARSAL FINDING 11: the long parts fold under their names, cards and terms folded, with a jump list under the act", async () => {
    answer = () => json({ proposal: served({ you: POWER }) });
    const { container } = render(<OpenProposal />);
    await screen.findAllByText(DECIDE_WORDS.wordsHeading);
    const terms = container.querySelector('details[data-op-part="op-part-terms"]') as HTMLDetailsElement;
    const words = container.querySelector('details[data-op-part="op-part-words"]') as HTMLDetailsElement;
    expect(terms, "cards and terms are one part").toBeTruthy();
    expect(terms.open).toBe(false);
    expect(words.open).toBe(true);
    expect(terms.querySelector("#op-cards")).toBeTruthy();
    const links = Array.from(container.querySelectorAll("[data-op-part-link]")).map((a) => a.getAttribute("data-op-part-link"));
    // Each is a 44px target: they stand on their own, not in a sentence.
    for (const a of Array.from(container.querySelectorAll("[data-op-part-link]"))) expect(a.className).toContain("min-h-11");
    expect(links).toEqual(["op-part-words", "op-part-terms", "op-round", "op-team-notes", "op-decide-panel"]);
    fireEvent.click(container.querySelector('[data-op-part-link="op-part-terms"]') as HTMLElement);
    expect(terms.open).toBe(true);
  });

  it("declining asks first, then sends the kind no", async () => {
    answer = () => json({ proposal: served({ you: POWER }) });
    render(<OpenProposal />);
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.decline }));
    expect(screen.getByText(DECIDE_WORDS.declineAsk)).toBeTruthy();
    expect(asked).not.toContain(`POST /api/governance/open-proposals/${ID}/decline`);
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.declineYes }));
    expect(await screen.findByText(DECIDE_WORDS.declinedEmailed)).toBeTruthy();
    expect(asked).toContain(`POST /api/governance/open-proposals/${ID}/decline`);
  });

  it("after a handover the card says so plainly and offers nothing", async () => {
    answer = () =>
      json({ proposal: served({ you: { ...READER, holdsThePower: false }, door: { because: DOOR.villageHolds, words: DECIDE_WORDS.door[DOOR.villageHolds] } }) });
    render(<OpenProposal />);
    await heading();
    expect(screen.getByText(DECIDE_WORDS.door[DOOR.villageHolds])).toBeTruthy();
    expect(screen.queryByRole("button", { name: DECIDE_WORDS.adopt })).toBeNull();
    expect(screen.queryByRole("button", { name: DECIDE_WORDS.decline })).toBeNull();
  });

  it("an adopted proposal whose invitation nobody used offers a new one to a holder of the power", async () => {
    answer = () =>
      json({
        proposal: served({ status: "adopted", statusWords: "Adopted on 2 Nov by the founder's power", decided: "Adopted on 2 Nov by the founder's power", invitation: { state: "open" }, you: { ...POWER, mayAdopt: false, mayDecline: false, mayReissue: true } }),
      });
    render(<OpenProposal />);
    expect(await screen.findByRole("button", { name: DECIDE_WORDS.reissue })).toBeTruthy();
    expect(screen.queryByRole("button", { name: DECIDE_WORDS.adopt })).toBeNull();
  });

  it("a declined proposal reads as declined, with no circle's answer calling it adopted", async () => {
    answer = () => json({ proposal: served({ status: "declined", statusWords: "Declined on 2 Nov", decided: "Declined on 2 Nov", you: { ...POWER, mayAdopt: false, mayDecline: false } }) });
    render(<OpenProposal />);
    await screen.findByRole("heading", { name: "Rowan applied for Gate Keeper" });
    expect(screen.getAllByText("Declined on 2 Nov").length).toBeGreaterThan(0);
    expect(screen.queryByText("Accepted")).toBeNull();
    expect(screen.queryByRole("heading", { name: CONSENT_WORDS.heading })).toBeNull();
    expect(screen.queryByRole("button", { name: DECIDE_WORDS.adopt })).toBeNull();
  });

  it("a former member's proposal: the decider reads why it is not adopted here, and may still decline it", async () => {
    answer = () => json({ proposal: served({ you: { ...POWER, mayAdopt: false, mayDecline: true, formerMember: true } }) });
    render(<OpenProposal />);
    expect(await screen.findByText(DECIDE_WORDS.formerMember)).toBeTruthy();
    expect(screen.queryByRole("button", { name: DECIDE_WORDS.adopt })).toBeNull();
    expect(screen.getByRole("button", { name: DECIDE_WORDS.decline })).toBeTruthy();
  });

  it("kept though our confirmation email failed: everyone who reads it is told the address is not confirmed, and what that means for an account", async () => {
    answer = () => json({ proposal: served({ addressUnconfirmed: { words: OPEN_WORDS.addressUnconfirmed, account: OPEN_WORDS.addressUnconfirmedAccount } }) });
    render(<OpenProposal />);
    await heading();
    const note = document.querySelector("[data-address-unconfirmed]") as HTMLElement;
    expect(note.textContent).toBe(`${OPEN_WORDS.addressUnconfirmed} ${OPEN_WORDS.addressUnconfirmedAccount}`);
    cleanup();
    // CONTROL: a proposal whose address confirmed carries no note.
    answer = () => json({ proposal: served() });
    render(<OpenProposal />);
    await heading();
    expect(document.querySelector("[data-address-unconfirmed]")).toBeNull();
  });

  it("a visitor is told it is for members, with a way to sign in back here", async () => {
    signedIn = null;
    render(<OpenProposal />);
    expect(await screen.findByRole("heading", { name: DECIDE_WORDS.membersOnly })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sign in" }).getAttribute("href")).toBe(`/login?next=/open-proposals/${ID}`);
    await waitFor(() => expect(asked).toEqual([]));
  });
});

describe("the founding application, for the decider (design G2, D-08 and D-29)", () => {
  const FOUNDING = { review: { stage: "review", conversations: [] }, founding: { knowUs: [], rampUp: false }, term: { kind: "moon", startsOn: "2026-11-09", endsOn: "2026-12-08" } };

  it("titles it as an application for the role, names no moon's dates, and reads in one line", async () => {
    answer = () => json({ proposal: served({ ...FOUNDING, you: { ...POWER, mayReview: true } }) });
    render(<OpenProposal />);
    expect(await screen.findByRole("heading", { level: 1, name: "Rowan applies for Gate Keeper" })).toBeTruthy();
    expect(document.querySelector("header")?.textContent).not.toMatch(/this moon|new moon|9 November/);
    expect(screen.getByText("Read it through, then answer.")).toBeTruthy();
    // The ways to get to know us are optional for the applicant, and the deciders read that too (steelman QA, 15 Nov 2026).
    expect(document.querySelector("[data-founding-know-us-optional]")?.textContent).toMatch(/These are optional/);
  });

  it("our yes is the one gold act, here straight to the circle since the role names no conversations, and the not-invited letter is edged", async () => {
    answer = () => json({ proposal: served({ ...FOUNDING, you: { ...POWER, mayReview: true } }) });
    render(<OpenProposal />);
    const yes = await screen.findByRole("button", { name: "Send it to the circle" });
    expect(yes.className).toContain("bg-notice");
    expect(screen.getByRole("button", { name: DECIDE_WORDS.review.notInvite }).className).not.toContain("bg-notice");
    expect(document.querySelectorAll("[data-decide-panel] .bg-notice")).toHaveLength(1);
  });

  // THE INVITER'S ORDER (the lead, 11 Dec 2026). Control: send `undefined` from OurReview's invite in place of the order
  // and the first POST body below loses its `order`.
  it("CRM made first is sent with the invitation; the card's own order sends none", async () => {
    const conversations = [
      { roleId: "ops", role: "Human Operations & Onboarding Lead Steward", minutes: 60, booking: true },
      { roleId: "crm", role: "CRM & Hiring Coordination Steward", minutes: 30, booking: false },
      { roleId: "source", role: "Source Steward", minutes: 30, booking: false, final: true },
    ];
    answer = () => json({ proposal: served({ ...FOUNDING, review: { stage: "review", conversations }, you: { ...POWER, mayReview: true } }) });
    const bodies: unknown[] = [];
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      if (url === `/api/governance/open-proposals/${ID}/invite`) bodies.push(init?.body ? JSON.parse(init.body) : null);
      return real(url, init as RequestInit);
    }));
    render(<OpenProposal />);
    fireEvent.click(await screen.findByRole("radio", { name: /^CRM & Hiring Coordination Steward/ }));
    expect(document.querySelector("[data-order-no-booking]")?.textContent).toContain("CRM & Hiring Coordination Steward has no booking link");
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.review.invite }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({ order: ["crm", "ops"] });
    cleanup();
    render(<OpenProposal />);
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.review.invite }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1] ?? {}).not.toHaveProperty("order");
  });

  // THE GOODBYE'S LANGUAGE AND A LONGER NOTE (the lead, 11 Dec 2026). Control: drop `goodbye` from act's payload, and
  // the body below loses its `lang`; set NoteCount's threshold to the limit, and the count never shows.
  it("the not-invited letter's language starts on the applicant's, the other is sent when chosen, and the note counts near 2000", async () => {
    answer = () => json({ proposal: served({ ...FOUNDING, letterLanguage: "es", you: { ...POWER, mayReview: true } }) });
    const bodies: unknown[] = [];
    const real = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      if (url === `/api/governance/open-proposals/${ID}/not-invited`) {
        bodies.push(init?.body ? JSON.parse(init.body) : null);
        return json({ success: true, stage: "not_invited", emailed: true, message: DECIDE_WORDS.review.notInvitedEmailed });
      }
      return real(url, init as RequestInit);
    }));
    render(<OpenProposal />);
    const box = (await screen.findByLabelText("A note for the applicant (they will see this)")) as HTMLTextAreaElement;
    expect(box.maxLength).toBe(2000);
    fireEvent.change(box, { target: { value: "x".repeat(1500) } });
    expect(document.querySelector("[data-note-count]")).toBeNull();
    fireEvent.change(box, { target: { value: "x".repeat(1700) } });
    expect(document.querySelector("[data-note-count]")?.textContent).toBe("1700 of 2000 characters");
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.review.notInvite }));
    expect((screen.getByRole("radio", { name: "Español" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "English" }));
    fireEvent.click(screen.getByRole("button", { name: DECIDE_WORDS.review.notInviteYes }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ lang: "en", note: "x".repeat(1700) });
  });

  it("keeps the two columns after adoption, the panel saying what was decided", async () => {
    answer = () => json({ proposal: served({ ...FOUNDING, status: "adopted", statusWords: "Adopted on 2 Nov", decided: "Adopted on 2 Nov", you: { ...POWER, mayAdopt: false, mayDecline: false } }) });
    const { container } = render(<OpenProposal />);
    await screen.findByRole("heading", { level: 1 });
    const article = container.querySelector("article[data-open-proposal]") as HTMLElement;
    expect(article.className).toContain("lg:grid-cols-");
    expect(container.querySelector("[data-decide-panel] [data-decision-outcome=adopted]")?.textContent).toContain("Adopted on 2 Nov");
  });

  it("the terms to talk through sit in one tile, each with its note, and the accepted ones in one line", async () => {
    const card = {
      roles: [{ roleId: "role-gate", moves: [], firstMoon: [{ quest: "Open the gate", doneWhen: "it is open", serves: "" }] }],
      serves: [],
      agreed: { nda: true },
      terms: { choice: "talk", note: "Allowance: tools. Bonus: how.", answers: { term: { choice: "accept", note: "" }, allowance: { choice: "talk", note: "Could it cover my software?" }, bonus: { choice: "talk", note: "" } } },
    };
    answer = () => json({ proposal: served({ ...FOUNDING, card, roles: [{ id: "role-gate", name: "Gate Keeper", circle: "Land Circle", note: "", accountabilities: ["Open at dawn"] }] }) });
    render(<OpenProposal />);
    await screen.findByRole("heading", { name: "Their card beside the open card" });
    const tiles = document.querySelectorAll("[data-terms-flag]");
    expect(tiles).toHaveLength(1);
    expect(Array.from(tiles[0].querySelectorAll("[data-terms-talk]")).map((li) => li.getAttribute("data-terms-talk"))).toEqual(["allowance", "bonus"]);
    expect(tiles[0].textContent).toContain("Could it cover my software?");
    expect(document.querySelector("[data-terms-answers]")?.textContent).toBe("Accepts: Term");
    expect(document.body.textContent?.match(/[Ww]ants? to talk/g) ?? []).toEqual([]);
    expect(document.body.textContent).not.toMatch(/not picked/);
  });
});

describe("the two cards side by side (Rye, 9 Nov 2026)", () => {
  it("sets what the role asks beside what they offer, and names the gaps", async () => {
    answer = () =>
      json({
        proposal: served({
          roles: [{ id: "role-gate", name: "Gate Keeper", circle: "Land Circle", note: "", accountabilities: ["Open at dawn", "Close at dusk"], timeCommitment: "10 hours a week" }],
          card: { roles: [{ roleId: "role-gate", moves: [{ text: "Open at dawn", target: "every day" }], firstMoon: [] }], serves: [], hours: "8 a week", agreed: { loveLetter: true, nda: true }, terms: { choice: "talk", note: "The rate" }, timeZone: "America/Costa_Rica" },
        }),
      });
    render(<OpenProposal />);
    expect(await screen.findByRole("heading", { name: "Their card beside the open card" })).toBeTruthy();
    const row = document.querySelector('[data-side-by-side="role-gate"]') as HTMLElement;
    expect(within(row).getByText(/I'll move: Open at dawn/)).toBeTruthy();
    // D-08: a role's ask they did not take is shown plainly, never marked "(not picked)".
    expect(within(row).queryByText(/not picked/)).toBeNull();
    const gaps = document.querySelector("[data-card-gaps]") as HTMLElement;
    expect(gaps.textContent).toContain("No goal for Gate Keeper");
    expect(gaps.textContent).toContain("No season goal served");
    // The terms to talk about are said once, in their own tile, and not again among the gaps.
    expect(gaps.textContent).not.toMatch(/talk about the terms/);
    expect((document.querySelector("[data-terms-flag]") as HTMLElement).textContent).toBe("Terms to talk throughThe rate");
    expect(screen.getByText("Time zone: America/Costa_Rica")).toBeTruthy();
  });

  it("the membership gap reads the alignment made at application, never the old Love Letter tick (Rye's answer 8)", async () => {
    const card = { roles: [{ roleId: "role-gate", moves: [], firstMoon: [] }], serves: [], hours: "", agreed: { loveLetter: true, nda: true } };
    const roles = [{ id: "role-gate", name: "Gate Keeper", circle: "Land Circle", note: "", accountabilities: [] }];
    // The old tick says yes, and nothing was aligned: the gap shows.
    answer = () => json({ proposal: served({ roles, card, membership: { aligned: false } }) });
    render(<OpenProposal />);
    await screen.findByRole("heading", { name: "Their card beside the open card" });
    expect((document.querySelector("[data-card-gaps]") as HTMLElement).textContent).toContain("Not aligned with the membership letter");
    expect(screen.getByText(/have not aligned with the membership letter yet/)).toBeTruthy();
    cleanup();
    // CONTROL: aligned at application, the gap is gone.
    answer = () => json({ proposal: served({ roles, card, membership: { aligned: true } }) });
    render(<OpenProposal />);
    await screen.findByRole("heading", { name: "Their card beside the open card" });
    expect(document.querySelector("[data-card-gaps]")?.textContent ?? "").not.toContain("membership letter");
    expect(screen.getByText(/aligned with the membership letter when they proposed/)).toBeTruthy();
  });

  it("says when a proposal predates the applicant's card", async () => {
    render(<OpenProposal />);
    expect(await screen.findByText(/sent before applicants wrote their own role card/)).toBeTruthy();
  });
});

/*
 * A DECISION WAITS, AND UNDO STOPS IT (the lead, 11 Dec 2026: "a few seconds of Undo after a stamp-producing action").
 * Accept and Decline send the decision letter and stamp the Gate's card, so the press waits for Undo before anything
 * goes. The control is the same press with no Undo: it is sent once the wait ends.
 */
describe("the note for the applicant belongs to one person and one letter (23 Dec 2026)", () => {
  const SAM = "op-fedcba9876543210fedc";
  const box = async () => (await screen.findByLabelText("A note for the applicant (they will see this)")) as HTMLTextAreaElement;

  it("another proposal's address is another page: its box is empty, and the words are back with the first one", async () => {
    answer = () => json({ proposal: served({ you: POWER }) });
    const fetched = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => (url === `/api/governance/open-proposals/${SAM}` ? json({ proposal: served({ id: SAM, proposer: "Sam", you: POWER }) }) : fetched(url, init))));
    const page = render(<OpenProposal />);
    fireEvent.change(await box(), { target: { value: "Rowan, thank you for the gate." } });
    address = SAM;
    page.rerender(<OpenProposal />);
    await screen.findByRole("heading", { name: "Sam proposes to hold Gate Keeper next season" });
    expect((await box()).value).toBe("");
    address = ID;
    page.rerender(<OpenProposal />);
    await heading();
    expect((await box()).value).toBe("Rowan, thank you for the gate.");
  });

  it("goes out with one letter and leaves the box, but words changed while the letter waited are kept", async () => {
    // Held for the full ten seconds; an act held after another sends the one that waited, so no clock is raced.
    setUndoWaitMs(10_000);
    const theWaitEnds = () => act(() => { holdUndo("Another act.", () => {}, "another"); cancelUndo(); });
    answer = () => json({ proposal: served({ you: POWER }) });
    const sent: unknown[] = [];
    const fetched = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") sent.push(JSON.parse(String(init.body ?? "{}")));
      return fetched(url, init);
    }));
    render(<OpenProposal />);
    fireEvent.change(await box(), { target: { value: "First words" } });
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.adopt }));
    theWaitEnds();
    await waitFor(async () => expect((await box()).value).toBe(""));
    expect(sent).toEqual([{ note: "First words" }]);

    fireEvent.change(await box(), { target: { value: "Second words" } });
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.adopt }));
    fireEvent.change(await box(), { target: { value: "Second words, and one more thing" } });
    theWaitEnds();
    // The page has read again after the answer, so it has settled.
    const reads = () => asked.filter((a) => a === `GET /api/governance/open-proposals/${ID}`).length;
    const before = reads();
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    expect(sent[1]).toEqual({ note: "Second words" });
    expect((await box()).value).toBe("Second words, and one more thing");
  });
});

describe("accept and decline wait for Undo before anything is sent", () => {
  const posted = (what: "adopt" | "decline") => asked.filter((a) => a === `POST /api/governance/open-proposals/${ID}/${what}`).length;
  beforeEach(() => setUndoWaitMs(60));

  it("Accept sends nothing while the bar shows, and Undo drops it", async () => {
    answer = () => json({ proposal: served({ you: POWER }) });
    render(<OpenProposal />);
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.adopt }));
    expect(await screen.findByText(/Accepting .+\. You have 10 seconds\./)).toBeTruthy();
    expect(posted("adopt")).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await new Promise((r) => setTimeout(r, 120));
    expect(posted("adopt")).toBe(0);
  });

  it("control: with no Undo, the accept is sent once the wait ends", async () => {
    answer = () => json({ proposal: served({ you: POWER }) });
    render(<OpenProposal />);
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.adopt }));
    expect(posted("adopt")).toBe(0);
    await waitFor(() => expect(posted("adopt")).toBe(1));
  });

  it("Decline, after its one question, waits the same way and Undo drops it", async () => {
    answer = () => json({ proposal: served({ you: POWER }) });
    render(<OpenProposal />);
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.decline }));
    fireEvent.click(await screen.findByRole("button", { name: DECIDE_WORDS.declineYes }));
    expect(await screen.findByText(/Declining .+\. You have 10 seconds\./)).toBeTruthy();
    expect(posted("decline")).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await new Promise((r) => setTimeout(r, 120));
    expect(posted("decline")).toBe(0);
  });
});

/** What Compare's "Open their proposal with 40% in the counter-offer" carries: the figure is on the page's own address. */
describe("opened from Compare, inside the garden", () => {
  const OFFER = { revision: 1, rows: [{ key: "ending", label: "Ending", suggested: "One moon's notice.", current: "One moon's notice.", theirs: { choice: "talk", note: "Two?" }, state: "talk", changed: false }], theirCommitment: 60, roleCommitment: 100, ourCommitment: 60, history: [], openTalks: ["Ending"], };
  const open = (own: string) => {
    // As the garden opens a page beside Admin (gardenOutside/OutsideInGarden.tsx): the bar holds Admin's address, and the
    // page is handed its own through the router.
    window.history.replaceState({}, "", `/admin?place=gate&view=page&page=${encodeURIComponent(`/open-proposals/${ID}?${own}`)}`);
    answer = () => json({ proposal: served({ you: { ...POWER, mayEditTerms: true }, offer: OFFER }) });
    return render(<Router searchHook={() => own}><OpenProposal /></Router>);
  };
  afterEach(() => { cleanup(); resetUnsavedForTests(); window.history.replaceState({}, "", "/"); });

  it("the figure is typed into the counter-offer, with its part open and nothing sent", async () => {
    const { container } = open("commitment=40");
    await waitFor(() => expect(document.querySelector("[data-save-bar]")).not.toBeNull());
    expect(unsavedCount()).toBe(1);
    expect((container.querySelector("#op-part-terms") as HTMLDetailsElement).open).toBe(true);
    expect(asked.filter((a) => a.startsWith("POST"))).toEqual([]);
  });

  it("CONTROL: with no figure on the page's address, nothing is typed", async () => {
    const { container } = open("");
    await waitFor(() => expect(container.querySelector("#op-part-terms")).not.toBeNull());
    expect(document.querySelector("[data-save-bar]")).toBeNull();
    expect((container.querySelector("#op-part-terms") as HTMLDetailsElement).open).toBe(false);
  });
});
