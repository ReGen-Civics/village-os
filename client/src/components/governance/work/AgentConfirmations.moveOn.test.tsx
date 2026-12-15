// @vitest-environment jsdom
/**
 * An agent's ask to move an application on (the lead, 15 Dec 2026; shared/moveOnAsk.ts). What each case pins:
 *
 *   1. The card says in words what the move does and which letter goes to whom, and its Yes names the person.
 *   2. The Yes waits ten seconds with Undo: Undo stops it, and nothing is sent.
 *   3. After the wait, the person's own session sends the move with the ask's id, and never the plain Yes.
 *   4. No is the same No as every other card.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "tok" }));

import AgentConfirmations from "./AgentConfirmations";
import { MOVE_ON_HOLD_MS } from "./MoveOnAskCard";

const SAYS = "The conversation with Channel Role is marked done offline, with no scorecard and the notes kept. The shortlist is answered yes. Rowan gets the References and proposal letter: it asks for their references and carries the booking link for the conversation with the CRM & Hiring role. The letter cannot be taken back once it goes.";
const ASK = {
  id: "awc_7", kind: "move_on", tool: "ask_to_move_application_on", method: "POST", path: "/api/governance/applications/op-0123456789abcdef0123/move-on",
  summary: "Move Rowan on to References and proposal", platformSays: SAYS,
  detail: { move: { ref: "op-0123456789abcdef0123", first: "Rowan", from: "review", to: "references", says: SAYS } }, agentSays: null,
  createdAt: "2026-12-15T19:00:00.000Z", expiresAt: "2026-12-15T20:00:00.000Z",
};

let calls: Array<{ url: string; method: string; body: unknown }> = [];

beforeEach(() => {
  calls = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url === "/api/agent/confirmations") return { ok: true, status: 200, json: async () => ({ waiting: [ASK] }) };
    return { ok: true, status: 200, json: async () => ({ success: true }) };
  }));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const writes = () => calls.filter((c) => c.method !== "GET");

describe("an agent's ask to move an application on", () => {
  it("says what the move does, and its Yes names the person", async () => {
    render(<AgentConfirmations headers={() => ({})} />);
    const card = await screen.findByTestId("agent-confirmation-move-on");
    expect(card.textContent).toContain("Move Rowan on to References and proposal");
    expect(card.textContent).toContain("Rowan gets the References and proposal letter");
    expect(screen.getByRole("button", { name: "Yes, move Rowan and send the letter" })).toBeTruthy();
    // Not the plain card: no "Yes, make it", and no machine path.
    expect(screen.queryByRole("button", { name: "Yes, make it" })).toBeNull();
    expect(card.textContent).not.toContain("/api/");
  });

  it("waits ten seconds with Undo, and Undo sends nothing", async () => {
    render(<AgentConfirmations headers={() => ({})} />);
    await screen.findByTestId("agent-confirmation-move-on");
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Yes, move Rowan and send the letter" }));
    expect(screen.getByTestId("agent-confirmation-move-on-held").textContent).toContain("Moving Rowan in ten seconds.");
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await act(async () => {
      vi.advanceTimersByTime(MOVE_ON_HOLD_MS * 2);
    });
    expect(writes()).toEqual([]);
    expect(screen.getByRole("button", { name: "Yes, move Rowan and send the letter" })).toBeTruthy();
  });

  it("after the wait, sends the move with the ask's id from the person's own session, and never the plain Yes", async () => {
    render(<AgentConfirmations headers={() => ({})} />);
    await screen.findByTestId("agent-confirmation-move-on");
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: "Yes, move Rowan and send the letter" }));
    await act(async () => {
      vi.advanceTimersByTime(MOVE_ON_HOLD_MS - 1);
    });
    expect(writes()).toEqual([]);
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(writes()).toEqual([{ url: "/api/governance/applications/op-0123456789abcdef0123/move-on", method: "POST", body: { to: "references", confirmation: "awc_7" } }]);
    expect(calls.some((c) => c.url.endsWith("/confirm"))).toBe(false);
  });

  it("No is the same No as every other card", async () => {
    render(<AgentConfirmations headers={() => ({})} />);
    await screen.findByTestId("agent-confirmation-move-on");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "No" }));
    });
    expect(writes()).toEqual([{ url: "/api/agent/confirmations/awc_7/decline", method: "POST", body: null }]);
  });
});
