// @vitest-environment jsdom
/**
 * THE GATE'S BOARD (Rye, 29 Nov 2026: "Also show a total number of applicants and their progress (where' they're at in
 * the process) and an easy way to move applicants (a kanban board for all the applicants) into the gate.").
 *
 * Held here: every application once, in the column of its step, columns in arrival order; the total and each column's
 * number on the Gate's board; an agent account (refused by the desk) gets no card and no total; a move runs the path's
 * own route and sends NOTHING until its one confirm; a move that is not one press, or is someone else's, sends nothing.
 * And the count stays the board's alone: no other client file makes an applicant total.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Board, { actRequest, movableAct } from "./Board";
import { offlineSkipsOf } from "./OfflineMove";
import { offersLetIn } from "./InboundBoard";
import { TAB_NAMES, TAB_NAMES_CHOSEN } from "./tabNames";
import { APPLICANT_COUNT_HOME, boardOf, circleIdsOf, mayDropOn, nextStage, noCeilingOf, roleSectionsOf, tabOf } from "./boardModel";
import { comingInOf, type DeskApplication, type DeskMember } from "./comingInModel";
import { GATE_ACTS } from "./gateActs";
import { cancelUndo, setUndoWaitMs } from "@/components/admin/adminUndo";

const DESK = {
  proposals: [
    { id: "op-p3", name: "Cy Late", confirmedAt: "2026-11-25T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "review", who: "Ops", next: "Send the applicant a first reply.", primary: "first_reply", waits: "team" } },
    { id: "op-p1", name: "Ana Early", confirmedAt: "2026-11-18T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }, { roleId: "r-com", name: "Community Steward" }], stage: { key: "review", who: "Community", next: "Talk with them, then write it up." } },
    { id: "op-p2", name: "Ben Middle", confirmedAt: "2026-11-20T12:00:00Z", roles: [{ roleId: "r-com", name: "Community Steward" }], stage: { key: "review", who: "Ops", next: "Add your scorecard." } },
    { id: "op-p4", name: "Tess Talk", confirmedAt: "2026-11-22T12:00:00Z", roles: [], kind: "conversation", stage: { key: "review", who: "Ops", next: "Read it and reply." } },
    { id: "op-p5", name: "Dee Agree", confirmedAt: "2026-11-10T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "agreement", who: "the circle", next: "The circle consents." } },
  ],
};
const MEMBERS = {
  applications: [
    { id: "sa-m1", status: "awaiting-holder", statusWords: "Waiting for a role holder", candidate: { id: "u1", name: "Cal Member" }, seats: [{ id: "r-com", name: "Community Steward" }], createdAt: "2026-11-23T12:00:00Z" },
    { id: "sa-m2", status: "adopted", statusWords: "Adopted", candidate: { id: "u2", name: "Dot Done" }, seats: [{ id: "r-com", name: "Community Steward" }], createdAt: "2026-11-10T12:00:00Z" },
  ],
};
const WALK = (primary: string, you: Record<string, boolean>) => ({ walkthrough: { track: { now: "review", primary, who: "Ops", next: "Send the applicant a first reply." }, you, roleNames: { anchorCircle: "Stewards", finalCall: "Visionary" } } });
const PROPOSAL = { proposal: { proposer: "Cy", roles: [{ name: "Operations Steward" }], you: { mayAdopt: true, mayDecline: true, mayReview: true } } };
/** One row of the reader's next steps (server/lib/applicantOnboarding.ts `nextStepsFor`): due now, or `waiting: []` when somebody else moves first. */
const STEP = (ref: string, waiting: string[], more: Record<string, unknown> = {}) => ({ ref, firstName: ref, roles: [], stage: "review", acts: [], waiting, waits: "team", turn: null, scoreRole: null, ...more });

let answers: Record<string, (init?: RequestInit) => Response | Promise<Response>>;
let posts: Array<{ url: string; body: unknown }>;
/** What a move's route answers (QA P4-3: the line after the move reads its `letter`). */
let postAnswer: unknown;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  // Every role's proposals on one page, as the Roles tab drew them before the role cards (RoleCards.tsx): the suites
  // below read the cards themselves. The role cards' own describe starts from the grid.
  window.history.replaceState(null, "", "/?rolecard=*");
  posts = [];
  postAnswer = { success: true, letter: { state: "sent" } };
  answers = {
    "/api/admin/open-proposals": () => json(DESK),
    // The reader is a founder: they may accept every proposal, so waiting-on-me lists them all. Only Cy's is due from them.
    "/api/governance/waiting-on-me": () => json({ openProposals: DESK.proposals.map((p) => ({ id: p.id })), applications: [] }),
    "/api/governance/applications/next-steps": () => json({ rows: [STEP("op-p3", ["first_reply"], { acts: ["first_reply"] }), STEP("op-p1", [], { acts: ["score"], waits: "applicant", turn: "books" })] }),
    "/api/governance/role-applications": () => json(MEMBERS),
    "/api/governance/applications/op-p3/walkthrough": () => json(WALK("first_reply", { mayFirstReply: true })),
    "/api/governance/open-proposals/op-p3": () => json(PROPOSAL),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts.push({ url, body: init.body ? JSON.parse(String(init.body)) : null });
        return json(postAnswer);
      }
      return answers[url] ? answers[url](init) : json({}, 404);
    }),
  );
});
afterEach(() => {
  window.history.replaceState(null, "", "/");
  cleanup();
  vi.unstubAllGlobals();
});

/** Every card the ranked view shows, once each, in page order (a proposal for two roles stands in two sections). */
const shownRefs = (container: HTMLElement) => Array.from(new Set(Array.from(container.querySelectorAll("[data-gate-ranked] [data-gate-card]")).map((e) => e.getAttribute("data-gate-card"))));
/** The names in one role's section of the Roles tab's Ranked, in its order ("" for the proposals naming no role). */
const sectionNames = (container: HTMLElement, role: string) => Array.from(container.querySelectorAll(`[data-gate-role-section="${role}"] .gate-card-name`)).map((n) => n.textContent);

/** The kanban is one press away from the ranked view (6C2). */
const kanban = (container: HTMLElement) => fireEvent.click(container.querySelector('[data-gate-board-view="kanban"]') as HTMLElement);

const model = () => comingInOf(DESK.proposals as DeskApplication[], new Set(["op-p3"]), MEMBERS.applications as DeskMember[]);

// NO PAY CEILING SET YET (the lead, 1 Dec 2026): the desk names the open paid roles with no ceiling to an admin only;
// the Roles tab's section for such a role says so, with a press into the card editor's ceiling field.
// ROLE PROGRESS ON THE BOARD (the lead, 2 Dec 2026): "How roles are going" is a panel on the Roles tab, closed until a
// person opens it, and Role progress's old address (`circle=<id>&progress=open`) opens it with the Circle filter on.
describe("How roles are going, on the board", () => {
  const CIRCLED = {
    proposals: [
      { id: "op-c1", name: "Cy Ops", confirmedAt: "2026-11-25T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward (Stewards)", circle: "Stewards", circleId: "c-stw" }], stage: { key: "review", who: "Ops", next: "Reply." } },
      { id: "op-c2", name: "Gil Garden", confirmedAt: "2026-11-20T12:00:00Z", roles: [{ roleId: "r-gdn", name: "Garden Keeper (Land)", circle: "Land", circleId: "c-land" }], stage: { key: "review", who: "Ops", next: "Review." } },
    ],
  };
  const MEASURES = { rows: [], totals: [], rightNow: [{ stage: "review", count: 1, open: 1, member: 0, oldestHours: 30, circleId: "c-land", circleName: "Land" }], scope: "village", at: "2026-12-02T12:00:00Z" };
  const measuresAsked = () => (vi.mocked(fetch).mock.calls as Array<[string]>).map(([u]) => u).filter((u) => u.startsWith("/api/role-measures"));
  beforeEach(() => {
    answers["/api/admin/open-proposals"] = () => json(CIRCLED);
    answers["/api/role-measures"] = () => json(MEASURES);
    answers["/api/role-measures?circle=c-land"] = () => json(MEASURES);
  });

  it("stands closed on the Roles tab, and reads no measure until a person opens it", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Ops");
    const panel = container.querySelector("[data-gate-progress]") as HTMLElement;
    expect(panel.getAttribute("data-gate-progress")).toBe("closed");
    expect(measuresAsked()).toEqual([]);
    fireEvent.click(panel.querySelector("[data-gate-progress-toggle]") as HTMLElement);
    expect(await screen.findByTestId("progress-right-now")).toBeTruthy();
    expect(measuresAsked()).toEqual(["/api/role-measures"]);
    expect(container.querySelector("[data-gate-progress-scope]")?.textContent).toContain("Every circle");
  });

  it("Role progress's old address opens it, filtered to its circle by id, and the cards follow the filter", async () => {
    const { container } = render(<Board token="t" initialCircle="c-land" progressOpen />);
    await screen.findByText("Gil Garden");
    await waitFor(() => expect(container.querySelector("[data-gate-progress-scope]")?.textContent).toContain("For Land"));
    expect(measuresAsked()).toContain("/api/role-measures?circle=c-land");
    expect(screen.queryByText("Cy Ops")).toBeNull();
    expect((container.querySelector("[data-gate-filter-circle]") as HTMLSelectElement).value).toBe("Land");
  });

  // An admin is sent here from /admin/role-progress, so the page's last section, circle by circle, has to be here too.
  it("ends with each circle, opening to its two chains, and one press holds the board to it and back", async () => {
    const none = { eligible: 0, yes: 0, share: null };
    const circle = (circleId: string, circleName: string, count: number) => ({
      seasonId: "s2", circleId, circleName,
      applications: { count, answered: { eligible: count, yes: count, share: 1 }, medianHoursToReply: 3, medianHoursToInterview: null, medianHoursToDecision: null },
      stages: { review: null, references: null, final_interview: null, agreement: null },
      conversations: { booked: none, held: none }, references: { medianHoursToFollowUp: null },
      outcomes: { offer: none, countered: none, withdrawn: none, declined: none, closed: none },
      start: { medianHoursToStart: null },
      holders: { count: 1, pathCompleteBy30: none, stillInRoleAt30: none, stillInRoleAt90: none, renewed: none },
    });
    const rows = [circle("c-land", "Land", 4), circle("c-kitchen", "Kitchen", 2)];
    const totals = [{ ...circle("x", "", 6), circleId: null }];
    answers["/api/role-measures"] = () => json({ ...MEASURES, rows, totals });
    answers["/api/role-measures?circle=c-land"] = () => json({ ...MEASURES, rows: [rows[0]], totals });
    answers["/api/role-measures?circle=c-kitchen"] = () => json({ ...MEASURES, rows: [rows[1]], totals });
    const { container } = render(<Board token="t" progressOpen />);
    const list = await screen.findByTestId("measures-circles");
    expect(Array.from(list.querySelectorAll("[data-circle-measures]")).map((e) => e.getAttribute("data-circle-measures")).sort()).toEqual(["c-kitchen", "c-land"]);
    const land = list.querySelector('[data-circle-measures="c-land"]') as HTMLElement;
    for (const chain of ["Applying", "Holding the role"]) expect(within(land).getByText(chain)).toBeTruthy();
    // A circle with proposals takes the board's own Circle filter, so the cards follow.
    fireEvent.click(within(land).getByRole("button", { name: "Show only this circle" }));
    await waitFor(() => expect((container.querySelector("[data-gate-filter-circle]") as HTMLSelectElement).value).toBe("Land"));
    fireEvent.click(await screen.findByRole("button", { name: "Show every circle" }));
    // A circle no proposal stands in holds the panel alone: the cards stay as they are.
    const again = await screen.findByTestId("measures-circles");
    fireEvent.click(within(again.querySelector('[data-circle-measures="c-kitchen"]') as HTMLElement).getByRole("button", { name: "Show only this circle" }));
    await waitFor(() => expect(container.querySelector("[data-gate-progress-scope]")?.textContent).toContain("For Kitchen"));
    expect(screen.getByText("Cy Ops")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Show every circle" }));
    await screen.findByTestId("measures-circles");
  });

  it("is the Roles tab's alone, and stands with the roles: the kanban starts with its columns, and another tab shows no panel", async () => {
    const { container } = render(<Board token="t" progressOpen />);
    await screen.findByText("Cy Ops");
    expect(container.querySelector("[data-gate-progress]")).toBeTruthy();
    kanban(container);
    expect(container.querySelector("[data-gate-progress]")).toBeNull();
    fireEvent.click(container.querySelector('[data-gate-board-view="ranked"]') as HTMLElement);
    expect(container.querySelector("[data-gate-progress]")).toBeTruthy();
    fireEvent.click(container.querySelector('[data-gate-tab="ventures"]') as HTMLElement);
    expect(container.querySelector("[data-gate-progress]")).toBeNull();
  });

  it("circleIdsOf maps each circle's name to its id, and reads nothing from rows without them", () => {
    expect(Array.from(circleIdsOf(CIRCLED.proposals))).toEqual([["Stewards", "c-stw"], ["Land", "c-land"]]);
    expect(circleIdsOf(DESK.proposals).size).toBe(0);
    expect(circleIdsOf([null, { roles: "x" }, { roles: [{ circle: "A" }, { circleId: "b" }] }]).size).toBe(0);
  });
});

describe("No pay ceiling set yet on the Gate", () => {
  it("draws the line on a named role's section when the desk sends the list, and opens nothing until pressed", async () => {
    answers["/api/admin/open-proposals"] = () => json({ ...DESK, noCeiling: [{ roleId: "r-ops", name: "Operations Steward" }] });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const ops = container.querySelector('[data-gate-role-section="Operations Steward"]') as HTMLElement;
    expect(ops.querySelector('[data-no-ceiling="r-ops"]')?.textContent).toContain("No pay ceiling set yet");
    expect(ops.querySelector('[data-set-ceiling="r-ops"]')?.textContent).toContain("Total compensation up to");
    // Only the role the list names: its neighbour says nothing.
    expect(container.querySelector('[data-gate-role-section="Community Steward"] [data-no-ceiling]')).toBeNull();
    expect(container.querySelectorAll("[data-no-ceiling]")).toHaveLength(1);
  });

  it("a reader the desk sends no list (anyone but an admin) never sees the line", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(container.querySelector("[data-gate-role-sections]")).toBeTruthy();
    expect(container.querySelector("[data-no-ceiling], [data-set-ceiling]")).toBeNull();
    expect(container.textContent).not.toContain("No pay ceiling set yet");
  });

  it("noCeilingOf reads only well formed rows, and nothing from a body without the list", () => {
    expect(noCeilingOf(DESK).size).toBe(0);
    expect(noCeilingOf(null).size).toBe(0);
    const m = noCeilingOf({ noCeiling: [{ roleId: "r-a", name: " A (Circle) " }, { roleId: "", name: "B" }, { roleId: "r-c" }, "x", null] });
    expect(Array.from(m)).toEqual([["A (Circle)", "r-a"]]);
  });
});

describe("the one board's tabs and the Roles tab's sections (the lead, 30 Nov 2026)", () => {
  it("opens on the Roles tab with its count, on Ranked, with no filter on", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const tab = container.querySelector('[data-gate-tab="roles"]') as HTMLElement;
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(tab.querySelector("[data-gate-tab-count]")?.textContent).toBe("6");
    expect(container.querySelector('[data-gate-board-view="ranked"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector("[data-gate-ranked]")).toBeTruthy();
    expect(container.querySelector("[data-gate-filters-shown]")).toBeNull();
  });

  it("the Roles tab's Ranked is a section per role, with how many are proposing and how many wait on you, each in vote order", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-p5": { rank: 3, mine: "none", comments: 0 }, "op-p2": { rank: 1, mine: "none", comments: 0 } } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    // Two views and no more (the coordinator, 30 Nov 2026): Ranked and Kanban.
    expect(Array.from(container.querySelectorAll("[data-gate-board-view]")).map((b) => b.getAttribute("data-gate-board-view"))).toEqual(["ranked", "kanban"]);
    const sections = Array.from(container.querySelectorAll("[data-gate-role-section]"));
    expect(sections.map((x) => x.getAttribute("data-gate-role-section"))).toEqual(["Operations Steward", "Community Steward", ""]);
    const names = (role: string) => Array.from(container.querySelectorAll(`[data-gate-role-section="${role}"] .gate-card-name`)).map((n) => n.textContent);
    // Dee has three votes; Ana (two roles) stands in both sections; Cy waits on this reader.
    expect(names("Operations Steward")).toEqual(["Dee Agree", "Ana Early", "Cy Late"]);
    expect(names("Community Steward")).toEqual(["Ben Middle", "Ana Early", "Cal Member"]);
    expect(names("")).toEqual(["Tess Talk"]);
    const ops = container.querySelector('[data-gate-role-section="Operations Steward"]') as HTMLElement;
    expect(ops.querySelector("[data-gate-role-count]")?.textContent).toBe("3 proposing");
    expect(ops.querySelector("[data-gate-role-yours]")?.textContent).toBe("1 waiting on you");
    expect(container.querySelector('[data-gate-role-section="Community Steward"] [data-gate-role-yours]')).toBeNull();
    expect(container.querySelector('[data-gate-role-section=""] h4')?.textContent).toContain("No role named");
  });

  it("a card in a role's section leaves that role out of its own lines and leads with the person's initials (the admin phone pass)", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const card = (role: string, ref: string) => container.querySelector(`[data-gate-role-section="${role}"] [data-gate-card="${ref}"]`) as HTMLElement;
    // Cy names one role: in its section the card says it nowhere but the heading.
    expect(card("Operations Steward", "op-p3").querySelector("[data-gate-card-roles]")).toBeNull();
    // Ana names two: each section's card names the other one.
    expect(card("Operations Steward", "op-p1").querySelector("[data-gate-card-roles]")?.textContent).toBe("Also proposing for Community Steward");
    expect(card("Community Steward", "op-p1").querySelector("[data-gate-card-roles]")?.textContent).toBe("Also proposing for Operations Steward");
    // The face: their initials, read once by the name beside it.
    const face = card("Operations Steward", "op-p3").querySelector('.gate-card-head [data-kit-face="initials"]');
    expect(face?.textContent).toBe("CL");
    expect(face?.getAttribute("aria-hidden")).toBe("true");
    // The control: on the kanban, out of any role's section, the card names every role it applies for.
    fireEvent.click(container.querySelector('[data-gate-board-view="kanban"]')!);
    expect(container.querySelector('[data-gate-board] [data-gate-card="op-p1"] [data-gate-card-roles]')?.textContent).toBe("Operations Steward, Community Steward");
  });
});

describe("the Ventures tab (the lead, 30 Nov 2026)", () => {
  const withVenture = () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    answers["/api/admin/open-proposals"] = () =>
      json({ proposals: [...DESK.proposals, { id: "op-v1", name: "Vee Venture", confirmedAt: "2026-11-21T12:00:00Z", roles: [{ roleId: "r-ven", name: "Bakery", futureVenture: true }], stage: { key: "received", who: "Ops", next: "Read the pitch." } }] });
  };

  it("holds the pitches for a future venture, each tab with its own count, and Roles keeps everything else", async () => {
    withVenture();
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const count = (k: string) => container.querySelector(`[data-gate-tab="${k}"] [data-gate-tab-count]`)?.textContent;
    expect(count("roles")).toBe("6");
    expect(count("ventures")).toBe("1");
    expect(container.querySelector('[data-gate-card="op-v1"]')).toBeNull();
    expect(container.querySelector("[data-gate-total]")?.textContent).toBe("6 in all");
    fireEvent.click(container.querySelector('[data-gate-tab="ventures"]') as HTMLElement);
    expect(container.querySelector('[data-gate-tab="ventures"]')?.getAttribute("aria-selected")).toBe("true");
    const cards = Array.from(container.querySelectorAll("[data-gate-ranked] > [data-gate-card]")).map((e) => e.getAttribute("data-gate-card"));
    expect(cards).toEqual(["op-v1"]);
    expect(container.querySelector("[data-gate-total]")?.textContent).toBe("1 in all");
    // Ventures' Ranked is one list, never role sections; two views, as every tab.
    expect(container.querySelector("[data-gate-role-section]")).toBeNull();
    expect(Array.from(container.querySelectorAll("[data-gate-board-view]")).map((b) => b.getAttribute("data-gate-board-view"))).toEqual(["ranked", "kanban"]);
  });

  it("an empty tab says nothing waits there, and a tab with cards does not", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(container.querySelector("[data-gate-tab-empty]")).toBeNull();
    fireEvent.click(container.querySelector('[data-gate-tab="ventures"]') as HTMLElement);
    expect(container.querySelector("[data-gate-tab-empty]")?.textContent).toBe("Nothing waits here now.");
  });

  it("opens each tab on Ranked with every filter off", async () => {
    withVenture();
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    kanban(container);
    fireEvent.change(container.querySelector("[data-gate-filter-step]")!, { target: { value: "review" } });
    fireEvent.click(container.querySelector('[data-gate-tab="ventures"]') as HTMLElement);
    expect(container.querySelector('[data-gate-board-view="ranked"]')?.getAttribute("aria-pressed")).toBe("true");
    expect((container.querySelector("[data-gate-filter-step]") as HTMLSelectElement).value).toBe("");
    expect(container.querySelector("[data-gate-filters-shown]")).toBeNull();
  });
});

