// @vitest-environment jsdom
/** The Next act panel: whose move, the walkthrough's own sentence, and, before the press, what it does and who is told. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

const answers: Record<string, unknown> = {};
const calls: Array<{ path: string; method: string | undefined }> = [];
vi.mock("@/lib/gameApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/gameApi")>()),
  gameFetch: vi.fn(async (path: string, init?: RequestInit) => {
    calls.push({ path, method: init?.method });
    const body = answers[path.replace(/^\/api\/governance\//, "")];
    return new Response(JSON.stringify(body ?? {}), { status: body === undefined ? 404 : 200, headers: { "Content-Type": "application/json" } });
  }),
  useGameConfig: () => ({ project: { name: "Hollow Oak" } }),
}));

import NextAct from "./NextAct";

const walk = (over: Record<string, unknown> = {}, you: Record<string, unknown> = {}) => ({
  walkthrough: {
    track: { now: "review", primary: "first_reply", who: "Ops Steward", next: "Send the applicant a first reply.", stages: [], ...over },
    roleNames: { followup: "Community Steward", finalCall: "Visionary", anchorCircle: "Community Life Council" },
    you: { mayFirstReply: true, mayShortlist: false, mayAskReferences: false, mayAddFinal: false, maySendToCircle: false, ...you },
  },
});
const proposal = { proposal: { proposer: "Maya", roles: [{ name: "Seed Librarian" }], you: { mayAdopt: false, mayDecline: true, mayReview: false } } };

beforeEach(() => {
  calls.length = 0;
  for (const k of Object.keys(answers)) delete answers[k];
  answers["applications/op-p1/walkthrough"] = walk();
  answers["open-proposals/op-p1"] = proposal;
});
afterEach(() => cleanup());

describe("the Next act panel", () => {
  it("says the act, whose move it is and the walkthrough's own sentence", async () => {
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    expect(await screen.findByRole("heading", { name: "Send the first reply" })).toBeTruthy();
    expect(container.querySelector("[data-gate-whose-move]")?.textContent).toBe("Whose move: Ops Steward. Send the applicant a first reply.");
  });

  it("says what the press does and who is told, with the letter's subject, before it is pressed", async () => {
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Send the first reply" });
    const tells = container.querySelector("[data-kit-tells]")!.textContent ?? "";
    expect(tells).toContain("What this does");
    expect(tells).toContain("Tells Maya that a person has their application.");
    expect(tells).toContain("Who is told");
    expect(tells).toContain("Maya, by email: “We've picked up your proposal”");
    expect(screen.getByRole("link", { name: "Go to the act below" }).getAttribute("href")).toBe("#walkthrough");
  });

  it("says 'this is for' someone, with no what-it-does and no door, to a reader who may not press", async () => {
    answers["applications/op-p1/walkthrough"] = walk({}, { mayFirstReply: false });
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Send the first reply" });
    expect(container.querySelector("[data-gate-not-yours]")?.textContent).toBe("This is for Ops Steward.");
    expect(container.querySelector("[data-kit-tells]")).toBeNull();
    expect(screen.queryByRole("link", { name: "Go to the act below" })).toBeNull();
  });

  it("says only whose move it is at a stage with no press (the applicant's own turn)", async () => {
    answers["applications/op-p1/walkthrough"] = walk({ primary: "wait_applicant", who: "the applicant", next: "The applicant adds their references." });
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Waiting on the applicant" });
    expect(container.querySelector("[data-kit-tells]")).toBeNull();
    expect(container.querySelector("[data-gate-whose-move]")?.textContent).toContain("Whose move: the applicant.");
  });

  it("names the circle and the final call's role in the acts that open them", async () => {
    answers["applications/op-p1/walkthrough"] = walk({ now: "agreement", primary: "send_to_circle", who: "Ops Steward", next: "Send it to the anchor circle." }, { maySendToCircle: true });
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Send it to the anchor circle" });
    const tells = container.querySelector("[data-kit-tells]")!.textContent ?? "";
    expect(tells).toContain("asks Community Life Council to consent");
    expect(tells).toContain("Your proposal is with the Community Life Council");
  });

  it("after a press, says in one polite line what is now true and who was told, and moves focus to the panel", async () => {
    const { container, rerender } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Send the first reply" });
    answers["applications/op-p1/walkthrough"] = walk({ primary: "shortlist", next: "Shortlist this application, or say it is not shortlisted." }, { mayFirstReply: false, mayShortlist: true });
    rerender(<NextAct appId="op-p1" version={1} />);
    await screen.findByRole("heading", { name: "Shortlist" });
    expect(container.querySelector("[data-kit-tells]")?.textContent).toContain("opens the next conversation to book");
    expect(container.querySelector("[data-kit-tells]")?.textContent).not.toContain("Community Steward");
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toBe("Done. Maya has been told by email: “We've picked up your proposal”. Next: Shortlist this application, or say it is not shortlisted."));
    expect(container.querySelector("[data-gate-live]")?.getAttribute("aria-live")).toBe("polite");
    expect(document.activeElement?.id).toBe("gate-next-title");
  });

  it("only reads: two GETs, no press", async () => {
    render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Send the first reply" });
    expect(calls.map((c) => c.path).sort()).toEqual(["/api/governance/applications/op-p1/walkthrough", "/api/governance/open-proposals/op-p1"]);
    for (const c of calls) expect(c.method).toBe("GET");
  });

  it("says what comes next did not load, and leaves the page below to work", async () => {
    delete answers["applications/op-p1/walkthrough"];
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await waitFor(() => expect(container.querySelector("[data-gate-next-act=failed]")).toBeTruthy());
    expect(container.textContent).toContain("What comes next did not load. The page below still works.");
  });

  it("holds no number about applicants, no score and no level", async () => {
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Send the first reply" });
    expect(container.textContent ?? "").not.toMatch(/\d|score|level|rank/i);
  });
});
