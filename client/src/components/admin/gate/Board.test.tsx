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
import { APPLICANT_COUNT_HOME, boardOf, mayDropOn, nextStage } from "./boardModel";
import { comingInOf, type DeskApplication, type DeskMember } from "./comingInModel";
import { GATE_ACTS } from "./gateActs";

const DESK = {
  proposals: [
    { id: "op-p3", name: "Cy Late", confirmedAt: "2026-11-25T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "received", who: "Ops", next: "Send the applicant a first reply." } },
    { id: "op-p1", name: "Ana Early", confirmedAt: "2026-11-18T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }, { roleId: "r-com", name: "Community Steward" }], stage: { key: "review", who: "Community", next: "Talk with them, then write it up." } },
    { id: "op-p2", name: "Ben Middle", confirmedAt: "2026-11-20T12:00:00Z", roles: [{ roleId: "r-com", name: "Community Steward" }], stage: { key: "review", who: "Ops", next: "Add your scorecard." } },
    { id: "op-p4", name: "Tess Talk", confirmedAt: "2026-11-22T12:00:00Z", roles: [], kind: "conversation", stage: { key: "received", who: "Ops", next: "Read it and reply." } },
    { id: "op-p5", name: "Dee Agree", confirmedAt: "2026-11-10T12:00:00Z", roles: [{ roleId: "r-ops", name: "Operations Steward" }], stage: { key: "agreement", who: "the circle", next: "The circle consents." } },
  ],
};
const MEMBERS = {
  applications: [
    { id: "sa-m1", status: "awaiting-holder", statusWords: "Waiting for a role holder", candidate: { id: "u1", name: "Cal Member" }, seats: [{ id: "r-com", name: "Community Steward" }], createdAt: "2026-11-23T12:00:00Z" },
    { id: "sa-m2", status: "adopted", statusWords: "Adopted", candidate: { id: "u2", name: "Dot Done" }, seats: [{ id: "r-com", name: "Community Steward" }], createdAt: "2026-11-10T12:00:00Z" },
  ],
};
const WALK = (primary: string, you: Record<string, boolean>) => ({ walkthrough: { track: { now: "received", primary, who: "Ops", next: "Send the applicant a first reply." }, you, roleNames: { anchorCircle: "Stewards", finalCall: "Visionary" } } });
const PROPOSAL = { proposal: { proposer: "Cy", roles: [{ name: "Operations Steward" }], you: { mayAdopt: true, mayDecline: true, mayReview: true } } };

let answers: Record<string, (init?: RequestInit) => Response | Promise<Response>>;
let posts: Array<{ url: string; body: unknown }>;
/** What a move's route answers (QA P4-3: the line after the move reads its `letter`). */
let postAnswer: unknown;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  posts = [];
  postAnswer = { success: true, letter: { state: "sent" } };
  answers = {
    "/api/admin/open-proposals": () => json(DESK),
    "/api/governance/waiting-on-me": () => json({ openProposals: [{ id: "op-p3" }], applications: [] }),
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
  cleanup();
  vi.unstubAllGlobals();
});

const model = () => comingInOf(DESK.proposals as DeskApplication[], new Set(["op-p3"]), MEMBERS.applications as DeskMember[]);

describe("boardOf", () => {
  it("puts every application once in the column of its step, each column in arrival order", () => {
    const b = boardOf(model());
    const col = (s: string) => b.columns.find((c) => c.stage === s)!.cards.map((c) => c.name);
    expect(b.columns.map((c) => c.stage)).toEqual(["received", "review", "references", "final_interview", "agreement", "start"]);
    expect(col("received")).toEqual(["Tess Talk", "Cy Late"]);
    // Ana applied for two roles and stands in two bands on Coming in: on the board she is one card.
    expect(col("review")).toEqual(["Ana Early", "Ben Middle"]);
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
    expect(nextStage("received")).toBe("review");
    expect(nextStage("start")).toBeNull();
    expect(mayDropOn({ kind: "outside", stage: "received" }, "review")).toBe(true);
    expect(mayDropOn({ kind: "outside", stage: "received" }, "references")).toBe(false);
    expect(mayDropOn({ kind: "outside", stage: "review" }, "received")).toBe(false);
    expect(mayDropOn({ kind: "outside", stage: "agreement" }, "start")).toBe(false);
  });
});

describe("a move is the path's own act", () => {
  it("runs the act's own route, with the shortlist's own answer", () => {
    const by = (k: string) => GATE_ACTS.find((a) => a.key === k)!;
    expect(actRequest(by("first_reply"), "op-p3")).toEqual({ path: "/api/governance/applications/op-p3/first-reply", body: {} });
    expect(actRequest(by("shortlist"), "op-p3")).toEqual({ path: "/api/governance/applications/op-p3/shortlist", body: { answer: "yes" } });
    expect(actRequest(by("invite"), "op-p3")).toEqual({ path: "/api/governance/open-proposals/op-p3/invite", body: {} });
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
    expect(container.querySelector("[data-gate-total]")?.getAttribute("data-gate-total")).toBe("6");
    expect(container.querySelector("[data-gate-total]")?.textContent).toBe("6 in all");
    const count = (s: string) => container.querySelector(`[data-gate-col="${s}"] [data-gate-col-count]`)?.textContent;
    expect(count("received")).toBe("2");
    expect(count("review")).toBe("2");
    expect(count("start")).toBe("0");
    // A column is in arrival order on the page too.
    const names = Array.from(container.querySelectorAll('[data-gate-col="received"] .gate-card-name')).map((n) => n.textContent);
    expect(names).toEqual(["Tess Talk", "Cy Late"]);
  });

  it("gives an agent account (refused by the desk) no card and no total", async () => {
    answers["/api/admin/open-proposals"] = () => json({ error: "agents_may_not_read_applications" }, 403);
    const { container } = render(<Board token="t" />);
    await waitFor(() => expect(container.querySelector("[data-gate-board-refused]")).toBeTruthy());
    expect(container.querySelector("[data-gate-total]")).toBeNull();
    expect(container.querySelector("[data-gate-card]")).toBeNull();
    expect(container.querySelector("[data-gate-col-count]")).toBeNull();
    expect(container.textContent).not.toMatch(/\d+ in all/);
  });

  it("sends nothing on a drop until the one confirm, then runs the path's route once", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    const card = container.querySelector('[data-gate-card="op-p3"]') as HTMLElement;
    const review = container.querySelector('[data-gate-col="review"]') as HTMLElement;
    fireEvent.dragStart(card, { dataTransfer: { setData: () => {} } });
    fireEvent.dragOver(review);
    fireEvent.drop(review);
    const panel = await waitFor(() => {
      const p = container.querySelector('[data-gate-move-panel="confirm"]');
      expect(p).toBeTruthy();
      return p as HTMLElement;
    });
    // The drop said what it does and who is told, and sent nothing.
    expect(panel.textContent).toContain("Move Cy to Our review?");
    expect(posts).toEqual([]);
    // Keep: still nothing sent.
    fireEvent.click(within(panel).getByRole("button", { name: "Keep Cy here" }));
    expect(container.querySelector("[data-gate-move-panel]")).toBeNull();
    expect(posts).toEqual([]);
    // Again by the card's own menu, and this time confirm.
    fireEvent.click(container.querySelector('[data-gate-card="op-p3"] [data-gate-move-to="review"]') as HTMLElement);
    const again = await waitFor(() => {
      const p = container.querySelector('[data-gate-move-panel="confirm"]');
      expect(p).toBeTruthy();
      return p as HTMLElement;
    });
    expect(posts).toEqual([]);
    await act(async () => {
      fireEvent.click(within(again).getByRole("button", { name: "Move Cy on and send the letter" }));
    });
    await waitFor(() => expect(posts).toEqual([{ url: "/api/governance/applications/op-p3/first-reply", body: {} }]));
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toContain("Done. Cy has been told by email"));
  });

  it("a shortlist from the board promises its letter only at References and proposal (QA P4-4)", async () => {
    answers["/api/governance/applications/op-p1/walkthrough"] = () => json(WALK("shortlist", { mayShortlist: true }));
    answers["/api/governance/open-proposals/op-p1"] = () => json({ proposal: { ...PROPOSAL.proposal, proposer: "Ana" } });
    const { container } = render(<Board token="t" />);
    await screen.findByText("Ana Early");
    fireEvent.click(container.querySelector('[data-gate-card="op-p1"] [data-gate-move-to="references"]') as HTMLElement);
    postAnswer = { success: true, answer: "yes", letter: { state: "none" } };
    const panel = await waitFor(() => {
      const p = container.querySelector('[data-gate-move-panel="confirm"]');
      expect(p).toBeTruthy();
      return p as HTMLElement;
    });
    expect(panel.textContent).toContain("Shortlist Ana?");
    expect(panel.textContent).toContain("Until then the application stays at Our review and no letter goes.");
    expect(panel.textContent).not.toContain("send the letter");
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Shortlist Ana" }));
    });
    await waitFor(() => expect(posts).toEqual([{ url: "/api/governance/applications/op-p1/shortlist", body: { answer: "yes" } }]));
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toContain("Done. Ana is shortlisted. No letter went yet. Ana hears by email once References and proposal starts"));
    expect(container.querySelector("[data-gate-live]")?.textContent).not.toContain("has been told");
  });

  // ── QA P4-3: the line after a move says the route's answer, never the act's promise ──

  const confirmFirstReply = async (container: HTMLElement) => {
    fireEvent.click(container.querySelector('[data-gate-card="op-p3"] [data-gate-move-to="review"]') as HTMLElement);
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
      fireEvent.click(within(panel).getByRole("button", { name: "Move Cy on and send the letter" }));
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
      fireEvent.click(within(panel).getByRole("button", { name: "Move Cy on and send the letter" }));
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
    expect(within(panel).getByRole("button", { name: "Move Cy on" })).toBeTruthy();
    expect(posts).toEqual([]);
  });

  it("sends nothing when the move is someone else's", async () => {
    answers["/api/governance/applications/op-p3/walkthrough"] = () => json(WALK("first_reply", { mayFirstReply: false }));
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    fireEvent.click(container.querySelector('[data-gate-card="op-p3"] [data-gate-move-to="review"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-gate-move-panel="not-yours"]')).toBeTruthy());
    expect(container.querySelector("[data-gate-confirm]")).toBeNull();
    expect(posts).toEqual([]);
  });

  it("sends nothing when the next step is not one press (a conversation to hold)", async () => {
    answers["/api/governance/applications/op-p3/walkthrough"] = () => json(WALK("conversation", { mayFirstReply: true }));
    const { container } = render(<Board token="t" />);
    await screen.findByText("Cy Late");
    fireEvent.click(container.querySelector('[data-gate-card="op-p3"] [data-gate-move-to="review"]') as HTMLElement);
    await waitFor(() => expect(container.querySelector('[data-gate-move-panel="not-a-press"]')).toBeTruthy());
    expect(posts).toEqual([]);
  });

  it("offers no move from Agreement: Start is decided on the application's own page", async () => {
    const { container } = render(<Board token="t" />);
    await screen.findByText("Dee Agree");
    const dee = container.querySelector('[data-gate-card="op-p5"]') as HTMLElement;
    expect(dee.getAttribute("draggable")).toBe("false");
    expect(dee.querySelector("[data-gate-move]")).toBeNull();
    expect(within(dee).getByRole("link", { name: "Open Dee's application" })).toBeTruthy();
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