describe("Kanban on a phone (the lead, 30 Nov 2026)", () => {
  it("offers the steps as chips with their numbers, and marks one column the one a phone shows", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    kanban(container);
    const chips = Array.from(container.querySelectorAll("[data-gate-step-chip]"));
    // Never Received: whoever has arrived stands in our review, so that column could hold nobody (23 Dec 2026).
    expect(chips.map((c) => c.getAttribute("data-gate-step-chip"))).toEqual(["review", "references", "final_interview", "agreement", "start"]);
    expect(chips[0].getAttribute("aria-pressed")).toBe("true");
    expect(chips[0].textContent).toContain("4");
    const shown = () => Array.from(container.querySelectorAll("[data-gate-col][data-phone-shown]")).map((c) => c.getAttribute("data-gate-col"));
    expect(shown()).toEqual(["review"]);
    fireEvent.click(chips[3]);
    expect(shown()).toEqual(["agreement"]);
    expect(chips[3].getAttribute("aria-pressed")).toBe("true");
    // Every column is still drawn: a wider screen hides the chips and shows them all (gate.css).
    expect(container.querySelectorAll("[data-gate-col]")).toHaveLength(5);
  });

  it("starts on the first step with anybody in it, never on an empty column", async () => {
    answers["/api/admin/open-proposals"] = () => json({ proposals: DESK.proposals.filter((p) => p.id === "op-p5") });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Dee Agree");
    kanban(container);
    expect(Array.from(container.querySelectorAll("[data-gate-col][data-phone-shown]")).map((c) => c.getAttribute("data-gate-col"))).toEqual(["agreement"]);
    // The empty ones are marked, so a wide screen folds each to its name.
    expect(Array.from(container.querySelectorAll("[data-gate-col][data-empty]")).map((c) => c.getAttribute("data-gate-col"))).toEqual(["review", "references", "final_interview", "start"]);
  });
});

describe("the inbound tabs: Questions, Joining and Investors (the lead, 30 Nov 2026)", () => {
  const form = (ref: string, type: string, status: string, name: string, over: Record<string, unknown> = {}) => ({ ref, id: ref.slice(4), type, name, arrived: "2026-11-20T10:00:00.000Z", status, member: false, next: status === "new" ? "reviewing" : status === "reviewing" ? "in-conversation" : null, toldOnNext: false, ...over });
  const INBOUND = {
    questions: [form("sub-1764000000001-qaaaa", "contact", "new", "Quinn Ask", { member: true, toldOnNext: true }), form("sub-1764000000005-qeeee", "partner", "reviewing", "Pat Partner")],
    joining: [form("sub-1764000000003-jcccc", "membership-508", "in-conversation", "Jo Join")],
  };

  it("shows each tab the reader may read, with its count, in the lead's order; Investors only when the read carries it", async () => {
    answers["/api/admin/gate-cards/inbound"] = () => json({ tabs: INBOUND, mayMove: true, mayOpen: true });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    await waitFor(() => expect(container.querySelector('[data-gate-tab="questions"]')).toBeTruthy());
    expect(Array.from(container.querySelectorAll("[data-gate-tab]")).map((b) => b.getAttribute("data-gate-tab"))).toEqual(["roles", "ventures", "questions", "joining"]);
    expect(container.querySelector('[data-gate-tab="questions"] [data-gate-tab-count]')?.textContent).toBe("2");
    cleanup();
    answers["/api/admin/gate-cards/inbound"] = () => json({ tabs: { ...INBOUND, investors: [form("sub-1764000000004-idddd", "investor-interest", "reviewing", "Ivy Invest")] }, mayMove: true, mayOpen: true });
    const again = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    await waitFor(() => expect(Array.from(again.container.querySelectorAll("[data-gate-tab]")).map((b) => b.getAttribute("data-gate-tab"))).toEqual(["roles", "ventures", "questions", "investors", "joining"]));
  });

  it("says we replied on the card for every reader, above its acts, and offers the box only to whoever opens the form", async () => {
    const replied = { at: "2026-12-24T12:00:00Z", by: "Wren", letter: "sent" };
    const [ask, partner] = INBOUND.questions;
    const draw = async (mayOpen: boolean) => {
      answers["/api/admin/gate-cards/inbound"] = () => json({ tabs: { ...INBOUND, questions: [{ ...ask, replied }, partner] }, mayMove: true, mayOpen });
      answers["/api/admin/submissions/letters"] = () => json({ mayWrite: [ask.id], replies: { [ask.id]: replied } });
      const { container } = render(<Board token="t" />);
      await screen.findByText("Cy Late");
      fireEvent.click(await waitFor(() => container.querySelector('[data-gate-tab="questions"]') as HTMLElement));
      return container.querySelector(`[data-gate-card="${ask.ref}"]`) as HTMLElement;
    };
    const card = await draw(true);
    await waitFor(() => expect(card.querySelector("[data-form-write]")).toBeTruthy());
    expect(Array.from(card.querySelectorAll("[data-form-replied]")).map((l) => l.textContent)).toEqual(["We replied on Dec 24. Wren wrote."]);
    expect(card.querySelector(".gate-card-row [data-form-replied]")).toBeNull();
    cleanup();
    const closed = await draw(false);
    expect(closed.querySelector("[data-form-replied]")).toBeTruthy();
    expect(closed.querySelector("[data-form-write]")).toBeNull();
  });

  it("opens a tab on Ranked, with the same tools on every card, and moves a form one step after one confirm", async () => {
    answers["/api/admin/gate-cards/inbound"] = () => json({ tabs: INBOUND, mayMove: true, mayOpen: true });
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "sub-1764000000005-qeeee": { rank: 1, mine: "none", comments: 0 } } });
    const puts: Array<{ url: string; body: unknown }> = [];
    answers["/api/admin/submissions/1764000000001-qaaaa/status"] = (init) => {
      puts.push({ url: "/api/admin/submissions/1764000000001-qaaaa/status", body: { method: init?.method, ...JSON.parse(String(init?.body ?? "{}")) } });
      return json({ success: true });
    };
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    await waitFor(() => expect(container.querySelector('[data-gate-tab="questions"]')).toBeTruthy());
    fireEvent.click(container.querySelector('[data-gate-tab="questions"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-gate-inbound="questions"]')).toBeTruthy());
    expect(container.querySelector('[data-gate-board-view="ranked"]')?.getAttribute("aria-pressed")).toBe("true");
    // People's votes order the list: Pat has one, Quinn none.
    expect(Array.from(container.querySelectorAll("[data-gate-ranked] > [data-gate-card]")).map((e) => e.getAttribute("data-gate-card"))).toEqual(["sub-1764000000005-qeeee", "sub-1764000000001-qaaaa"]);
    const quinn = container.querySelector('[data-gate-card="sub-1764000000001-qaaaa"]') as HTMLElement;
    expect(quinn.textContent).toContain("Contact request");
    expect(quinn.querySelector("[data-gate-vote]")).toBeTruthy();
    expect(quinn.querySelector("[data-gate-story]")).toBeTruthy();
    expect(quinn.querySelector("[data-gate-tag]")?.textContent).toBe("New");
    expect(container.querySelector("[data-gate-total]")?.textContent).toBe("2 in all");
    // A move asks once, says who is told, and sends nothing before the press.
    fireEvent.click(quinn.querySelector('[data-gate-move-to="reviewing"]') as HTMLElement);
    const panel = container.querySelector('[data-gate-move-panel="confirm"]') as HTMLElement;
    expect(panel.textContent).toContain("Move Quinn's form to Being read?");
    expect(panel.querySelector("[data-gate-move-told]")?.textContent).toBe("Quinn sent it as a member, so they are told in the village where it is now.");
    expect(puts).toEqual([]);
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Move it to Being read" }));
    });
    await waitFor(() => expect(puts).toEqual([{ url: "/api/admin/submissions/1764000000001-qaaaa/status", body: { method: "PUT", status: "reviewing" } }]));
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toBe("Done. Quinn's form is at Being read."));
  });

  it("offers a reader without the power over forms no move and no link to a page that refuses them, and says why", async () => {
    answers["/api/admin/gate-cards/inbound"] = () => json({ tabs: INBOUND, mayMove: false, mayOpen: false });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    await waitFor(() => expect(container.querySelector('[data-gate-tab="questions"]')).toBeTruthy());
    fireEvent.click(container.querySelector('[data-gate-tab="questions"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-gate-inbound="questions"]')).toBeTruthy());
    expect(container.querySelector("[data-gate-move-to], [data-gate-decide]")).toBeNull();
    expect(container.querySelector('[data-gate-inbound="questions"] a[href^="/admin?tab=submissions"]')).toBeNull();
    expect(container.querySelector("[data-gate-inbound-no-move]")?.textContent).toContain("Moving a form takes the power over the forms people send");
    // The same tools stand: a vote and the story.
    expect(container.querySelector('[data-gate-card="sub-1764000000001-qaaaa"] [data-gate-vote]')).toBeTruthy();
    expect(container.querySelector('[data-gate-card="sub-1764000000001-qaaaa"] [data-gate-story]')).toBeTruthy();
  });

  it("opens on the tab of the kind a forms-desk link named, and on Roles when this reader may not read that tab", async () => {
    answers["/api/admin/gate-cards/inbound"] = () => json({ tabs: INBOUND, mayMove: true, mayOpen: true });
    const { container } = render(<Board token="t" initialType="visit-inquiry" />);
    await waitFor(() => expect(container.querySelector('[data-gate-inbound="questions"]')).toBeTruthy());
    expect(container.querySelector('[data-gate-tab="questions"]')?.getAttribute("aria-selected")).toBe("true");
    cleanup();
    // The read carries no Investors for this reader: the board opens on Roles, with its role sections.
    const again = render(<Board token="t" initialType="investor-interest" />);
    await screen.findAllByText("Ana Early");
    expect(again.container.querySelector('[data-gate-tab="investors"]')).toBeNull();
    expect(again.container.querySelector('[data-gate-tab="roles"]')?.getAttribute("aria-selected")).toBe("true");
    expect(again.container.querySelector("[data-gate-role-sections]")).toBeTruthy();
  });

  it("never moves a membership letter to accepted: accepting it is the forms desk's act in the card's Decide box", async () => {
    answers["/api/admin/gate-cards/inbound"] = () => json({ tabs: INBOUND, mayMove: true, mayOpen: true });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    await waitFor(() => expect(container.querySelector('[data-gate-tab="joining"]')).toBeTruthy());
    fireEvent.click(container.querySelector('[data-gate-tab="joining"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-gate-inbound="joining"]')).toBeTruthy());
    const jo = container.querySelector('[data-gate-card="sub-1764000000003-jcccc"]') as HTMLElement;
    expect(jo.querySelector("[data-gate-move-to]")).toBeNull();
    expect(jo.querySelector('[data-gate-decide] [data-gate-decide-act="accept"]')).toBeTruthy();
    // Kanban: the form's own steps as columns.
    fireEvent.click(container.querySelector('[data-gate-board-view="kanban"]') as HTMLElement);
    expect(Array.from(container.querySelectorAll("[data-gate-col]")).map((c) => c.getAttribute("data-gate-col"))).toEqual(["new", "reviewing", "in-conversation"]);
    expect(container.querySelector('[data-gate-col="in-conversation"] [data-gate-col-count]')?.textContent).toBe("1");
  });
});

describe("tabOf", () => {
  it("splits the board: Roles keeps members and every card that is not a venture pitch; Ventures the pitches only", () => {
    const m = comingInOf([...DESK.proposals, { id: "op-v1", name: "Vee Venture", confirmedAt: "2026-11-21T12:00:00Z", roles: [{ roleId: "r-ven", name: "Bakery", futureVenture: true }], stage: { key: "received", who: "Ops", next: "Read the pitch." } }] as DeskApplication[], new Set(), MEMBERS.applications as DeskMember[]);
    const b = boardOf(m);
    expect(b.total).toBe(7);
    const roles = tabOf(b, "roles");
    const ventures = tabOf(b, "ventures");
    expect(roles.total).toBe(6);
    expect(roles.roles).toEqual(["Operations Steward", "Community Steward"]);
    expect(ventures.total).toBe(1);
    expect(ventures.members).toEqual([]);
    expect(ventures.roles).toEqual(["Bakery"]);
    // An older answer that still calls it received: it stands in our review, never nowhere.
    expect(ventures.columns.find((c) => c.stage === "review")!.cards.map((c) => c.name)).toEqual(["Vee Venture"]);
  });
});

describe("roleSectionsOf", () => {
  it("keeps the order it is handed, drops an empty role, and puts proposals naming no role last", () => {
    const c = (name: string, roles: string[], yours = false) => ({ name, roles, yours });
    const out = roleSectionsOf([c("A", ["x"], true), c("B", []), c("C", ["x", "y"])], ["x", "y", "z"]);
    expect(out.map((s) => [s.role, s.cards.map((x) => x.name), s.count, s.waitsOnYou])).toEqual([["x", ["A", "C"], 2, 1], ["y", ["C"], 1, 0], [null, ["B"], 1, 0]]);
  });
});

describe("boardOf", () => {
  it("puts every application once in the column of its step, each column in arrival order", () => {
    const b = boardOf(model());
    const col = (s: string) => b.columns.find((c) => c.stage === s)!.cards.map((c) => c.name);
    expect(b.columns.map((c) => c.stage)).toEqual(["review", "references", "final_interview", "agreement", "start"]);
    // Ana applied for two roles and stands in two bands on Coming in: on the board they are one card.
    expect(col("review")).toEqual(["Ana Early", "Ben Middle", "Tess Talk", "Cy Late"]);
    expect(col("agreement")).toEqual(["Dee Agree"]);
  });

  it("counts every open application of either kind, and no closed one", () => {
    const b = boardOf(model());
    // Five outside, one open member application (the adopted one is closed).
    expect(b.total).toBe(6);
    expect(b.members.map((m) => m.name)).toEqual(["Cal Member"]);
  });

  it("narrows to one role, total and columns together", () => {
    const b = boardOf(model(), "Community Steward");
    expect(b.total).toBe(3);
    expect(b.columns.flatMap((c) => c.cards.map((x) => x.name))).toEqual(["Ana Early", "Ben Middle"]);
    // The filter's choices are every role, in the order the first application to each arrived.
    expect(b.roles).toEqual(["Operations Steward", "Community Steward"]);
  });

  it("lets a card drop only on the very next step, never on Start, and never a member's card", () => {
    expect(nextStage("review")).toBe("references");
    expect(nextStage("start")).toBeNull();
    expect(mayDropOn({ kind: "outside", stage: "review" }, "references")).toBe(true);
    expect(mayDropOn({ kind: "outside", stage: "review" }, "final_interview")).toBe(false);
    expect(mayDropOn({ kind: "outside", stage: "references" }, "review")).toBe(false);
    expect(mayDropOn({ kind: "outside", stage: "agreement" }, "start")).toBe(false);
  });
});

describe("a move is the path's own act", () => {
  it("runs the act's own route, with the shortlist's own answer", () => {
    const by = (k: string) => GATE_ACTS.find((a) => a.key === k)!;
    expect(actRequest(by("first_reply"), "op-p3")).toEqual({ path: "/api/governance/applications/op-p3/first-reply", body: {} });
    expect(actRequest(by("shortlist"), "op-p3")).toEqual({ path: "/api/governance/applications/op-p3/shortlist", body: { answer: "yes" } });
    expect(actRequest(by("invite"), "op-p3")).toEqual({ path: "/api/governance/open-proposals/op-p3/invite", body: {} });
    // Who talks with them first, and a note: only what was changed or written goes.
    expect(actRequest(by("invite"), "op-p3", { order: ["r-com", "r-ops"], note: "Bring a photo of the garden." })).toEqual({ path: "/api/governance/open-proposals/op-p3/invite", body: { order: ["r-com", "r-ops"], note: "Bring a photo of the garden." } });
    expect(actRequest(by("invite"), "op-p3", { order: null, note: "" }).body).toEqual({});
  });

  it("never makes a move of an act that lets someone in or cannot be undone", () => {
    for (const a of GATE_ACTS) expect(movableAct(a)).toBe(a.kind === "sends");
    expect(movableAct(GATE_ACTS.find((a) => a.key === "adopt")!)).toBe(false);
    expect(movableAct(GATE_ACTS.find((a) => a.key === "decline")!)).toBe(false);
  });
});

