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
    const body = answers[path.replace(/^\/api\/governance\//, "")] as { __status?: number } | undefined;
    const status = body === undefined ? 404 : (body.__status ?? 200);
    return new Response(JSON.stringify(body ?? {}), { status, headers: { "Content-Type": "application/json" } });
  }),
  useGameConfig: () => ({ project: { name: "Hollow Oak" } }),
}));

import NextAct from "./NextAct";
import { noteLetterAnswer } from "@/lib/letterAnswers";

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
    expect(tells).toContain("Tells Maya that a person has their proposal.");
    expect(tells).toContain("Who is told");
    expect(tells).toContain("Maya, by email: “We've picked up your proposal”");
    expect(screen.getByRole("link", { name: "Go to the act below" }).getAttribute("href")).toBe("#walk-act");
  });

  it("leads straight to where the act is pressed, and says it once to the person whose step it is (23 Dec 2026)", async () => {
    answers["open-proposals/op-p1"] = { proposal: { ...proposal.proposal, you: { mayAdopt: true, mayDecline: false, mayReview: true } } };
    const served = walk({ primary: "review", next: "Read the application, then invite the applicant to the conversations or send the not-invited letter." });
    answers["applications/op-p1/walkthrough"] = { walkthrough: { ...served.walkthrough, yourSteps: ["review"], waiting: ["review"] } };
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    const step = await waitFor(() => container.querySelector("[data-gate-your-step-link]") ?? Promise.reject(new Error("no step yet")));
    expect(step.getAttribute("href")).toBe("#op-decide-panel");
    expect(screen.getByRole("link", { name: "Go to the act below" }).getAttribute("href")).toBe("#op-decide-panel");
    expect(container.querySelector("[data-gate-whose-move]")?.textContent).toBe("Whose move: Ops Steward.");
    expect(container.textContent?.match(/Read the application/g)).toHaveLength(1);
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

  it("a decided application's own sentence is said with one full stop (23 Dec 2026)", async () => {
    answers["applications/op-p1/walkthrough"] = walk({ primary: "none", who: "Nobody. The decision is made.", next: "Nothing is left to do here." });
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await waitFor(() => expect(container.querySelector("[data-gate-whose-move]")?.textContent).toBe("Whose move: Nobody. The decision is made. Nothing is left to do here."));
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
    // The route answered that the letter went (QA P4-3): the press below notes it.
    noteLetterAnswer("op-p1", { success: true, letter: { state: "sent" } });
    rerender(<NextAct appId="op-p1" version={1} />);
    await screen.findByRole("heading", { name: "Shortlist" });
    expect(container.querySelector("[data-kit-tells]")?.textContent).toContain("goes by email with its booking link");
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
    answers["applications/op-p1/walkthrough"] = { __status: 500 };
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await waitFor(() => expect(container.querySelector("[data-gate-next-act=failed]")).toBeTruthy());
    expect(container.textContent).toContain("What comes next did not load. The page below still works.");
  });

  it("says a refusal as not theirs, never as a failed read (QA P4-11: the server's 404, not here for you)", async () => {
    delete answers["applications/op-p1/walkthrough"];
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await waitFor(() => expect(container.querySelector("[data-gate-next-act=not-yours]")).toBeTruthy());
    expect(container.textContent).toContain("What comes next is with this proposal's own team.");
    expect(container.textContent).not.toContain("did not load");
    expect(container.querySelector("[role=alert]")).toBeNull();
  });

  it("after a shortlist that opened nothing yet, says no letter went (QA P4-4: the stage stays at Our review)", async () => {
    answers["applications/op-p1/walkthrough"] = walk({ primary: "shortlist", next: "Shortlist this application." }, { mayFirstReply: false, mayShortlist: true });
    const { container, rerender } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Shortlist" });
    expect(container.querySelector("[data-kit-tells]")?.textContent).toContain("Lets the applicant book: the conversation open to them goes by email with its booking link, now.");
    answers["applications/op-p1/walkthrough"] = walk({ now: "review", primary: "ask_references", next: "Book the first conversation." }, { mayShortlist: false, mayAskReferences: true });
    noteLetterAnswer("op-p1", { success: true, letter: { state: "none" } });
    rerender(<NextAct appId="op-p1" version={1} />);
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toBe("Done. No letter went yet. Maya hears by email once the references are asked for and any first conversation is written up: “Next up: your references and your proposal”. Next: Book the first conversation."));
  });

  it("and once it reached References and proposal, says the letter went", async () => {
    answers["applications/op-p1/walkthrough"] = walk({ primary: "shortlist", next: "Shortlist this application." }, { mayFirstReply: false, mayShortlist: true });
    const { container, rerender } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Shortlist" });
    answers["applications/op-p1/walkthrough"] = walk({ now: "references", primary: "ask_references", next: "Ask for references." }, { mayShortlist: false, mayAskReferences: true });
    noteLetterAnswer("op-p1", { success: true, letter: { state: "sent" } });
    rerender(<NextAct appId="op-p1" version={1} />);
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent ?? "").toMatch(/^Done\. Maya has been told by email: “.+”\. Next: Ask for references\.$/));
  });

  // ── QA P4-3: a letter's outcome is said as it really is ───────────────────

  it("after a press whose letter did not go, says so and why, never 'told by email' (QA P4-3)", async () => {
    const { container, rerender } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Send the first reply" });
    answers["applications/op-p1/walkthrough"] = walk({ primary: "shortlist", next: "Shortlist this application." }, { mayFirstReply: false, mayShortlist: true });
    noteLetterAnswer("op-p1", { success: true, stamped: true, letter: { state: "not_sent", why: "not_set_up" } });
    rerender(<NextAct appId="op-p1" version={1} />);
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toBe("Done. No email went to Maya: this village's email is not connected yet, so tell them yourself. Next: Shortlist this application."));
    expect(container.querySelector("[data-gate-live]")?.textContent).not.toContain("told by email");
  });

  it("says a letter waiting in the outbox as waiting, and an answer it cannot read as not known", async () => {
    const { container, rerender } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Send the first reply" });
    answers["applications/op-p1/walkthrough"] = walk({ primary: "shortlist", next: "Shortlist this application." }, { mayFirstReply: false, mayShortlist: true });
    noteLetterAnswer("op-p1", { success: true, letter: { state: "queued" } });
    rerender(<NextAct appId="op-p1" version={1} />);
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toBe("Done. The letter to Maya is waiting to be sent: “We've picked up your proposal”. Next: Shortlist this application."));
    answers["applications/op-p1/walkthrough"] = walk({ primary: "ask_references", next: "Ask for references." }, { mayShortlist: false, mayAskReferences: true });
    // No answer noted (an older server): never the act's promise.
    rerender(<NextAct appId="op-p1" version={2} />);
    await waitFor(() => expect(container.querySelector("[data-gate-live]")?.textContent).toBe("Done. Whether a letter went to Maya could not be read here. Next: Ask for references."));
  });

  it("before the press, with the village's email not connected, promises no email (QA P4-3)", async () => {
    answers["applications/op-p1/walkthrough"] = { ...walk(), mail: "not_connected" };
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Send the first reply" });
    const tells = container.querySelector("[data-kit-tells]")!.textContent ?? "";
    expect(tells).toContain("Maya: no email can go, because this village's email is not connected. Tell them yourself.");
    expect(tells).not.toContain("by email: “");
  });

  it("with the village's email connected, says the letter's subject before the press", async () => {
    answers["applications/op-p1/walkthrough"] = { ...walk(), mail: "ready" };
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Send the first reply" });
    expect(container.querySelector("[data-kit-tells]")!.textContent).toContain("Maya, by email: “We've picked up your proposal”");
  });

  it("holds no number about applicants, no score and no level", async () => {
    const { container } = render(<NextAct appId="op-p1" version={0} />);
    await screen.findByRole("heading", { name: "Send the first reply" });
    expect(container.textContent ?? "").not.toMatch(/\d|score|level|rank/i);
  });
});