describe("the board", () => {
  it("shows the total and each column's number", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    kanban(container);
    expect(container.querySelector("[data-gate-total]")?.getAttribute("data-gate-total")).toBe("6");
    expect(container.querySelector("[data-gate-total]")?.textContent).toBe("6 in all");
    const count = (s: string) => container.querySelector(`[data-gate-col="${s}"] [data-gate-col-count]`)?.textContent;
    expect(count("review")).toBe("4");
    expect(count("agreement")).toBe("1");
    expect(count("start")).toBe("0");
    // A column is in arrival order on the page too.
    const names = Array.from(container.querySelectorAll('[data-gate-col="review"] .gate-card-name')).map((n) => n.textContent);
    expect(names).toEqual(["Ana Early", "Ben Middle", "Tess Talk", "Cy Late"]);
  });

  it("gives an agent account (refused by the desk) Coming in's page in the one place, with no board and no total", async () => {
    answers["/api/admin/open-proposals"] = () => json({ error: "agents_may_not_read_applications" }, 403);
    const { container } = render(<Board token="t" />);
    await waitFor(() => expect(container.querySelector("[data-gate-desk-refused]")).toBeTruthy());
    expect(container.querySelector('[data-gate-view="coming-in"]')).toBeTruthy();
    expect(container.querySelector("[data-gate-ranked], [data-gate-board]")).toBeNull();
    expect(container.querySelector("[data-gate-total]")).toBeNull();
    expect(container.querySelector("[data-gate-card]")).toBeNull();
    expect(container.querySelector("[data-gate-col-count]")).toBeNull();
    expect(container.textContent).not.toMatch(/\d+ in all/);
  });

  it("sends nothing on a drop until the one confirm, then runs the path's route once", async () => {
    // Dragging is for whoever may decide (the lead, 11 Dec 2026); the decided read says this reader may.
    answers["/api/admin/gate-cards/decided"] = () => json({ cards: [], mayRemove: true });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    kanban(container);
    const card = container.querySelector('[data-gate-card="op-p3"]') as HTMLElement;
    const next = container.querySelector('[data-gate-col="references"]') as HTMLElement;
    fireEvent.dragStart(card, { dataTransfer: { setData: () => {} } });
    fireEvent.dragOver(next);
    fireEvent.drop(next);
    const panel = await waitFor(() => {
      const p = container.querySelector('[data-gate-move-panel="confirm"]');
      expect(p).toBeTruthy();
      return p as HTMLElement;
    });
    // The drop said what it does and who is told, and sent nothing. The first reply leaves the card where it stands, so it is
    // asked by its own name, never as a move to the next step (23 Dec 2026).
    expect(panel.textContent).toContain("Send Cy the first reply?");
    expect(panel.textContent).not.toContain("References and proposal?");
    expect(posts).toEqual([]);
    // The question has the reader, title first.
    expect(document.activeElement?.id).toBe("gate-move-title");
    // Keep: still nothing sent, and the reader is back at the card it was about.
    fireEvent.click(within(panel).getByRole("button", { name: "Keep Cy here" }));
    expect(container.querySelector("[data-gate-move-panel]")).toBeNull();
    expect(posts).toEqual([]);
    await waitFor(() => expect(document.activeElement).toBe(container.querySelector('[data-gate-card="op-p3"] [data-gate-door]')));
    // Again by the card's own menu, and this time confirm.
    const entry = container.querySelector('[data-gate-card="op-p3"] [data-gate-move-to="references"]') as HTMLElement;
    expect(entry.textContent).toBe("Send the first reply");
    fireEvent.click(entry);
    const again = await waitFor(() => {
      const p = container.querySelector('[data-gate-move-panel="confirm"]');
      expect(p).toBeTruthy();
      return p as HTMLElement;
    });
    expect(posts).toEqual([]);
    await act(async () => {
      fireEvent.click(within(again).getByRole("button", { name: "Send the first reply" }));
    });
    await waitFor(() => expect(posts).toEqual([{ url: "/api/governance/applications/op-p3/first-reply", body: {} }]));
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toContain("Done. Cy has been told by email"));
  });

  it("a shortlist from the board promises its letter only at References and proposal (QA P4-4)", async () => {
    answers["/api/governance/applications/op-p1/walkthrough"] = () => json(WALK("shortlist", { mayShortlist: true }));
    answers["/api/governance/open-proposals/op-p1"] = () => json({ proposal: { ...PROPOSAL.proposal, proposer: "Ana" } });
    const { container } = render(<Board token="t" />);
    await screen.findAllByText("Ana Early");
    fireEvent.click(container.querySelector('[data-gate-card="op-p1"] [data-gate-move-to="references"]') as HTMLElement);
    postAnswer = { success: true, answer: "yes", letter: { state: "none" } };
    const panel = await waitFor(() => {
      const p = container.querySelector('[data-gate-move-panel="confirm"]');
      expect(p).toBeTruthy();
      return p as HTMLElement;
    });
    expect(panel.textContent).toContain("Shortlist Ana?");
    expect(panel.textContent).toContain("Lets the applicant book: the conversation open to them goes by email with its booking link, now.");
    expect(panel.textContent).not.toContain("send the letter");
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Shortlist Ana" }));
    });
    await waitFor(() => expect(posts).toEqual([{ url: "/api/governance/applications/op-p1/shortlist", body: { answer: "yes" } }]));
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toContain("Done. Ana is shortlisted. No letter went yet. Ana hears by email once the references are asked for and any first conversation is written up"));
    expect(container.querySelector("[data-gate-live]")?.textContent).not.toContain("has been told");
  });

  // ── QA P4-3: the line after a move says the route's answer, never the act's promise ──

  const confirmFirstReply = async (container: HTMLElement) => {
    fireEvent.click(container.querySelector('[data-gate-card="op-p3"] [data-gate-move-to="references"]') as HTMLElement);
    return waitFor(() => {
      const p = container.querySelector('[data-gate-move-panel="confirm"]');
      expect(p).toBeTruthy();
      return p as HTMLElement;
    });
  };

  it("after a move whose letter did not go, says no email went and why (QA P4-3)", async () => {
    postAnswer = { success: true, stamped: true, letter: { state: "not_sent", why: "not_set_up" } };
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const panel = await confirmFirstReply(container);
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Send the first reply" }));
    });
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toBe("Done. No email went to Cy: this village's email is not connected yet, so tell them yourself."));
    expect(container.querySelector("[data-gate-live]")?.textContent).not.toContain("told by email");
  });

  it("after a move whose answer carries no letter, says it is not known, never 'told'", async () => {
    postAnswer = { success: true, stamped: true };
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const panel = await confirmFirstReply(container);
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Send the first reply" }));
    });
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toBe("Done. Whether a letter went to Cy could not be read here."));
  });

  it("before the move, with the village's email not connected, promises no letter (QA P4-3)", async () => {
    answers["/api/governance/applications/op-p3/walkthrough"] = () => json({ ...WALK("first_reply", { mayFirstReply: true }), mail: "not_connected" });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const panel = await confirmFirstReply(container);
    expect(panel.textContent).toContain("Cy: no email can go, because this village's email is not connected. Tell them yourself.");
    expect(panel.textContent).not.toContain("by email: “");
    expect(panel.textContent).not.toContain("send the letter");
    expect(within(panel).queryByRole("button", { name: "Send the first reply" })).toBeNull();
    expect(within(panel).getByRole("button", { name: "Mark the first reply done" })).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it("sends nothing when the move is someone else's", async () => {
    answers["/api/governance/applications/op-p3/walkthrough"] = () => json(WALK("first_reply", { mayFirstReply: false }));
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    fireEvent.click(container.querySelector('[data-gate-card="op-p3"] [data-gate-move-to="references"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-gate-move-panel="not-yours"]')).toBeTruthy());
    expect(container.querySelector("[data-gate-confirm]")).toBeNull();
    expect(posts).toEqual([]);
  });

  it("sends nothing when the next step is not one press (a conversation to hold)", async () => {
    answers["/api/governance/applications/op-p3/walkthrough"] = () => json(WALK("conversation", { mayFirstReply: true }));
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    fireEvent.click(container.querySelector('[data-gate-card="op-p3"] [data-gate-move-to="references"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-gate-move-panel="not-a-press"]')).toBeTruthy());
    expect(posts).toEqual([]);
  });

  it("offers no move from Agreement: Start is decided on the application's own page", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Dee Agree");
    const dee = container.querySelector('[data-gate-card="op-p5"]') as HTMLElement;
    expect(dee.getAttribute("draggable")).toBe("false");
    expect(dee.querySelector('[data-gate-menu="move"]')).toBeNull();
    expect(within(dee).getByRole("link", { name: "Open Dee's proposal" })).toBeTruthy();
  });
});

// ── 6C2: people's votes, comments and tags (Rye, 29 Nov 2026) ─────────────────

describe("people's votes, comments and the step's tag", () => {

  it("ranks every card by people's votes, ties in arrival order, and each kanban column the same way (the lead's layout B)", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-p3": { rank: 2, mine: "none", comments: 0 }, "op-p2": { rank: 1, mine: "up", comments: 0 }, "op-p5": { rank: -1, mine: "none", comments: 0 } } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    // Ranked, in each role's section: Cy (2) first, then rank 0 in arrival order, then Dee (-1); Ben (1) leads his
    // role. Members stand among them.
    expect(sectionNames(container, "Operations Steward")).toEqual(["Cy Late", "Ana Early", "Dee Agree"]);
    expect(sectionNames(container, "Community Steward")).toEqual(["Ben Middle", "Ana Early", "Cal Member"]);
    expect(sectionNames(container, "")).toEqual(["Tess Talk"]);
    kanban(container);
    expect(container.querySelector("[data-gate-ranked]")).toBeNull();
    const review = Array.from(container.querySelectorAll('[data-gate-col="review"] .gate-card-name')).map((n) => n.textContent);
    // Cy has two votes and Ben one, so they stand first although Ana and Tess arrived earlier.
    expect(review).toEqual(["Cy Late", "Ben Middle", "Ana Early", "Tess Talk"]);
  });

  it("with no votes at all, the ranked view is arrival order", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: true, cards: {} });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(sectionNames(container, "Operations Steward")).toEqual(["Dee Agree", "Ana Early", "Cy Late"]);
    expect(sectionNames(container, "Community Steward")).toEqual(["Ana Early", "Ben Middle", "Cal Member"]);
  });

  it("each card carries the tag of its step, from the path's own words", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(container.querySelector('[data-gate-card="op-p5"] [data-gate-tag]')?.textContent).toBe("Agreement");
    expect(container.querySelector('[data-gate-card="op-p1"] [data-gate-tag]')?.textContent).toBe("Our review");
    expect(container.querySelector('[data-gate-card="sa-m1"] [data-gate-tag]')?.textContent).toBe("Waiting for a role holder");
  });

  it("a vote posts the reader's vote to its own route and nothing else, and pressing it again takes it back", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-p2": { rank: 0, mine: "up", comments: 0 } } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    await act(async () => {
      fireEvent.click(container.querySelector('[data-gate-card="op-p3"] [data-gate-vote="down"]') as HTMLElement);
    });
    await act(async () => {
      fireEvent.click(container.querySelector('[data-gate-card="op-p2"] [data-gate-vote="up"]') as HTMLElement);
    });
    await waitFor(() =>
      expect(posts).toEqual([
        { url: "/api/admin/gate-cards/op-p3/vote", body: { vote: "down", role: "r-ops" } },
        { url: "/api/admin/gate-cards/op-p2/vote", body: { vote: "none", role: "r-com" } },
      ]),
    );
    expect(container.querySelector('[data-gate-card="op-p2"] [data-gate-vote="up"]')?.getAttribute("aria-pressed")).toBe("true");
  });

  it("shows the totals only when the server served them (the onboarding team), never to anyone else", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: true, cards: { "op-p3": { rank: 1, mine: "none", up: 3, down: 1, comments: 0 } } });
    const first = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(first.container.querySelector('[data-gate-card="op-p3"] [data-gate-vote-totals]')?.textContent).toBe("3 up, 1 down");
    first.unmount();
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-p3": { rank: 1, mine: "none", comments: 0 } } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(container.querySelector("[data-gate-vote-totals]")).toBeNull();
  });

  it("a comment is written in the house text box and posted to the card's own route, and nowhere else", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    answers["/api/admin/gate-cards/op-p3/comments"] = () => json({ comments: [] });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const details = container.querySelector('[data-gate-card="op-p3"] .gate-comments') as HTMLDetailsElement;
    await act(async () => {
      details.open = true;
      fireEvent(details, new Event("toggle"));
    });
    const box = await waitFor(() => {
      const b = details.querySelector("textarea[data-gate-comment-box]");
      expect(b).toBeTruthy();
      return b as HTMLTextAreaElement;
    });
    expect(details.textContent).toContain("Cy never sees it.");
    fireEvent.change(box, { target: { value: "Ask about the harvest dates." } });
    await act(async () => {
      fireEvent.click(details.querySelector("[data-gate-comment-add]") as HTMLElement);
    });
    await waitFor(() => expect(posts).toEqual([{ url: "/api/admin/gate-cards/op-p3/comments", body: { body: "Ask about the harvest dates." } }]));
  });

  it("4b: each note says the step it was written at", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-p3": { rank: 0, mine: "none", comments: 1 } } });
    answers["/api/admin/gate-cards/op-p3/comments"] = () => json({ comments: [{ id: 7, by: "Mara", body: "Strong on the land.", at: "2026-11-20T10:00:00.000Z", mine: false, stage: "review" }] });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const details = container.querySelector('[data-gate-card="op-p3"] .gate-comments') as HTMLDetailsElement;
    await act(async () => {
      details.open = true;
      fireEvent(details, new Event("toggle"));
    });
    await waitFor(() => expect(details.querySelector('[data-gate-comment="7"]')?.textContent).toContain("Mara, at Our review"));
  });

  it("THE COMPACT CARD (the lead, 30 Nov 2026): every action of a card stands in its one row", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const card = container.querySelector('[data-gate-card="op-p3"]')!;
    const rows = card.querySelectorAll(".gate-card-row");
    expect(rows).toHaveLength(1);
    const row = rows[0];
    for (const part of ["[data-gate-vote=up]", "[data-gate-vote=down]", "[data-gate-comments-open]", "[data-gate-write]", "[data-gate-story]"]) expect(row.querySelector(part), part).not.toBeNull();
    // The Open is the card's own door at its head, out of the row (the lead, 2 Dec 2026).
    expect(row.querySelector("[data-gate-door]")).toBeNull();
    expect(card.querySelector(".gate-card-head [data-gate-door]")?.getAttribute("aria-label")).toBe("Open Cy's proposal");
  });

  it("'How it works' is closed on every screen until pressed, and stays as the reader left it, on this device (the coordinator, 23 Dec 2026)", async () => {
    window.localStorage.removeItem("gate-board-how");
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    const how = () => screen.getByRole("button", { name: "How it works" });
    const explained = (c: HTMLElement) => c.querySelector("[data-gate-explain]");
    const first = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(how().getAttribute("aria-expanded")).toBe("false");
    expect(explained(first.container)).toBeNull();
    fireEvent.click(how());
    expect(how().getAttribute("aria-expanded")).toBe("true");
    expect(explained(first.container)).toBeTruthy();
    first.unmount();
    // Left open: open again. Closed: closed again.
    const again = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(explained(again.container)).toBeTruthy();
    fireEvent.click(how());
    again.unmount();
    const last = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(explained(last.container)).toBeNull();
    window.localStorage.removeItem("gate-board-how");
  });

  it("ONE ROW OF TOOLS: My next steps, How it works, then the download in a small menu, drawn only for whoever may have the file", async () => {
    answers["/api/admin/applicants-export/roles"] = () => json({ roles: [{ id: "r-ops", name: "Operations Steward" }] });
    const first = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const tools = first.container.querySelector("[data-gate-tools]") as HTMLElement;
    await waitFor(() => expect(tools.querySelector('[data-gate-menu="download"]')).toBeTruthy());
    expect(Array.from(tools.children).map((x) => (x.matches("details") ? x.querySelector("summary")?.getAttribute("aria-label") : x.textContent))).toEqual(["My next steps", "How it works", "Download applicants"]);
    expect((tools.querySelector('[data-gate-menu="download"]') as HTMLDetailsElement).open).toBe(false);
    expect(tools.querySelector('[data-gate-menu="download"] [data-gate-applicants-csv]')).toBeTruthy();
    first.unmount();
    // Refused the file: no menu, and the row ends with the two everybody has.
    delete answers["/api/admin/applicants-export/roles"];
    const refused = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(refused.container.querySelector("[data-gate-tools] details")).toBeNull();
    expect(refused.container.querySelector("[data-gate-tools]")?.children).toHaveLength(2);
  });

  it("FILTERS A PERSON CHOOSES (the lead, 30 Nov 2026): all off to start; a filter only hides, keeps the votes' order, says how many, and clears", async () => {
    // Ana and Ben stand at Our review; Ben is voted higher, so Ben comes first.
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-p2": { rank: 2, mine: "up", comments: 1 }, "op-p1": { rank: 1, mine: "none", comments: 0 } } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const order = () => shownRefs(container);
    const everyone = order();
    expect(everyone).toHaveLength(6);
    // Off by default: folded, no count line, every card stands.
    expect((container.querySelector("[data-gate-filters]") as HTMLElement).hidden).toBe(true);
    expect(container.querySelector("[data-gate-filters-shown]")).toBeNull();
    fireEvent.change(container.querySelector("[data-gate-filter-step]")!, { target: { value: "review" } });
    expect(new Set(order())).toEqual(new Set(["op-p1", "op-p2", "op-p3", "op-p4"]));
    expect(sectionNames(container, "Community Steward")).toEqual(["Ben Middle", "Ana Early"]);
    expect(container.querySelector("[data-gate-filters-shown]")?.textContent).toContain("Showing 4 of 6 cards");
    // The choices are the kanban's own columns: never Received, where nobody stands.
    expect(Array.from(container.querySelectorAll("[data-gate-filter-step] option")).map((o) => (o as HTMLOptionElement).value)).toEqual(["", "review", "references", "final_interview", "agreement", "start"]);
    expect(container.querySelector("[data-gate-filters-shown]")?.textContent).toContain("The order is still people's votes.");
    // Two filters together: only Ben has a comment.
    fireEvent.click(container.querySelector("[data-gate-filter-comments]")!);
    expect(order()).toEqual(["op-p2"]);
    fireEvent.click(container.querySelector("[data-gate-filters-clear]")!);
    expect(order()).toEqual(everyone);
    expect(container.querySelector("[data-gate-filters-shown]")).toBeNull();
    // The answers older proposals were never asked are not offered until a proposal carries them.
    expect(container.querySelector("[data-gate-filter-location]")).toBeNull();
  });

  it("ONE FILTER BUTTON (the coordinator, 23 Dec 2026): beside the two views, every filter behind it, and it says how many are on", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const button = container.querySelector("[data-gate-filters-toggle]") as HTMLButtonElement;
    const box = container.querySelector("[data-gate-filters]") as HTMLElement;
    expect(button.textContent).toBe("Filter");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.getAttribute("aria-controls")).toBe(box.id);
    expect(box.hidden).toBe(true);
    // One row holds the two views and the button; nothing else stands between them and the people.
    const row = button.parentElement as HTMLElement;
    expect(Array.from(row.querySelectorAll("button")).map((x) => x.textContent)).toEqual(["Ranked by votes", "Kanban", "Filter"]);
    fireEvent.click(button);
    expect(box.hidden).toBe(false);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    for (const one of ["[data-gate-waiting-filter]", "[data-gate-filter]", "[data-gate-filter-step]", "[data-gate-filter-arrived]", "[data-gate-filter-references]", "[data-gate-filter-booked]", "[data-gate-filter-not-voted]", "[data-gate-filter-comments]", "[data-gate-filter-voice]"]) expect(box.querySelector(one), one).toBeTruthy();
    // Where they live joins once any proposal carries the answer (the card face test).
    expect(box.querySelector("[data-gate-filter-location]")).toBeNull();
    // Every kind is counted, the role and the wait too, and one press clears them all.
    fireEvent.change(box.querySelector("[data-gate-filter-step]")!, { target: { value: "review" } });
    expect(button.textContent).toBe("Filter (1)");
    fireEvent.change(box.querySelector("[data-gate-filter]")!, { target: { value: "Operations Steward" } });
    expect(button.textContent).toBe("Filter (2)");
    // Folded again, the button and the line still say that something is hidden, and of how many.
    fireEvent.click(button);
    expect(box.hidden).toBe(true);
    expect(container.querySelector("[data-gate-filters-shown]")?.textContent).toContain("Showing 2 of 6 cards");
    fireEvent.click(container.querySelector("[data-gate-filters-clear]") as HTMLElement);
    expect(button.textContent).toBe("Filter");
    expect(container.querySelector("[data-gate-filters-shown]")).toBeNull();
    expect(shownRefs(container)).toHaveLength(6);
  });

  it("WHO NEEDS YOU, THEN THE PEOPLE, THEN EVERYTHING ELSE: the roles' measures and the links stand after the people", async () => {
    answers["/api/admin/open-proposals"] = () => json({ ...DESK, publicLink: true, term: "season", publicPath: "/propose-a-role", links: [] });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const after = (first: string, then: string) => expect(container.querySelector(first)!.compareDocumentPosition(container.querySelector(then)!) & Node.DOCUMENT_POSITION_FOLLOWING, `${first} then ${then}`).toBeTruthy();
    after("[data-gate-filters-toggle]", "[data-gate-ranked]");
    after("[data-gate-ranked]", "[data-gate-progress]");
    after("[data-gate-ranked]", "[data-gate-links]");
    cleanup();
    // CONTROL: whoever followed a link to the measures finds them first.
    const asked = render(<Board token="t" progressOpen />).container;
    await screen.findByText("Cy Late");
    expect(asked.querySelector("[data-gate-progress]")!.compareDocumentPosition(asked.querySelector("[data-gate-ranked]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("THEIR PHOTO AND SOCIAL LINKS (the lead, 8 Dec 2026, item 2.1): the photo takes the initials' place, the links sit by site name, and each left out says not given", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    answers["/api/admin/open-proposals"] = () =>
      json({
        proposals: DESK.proposals.map((p) =>
          p.id === "op-p3" ? { ...p, photo: "/api/admin/open-proposals/op-p3/photo", socials: ["https://www.instagram.com/cy.test"] } : p.id === "op-p1" ? { ...p, photo: null, socials: [] } : p,
        ),
      });
    const asked: Array<{ url: string; auth: string | null }> = [];
    answers["/api/admin/open-proposals/op-p3/photo"] = (init) => {
      asked.push({ url: "op-p3", auth: new Headers(init?.headers).get("Authorization") });
      // jsdom's Blob cannot ride in a real Response, so the answer is shaped as one.
      return { ok: true, status: 200, blob: async () => new Blob([new Uint8Array([0x52, 0x49, 0x46, 0x46])], { type: "image/webp" }) } as unknown as Response;
    };
    const made = vi.fn(() => "blob:cy");
    (URL as any).createObjectURL = made;
    (URL as any).revokeObjectURL = () => undefined;
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    // Their own photo, read through the desk's door with the reader's headers, in place of the initials.
    await waitFor(() => expect(container.querySelector('[data-gate-card="op-p3"] img[data-gate-photo]')?.getAttribute("src")).toBe("blob:cy"));
    expect(asked[0]).toEqual({ url: "op-p3", auth: "Bearer t" });
    const cy = container.querySelector('[data-gate-card="op-p3"] [data-gate-faces]')!;
    expect(cy.querySelector('a[href="https://www.instagram.com/cy.test"]')?.textContent).toBe("Instagram");
    expect(cy.querySelector('[data-gate-photo="not-given"]')).toBeNull();
    // None given: the initials stay, and both say not given. Nothing hides or moves the card.
    const one = container.querySelector('[data-gate-card="op-p1"]')!;
    expect(one.querySelector("img[data-gate-photo]")).toBeNull();
    expect(one.querySelector('[data-gate-photo="not-given"]')?.textContent).toBe("Photo: not given");
    expect(one.querySelector('[data-socials="not-given"]')?.textContent).toBe("Social media: not given");
    // A desk that does not serve them to this reader (the connector, an agent): no line at all, never a guess.
    expect(container.querySelector('[data-gate-card="op-p2"] [data-gate-faces]')).toBeNull();
    expect(shownRefs(container)).toHaveLength(6);
  });

  it("THE CARD'S FACE (the lead, 30 Nov 2026): where they live, their years, living here; an older proposal says not asked", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    answers["/api/admin/open-proposals"] = () =>
      json({ proposals: DESK.proposals.map((p) => (p.id === "op-p3" ? { ...p, location: { choice: "moving", place: "San Isidro, Costa Rica" }, experienceYears: 7, wouldLive: "later" } : p)) });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const face = container.querySelector('[data-gate-card="op-p3"] [data-gate-face]')!;
    expect(face.textContent).toContain("Planning to move nearby, San Isidro, Costa Rica");
    expect(face.textContent).toContain("7 years");
    expect(face.textContent).toContain("Would live here: maybe later");
    expect(container.querySelector('[data-gate-card="op-p1"] [data-gate-face]')!.textContent).toBe("Where they live, years, living here: not asked");
    // Once any proposal carries the answers, the reviewer may filter on them: a choice, never a default.
    for (const one of ["location", "experience", "would-live"]) expect(container.querySelector(`[data-gate-filters] [data-gate-filter-${one}]`), one).not.toBeNull();
    expect(shownRefs(container)).toHaveLength(6);
  });

  it("says plainly that people's votes order the cards and no software scores anyone", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    fireEvent.click(container.querySelector("[data-gate-how]") as HTMLElement);
    const lede = container.querySelector(".gate-lede")?.textContent ?? "";
    fireEvent.click(container.querySelector("[data-gate-how]") as HTMLElement);
    expect(lede).toContain("Cards are ordered by people's votes");
    expect(lede).toContain("No software scores, ranks or votes on anyone.");
    expect(lede).not.toContain("in the order they arrived. Drag");
  });

  it("when the votes do not load, says so and keeps every card in arrival order", async () => {
    answers["/api/admin/gate-cards"] = () => json({ error: "boom" }, 500);
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(container.querySelector("[data-gate-votes-failed]")?.textContent).toContain("People's votes did not load");
    expect(sectionNames(container, "Operations Steward")).toEqual(["Dee Agree", "Ana Early", "Cy Late"]);
    expect(sectionNames(container, "Community Steward")).toEqual(["Ana Early", "Ben Middle", "Cal Member"]);
  });
});

// ── One applicant's story on the card (the lead, 30 Nov 2026) ─────────────────

describe("the waiting filter (U12): a filter only, never an order", () => {
  it("keeps the cards that wait on this reader past the chosen days, in the votes' order, and hides the rest", async () => {
    answers["/api/governance/applications/next-steps"] = () => json({ rows: [STEP("op-p3", ["first_reply"]), STEP("op-p5", ["decide"]), STEP("op-p1", ["score"])] });
    // op-p1 ranks first by votes; op-p3 took a step just now; op-p5 has waited long; op-p2 is not this reader's move.
    answers["/api/admin/gate-cards"] = () =>
      json({
        totals: false,
        cards: { "op-p1": { rank: 2, mine: "none", comments: 0 }, "op-p5": { rank: 1, mine: "none", comments: 0 } },
        lastStep: { "op-p3": new Date().toISOString(), "op-p5": "2020-01-01T00:00:00.000Z", "op-p1": "2020-02-01T00:00:00.000Z", "op-p2": "2020-01-01T00:00:00.000Z" },
      });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const all = () => shownRefs(container);
    const before = all();
    expect(before.length).toBeGreaterThan(3);
    await act(async () => {
      fireEvent.change(container.querySelector("[data-gate-waiting-filter]")!, { target: { value: "7" } });
    });
    expect(all()).toEqual(["op-p1", "op-p5"]);
    expect(container.querySelector("[data-gate-filters-shown]")?.getAttribute("data-gate-filters-shown")).toBe("2");
    // Off again: every card, in the same order as before.
    await act(async () => {
      fireEvent.change(container.querySelector("[data-gate-waiting-filter]")!, { target: { value: "" } });
    });
    expect(all()).toEqual(before);
    expect(posts).toEqual([]);
  });
});

/*
 * THE PEOPLE FIRST (23 Dec 2026, in place of the lead's "Open the next" of 30 Nov 2026). On a founder's desktop with four
 * people in the Gate not one of them was on the screen: the page opened on counts, tools and a grid of roles.
 */
describe("the people first, under the title", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
  });
  const first = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>("[data-gate-first]"));
  const refs = (c: HTMLElement) => first(c).map((a) => a.getAttribute("data-gate-first"));

  it("whoever waits on this reader stands there, the oldest first, each one press from where it is done", async () => {
    // Dee arrived before Cy; both wait on this reader.
    answers["/api/governance/applications/next-steps"] = () => json({ rows: [STEP("op-p3", ["first_reply"]), STEP("op-p5", ["decide"])] });
    const asked: Array<[string, unknown]> = [];
    const { container } = render(<Board token="t" onOpenView={(view, params) => asked.push([view, params])} />);
    await waitFor(() => expect(refs(container)).toEqual(["op-p5", "op-p3"]));
    const list = container.querySelector("[data-gate-first-up]") as HTMLElement;
    expect(list.getAttribute("data-gate-first-up")).toBe("yours");
    expect(list.getAttribute("aria-label")).toBe("Waiting on you");
    // Before the tabs, the list's own tools and every role card.
    for (const later of ["[data-gate-tab]", "[data-gate-board-view]", "[data-gate-filters-toggle]", "[data-gate-role-grid]"]) expect(list.compareDocumentPosition(container.querySelector(later)!) & Node.DOCUMENT_POSITION_FOLLOWING, later).toBeTruthy();
    const [dee] = first(container);
    expect(dee.textContent).toContain("Dee Agree");
    expect(dee.textContent).toContain("Operations Steward");
    expect(dee.textContent).toContain("Next: you, accept or decline");
    expect(dee.getAttribute("href")).toMatch(/id=op-p5#op-decide-panel$/);
    fireEvent.click(dee);
    expect(asked).toEqual([["application", { id: "op-p5" }]]);
    // The address names the act too, which is what the page lands on.
    expect(window.location.hash).toBe("#op-decide-panel");
  });

  it("with nothing due, the first three by people's votes and who moves next on each, and nobody is called theirs", async () => {
    // Dee's is on the reader's list still, for once somebody else has moved: nothing is due now.
    answers["/api/governance/applications/next-steps"] = () => json({ rows: [STEP("op-p5", [], { acts: ["decide"], waits: "circle" })] });
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-p2": { rank: 2, mine: "none", comments: 0 } } });
    const { container } = render(<Board token="t" />);
    await waitFor(() => expect(refs(container)).toEqual(["op-p2", "op-p5", "op-p1"]));
    expect(container.querySelector("[data-gate-first-up]")?.getAttribute("data-gate-first-up")).toBe("others");
    for (const a of first(container)) {
      expect(a.textContent).toContain("Next: ");
      expect(a.textContent).not.toContain("you");
      expect(a.hasAttribute("data-yours")).toBe(false);
      expect(a.getAttribute("href")).not.toContain("#");
    }
  });

  it("a member whose application waits on this reader stands there too, and it says so", async () => {
    answers["/api/governance/waiting-on-me"] = () => json({ openProposals: [], applications: [{ id: "sa-m1" }] });
    const { container } = render(<Board token="t" />);
    await waitFor(() => expect(refs(container)).toEqual(["sa-m1", "op-p3"]));
    expect(first(container)[0].querySelector('[data-gate-banner="yours"]')?.textContent).toBe("Your move · Waiting for a role holder");
    expect(first(container)[0].getAttribute("href")).toBe("/role-applications/sa-m1");
  });

  it("holds the same people whatever is chosen under them, and leaves only for one role's own page", async () => {
    const { container } = render(<Board token="t" />);
    await waitFor(() => expect(refs(container)).toEqual(["op-p3"]));
    kanban(container);
    expect(refs(container)).toEqual(["op-p3"]);
    fireEvent.click(container.querySelector('[data-gate-tab="ventures"]') as HTMLElement);
    expect(refs(container)).toEqual(["op-p3"]);
    fireEvent.click(container.querySelector('[data-gate-tab="roles"]') as HTMLElement);
    fireEvent.change(container.querySelector("[data-gate-filter-step]")!, { target: { value: "agreement" } });
    expect(refs(container)).toEqual(["op-p3"]);
    fireEvent.click(container.querySelector('[data-gate-role-card="Operations Steward"] [data-gate-role-open]') as HTMLElement);
    await waitFor(() => expect(container.querySelector("[data-gate-role-opened]")).toBeTruthy());
    expect(refs(container)).toEqual([]);
  });

  it("draws nothing when nobody proposes", async () => {
    answers["/api/admin/open-proposals"] = () => json({ proposals: [] });
    answers["/api/governance/role-applications"] = () => json({ applications: [] });
    const { container } = render(<Board token="t" />);
    await waitFor(() => expect(container.querySelector("[data-gate-tab-empty]")).toBeTruthy());
    expect(container.querySelector("[data-gate-first-up]")).toBeNull();
  });
});

/*
 * YOUR MOVE IS WHAT IS DUE FROM YOU NOW (23 Dec 2026). A founder may accept every proposal, and the board took that for
 * having to: every card said "your move", the count was every card, and "Open the next" opened whichever was oldest.
 */
describe("your move, for somebody who may accept every proposal", () => {
  const STAGES = {
    proposals: [
      { id: "op-a", name: "Ana Early", confirmedAt: "2026-11-10T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "references", who: "The applicant", next: "They book.", primary: "wait_applicant", waits: "applicant", turn: "books", talk: "Community" } },
      { id: "op-b", name: "Ben Middle", confirmedAt: "2026-11-20T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "review", who: "Community", next: "Write.", primary: "conversation", waits: "team", turn: "writes", talk: "Community" } },
      { id: "op-c", name: "Cy Late", confirmedAt: "2026-11-25T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "review", who: "Stewards", next: "Read it.", primary: "review", waits: "team", turn: null, talk: null } },
      { id: "op-d", name: "Dee Agree", confirmedAt: "2026-11-05T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "agreement", who: "The Stewards Circle", next: "It reads.", primary: "decide", waits: "circle", turn: null, talk: null } },
    ],
  };
  const DUE = () => json({ rows: [STEP("op-c", ["review"], { acts: ["review"] }), STEP("op-d", [], { stage: "agreement", acts: ["decide"], waits: "circle" })] });
  beforeEach(() => {
    answers["/api/admin/open-proposals"] = () => json(STAGES);
    answers["/api/governance/waiting-on-me"] = () => json({ openProposals: STAGES.proposals.map((p) => ({ id: p.id })), applications: [] });
    answers["/api/governance/role-applications"] = () => json({ applications: [] });
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    answers["/api/governance/applications/next-steps"] = DUE;
  });
  const card = (c: HTMLElement, ref: string) => c.querySelector(`[data-gate-ranked] [data-gate-card="${ref}"]`) as HTMLElement;
  const line = (c: HTMLElement, ref: string) => card(c, ref).querySelector("[data-gate-banner]")?.textContent ?? "";
  const yours = (c: HTMLElement) => Array.from(c.querySelectorAll("[data-gate-ranked] [data-gate-card][data-yours]")).map((e) => e.getAttribute("data-gate-card"));

  it("only the one due now is theirs: in the count, in its role, on its card, and first on the page", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(container.querySelector("[data-gate-count-line]")?.textContent).toBe("4 in review · 1 your move");
    expect(container.querySelector("[data-gate-role-yours]")?.textContent).toBe("1 waiting on you");
    expect(yours(container)).toEqual(["op-c"]);
    expect(line(container, "op-c")).toContain("Next: you, read the application");
    expect(card(container, "op-c").querySelector("[data-gate-your-step]")?.getAttribute("data-gate-your-step")).toBe("review");
    // Dee's arrived first and may be decided by this reader once the circle has read it: not theirs to open now.
    cleanup();
    window.history.replaceState(null, "", "/");
    const landing = render(<Board token="t" />).container;
    await waitFor(() => expect(Array.from(landing.querySelectorAll("[data-gate-first]")).map((a) => a.getAttribute("data-gate-first"))).toEqual(["op-c"]));
  });

  it("what is due is a door in the card's own line, to where it is done, and more than one is counted", async () => {
    answers["/api/governance/applications/next-steps"] = () => json({ rows: [STEP("op-c", ["review"], { acts: ["review"] }), STEP("op-b", ["score", "shortlist"], { acts: ["score", "shortlist"] })] });
    const asked: Array<[string, unknown]> = [];
    const { container } = render(<Board token="t" onOpenView={(view, params) => asked.push([view, params])} />);
    await screen.findByText("Cy Late");
    const step = card(container, "op-c").querySelector("[data-gate-your-step]") as HTMLAnchorElement;
    expect(step.tagName).toBe("A");
    expect(step.textContent).toBe("Next: you, read the application");
    // Somebody to read opens on the person, at the top of their page; any other act opens where it is done.
    expect(step.getAttribute("href")).toMatch(/id=op-c$/);
    expect(card(container, "op-b").querySelector("[data-gate-your-step]")?.getAttribute("href")).toMatch(/id=op-b#scorecards$/);
    fireEvent.click(step);
    // Once: the card's own blank-space door does not open it a second time.
    expect(asked).toEqual([["application", { id: "op-c" }]]);
    expect(line(container, "op-c")).not.toContain("more");
    expect(line(container, "op-b")).toMatch(/Next: you, write up the conversation.* · and 1 more/);
  });

  it("a card that waits on somebody else names them, and never the reader", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(line(container, "op-a")).toContain("Next: Ana, references and a time to talk");
    expect(line(container, "op-b")).toContain("Next: Community, send them times to talk");
    expect(line(container, "op-d")).toContain("Next: The Stewards Circle, accept or decline");
    for (const ref of ["op-a", "op-b", "op-d"]) {
      expect(line(container, ref), ref).not.toContain("you");
      expect(card(container, ref).querySelector("[data-gate-your-step]"), ref).toBeNull();
    }
  });

  it("whose move it is stands on a card once: the arrival line says the day and nothing more", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {}, latest: { "op-c": { kind: "wrote", at: "2026-12-01T12:00:00Z" } } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    for (const ref of ["op-a", "op-b", "op-c", "op-d"]) expect(card(container, ref).textContent, ref).not.toMatch(/Your move|Waiting on/);
    expect(card(container, "op-c").textContent).toContain("Arrived");
    // CONTROL: with no later step, the status line itself says it was received and when, so no second line does.
    expect(card(container, "op-a").textContent).not.toContain("Arrived");
  });

  it("when what is due does not load, it says so, counts nothing as theirs, and Try again reads it", async () => {
    answers["/api/governance/applications/next-steps"] = () => json({}, 500);
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(container.querySelector("[data-gate-steps-failed]")?.textContent).toContain("What waits on you did not load");
    expect(container.querySelector("[data-gate-count-line]")?.textContent).toBe("4 in review");
    expect(yours(container)).toEqual([]);
    answers["/api/governance/applications/next-steps"] = DUE;
    fireEvent.click(within(container.querySelector("[data-gate-steps-failed]") as HTMLElement).getByText("Try again"));
    await waitFor(() => expect(yours(container)).toEqual(["op-c"]));
    expect(container.querySelector("[data-gate-steps-failed]")).toBeNull();
  });
});

describe("WRITE TO <NAME> from the card (the lead, 30 Nov 2026)", () => {
  it("sends the person's own words once, with a nonce, and says what the post office answered", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const box = container.querySelector('[data-gate-write="op-p3"]') as HTMLDetailsElement;
    expect(box.querySelector("summary")?.textContent).toBe("Write to Cy");
    await act(async () => {
      box.open = true;
      fireEvent(box, new Event("toggle"));
    });
    const send = box.querySelector("[data-gate-write-send]") as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(box.querySelector("[data-gate-write-subject]")!, { target: { value: "A question" } });
    fireEvent.change(box.querySelector("[data-gate-write-body]")!, { target: { value: "Could you say more?" } });
    expect(send.disabled).toBe(false);
    await act(async () => {
      fireEvent.click(send);
    });
    const writes = posts.filter((p) => p.url === "/api/governance/applications/op-p3/write");
    expect(writes).toHaveLength(1);
    expect(writes[0].body).toMatchObject({ subject: "A question", body: "Could you say more?", nonce: expect.stringMatching(/^[0-9a-f]{24}$/) });
    await waitFor(() => expect(box.querySelector("[data-gate-write-said]")?.textContent).toBe("Sent to Cy. It is in their timeline."));
    // Sent, the box is empty again for the next letter.
    expect((box.querySelector("[data-gate-write-subject]") as HTMLInputElement).value).toBe("");
  });
});

describe("the story on a card", () => {
  const STORY = {
    timeline: {
      ref: "op-p3",
      first: "Cy",
      entries: [
        { at: "2026-11-25T12:00:00Z", event: "submitted", actor: "applicant", by: null },
        { at: "2026-11-25T12:01:00Z", event: "confirmed", actor: "applicant", by: null },
        { at: "2026-11-26T09:00:00Z", event: "first_reply", actor: "person", by: "Fern" },
        { at: "2026-11-26T09:00:01Z", event: "letter", actor: "system", by: null, letter: "first_reply", letterState: "not_sent", letterWhy: "not_set_up" },
        { at: "2026-11-27T10:00:00Z", event: "commented", actor: "person", by: "Mara" },
      ],
    },
  };
  const openStory = async (container: HTMLElement) => {
    const details = container.querySelector('[data-gate-story="op-p3"]') as HTMLDetailsElement;
    await act(async () => {
      details.open = true;
      fireEvent(details, new Event("toggle"));
    });
    return details;
  };

  it("opens in one press and tells the story in order, in plain words, with what became of each letter", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    answers["/api/admin/gate-cards/op-p3/timeline"] = () => json(STORY);
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const details = await openStory(container);
    await waitFor(() => expect(details.querySelectorAll("[data-gate-story-event]").length).toBe(5));
    const lines = Array.from(details.querySelectorAll("[data-gate-story-event]")).map((li) => li.textContent ?? "");
    expect(lines[0]).toContain("Cy sent a proposal.");
    expect(lines[2]).toContain("Fern sent the first reply.");
    expect(lines[3]).toContain("Letter to Cy (the first reply): not sent, because email is not connected.");
    expect(lines[4]).toContain("Mara commented on the card.");
    // Who it waits on, in plain words, from the card's own whose-move.
    expect(details.querySelector("[data-gate-story-waiting]")?.textContent).toMatch(/^It waits on you, \d+ days since the last step/);
    // The common acts, one press each.
    expect(details.querySelector('[data-gate-story-act="open"]')?.getAttribute("href")).toContain("view=application");
    expect(details.querySelector('[data-gate-story-act="decide"]')?.getAttribute("href")).toContain("#op-decide-panel");
    // Reading the story sends nothing.
    expect(posts).toEqual([]);
  });

  it("ONE PERSON, BOTH DOORS (U9): a line about the same person's other application opens that application", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    const entries = [...STORY.timeline.entries, { at: "2026-11-28T10:00:00Z", event: "applied_as_member", actor: "applicant", by: null, other: "sa-cy0000000001" }];
    answers["/api/admin/gate-cards/op-p3/timeline"] = () => json({ timeline: { ...STORY.timeline, entries } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const details = await openStory(container);
    await waitFor(() => expect(details.querySelectorAll("[data-gate-story-event]").length).toBe(6));
    const line = details.querySelector('[data-gate-story-event="applied_as_member"]')!;
    expect(line.textContent).toContain("Cy, now a member, proposed for roles.");
    const link = line.querySelector('[data-gate-story-other="sa-cy0000000001"]')!;
    expect(link.getAttribute("href")).toBe("/role-applications/sa-cy0000000001");
  });

  it("THE BOOKING CALENDAR (the lead, 30 Nov 2026): a booking from it reads in the story, and a flagged one says why and marks the card", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {}, calendarFlags: { "op-p3": ["not_shortlisted"] } });
    const entries = [
      ...STORY.timeline.entries,
      { at: "2026-11-28T10:00:00Z", event: "calendar_booked", actor: "applicant", by: null, n: 1, when: "2026-12-03T15:00:00Z", flag: "not_shortlisted" },
      { at: "2026-11-29T10:00:00Z", event: "calendar_cancelled", actor: "applicant", by: null, n: 1 },
    ];
    answers["/api/admin/gate-cards/op-p3/timeline"] = () => json({ timeline: { ...STORY.timeline, entries } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const card = container.querySelector('[data-gate-card="op-p3"]')!;
    expect(card.querySelector("[data-gate-calendar-flag]")?.textContent).toContain("A booking from the calendar needs a look.");
    // Only the flagged card is marked.
    expect(container.querySelectorAll("[data-gate-calendar-flag]")).toHaveLength(1);
    const details = await openStory(container);
    await waitFor(() => expect(details.querySelectorAll("[data-gate-story-event]").length).toBe(7));
    const booked = details.querySelector('[data-gate-story-event="calendar_booked"]')!.textContent ?? "";
    expect(booked).toContain("Cy booked a time on the calendar, for ");
    expect(booked).toContain("It came before a shortlist, so nothing was set: the team decides.");
    expect(details.querySelector('[data-gate-story-event="calendar_cancelled"]')!.textContent).toContain("Cy cancelled their booking on the calendar.");
  });

  it("ACCEPTED AT ANY STEP (the lead, 30 Nov 2026): the story names the steps an acceptance skipped", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    const entries = [...STORY.timeline.entries, { at: "2026-11-29T10:00:00Z", event: "adopted", actor: "member", by: "Fern", skipped: ["conversations", "anchor_circle"] }];
    answers["/api/admin/gate-cards/op-p3/timeline"] = () => json({ timeline: { ...STORY.timeline, entries } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const details = await openStory(container);
    await waitFor(() => expect(details.querySelector('[data-gate-story-event="adopted"]')).not.toBeNull());
    expect(details.querySelector('[data-gate-story-event="adopted"]')!.textContent).toContain("Fern accepted Cy. Accepted before the conversations, the anchor circle.");
  });

  it("says the story is not for this reader when the server refuses, and draws no entry", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    answers["/api/admin/gate-cards/op-p3/timeline"] = () => json({ error: "agent_account" }, 403);
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const details = await openStory(container);
    await waitFor(() => expect(details.textContent).toContain("This timeline is for the people who see the cards."));
    expect(details.querySelector("[data-gate-story-event]")).toBeNull();
  });
});

describe("the count is the Gate board's alone", () => {
  it("no other client file makes an applicant total", () => {
    expect(APPLICANT_COUNT_HOME).toBe("gate.board");
    const here = path.dirname(fileURLToPath(import.meta.url));
    const src = path.resolve(here, "..", "..", "..");
    const found: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && /\bboardOf\b|APPLICANT_COUNT_HOME/.test(fs.readFileSync(p, "utf8"))) found.push(path.relative(src, p).replace(/\\/g, "/"));
      }
    };
    walk(src);
    expect(found.sort()).toEqual(["components/admin/gate/Board.tsx", "components/admin/gate/boardModel.ts"]);
  });
});

// LET THEM IN ON THE GATE'S INVESTORS CARD (the lead, 2 Dec 2026: "yes have this be in the gate too"): the desk's own
// route and power, one plain question before the press, nothing sent until yes, never for an address nobody proved.
describe("Let them in, on an investor's card", () => {
  const investor = (id: string, name: string, reached: "account" | "proven" | "unproven", status = "reviewing") => ({
    ref: `sub-${id}`, id, type: "investor-interest", name, arrived: "2026-11-20T10:00:00.000Z", status, member: reached === "account",
    next: status === "new" ? "reviewing" : status === "reviewing" ? "in-conversation" : null, toldOnNext: false, reached,
  });
  const IVY = "1764000000004-idddd";
  const LEE = "1764000000006-ieeee";
  let puts: Array<{ url: string; body: unknown }>;
  const open = async (mayMove = true) => {
    answers["/api/admin/gate-cards/inbound"] = () => json({ tabs: { investors: [investor(IVY, "Ivy Invest", "proven"), investor(LEE, "Lee Moss", "unproven", "new")] }, mayMove, mayOpen: true });
    const r = render(<Board token="t" initialType="investor-interest" />);
    await waitFor(() => expect(r.container.querySelector('[data-gate-inbound="investors"]')).toBeTruthy());
    return r;
  };
  beforeEach(() => {
    puts = [];
    for (const id of [IVY, LEE]) {
      answers[`/api/admin/submissions/${id}/status`] = (init) => {
        puts.push({ url: `/api/admin/submissions/${id}/status`, body: JSON.parse(String(init?.body ?? "null")) });
        return json({ success: true });
      };
    }
  });

  it("asks once, plainly, and sends the desk's own accepted only on the yes", async () => {
    const { container } = await open();
    fireEvent.click(container.querySelector(`[data-gate-let-in="${IVY}"]`) as HTMLElement);
    const panel = container.querySelector('[data-gate-move-panel="let-in"]') as HTMLElement;
    expect(panel.querySelector("h4")?.textContent).toBe("Let Ivy Invest read the whole investor page?");
    expect(panel.textContent).toContain("from the address the entrance proved");
    expect(panel.textContent).toContain("Nothing else opens: no account, no invitation, no email.");
    expect(panel.textContent).toContain("Ivy is not sent a message.");
    expect(puts).toEqual([]);
    fireEvent.click(panel.querySelector("[data-gate-confirm]") as HTMLElement);
    await waitFor(() => expect(puts).toEqual([{ url: `/api/admin/submissions/${IVY}/status`, body: { status: "accepted" } }]));
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toContain("Ivy can read the investor page now."));
  });

  it("Not now sends nothing", async () => {
    const { container } = await open();
    fireEvent.click(container.querySelector(`[data-gate-let-in="${IVY}"]`) as HTMLElement);
    fireEvent.click(container.querySelector('[data-gate-move-panel="let-in"] [data-gate-keep]') as HTMLElement);
    expect(container.querySelector('[data-gate-move-panel="let-in"]')).toBeNull();
    expect(puts).toEqual([]);
  });

  it("never offers it for an address nobody proved, and says why", async () => {
    const { container } = await open();
    expect(container.querySelector(`[data-gate-let-in="${LEE}"]`)).toBeNull();
    expect(container.querySelector(`[data-gate-let-in-unproven="${LEE}"]`)?.textContent).toContain("open the page to nobody");
    expect(container.querySelector(`[data-gate-let-in-unproven="${IVY}"]`)).toBeNull();
  });

  it("a reader without the desk's power gets neither the press nor the warning", async () => {
    const { container } = await open(false);
    expect(container.querySelector("[data-gate-let-in], [data-gate-let-in-unproven]")).toBeNull();
  });

  it("is an investor interest form's alone: no other card offers it", () => {
    const card = (type: string, reached?: "account" | "proven") => ({ ...investor("x", "X", "proven"), type, reached });
    expect(offersLetIn(card("investor-interest", "account") as any)).toBe(true);
    expect(offersLetIn(card("investor-interest", "proven") as any)).toBe(true);
    expect(offersLetIn({ ...card("investor-interest"), reached: "unproven" } as any)).toBe(false);
    for (const type of ["investor", "membership-request", "contact"]) expect(offersLetIn(card(type, "account") as any), type).toBe(false);
  });
});

describe("the card opens from its blank space, and its Open is the card's door (the lead, 2 Dec 2026)", () => {
  const form = (ref: string, type: string, status: string, name: string) => ({ ref, id: ref.slice(4), type, name, arrived: "2026-11-20T10:00:00.000Z", status, member: false, next: status === "new" ? "reviewing" : null, toldOnNext: false });
  const QUINN = "sub-1764000000001-qaaaa";
  const inbound = (mayOpen: boolean) => {
    answers["/api/admin/gate-cards/inbound"] = () => json({ tabs: { questions: [form(QUINN, "visit-inquiry", "new", "Quinn Ask")], joining: [] }, mayMove: true, mayOpen });
  };
  const opened = async (mayOpen = true) => {
    inbound(mayOpen);
    const r = render(<Board token="t" initialType="visit-inquiry" />);
    await waitFor(() => expect(r.container.querySelector('[data-gate-inbound="questions"]')).toBeTruthy());
    return r;
  };
  /** Every press of the card's door, held so jsdom does not try to leave the page. */
  const doorPresses = (card: Element) => {
    const pressed: Array<{ ctrl: boolean }> = [];
    card.querySelector("[data-gate-door]")?.addEventListener("click", (e) => {
      e.preventDefault();
      pressed.push({ ctrl: (e as MouseEvent).ctrlKey });
    });
    return pressed;
  };

  it("opens a proposal from a click on the card's blank space, as its Open does, inside Admin", async () => {
    const asked: Array<[string, unknown]> = [];
    const { container } = render(<Board token="t" onOpenView={(view, params) => asked.push([view, params])} />);
    await screen.findByText("Cy Late");
    const card = container.querySelector('[data-gate-card="op-p3"]') as HTMLElement;
    fireEvent.click(card);
    expect(asked).toEqual([["application", { id: "op-p3" }]]);
    // The name and the card's lines are blank space too.
    fireEvent.click(card.querySelector(".gate-card-name") as HTMLElement);
    expect(asked).toHaveLength(2);
  });

  it("does only the inner thing when the click lands on a button, a link or a box inside the card", async () => {
    const asked: string[] = [];
    const { container } = render(<Board token="t" onOpenView={(view) => asked.push(view)} />);
    await screen.findByText("Cy Late");
    const card = container.querySelector('[data-gate-card="op-p3"]') as HTMLElement;
    fireEvent.click(card.querySelector("[data-gate-vote=up]") as HTMLElement);
    fireEvent.click(card.querySelector("[data-gate-story-open]") as HTMLElement);
    fireEvent.click(card.querySelector("[data-gate-write-open]") as HTMLElement);
    expect(asked).toEqual([]);
    // Inside a box that is open, a click on its blank space stays in the box.
    const story = card.querySelector("[data-gate-story]") as HTMLDetailsElement;
    story.open = true;
    fireEvent.click(story);
    expect(asked).toEqual([]);
    // The door itself opens once, never twice.
    fireEvent.click(card.querySelector("[data-gate-door]") as HTMLElement);
    expect(asked).toEqual(["application"]);
  });

  it("a member's proposal opens from its blank space too, on its own page (the walk of 23 Dec 2026: a page said only 'Open it')", async () => {
    const asked: unknown[] = [];
    const { container } = render(<Board token="t" onOpenView={(view, params) => asked.push([view, params])} />);
    await screen.findAllByText("Cal Member");
    const card = container.querySelector('[data-gate-card="sa-m1"]') as HTMLElement;
    const door = card.querySelector("[data-gate-door]") as HTMLAnchorElement;
    const followed = vi.fn((e: Event) => { expect(e.defaultPrevented).toBe(false); e.preventDefault(); });
    door.addEventListener("click", followed);
    fireEvent.click(card);
    expect(door.getAttribute("href")).toBe("/role-applications/sa-m1");
    expect(followed).toHaveBeenCalledTimes(1);
    expect(asked).toEqual([]);
  });

  it("a form's card presses its door from blank space, keeps a held key, and never from its moves", async () => {
    const { container } = await opened();
    const card = container.querySelector(`[data-gate-card="${QUINN}"]`) as HTMLElement;
    const pressed = doorPresses(card);
    fireEvent.click(card);
    fireEvent.click(card, { ctrlKey: true });
    expect(pressed).toEqual([{ ctrl: false }, { ctrl: true }]);
    fireEvent.click(card.querySelector('[data-gate-move-to="reviewing"]') as HTMLElement);
    expect(pressed).toHaveLength(2);
    expect(container.querySelector('[data-gate-move-panel="confirm"]')).toBeTruthy();
  });

  it("the door is the card's first stop and its one Open: keyboard and screen readers meet it once", async () => {
    const { container } = await opened();
    const card = container.querySelector(`[data-gate-card="${QUINN}"]`) as HTMLElement;
    const door = card.querySelector("[data-gate-door]") as HTMLAnchorElement;
    expect(card.getAttribute("tabindex")).toBeNull();
    expect(card.querySelector("a[href], button, summary")).toBe(door);
    expect(within(card).getAllByRole("link", { name: /^Open/ })).toEqual([door]);
    expect(door.getAttribute("aria-label")).toBe("Open Quinn's form");
    expect(door.getAttribute("href")).toBe("/admin?tab=submissions&type=visit-inquiry&desk=1");
  });

  it("a reader the form's page refuses gets no door and a card that opens nothing", async () => {
    const { container } = await opened(false);
    const card = container.querySelector(`[data-gate-card="${QUINN}"]`) as HTMLElement;
    expect(card.querySelector("[data-gate-door]")).toBeNull();
    expect(card.hasAttribute("data-gate-opens")).toBe(false);
    fireEvent.click(card);
  });

  it("names the two form tabs from the one words file, and the old keys and addresses still open them", async () => {
    expect(TAB_NAMES_CHOSEN).toBe("B");
    expect(Object.keys(TAB_NAMES)).toEqual(["A", "B", "C"]);
    answers["/api/admin/gate-cards/inbound"] = () => json({ tabs: { questions: [form(QUINN, "visit-inquiry", "new", "Quinn Ask")], joining: [form("sub-1764000000003-jcccc", "membership-request", "new", "Jo Join")] }, mayMove: true, mayOpen: true });
    const { container } = render(<Board token="t" initialType="membership-request" />);
    await waitFor(() => expect(container.querySelector('[data-gate-inbound="joining"]')).toBeTruthy());
    const name = (k: string) => container.querySelector(`[data-gate-tab="${k}"]`)?.firstChild?.textContent?.trim();
    expect(name("questions")).toBe("Enquiries");
    expect(name("joining")).toBe("Join requests");
  });
});

describe("the forms desk's acts on a form's card (the coordinator's audit, 2 Dec 2026)", () => {
  const form = (id: string, type: string, status: string, name: string, over: Record<string, unknown> = {}) => ({ ref: `sub-${id}`, id, type, name, arrived: "2026-11-20T10:00:00.000Z", status, member: false, next: null, toldOnNext: false, ...over });
  const LETTER = "1764000000003-jcccc";
  const JOIN = "1764000000009-jjjjj";
  const VISIT = "1764000000001-qaaaa";
  const IVY = "1764000000004-idddd";
  let sent: Array<{ method: string; url: string; body: unknown }>;
  beforeEach(() => {
    sent = [];
    setUndoWaitMs(1);
    window.localStorage.clear();
    answers["/api/admin/gate-cards/inbound"] = () => json({
      tabs: {
        questions: [form(VISIT, "visit-inquiry", "new", "Vi Visit", { seraTaskId: "st-77" })],
        joining: [form(LETTER, "membership-508", "in-conversation", "Jo Join"), form(JOIN, "membership-request", "new", "Ray Request")],
        investors: [form(IVY, "investor-interest", "reviewing", "Ivy Invest", { reached: "proven" })],
      },
      mayMove: true, mayOpen: true,
    });
    answers["/api/admin/submissions/hand-targets"] = () => json({ people: [], roles: [{ id: "r-ops", name: "Operations Steward" }] });
    answers["/api/member-tasks/me/feedback"] = () => json({ on: true });
    const base = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url: string | URL | Request, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      if (method !== "GET") {
        sent.push({ method, url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null });
        return json({ success: true, sentence: "Saved here, and the reason was sent on to Sera." });
      }
      return base(url, init);
    });
  });
  afterEach(() => {
    setUndoWaitMs(10_000);
    window.localStorage.clear();
  });
  const tab = async (k: string, type: string) => {
    const r = render(<Board token="t" initialType={type} />);
    await waitFor(() => expect(r.container.querySelector(`[data-gate-inbound="${k}"]`)).toBeTruthy());
    return r;
  };
  const decide = (container: HTMLElement, id: string) => {
    const box = container.querySelector(`[data-gate-decide="${id}"]`) as HTMLDetailsElement;
    box.open = true;
    return box;
  };
  const press = (box: Element, act: string) => fireEvent.click(box.querySelector(`[data-gate-decide-act="${act}"]`) as HTMLElement);
  const shapes = () => sent.map((c) => `${c.method} ${c.url}`);

  it("accepts a membership letter after the undo wait: the reason route marks it done, then the status route accepts it", async () => {
    const { container } = await tab("joining", "membership-508");
    press(decide(container, LETTER), "accept");
    // Nothing goes before the undo wait ends.
    expect(sent).toEqual([]);
    await waitFor(() => expect(shapes()).toEqual([`POST /api/admin/submissions/${LETTER}/handling`, `PUT /api/admin/submissions/${LETTER}/status`]));
    expect(sent[0].body).toMatchObject({ action: "done", reason: null });
    expect(sent[1].body).toEqual({ status: "accepted" });
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toBe("Done. Jo's form is accepted."));
  });

  it("answers a request to join through its own route: the invitation on Accept, never a bare status", async () => {
    const { container } = await tab("joining", "membership-request");
    press(decide(container, JOIN), "accept");
    await waitFor(() => expect(shapes()).toEqual([`POST /api/admin/submissions/${JOIN}/handling`, `POST /api/admin/join-requests/${JOIN}/accept`]));
    cleanup();
    sent = [];
    const again = await tab("joining", "membership-request");
    press(decide(again.container, JOIN), "decline");
    await waitFor(() => expect(shapes()).toEqual([`POST /api/admin/submissions/${JOIN}/handling`, `POST /api/admin/join-requests/${JOIN}/decline`]));
  });

  it("Decline marks it done and declines it; Tomorrow puts it out of sight on this device, and Show them brings it back", async () => {
    const { container } = await tab("questions", "visit-inquiry");
    press(decide(container, VISIT), "decline");
    await waitFor(() => expect(shapes()).toEqual([`POST /api/admin/submissions/${VISIT}/handling`, `PUT /api/admin/submissions/${VISIT}/status`]));
    expect(sent[1].body).toEqual({ status: "declined" });
    // The Sera task id rides with the reason, so Sera is told as the desk tells it.
    expect(sent[0].body).toMatchObject({ seraTaskId: "st-77" });
    cleanup();
    sent = [];
    const again = await tab("questions", "visit-inquiry");
    press(decide(again.container, VISIT), "tomorrow");
    await waitFor(() => expect(shapes()).toEqual([`PUT /api/admin/submissions/${VISIT}/status`]));
    expect(sent[0].body).toEqual({ status: "reviewing" });
    await waitFor(() => expect(again.container.querySelector(`[data-gate-card="sub-${VISIT}"]`)).toBeNull());
    expect(again.container.querySelector("[data-gate-later]")?.textContent).toContain("1 put off on this device until later.");
    fireEvent.click(again.container.querySelector("[data-gate-later-show]") as HTMLElement);
    expect(again.container.querySelector(`[data-gate-card="sub-${VISIT}"]`)).toBeTruthy();
  });

  it("Remove asks why first and sends nothing before its press; then keeps the reason and deletes the form", async () => {
    const { container } = await tab("questions", "visit-inquiry");
    const box = decide(container, VISIT);
    press(box, "remove");
    const why = await waitFor(() => box.querySelector('[data-gate-decide-reason="remove"]') as HTMLElement);
    expect(why.textContent).toContain("Why remove it?");
    expect(why.textContent).toContain("Sera is told when this is one of Sera's tasks.");
    fireEvent.click(within(why).getByLabelText("It's a duplicate"));
    fireEvent.change(why.querySelector("[data-gate-decide-note]") as HTMLElement, { target: { value: "Sent twice." } });
    expect(sent).toEqual([]);
    fireEvent.click(why.querySelector('[data-gate-decide-confirm="remove"]') as HTMLElement);
    await waitFor(() => expect(shapes()).toEqual([`POST /api/admin/submissions/${VISIT}/handling`, `DELETE /api/admin/submissions/${VISIT}`]));
    expect(sent[0].body).toMatchObject({ action: "remove", reason: "duplicate", note: "Sent twice.", share: true, seraTaskId: "st-77" });
  });

  it("Redirect waits for a person or a role, then keeps the reason, names who has it and marks it in conversation", async () => {
    const { container } = await tab("questions", "visit-inquiry");
    const box = decide(container, VISIT);
    press(box, "redirect");
    const why = await waitFor(() => box.querySelector('[data-gate-decide-reason="redirect"]') as HTMLElement);
    const go = why.querySelector('[data-gate-decide-confirm="redirect"]') as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    await waitFor(() => expect(why.querySelector('option[value="r:r-ops"]')).toBeTruthy());
    fireEvent.change(why.querySelector("[data-gate-decide-to]") as HTMLElement, { target: { value: "r:r-ops" } });
    expect(go.disabled).toBe(false);
    fireEvent.click(go);
    await waitFor(() => expect(shapes()).toEqual([`POST /api/admin/submissions/${VISIT}/handling`, `PUT /api/admin/submissions/${VISIT}/status`]));
    expect(sent[0].body).toMatchObject({ action: "redirect", reason: "better_for_someone_else", toRoleId: "r-ops" });
    expect(sent[1].body).toEqual({ status: "in-conversation" });
  });

  it("an investor's card keeps Let them in for accepting, and offers the rest of the desk's acts", async () => {
    const { container } = await tab("investors", "investor-interest");
    const box = container.querySelector(`[data-gate-decide="${IVY}"]`) as HTMLElement;
    expect(box.querySelector('[data-gate-decide-act="accept"]')).toBeNull();
    expect(Array.from(box.querySelectorAll("[data-gate-decide-act]")).map((b) => b.getAttribute("data-gate-decide-act"))).toEqual(["decline", "tomorrow", "next-week", "redirect", "remove"]);
    expect(container.querySelector(`[data-gate-let-in="${IVY}"]`)).toBeTruthy();
  });

  it("a reader without the power over forms gets no Decide box", async () => {
    answers["/api/admin/gate-cards/inbound"] = () => json({ tabs: { questions: [form(VISIT, "visit-inquiry", "new", "Vi Visit")], joining: [] }, mayMove: false, mayOpen: false });
    const { container } = await tab("questions", "visit-inquiry");
    expect(container.querySelector("[data-gate-decide]")).toBeNull();
  });
});

describe("the desk's links and voice on the Gate's board (the coordinator's audit, 2 Dec 2026)", () => {
  const WITH_TOOLS = (over: Record<string, unknown> = {}) => ({
    ...DESK,
    publicLink: true,
    term: "season",
    publicPath: "/propose-a-role",
    links: [{ id: "l1", label: "For Ana", createdAt: "2026-11-01T10:00:00Z", on: true }, { id: "l2", label: "For Bo", createdAt: "2026-11-02T10:00:00Z", on: false }],
    proposals: DESK.proposals.map((p) => (p.id === "op-p3" ? { ...p, voice: { notes: [{ id: "n1", seconds: 30, href: "/api/admin/open-proposals/op-p3/voice/n1" }], clips: [{ id: "c1", field: "why", label: "About why", seconds: 8, words: "", href: "/api/admin/open-proposals/op-p3/voice/c1" }], written: {} } } : p)),
    transcribeOn: true,
    ...over,
  });
  let sent: Array<{ method: string; url: string; body: unknown; auth: string | null }>;
  let refuse: string | null;
  beforeEach(() => {
    sent = [];
    refuse = null;
    answers["/api/admin/open-proposals"] = () => json(WITH_TOOLS());
    const base = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url: string | URL | Request, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? null;
      if (method !== "GET" || String(url).includes("/voice/")) {
        sent.push({ method, url: String(url), body: init?.body ? JSON.parse(String(init.body)) : null, auth });
        if (refuse) return json({ error: refuse }, 403);
        if (String(url).endsWith("/links")) return json({ label: "For Cy", url: "https://example.test/propose-a-role?k=TEST" });
        if (String(url).endsWith("/transcribe-waiting")) return json({ started: 2 });
        return json({ success: true });
      }
      return base(url, init);
    });
  });
  const opened = async () => {
    const r = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    return r;
  };
  const shapes = () => sent.map((c) => `${c.method} ${c.url}`);

  it("draws a closed Links panel on the Roles tab only, and opens it on a press", async () => {
    const { container } = await opened();
    const panel = container.querySelector("[data-gate-links]") as HTMLElement;
    expect(panel.getAttribute("data-gate-links")).toBe("closed");
    expect(panel.querySelector("[data-gate-links-body]")).toBeNull();
    fireEvent.click(panel.querySelector("[data-gate-links-toggle]") as HTMLElement);
    expect(panel.querySelector("[data-gate-links-public-url]")?.textContent).toBe(`${window.location.origin}/propose-a-role`);
    expect((panel.querySelector("[data-gate-links-public]") as HTMLInputElement).checked).toBe(true);
    expect((panel.querySelector('[data-gate-links-term="season"]') as HTMLInputElement).checked).toBe(true);
    // A link already switched off says so and offers nothing.
    expect(panel.querySelector('[data-gate-links-link="l2"]')?.textContent).toContain("(switched off)");
    expect(panel.querySelector('[data-gate-links-revoke="l2"]')).toBeNull();
    fireEvent.click(container.querySelector('[data-gate-tab="ventures"]') as HTMLElement);
    expect(container.querySelector("[data-gate-links]")).toBeNull();
  });

  it("switches the public link and its term, makes a link for one person, and switches one off, through the desk's routes", async () => {
    const { container } = await opened();
    const panel = container.querySelector("[data-gate-links]") as HTMLElement;
    fireEvent.click(panel.querySelector("[data-gate-links-toggle]") as HTMLElement);
    fireEvent.click(panel.querySelector("[data-gate-links-public]") as HTMLElement);
    await waitFor(() => expect(sent).toHaveLength(1));
    fireEvent.click(panel.querySelector('[data-gate-links-term="moon"]') as HTMLElement);
    await waitFor(() => expect(sent).toHaveLength(2));
    fireEvent.change(panel.querySelector("[data-gate-links-label]") as HTMLElement, { target: { value: "For Cy" } });
    fireEvent.click(panel.querySelector("[data-gate-links-make]") as HTMLElement);
    await waitFor(() => expect(panel.querySelector("[data-gate-links-made]")?.textContent).toContain("https://example.test/propose-a-role?k=TEST"));
    fireEvent.click(panel.querySelector('[data-gate-links-revoke="l1"]') as HTMLElement);
    await waitFor(() => expect(sent).toHaveLength(4));
    expect(shapes()).toEqual(["PUT /api/admin/open-proposals/settings", "PUT /api/admin/open-proposals/settings", "POST /api/admin/open-proposals/links", "POST /api/admin/open-proposals/links/l1/revoke"]);
    expect(sent.map((c) => c.body)).toEqual([{ publicLink: false }, { term: "moon" }, { label: "For Cy" }, null]);
  });

  it("says the server's own words when it refuses a reader", async () => {
    refuse = "Only the welcoming role's people can change the links.";
    const { container } = await opened();
    const panel = container.querySelector("[data-gate-links]") as HTMLElement;
    fireEvent.click(panel.querySelector("[data-gate-links-toggle]") as HTMLElement);
    fireEvent.click(panel.querySelector("[data-gate-links-public]") as HTMLElement);
    await waitFor(() => expect(panel.querySelector("[data-gate-links-said]")?.textContent).toBe("Only the welcoming role's people can change the links."));
  });

  it("draws no Links panel when the desk's answer carries no links", async () => {
    answers["/api/admin/open-proposals"] = () => json(DESK);
    const { container } = await opened();
    expect(container.querySelector("[data-gate-links]")).toBeNull();
    expect(container.querySelector("[data-gate-voice]")).toBeNull();
  });

  it("puts their voice on the card: every recording, played through the admin door with this reader's sign-in", async () => {
    const { container } = await opened();
    const card = container.querySelector('[data-gate-card="op-p3"]') as HTMLElement;
    const box = card.querySelector('[data-gate-voice="op-p3"]') as HTMLDetailsElement;
    expect(box.querySelector("summary")?.getAttribute("aria-label")).toBe("Hear Cy's voice");
    expect(Array.from(box.querySelectorAll("[data-gate-voice-recording]")).map((r) => r.getAttribute("data-gate-voice-recording"))).toEqual(["n1", "c1"]);
    expect(box.querySelector('[data-gate-voice-recording="c1"]')?.textContent).toContain("About why");
    // Only the card that carries a recording has the box.
    expect(container.querySelector('[data-gate-card="op-p1"] [data-gate-voice]')).toBeNull();
    box.open = true;
    fireEvent.click(box.querySelector('[data-gate-voice-recording="n1"] [data-play-voice] button') as HTMLElement);
    await waitFor(() => expect(sent.find((c) => c.url === "/api/admin/open-proposals/op-p3/voice/n1")?.auth).toBe("Bearer t"));
  });

  it("offers Transcribe all waiting while recordings wait and an admin may write them down, never otherwise", async () => {
    const { container } = await opened();
    const line = container.querySelector("[data-gate-transcribe-waiting]") as HTMLElement;
    expect(line.getAttribute("data-gate-transcribe-waiting")).toBe("2");
    fireEvent.click(line.querySelector("[data-gate-transcribe-waiting-button]") as HTMLElement);
    await waitFor(() => expect(shapes()).toEqual(["POST /api/admin/open-proposals/voice/transcribe-waiting"]));
    await waitFor(() => expect(line.textContent).toContain("Writing down 2 recordings."));
    cleanup();
    answers["/api/admin/open-proposals"] = () => json(WITH_TOOLS({ transcribeOn: false }));
    const again = await opened();
    expect(again.container.querySelector("[data-gate-transcribe-waiting]")).toBeNull();
  });
});

describe("a vote is for one role application (the lead, 8 Dec 2026, 2.2)", () => {
  // Ana Early (op-p1) proposes for both Operations Steward and Community Steward.
  it("votes for the section's own role, and reads its pressed state from that role", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-p1": { rank: 0, mine: "none", comments: 0, roles: { "r-ops": { rank: 1, mine: "up" } } } } });
    const { container } = render(<Board token="t" />);
    await screen.findAllByText("Ana Early");
    const inOps = container.querySelector('[data-gate-role-section="Operations Steward"] [data-gate-card="op-p1"]') as HTMLElement;
    const inCom = container.querySelector('[data-gate-role-section="Community Steward"] [data-gate-card="op-p1"]') as HTMLElement;
    // One vote row each, unnamed: the section's heading names the role.
    expect(inOps.querySelectorAll("[data-gate-vote-role]")).toHaveLength(1);
    expect(inOps.querySelector("[data-gate-vote-for]")).toBeNull();
    expect(inOps.querySelector('[data-gate-vote="up"]')?.getAttribute("aria-pressed")).toBe("true");
    expect(inCom.querySelector('[data-gate-vote="up"]')?.getAttribute("aria-pressed")).toBe("false");
    await act(async () => {
      fireEvent.click(inCom.querySelector('[data-gate-vote="down"]') as HTMLElement);
    });
    await act(async () => {
      fireEvent.click(inOps.querySelector('[data-gate-vote="up"]') as HTMLElement);
    });
    await waitFor(() =>
      expect(posts).toEqual([
        { url: "/api/admin/gate-cards/op-p1/vote", body: { vote: "down", role: "r-com" } },
        { url: "/api/admin/gate-cards/op-p1/vote", body: { vote: "none", role: "r-ops" } },
      ]),
    );
  });

  it("orders each role's section by that role's votes alone", async () => {
    // Ana is ahead for Operations and behind for Community.
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-p1": { rank: 0, mine: "none", comments: 0, roles: { "r-ops": { rank: 2, mine: "none" }, "r-com": { rank: -1, mine: "none" } } } } });
    const { container } = render(<Board token="t" />);
    await screen.findAllByText("Ana Early");
    expect(sectionNames(container, "Operations Steward")[0]).toBe("Ana Early");
    const com = sectionNames(container, "Community Steward");
    expect(com[com.length - 1]).toBe("Ana Early");
  });

  it("gives a card standing once for two roles one named vote row per role (the kanban)", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findAllByText("Ana Early");
    kanban(container);
    const ana = container.querySelector('[data-gate-board] [data-gate-card="op-p1"]') as HTMLElement;
    fireEvent.click(ana.querySelector("[data-gate-more]") as HTMLElement);
    expect(Array.from(ana.querySelectorAll("[data-gate-vote-role]")).map((r) => r.getAttribute("data-gate-vote-role"))).toEqual(["r-ops", "r-com"]);
    expect(Array.from(ana.querySelectorAll("[data-gate-vote-for]")).map((r) => r.textContent)).toEqual(["Operations Steward", "Community Steward"]);
    // A card naming one role has its one row, unnamed.
    const cy = container.querySelector('[data-gate-board] [data-gate-card="op-p3"]') as HTMLElement;
    fireEvent.click(cy.querySelector("[data-gate-more]") as HTMLElement);
    expect(cy.querySelectorAll("[data-gate-vote-role]")).toHaveLength(1);
    expect(cy.querySelector("[data-gate-vote-for]")).toBeNull();
  });
});

describe("votes are hard to mis-tap (the lead, 8 Dec 2026, 2.3)", () => {
  it("says what was recorded after a press, and Undo puts back exactly the vote from before (a down that was meant up)", async () => {
    // Cy (op-p3, Operations Steward) already has this reader's Up.
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-p3": { rank: 0, mine: "none", comments: 0, roles: { "r-ops": { rank: 1, mine: "up" } } } } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const cy = () => container.querySelector('[data-gate-role-section="Operations Steward"] [data-gate-card="op-p3"]') as HTMLElement;
    // The vote given is ticked; the other is not.
    expect(cy().querySelector('[data-gate-vote="up"]')?.textContent).toContain("✓");
    expect(cy().querySelector('[data-gate-vote="down"]')?.textContent).not.toContain("✓");
    await act(async () => {
      fireEvent.click(cy().querySelector('[data-gate-vote="down"]') as HTMLElement);
    });
    await waitFor(() => expect(cy().querySelector("[data-gate-vote-said]")?.textContent).toContain("Your vote: Down."));
    await act(async () => {
      fireEvent.click(cy().querySelector("[data-gate-vote-undo]") as HTMLElement);
    });
    await waitFor(() =>
      expect(posts).toEqual([
        { url: "/api/admin/gate-cards/op-p3/vote", body: { vote: "down", role: "r-ops" } },
        { url: "/api/admin/gate-cards/op-p3/vote", body: { vote: "up", role: "r-ops" } },
      ]),
    );
    await waitFor(() => expect(cy().querySelector("[data-gate-vote-said]")).toBeNull());
    expect(cy().querySelector("[data-gate-live]")?.textContent ?? cy().textContent).toContain("Undone. Your vote is as it was.");
  });

  it("taking a vote back says so, and Undo gives it back", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-p3": { rank: 0, mine: "none", comments: 0, roles: { "r-ops": { rank: 1, mine: "up" } } } } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const cy = () => container.querySelector('[data-gate-role-section="Operations Steward"] [data-gate-card="op-p3"]') as HTMLElement;
    await act(async () => {
      fireEvent.click(cy().querySelector('[data-gate-vote="up"]') as HTMLElement);
    });
    await waitFor(() => expect(cy().querySelector("[data-gate-vote-said]")?.textContent).toContain("Your vote is taken back."));
    await act(async () => {
      fireEvent.click(cy().querySelector("[data-gate-vote-undo]") as HTMLElement);
    });
    await waitFor(() => expect(posts.map((p) => (p.body as { vote: string }).vote)).toEqual(["none", "up"]));
  });

  it("names nobody: the card's votes say no voter's name", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: true, cards: { "op-p3": { rank: 1, mine: "none", up: 2, down: 0, comments: 0 } } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const row = container.querySelector('[data-gate-card="op-p3"] [data-gate-vote-role]') as HTMLElement;
    expect(row.textContent).toContain("2 up, 0 down");
    expect(row.textContent).not.toMatch(/Mara|Ops|by /);
  });
});

describe("THE NEUTRAL AI NOTE ON A CARD (the lead, 8 Dec 2026)", () => {
  const NOTE = {
    disclaimer: "A factual summary to help reviewers. It does not judge or rank anyone; people decide.",
    notRead: "where they live",
    role: { id: "r-ops", name: "Operations Steward" },
    note: { note: { facts: [{ fact: "experience", status: "stated", words: '"six years"' }], missing: ["No start date is given."], questions: ["When could you start?"] }, version: "v-00112233aabbccdd", at: "2026-12-08T12:00:00Z" },
    table: [
      { ref: "op-p5", name: "Dee", arrivedAt: "2026-11-10T12:00:00Z", facts: [{ fact: "experience", status: "not_stated", words: "" }] },
      { ref: "op-p3", name: "Cy", arrivedAt: "2026-11-25T12:00:00Z", facts: null },
    ],
  };

  it("draws no note box unless the desk says the note is on for this reader", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(container.querySelector("[data-gate-note]")).toBeNull();
  });

  it("on, Comment opens the note and the reviewers' notes in one place, with the comment box below them (the lead, 9 Dec 2026)", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    answers["/api/admin/open-proposals"] = () => json({ ...DESK, aiNote: true });
    let asked = 0;
    answers["/api/admin/open-proposals/op-p3/ai-note?role=r-ops"] = () => (asked++, json(NOTE));
    answers["/api/admin/gate-cards/op-p3/comments"] = () => json({ comments: [{ id: 7, by: "Mara", body: "Strong on the land.", at: "2026-11-20T10:00:00.000Z", mine: false, stage: "review" }] });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    // No separate note button on the card's row any more, and nothing is read until the comments open.
    expect(container.querySelector("[data-gate-note-open]")).toBeNull();
    expect(container.querySelector("[data-gate-note]")).toBeNull();
    expect(asked).toBe(0);
    const thread = container.querySelector('[data-gate-card="op-p3"] [data-gate-comments="op-p3"]') as HTMLDetailsElement;
    thread.open = true;
    fireEvent(thread, new Event("toggle"));
    const box = await waitFor(() => {
      const b = thread.querySelector('[data-gate-note="op-p3"]') as HTMLElement | null;
      expect(b?.querySelector("[data-gate-note-disclaimer]")?.textContent).toBe(NOTE.disclaimer);
      return b!;
    });
    // One place: the note first, marked as written by AI, then the reviewers' notes, then the open comment box.
    expect(box.querySelector("[data-gate-note-ai]")?.textContent).toBe("Written by AI");
    expect(box.textContent).toContain("Factual note on Operations Steward");
    await waitFor(() => expect(thread.querySelector('[data-gate-comment="7"]')).not.toBeNull());
    const order = Array.from(thread.querySelectorAll("[data-gate-note], [data-gate-comment], [data-gate-comment-box]")).map((el) =>
      el.hasAttribute("data-gate-note") ? "note" : el.hasAttribute("data-gate-comment") ? "comment" : "box",
    );
    expect(order).toEqual(["note", "comment", "box"]);
    expect(box.querySelectorAll("[data-gate-note-disclaimer]")).toHaveLength(1);
    expect(box.querySelector('[data-gate-note-fact="experience"]')?.textContent).toContain('"six years"');
    expect(Array.from(box.querySelectorAll("[data-gate-note-row]")).map((r) => r.getAttribute("data-gate-note-row"))).toEqual(["op-p5", "op-p3"]);
    expect(box.querySelector('[data-gate-note-row="op-p3"]')?.textContent).toContain("not written yet");
    expect(box.querySelector("[data-gate-note-source]")?.textContent).toContain("v-00112233aabbccdd");
    // Nothing in it votes, scores or ranks: every word but the disclaimer's own "does not judge or rank".
    expect((box.textContent ?? "").replace(NOTE.disclaimer, "")).not.toMatch(/\b(vote|score|rank(ed)?|recommend|shortlist)\b/i);
    // A member's application has no note in its comments.
    const member = container.querySelector('[data-gate-card="sa-m1"] [data-gate-comments]') as HTMLDetailsElement | null;
    if (member) {
      member.open = true;
      fireEvent(member, new Event("toggle"));
    }
    expect(container.querySelector('[data-gate-card="sa-m1"] [data-gate-note]')).toBeNull();
  });

  it("with no village AI key of its own, the note says it is not available, and the stored rows still stand (the lead, note 106)", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    answers["/api/admin/open-proposals"] = () => json({ ...DESK, aiNote: true });
    answers["/api/admin/open-proposals/op-p3/ai-note?role=r-ops"] = () => json({ ...NOTE, note: null, available: false });
    answers["/api/admin/gate-cards/op-p3/comments"] = () => json({ comments: [] });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const thread = container.querySelector('[data-gate-card="op-p3"] [data-gate-comments="op-p3"]') as HTMLDetailsElement;
    thread.open = true;
    fireEvent(thread, new Event("toggle"));
    const box = await waitFor(() => {
      const b = thread.querySelector('[data-gate-note="op-p3"] [data-gate-note-unavailable]');
      expect(b).not.toBeNull();
      return b!;
    });
    expect(box.textContent).toContain("only the village's own AI key");
    expect(thread.querySelector("[data-gate-note-none]")).toBeNull();
    expect(thread.querySelector('[data-gate-note-row="op-p5"]')).not.toBeNull();
  });

  it("where the route says no (the setting turned off since the board loaded), the comments stand alone", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    answers["/api/admin/open-proposals"] = () => json({ ...DESK, aiNote: true });
    answers["/api/admin/gate-cards/op-p3/comments"] = () => json({ comments: [] });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const thread = container.querySelector('[data-gate-card="op-p3"] [data-gate-comments="op-p3"]') as HTMLDetailsElement;
    thread.open = true;
    fireEvent(thread, new Event("toggle"));
    await waitFor(() => expect(thread.querySelector("[data-gate-comment-box]")).not.toBeNull());
    await new Promise((r) => setTimeout(r, 20));
    expect(thread.querySelector("[data-gate-note]")).toBeNull();
  });
});

describe("THE ROLES TAB AS ROLE CARDS (the lead, 8 Dec 2026: role cards first, the applicant cards inside)", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
  });
  const card = (container: HTMLElement, role: string) => container.querySelector(`[data-gate-role-card="${role}"]`) as HTMLElement | null;
  const opened = (container: HTMLElement) => Array.from(container.querySelectorAll("[data-gate-role-opened] .gate-card-name")).map((n) => n.textContent);

  it("opens on every role card at once, each with how many are proposing and how many wait on you, and no applicant card yet", async () => {
    const { container } = render(<Board token="t" />);
    await waitFor(() => expect(container.querySelector("[data-gate-role-grid]")).not.toBeNull());
    expect(Array.from(container.querySelectorAll("[data-gate-role-card]")).map((c) => c.getAttribute("data-gate-role-card"))).toEqual(["Operations Steward", "Community Steward", ""]);
    expect(card(container, "Operations Steward")!.querySelector("[data-gate-role-count]")?.getAttribute("data-gate-role-count")).toBe("3");
    expect(card(container, "Operations Steward")!.querySelector("[data-gate-role-yours]")?.textContent).toBe("1 waiting on you");
    expect(card(container, "Community Steward")!.querySelector("[data-gate-role-count]")?.getAttribute("data-gate-role-count")).toBe("3");
    expect(container.querySelector("[data-gate-card]")).toBeNull();
  });

  it("opening a role card shows its applicant cards inside, in the address; All roles goes back, and so does the browser's back", async () => {
    const { container } = render(<Board token="t" />);
    await waitFor(() => expect(card(container, "Community Steward")).not.toBeNull());
    fireEvent.click(card(container, "Community Steward")!.querySelector("[data-gate-role-open]")!);
    await waitFor(() => expect(opened(container)).toEqual(["Ana Early", "Ben Middle", "Cal Member"]));
    expect(new URLSearchParams(window.location.search).get("rolecard")).toBe("Community Steward");
    // Ana proposes for two roles and stands inside both, voting for this one (#2395).
    expect(container.querySelector('[data-gate-role-opened] [data-gate-card="op-p1"]')).not.toBeNull();
    fireEvent.click(container.querySelector("[data-gate-role-back]")!);
    await waitFor(() => expect(container.querySelector("[data-gate-role-grid]")).not.toBeNull());
    expect(window.location.search).toBe("");
    // The browser's own back returns to the role it left.
    window.history.pushState(null, "", "/?rolecard=Operations%20Steward");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() => expect(opened(container)).toEqual(["Dee Agree", "Ana Early", "Cy Late"]));
  });

  it("a link naming a role opens straight onto it; one naming a role with nothing under the filters says so", async () => {
    window.history.replaceState(null, "", "/?rolecard=Operations%20Steward");
    const first = render(<Board token="t" />);
    await waitFor(() => expect(opened(first.container)).toEqual(["Dee Agree", "Ana Early", "Cy Late"]));
    cleanup();
    window.history.replaceState(null, "", "/?rolecard=Water%20Keeper");
    const none = render(<Board token="t" />);
    await waitFor(() => expect(none.container.querySelector("[data-gate-role-none]")).not.toBeNull());
  });

  it("every applicant card inside an opened role carries a big picture: their photo where the desk serves one, else the role's (the lead, 9 Dec 2026)", async () => {
    answers["/api/admin/open-proposals"] = () => json({ proposals: DESK.proposals.map((p) => (p.id === "op-p1" ? { ...p, photo: "/api/admin/open-proposals/op-p1/photo", socials: [] } : p)) });
    answers["/api/admin/open-proposals/op-p1/photo"] = () => ({ ok: true, blob: async () => new Blob([new Uint8Array([1])], { type: "image/webp" }) }) as unknown as Response;
    (URL as any).createObjectURL = () => "blob:ana";
    (URL as any).revokeObjectURL = () => undefined;
    const { container } = render(<Board token="t" />);
    await waitFor(() => expect(card(container, "Community Steward")).not.toBeNull());
    // None on the grid of role cards.
    expect(container.querySelector("[data-gate-portrait]")).toBeNull();
    fireEvent.click(card(container, "Community Steward")!.querySelector("[data-gate-role-open]")!);
    await waitFor(() => expect(opened(container)).toEqual(["Ana Early", "Ben Middle", "Cal Member"]));
    const pictures = Array.from(container.querySelectorAll("[data-gate-role-opened] [data-gate-card]")).map((c) => c.firstElementChild?.getAttribute("data-gate-portrait"));
    // Ana gave a photo; Ben and the member's application show the role's own picture (the seed while the painting is unread).
    await waitFor(() => expect(container.querySelector('[data-gate-card="op-p1"] [data-gate-portrait="photo"] img')?.getAttribute("src")).toBe("blob:ana"));
    expect(pictures.length).toBe(3);
    expect(pictures.every((x) => x === "photo" || x === "role" || x === "seed")).toBe(true);
    expect(container.querySelector('[data-gate-card="op-p2"] [data-gate-portrait="photo"]')).toBeNull();
  });

  it("the filters narrow both levels: the cards' counts and what an opened card holds", async () => {
    const { container } = render(<Board token="t" />);
    await waitFor(() => expect(card(container, "Operations Steward")).not.toBeNull());
    fireEvent.change(container.querySelector("[data-gate-filter-step]")!, { target: { value: "agreement" } });
    await waitFor(() => expect(card(container, "Operations Steward")!.querySelector("[data-gate-role-count]")?.getAttribute("data-gate-role-count")).toBe("1"));
    expect(card(container, "Community Steward")).toBeNull();
    fireEvent.click(card(container, "Operations Steward")!.querySelector("[data-gate-role-open]")!);
    await waitFor(() => expect(opened(container)).toEqual(["Dee Agree"]));
  });
});

/*
 * THE STATUS LINE, THE STAMPS AND REMOVE (the lead, 11 Dec 2026: the approved applicant board). Each case has its
 * control in the same file: the banner's tone moves with who acts and with the wait; a stamp needs its letter; the
 * cards in review keep the order they had without the Decided section; nothing is archived until the Undo wait ends.
 */
describe("the status line, the decision stamps and Remove", () => {
  const NOW = Date.now();
  const daysAgo = (n: number) => new Date(NOW - n * 86_400_000 - 3_600_000).toISOString();
  const STAGED = {
    proposals: [
      { id: "op-p3", name: "Cy Late", confirmedAt: daysAgo(3), roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "review", who: "Ops", next: "Reply.", primary: "first_reply", waits: "team" } },
      { id: "op-p1", name: "Ana Early", confirmedAt: daysAgo(20), roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "review", who: "Community", next: "Talk.", primary: "conversation", waits: "team" } },
      { id: "op-p2", name: "Ben Middle", confirmedAt: daysAgo(12), roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "references", who: "The applicant", next: "References.", primary: "wait_applicant", waits: "applicant" } },
      { id: "op-p5", name: "Dee Agree", confirmedAt: daysAgo(15), roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "agreement", who: "The Stewards", next: "Consent.", primary: "decide", waits: "circle" } },
    ],
  };
  const LATEST = {
    "op-p3": { kind: "first_reply", at: daysAgo(2) },
    "op-p1": { kind: "interview", at: daysAgo(9) },
    "op-p2": { kind: "refs_asked", at: daysAgo(10) },
    "op-p5": { kind: "to_circle", at: daysAgo(1) },
  };
  const card = (ref: string, outcome: string, letter: string, extra: Record<string, unknown> = {}) => ({ ref, name: `Name ${ref}`, roles: [{ roleId: "r-ops", name: "Operations Steward" }], outcome, decidedAt: daysAgo(1), decidedBy: "Fern", letter, archived: null, ...extra });
  let decided: { cards: unknown[]; mayRemove: boolean };
  beforeEach(() => {
    decided = {
      cards: [card("op-d1", "accepted", "sent"), card("op-d2", "declined", "waiting"), card("op-d4", "declined", "sent", { decidedBy: null }), card("op-d3", "withdrawn", "sent", { decidedBy: "applicant", archived: { by: "u-x", at: daysAgo(1) } })],
      mayRemove: true,
    };
    answers["/api/admin/open-proposals"] = () => json(STAGED);
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {}, latest: LATEST });
    answers["/api/admin/gate-cards/decided"] = () => json(decided);
  });
  afterEach(() => {
    cancelUndo();
    setUndoWaitMs(10_000);
  });
  const banner = (c: HTMLElement, ref: string) => c.querySelector(`[data-gate-ranked] [data-gate-card="${ref}"] [data-gate-banner]`) as HTMLElement;
  const decidedSection = (c: HTMLElement) => c.querySelector("[data-gate-decided]") as HTMLElement;

  it("every card in review says its latest step, when, and who acts next, coloured by who acts", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    // The reader's own move, two days after the first reply.
    expect(banner(container, "op-p3").getAttribute("data-gate-banner")).toBe("yours");
    expect(banner(container, "op-p3").textContent).toBe("First reply sent · 2 days ago · Next: you, first reply");
    // The applicant's move is neutral, and names them, however long it has waited on them.
    expect(banner(container, "op-p2").getAttribute("data-gate-banner")).toBe("applicant");
    expect(banner(container, "op-p2").textContent).toContain("Next: Ben, references and a time to talk");
    // The circle's.
    expect(banner(container, "op-p5").getAttribute("data-gate-banner")).toBe("circle");
    expect(banner(container, "op-p5").textContent).toContain("Sent to the circle · yesterday · Next: The Stewards, accept or decline");
    // Amber after a week waiting on the village, and the words say so.
    expect(banner(container, "op-p1").getAttribute("data-gate-banner")).toBe("late");
    expect(banner(container, "op-p1").querySelector("[data-gate-banner-late]")?.textContent).toBe("Waiting 9 days");
  });

  it("AMBER IS LATE ON WHAT WE PROMISED (RT-24): the days count from the review's opening, and before it the line says the day", async () => {
    const review = (id: string, name: string, opens: string | null, waits: string) => ({ id, name, confirmedAt: daysAgo(30), roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "review", who: "Ops", next: "Read it.", primary: "review", waits, opens, talks: 2 } });
    answers["/api/admin/open-proposals"] = () => json({ proposals: [review("op-r1", "Uma Unset", null, "team"), review("op-r2", "Rae Recent", daysAgo(2), "team"), review("op-r3", "Fay Future", new Date(NOW + 4 * 86_400_000).toISOString(), "day")] });
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Uma Unset");
    // No day was named: a month since it arrived is late.
    expect(banner(container, "op-r1").getAttribute("data-gate-banner")).toBe("late");
    expect(banner(container, "op-r1").textContent).toContain("Waiting 30 days");
    // The same arrival, but the review opened two days ago: not late.
    expect(banner(container, "op-r2").getAttribute("data-gate-banner")).toBe("team");
    // Not opened yet: nobody is late, and nobody is named as owing anything.
    expect(banner(container, "op-r3").getAttribute("data-gate-banner")).toBe("day");
    expect(banner(container, "op-r3").textContent).toMatch(/Review opens [A-Z][a-z]+ \d+$/);
    expect(banner(container, "op-r3").textContent).not.toContain("Next:");
  });

  it("control: with no latest step served, a card reads as received on the day it arrived, and the tone follows the arrival", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: {} });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(banner(container, "op-p3").textContent).toBe("Received · 3 days ago · Next: you, first reply");
    // Arrived 12 days ago, waiting on the applicant: still neutral, never amber.
    expect(banner(container, "op-p2").getAttribute("data-gate-banner")).toBe("applicant");
  });

  it("the count line: in review, your move, decided", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    // Four in review (MEMBERS' one open application is on the Roles tab too), one waiting on this reader, three decided
    // still on the board (the archived one is not counted).
    expect(container.querySelector("[data-gate-count-line]")?.textContent).toBe("5 in review · 1 your move · 3 decided");
  });

  it("decided cards stand at the foot, stamped only once their letter has gone; the cards in review keep their order", async () => {
    // The order with nothing decided, as the control.
    answers["/api/admin/gate-cards/decided"] = () => json({ cards: [], mayRemove: true });
    const first = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const without = shownRefs(first.container);
    expect(first.container.querySelector("[data-gate-decided]")).toBeNull();
    first.unmount();
    // Now Ben's proposal is decided (an adoption still in its first week stands on the desk too).
    answers["/api/admin/gate-cards/decided"] = () => json({ cards: [...decided.cards, card("op-p2", "accepted", "sent")], mayRemove: true });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    expect(shownRefs(container)).toEqual(without.filter((r) => r !== "op-p2"));
    const foot = decidedSection(container);
    expect(foot).toBeTruthy();
    const stamp = (ref: string) => foot.querySelector(`[data-gate-card="${ref}"] [data-gate-stamp]`);
    expect(stamp("op-d1")?.getAttribute("data-gate-stamp")).toBe("accepted");
    expect(stamp("op-d1")?.textContent).toMatch(/Accepted.+by Fern/);
    expect(stamp("op-p2")?.getAttribute("data-gate-stamp")).toBe("accepted");
    // The name is the card's one door and nothing else is pressed under the stamp; its blank space opens it too.
    const done = foot.querySelector('[data-gate-card="op-d1"]') as HTMLElement;
    expect(Array.from(done.querySelectorAll("a, button")).map((x) => x.getAttribute("aria-label"))).toEqual(["Open Name's proposal"]);
    expect(done.hasAttribute("data-gate-opens")).toBe(true);
    // A decision whose letter has not gone carries no stamp, and says so.
    expect(stamp("op-d2")).toBeNull();
    expect(foot.querySelector('[data-gate-card="op-d2"] [data-gate-letter-waiting]')?.textContent).toBe("Declined. Letter not sent yet.");
    // A withdrawal archived already is out of view until the Archived filter.
    expect(foot.querySelector('[data-gate-card="op-d3"]')).toBeNull();
    fireEvent.click(foot.querySelector("[data-gate-archived-filter]") as HTMLElement);
    expect(foot.querySelector('[data-gate-card="op-d3"] [data-gate-stamp]')?.textContent).toMatch(/Withdrawn.+by the applicant/);
    expect(foot.querySelector('[data-gate-card="op-d1"]')).toBeNull();
  });

  it("Remove: a box on stamped cards only, one question naming the count, and nothing archived until the wait ends", async () => {
    setUndoWaitMs(40);
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const foot = decidedSection(container);
    expect(foot.querySelector('[data-gate-pick="op-d2"]')).toBeNull();
    const remove = foot.querySelector("[data-gate-remove-selected]") as HTMLButtonElement;
    expect(remove.textContent).toBe("Remove selected (0)");
    expect(remove.disabled).toBe(true);
    fireEvent.click(foot.querySelector('[data-gate-pick="op-d1"]') as HTMLElement);
    fireEvent.click(foot.querySelector('[data-gate-pick="op-d4"]') as HTMLElement);
    expect(remove.textContent).toBe("Remove selected (2)");
    fireEvent.click(remove);
    expect(foot.querySelector("[data-gate-remove-ask]")?.textContent).toContain("Remove 2 decided from the board? Their records stay whole");
    fireEvent.click(foot.querySelector("[data-gate-remove-confirm]") as HTMLElement);
    // Gone from view at once, sent only after the wait.
    expect(foot.querySelector('[data-gate-card="op-d1"]')).toBeNull();
    expect(posts.filter((p) => p.url === "/api/admin/gate-cards/archive")).toEqual([]);
    await waitFor(() => expect(posts.filter((p) => p.url === "/api/admin/gate-cards/archive")).toEqual([{ url: "/api/admin/gate-cards/archive", body: { refs: ["op-d1", "op-d4"], archived: true } }]));
  });

  it("Undo stops a remove: nothing is sent and the cards come back", async () => {
    setUndoWaitMs(60);
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const foot = decidedSection(container);
    fireEvent.click(foot.querySelector('[data-gate-pick="op-d1"]') as HTMLElement);
    fireEvent.click(foot.querySelector("[data-gate-remove-selected]") as HTMLElement);
    fireEvent.click(foot.querySelector("[data-gate-remove-confirm]") as HTMLElement);
    expect(foot.querySelector('[data-gate-card="op-d1"]')).toBeNull();
    act(() => cancelUndo());
    await waitFor(() => expect(foot.querySelector('[data-gate-card="op-d1"]')).toBeTruthy());
    await new Promise((r) => setTimeout(r, 120));
    expect(posts.filter((p) => p.url === "/api/admin/gate-cards/archive")).toEqual([]);
  });

  it("a reader who may not decide sees the stamps and no box or Remove", async () => {
    decided.mayRemove = false;
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const foot = decidedSection(container);
    expect(foot.querySelector('[data-gate-card="op-d1"] [data-gate-stamp]')).toBeTruthy();
    expect(foot.querySelector("[data-gate-pick]")).toBeNull();
    expect(foot.querySelector("[data-gate-remove-selected]")).toBeNull();
  });
});

/*
 * MOVE ON, DONE OFFLINE (the lead, 11 Dec 2026: "move him to the final step"): the card's own Move to offers the
 * decision, says which steps it marks done offline and that nothing is sent, and sends nothing before the Undo wait.
 */
describe("Move to: straight to the decision, done offline", () => {
  const OFFLINE_DESK = {
    proposals: [
      { id: "op-p3", name: "Sam Offline", confirmedAt: "2026-11-25T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "review", who: "Ops", next: "Reply.", primary: "first_reply", waits: "team" } },
      { id: "op-p5", name: "Mo Moved", confirmedAt: "2026-11-10T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "agreement", who: "Ops", next: "Decide.", primary: "decide", waits: "team", jumped: true } },
    ],
  };
  let mayRemove = true;
  beforeEach(() => {
    mayRemove = true;
    answers["/api/admin/open-proposals"] = () => json(OFFLINE_DESK);
    answers["/api/admin/gate-cards/decided"] = () => json({ cards: [], mayRemove });
  });
  afterEach(() => {
    cancelUndo();
    setUndoWaitMs(10_000);
  });
  const cardEl = (c: HTMLElement, ref: string) => c.querySelector(`[data-gate-ranked] [data-gate-card="${ref}"]`) as HTMLElement;
  const offlinePosts = () => posts.filter((p) => p.url.includes("/move-offline"));

  it("marks the steps before as done offline, says nothing is sent, and sends nothing until the wait ends", async () => {
    setUndoWaitMs(40);
    const { container } = render(<Board token="t" />);
    await screen.findByText("Sam Offline");
    fireEvent.click(cardEl(container, "op-p3").querySelector('[data-gate-move-offline="agreement"]') as HTMLElement);
    const panel = container.querySelector("[data-gate-offline-panel]") as HTMLElement;
    expect(panel.querySelector("[data-gate-offline-says]")?.textContent).toBe("Moving to Agreement marks Our review, References and proposal, and Final conversation as done offline. Nothing is sent to the applicant.");
    expect(panel.querySelector("[data-gate-offline-decision]")?.textContent).toContain("Accepting or declining stays its own press");
    fireEvent.click(panel.querySelector("[data-gate-offline-confirm]") as HTMLElement);
    expect(offlinePosts()).toEqual([]);
    await waitFor(() => expect(offlinePosts()).toEqual([{ url: "/api/governance/open-proposals/op-p3/move-offline", body: { to: "agreement" } }]));
  });

  it("Undo stops it: nothing is sent", async () => {
    setUndoWaitMs(60);
    const { container } = render(<Board token="t" />);
    await screen.findByText("Sam Offline");
    fireEvent.click(cardEl(container, "op-p3").querySelector('[data-gate-move-offline="agreement"]') as HTMLElement);
    fireEvent.click(container.querySelector("[data-gate-offline-confirm]") as HTMLElement);
    act(() => cancelUndo());
    await new Promise((r) => setTimeout(r, 120));
    expect(offlinePosts()).toEqual([]);
  });

  it("a moved card offers Back, the only way backwards, and a card at the decision offers no move offline", async () => {
    setUndoWaitMs(1);
    const { container } = render(<Board token="t" />);
    await screen.findByText("Mo Moved");
    expect(cardEl(container, "op-p5").querySelector("[data-gate-move-offline]")).toBeNull();
    expect(cardEl(container, "op-p3").querySelector("[data-gate-move-back]")).toBeNull();
    fireEvent.click(cardEl(container, "op-p5").querySelector("[data-gate-move-back]") as HTMLElement);
    expect(container.querySelector("[data-gate-offline-says]")?.textContent).toContain("Nothing is sent to the applicant.");
    fireEvent.click(container.querySelector("[data-gate-offline-confirm]") as HTMLElement);
    await waitFor(() => expect(offlinePosts()).toEqual([{ url: "/api/governance/open-proposals/op-p5/move-offline/undo", body: {} }]));
  });

  it("a reader who may not decide is offered no offline move and no Back", async () => {
    mayRemove = false;
    const { container } = render(<Board token="t" />);
    await screen.findByText("Sam Offline");
    expect(container.querySelector("[data-gate-move-offline]")).toBeNull();
    expect(container.querySelector("[data-gate-move-back]")).toBeNull();
  });

  it("the steps it marks: from where the card stands up to the decision", () => {
    expect(offlineSkipsOf("received")).toEqual(["review", "references", "final_interview"]);
    expect(offlineSkipsOf("references")).toEqual(["references", "final_interview"]);
    expect(offlineSkipsOf("agreement")).toEqual([]);
  });
});

/*
 * THE KANBAN'S COMPACT CARD AND DRAG TO ANY COLUMN (the lead, 11 Dec 2026: "These cards need a better design in kanban
 * and I should be able to move them to any spot by dragging"). The drop runs the card's own Move to flows; a column's
 * order stays people's votes.
 */
describe("the kanban: compact cards, and dragging to any column", () => {
  const KDESK = {
    proposals: [
      { id: "op-k1", name: "Sam Larson", confirmedAt: "2026-11-19T12:00:00Z", roles: [{ roleId: "r-law", name: "Legal Steward (Anchor Circle)" }, { roleId: "r-land", name: "Land Steward (Anchor Circle)" }], stage: { key: "review", who: "Ops", next: "Reply.", primary: "first_reply", waits: "team" } },
      { id: "op-k2", name: "Mo Moved", confirmedAt: "2026-11-12T12:00:00Z", roles: [{ roleId: "r-law", name: "Legal Steward (Anchor Circle)" }], stage: { key: "agreement", who: "Ops", next: "Decide.", primary: "decide", waits: "team", jumped: true, jumpedFrom: "references" } },
    ],
  };
  let mayRemove = true;
  beforeEach(() => {
    mayRemove = true;
    answers["/api/admin/open-proposals"] = () => json(KDESK);
    answers["/api/admin/gate-cards/decided"] = () => json({ cards: [], mayRemove });
  });
  afterEach(() => cancelUndo());
  const open = async () => {
    const r = render(<Board token="t" />);
    await screen.findAllByText("Sam Larson");
    kanban(r.container);
    return r.container;
  };
  const card = (c: HTMLElement, ref: string) => c.querySelector(`[data-gate-board] [data-gate-card="${ref}"]`) as HTMLElement;
  const drag = (c: HTMLElement, ref: string, to: string) => {
    const col = c.querySelector(`[data-gate-col="${to}"]`) as HTMLElement;
    fireEvent.dragStart(card(c, ref), { dataTransfer: { setData: () => {} } });
    fireEvent.dragOver(col);
    const over = col.getAttribute("data-over");
    fireEvent.drop(col);
    return over;
  };

  it("a column card is three short rows: face and name as its door, the role, what happens next; the rest is one press away", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: true, cards: { "op-k1": { rank: 3, mine: "up", up: 4, down: 1, comments: 2 } } });
    const c = await open();
    const sam = card(c, "op-k1");
    expect(sam.classList.contains("gate-card-compact")).toBe(true);
    expect(Array.from(sam.children).map((x) => x.className)).toEqual(["gate-compact-head", "gate-compact-line", "gate-banner"]);
    const head = sam.querySelector(".gate-compact-head") as HTMLElement;
    expect(head.querySelector(".gate-face-mark")).toBeTruthy();
    expect(within(head).getByRole("link", { name: "Open Sam's proposal" }).textContent).toBe("Sam Larson");
    // Move to is a small menu beside the name, and there is no big Open button in a column.
    expect(head.querySelector('[data-gate-menu="move"]')).toBeTruthy();
    expect(sam.querySelector(".gate-door")).toBeNull();
    // The roles once, short, their circles in the title.
    const roles = sam.querySelector("[data-gate-card-roles]") as HTMLElement;
    expect(roles.textContent).toBe("Legal Steward, Land Steward");
    expect(roles.getAttribute("title")).toBe("Legal Steward (Anchor Circle), Land Steward (Anchor Circle)");
    expect(sam.textContent?.match(/Legal Steward/g)).toHaveLength(1);
    // What happens next, without the latest step: the column says the stage, and the line's title keeps the step.
    expect(sam.querySelector("[data-gate-banner]")?.textContent).toBe("Next: Ops, first replyWaiting " + sam.querySelector("[data-gate-banner-late]")?.getAttribute("data-gate-banner-late") + " days");
    expect(sam.querySelector("[data-gate-banner]")?.getAttribute("title")).toMatch(/^Received · /);
    // Votes and comments are small marks, and a button: they open everything else the card can do, and what is missing.
    const marks = within(sam).getByRole("button", { name: "Votes, comments (2) and more for Sam" });
    expect(marks.textContent?.replace(/\s+/g, " ").trim()).toBe("▲4 ▼1 2");
    expect(marks.getAttribute("aria-expanded")).toBe("false");
    expect(sam.querySelector("[data-gate-vote-role], [data-gate-missing], [data-gate-write]")).toBeNull();
    fireEvent.click(marks);
    expect(marks.getAttribute("aria-expanded")).toBe("true");
    const more = sam.querySelector("[data-gate-more-open]") as HTMLElement;
    for (const part of ["[data-gate-vote-role]", "[data-gate-comments-open]", "[data-gate-write]", "[data-gate-story]"]) expect(more.querySelector(part), part).toBeTruthy();
    expect(more.querySelector("[data-gate-missing]")?.textContent).toBe("3 missing");
    // The list view keeps the full card.
    fireEvent.click(c.querySelector('[data-gate-board-view="ranked"]') as HTMLElement);
    expect(c.querySelector('[data-gate-ranked] [data-gate-card="op-k1"] .gate-door')).toBeTruthy();
  });

  it("a reader the totals are not served to sees their own vote and the comments, never a number of votes", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-k1": { rank: 3, mine: "up", comments: 2 } } });
    const c = await open();
    const marks = (ref: string) => card(c, ref).querySelector("[data-gate-more]")?.textContent?.replace(/\s+/g, " ").trim();
    expect(marks("op-k1")).toBe("▲ 2");
    expect(marks("op-k2")).toBe("△ 0");
  });

  it("a vote on a role shows on the closed card, as the route sends it: the roles added up, and one mark only while they agree", async () => {
    // The shape the route answers (server/routes/gateCards.test.ts): the votes stand under the role, and the card's own are empty.
    const role = (mine: "up" | "down" | "none", up: number, down: number) => ({ rank: 1, mine, up, down });
    let k1: Record<string, unknown> = { "r-law": role("up", 1, 0), "r-land": role("up", 2, 1) };
    answers["/api/admin/gate-cards"] = () => json({ totals: true, cards: { "op-k1": { rank: 0, mine: "none", comments: 0, roles: k1 }, "op-k2": { rank: 0, mine: "none", comments: 0, roles: { "r-law": role("up", 1, 0) } } } });
    const button = (c: HTMLElement, ref: string) => card(c, ref).querySelector("[data-gate-more]") as HTMLElement;
    const said = (b: HTMLElement) => b.textContent?.replace(/\s+/g, " ").trim();
    let c = await open();
    expect(said(button(c, "op-k1"))).toBe("▲3 ▼1 0");
    expect(said(button(c, "op-k2"))).toBe("▲1 0");
    for (const ref of ["op-k1", "op-k2"]) {
      expect(button(c, ref).hasAttribute("data-mine")).toBe(true);
      expect(button(c, ref).hasAttribute("title")).toBe(false);
    }
    cleanup();
    // The reader's votes differ: the counts, no mark of theirs, and the title says it role by role.
    k1 = { "r-law": role("up", 1, 0), "r-land": role("down", 0, 1) };
    c = await open();
    expect(said(button(c, "op-k1"))).toBe("▲1 ▼1 0");
    expect(button(c, "op-k1").hasAttribute("data-mine")).toBe(false);
    expect(button(c, "op-k1").getAttribute("title")).toBe("Legal Steward: you voted up (1 up, 0 down)\nLand Steward: you voted down (0 up, 1 down)");
    cleanup();
    // The same votes for a reader the totals are not served to: each role's own mark, and never a number.
    answers["/api/admin/gate-cards"] = () => json({ totals: false, cards: { "op-k1": { rank: 0, mine: "none", comments: 0, roles: { "r-law": { rank: 1, mine: "up" } } } } });
    c = await open();
    expect(said(button(c, "op-k1"))).toBe("▲△ 0");
    expect(button(c, "op-k1").getAttribute("title")).toBe("Legal Steward: you voted up\nLand Steward: no vote from you");
  });

  it("'Not yet voted by me' reads the votes on the roles: it hides a card voted on for each of its roles, and keeps one with a role left", async () => {
    answers["/api/admin/gate-cards"] = () => json({ totals: true, cards: { "op-k1": { rank: 0, mine: "none", comments: 0, roles: { "r-law": { rank: 1, mine: "up", up: 1, down: 0 } } }, "op-k2": { rank: 0, mine: "none", comments: 0, roles: { "r-law": { rank: 1, mine: "up", up: 1, down: 0 } } } } });
    const c = await open();
    expect(card(c, "op-k2")).toBeTruthy();
    fireEvent.click(c.querySelector("[data-gate-filter-not-voted]") as HTMLElement);
    expect(card(c, "op-k2")).toBeNull();
    expect(card(c, "op-k1")).toBeTruthy();
  });

  it("control: a reader who may not decide cannot drag; a drop says why and sends nothing", async () => {
    mayRemove = false;
    const c = await open();
    expect(card(c, "op-k1").getAttribute("draggable")).toBe("false");
    expect(drag(c, "op-k1", "agreement")).toBe("no");
    expect(c.querySelector("[data-gate-live]")?.textContent).toContain("Only the people who accept or decline proposals move cards by dragging");
    expect(c.querySelector("[data-gate-offline-panel]")).toBeNull();
    expect(posts).toEqual([]);
  });

  it("dropping on the decision runs the offline move's question, with its words; nothing is sent by the drop", async () => {
    const c = await open();
    expect(card(c, "op-k1").getAttribute("draggable")).toBe("true");
    expect(drag(c, "op-k1", "agreement")).toBe("");
    const panel = c.querySelector('[data-gate-offline-panel="to"]') as HTMLElement;
    expect(panel.querySelector("[data-gate-offline-says]")?.textContent).toBe("Moving to Agreement marks Our review, References and proposal, and Final conversation as done offline. Nothing is sent to the applicant.");
    expect(posts).toEqual([]);
  });

  it("dropping on a step between asks first to move it on, done offline, with that step's email (14 Dec 2026)", async () => {
    const c = await open();
    expect(drag(c, "op-k1", "final_interview")).toBe("");
    const panel = c.querySelector('[data-gate-move-on-panel="final_interview"]');
    expect(panel?.textContent).toContain("Move Sam to Final conversation?");
    expect(panel?.textContent).toContain("marked done offline, with no scorecard");
    expect(panel?.textContent).toContain("cannot be taken back");
    expect(c.querySelector("[data-gate-offline-panel], [data-gate-move-panel]")).toBeNull();
    // Nothing is pressed before the confirm.
    expect(posts).toEqual([]);
  });

  it("backwards only onto the column it was moved from offline, which undoes that move", async () => {
    const c = await open();
    expect(drag(c, "op-k2", "review")).toBe("no");
    expect(c.querySelector("[data-gate-live]")?.textContent).toBe("A card moves back only to undo an offline move, onto the column it came from.");
    expect(drag(c, "op-k2", "references")).toBe("");
    expect(c.querySelector('[data-gate-offline-panel="back"]')).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it("a drop changes the step, never the rank: on its own column nothing happens", async () => {
    const c = await open();
    const before = Array.from(c.querySelectorAll('[data-gate-col="review"] .gate-card-name')).map((n) => n.textContent);
    expect(drag(c, "op-k1", "review")).toBeNull();
    expect(Array.from(c.querySelectorAll('[data-gate-col="review"] .gate-card-name')).map((n) => n.textContent)).toEqual(before);
    expect(c.querySelector("[data-gate-offline-panel], [data-gate-move-panel]")).toBeNull();
  });
});

/*
 * AN INVITATION SAYS IT IS ONE (RT-8, 23 Dec 2026). Dragging a new applicant to the next column asked "Move Ana to References
 * and proposal?", then invited them and left the card where it was, so the drag looked broken.
 */
describe("our review's yes, from the board", () => {
  const talk = (roleId: string, role: string, booking: boolean, final = false) => ({ roleId, role, minutes: 30, booking, final });
  const TWO = [talk("r-ops", "Operations Steward", false), talk("r-com", "Community Steward", true), talk("r-fin", "Founding Steward", true, true)];
  const setUp = (conversations: unknown[], over: Record<string, unknown> = {}) => {
    answers["/api/admin/open-proposals"] = () => json({ proposals: [{ id: "op-n1", name: "Ana New", confirmedAt: "2026-11-25T12:00:00Z", roles: over.kind ? [] : [{ roleId: "r-gdn", name: "Garden Keeper" }], stage: { key: "review", who: "Stewards", next: "Read it.", primary: "review", waits: "team", talks: conversations.length }, ...over }] });
    answers["/api/governance/role-applications"] = () => json({ applications: [] });
    answers["/api/admin/gate-cards/decided"] = () => json({ cards: [], mayRemove: true });
    answers["/api/governance/applications/next-steps"] = () => json({ rows: [STEP("op-n1", ["review"], { acts: ["review"] })] });
    answers["/api/governance/applications/op-n1/walkthrough"] = () => json(WALK("review", {}));
    answers["/api/governance/open-proposals/op-n1"] = () => json({ proposal: { proposer: "Ana", ...(over.kind ? { kind: over.kind } : {}), roles: over.kind ? [] : [{ name: "Garden Keeper" }], review: { stage: "review", conversations }, you: { mayReview: true } } });
  };
  const ask = async (words: string) => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Ana New");
    const entry = container.querySelector('[data-gate-card="op-n1"] [data-gate-move-to="references"]') as HTMLElement;
    expect(entry.textContent).toBe(words);
    fireEvent.click(entry);
    const panel = await waitFor(() => {
      const p = container.querySelector('[data-gate-move-panel="confirm"]');
      expect(p).toBeTruthy();
      return p as HTMLElement;
    });
    return { container, panel };
  };
  const invites = () => posts.filter((p) => p.url === "/api/governance/open-proposals/op-n1/invite");

  it("asks to invite them, shows who goes first and warns of a missing link, and says where the card stays", async () => {
    setUp(TWO);
    const { container, panel } = await ask("Invite to the conversations");
    expect(panel.querySelector("h4")?.textContent).toBe("Invite Ana to the conversations?");
    expect(panel.textContent).toContain("Opens the conversation with Operations Steward, who writes to them with times.");
    expect(panel.querySelector("[data-gate-invite-no-link]")?.textContent).toBe("Operations Steward has no booking link, so Ana is told that they write with times.");
    expect(panel.textContent).toContain("The card stays in Our review until the first conversation is written up.");
    // Whoever is put first, what the press does follows. The final conversation stays last, so it is no choice.
    const order = panel.querySelector("[data-gate-invite-order]") as HTMLSelectElement;
    expect(Array.from(order.options).map((o) => o.textContent)).toEqual(["Operations Steward", "Community Steward"]);
    fireEvent.change(order, { target: { value: "r-com" } });
    expect(panel.textContent).toContain("Opens the conversation with Community Steward for them to book.");
    expect(panel.querySelector("[data-gate-invite-no-link]")).toBeNull();
    fireEvent.change(panel.querySelector("[data-gate-invite-note]")!, { target: { value: "  Bring a photo of a garden.  " } });
    expect(posts).toEqual([]);
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Invite Ana" }));
    });
    expect(invites()).toEqual([{ url: "/api/governance/open-proposals/op-n1/invite", body: { order: ["r-com", "r-ops"], note: "Bring a photo of a garden." } }]);
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toMatch(/^Ana is invited, and stays in Our review until the first conversation is written up\. Ana has been told by email/));
  });

  it("control: nothing changed or written, nothing extra is sent, and the role card's order stands", async () => {
    setUp(TWO);
    const { panel } = await ask("Invite to the conversations");
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Invite Ana" }));
    });
    expect(invites()).toEqual([{ url: "/api/governance/open-proposals/op-n1/invite", body: {} }]);
  });

  it("a role that names no conversations: the same yes is the send to the circle, and both the menu and the question say so", async () => {
    setUp([]);
    const { container, panel } = await ask("Send it to the circle");
    expect(panel.querySelector("h4")?.textContent).toBe("Send Ana's proposal to the circle?");
    expect(panel.textContent).toContain("This role names no conversations");
    expect(panel.textContent).toContain("Your proposal is with");
    expect(panel.textContent).not.toMatch(/invit|for them to book/i);
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Send it to the circle" }));
    });
    expect(invites()).toHaveLength(1);
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toMatch(/^Done\. /));
  });

  it("somebody who asked only to talk is invited to talk, never sent to a circle that has nothing to read", async () => {
    setUp([], { kind: "conversation" });
    const { panel } = await ask("Invite to the conversations");
    expect(panel.querySelector("h4")?.textContent).toBe("Invite Ana to talk?");
    expect(panel.textContent).toContain("Invites them to talk. We write to them with times.");
    expect(panel.querySelector("[data-gate-invite-order], [data-gate-invite-no-link]")).toBeNull();
    expect(panel.textContent).not.toMatch(/The card stays|to the circle/);
  });
});
