// @vitest-environment jsdom
/**
 * The holder's Yes for a power-group write (the lead, 1 Dec 2026; shared/agentPowerDoor.ts). What each case pins:
 *
 *   1. The card names the power group, each power given and taken away, and what the agent says was approved.
 *   2. A holder write names the person added, or the person taken out.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "tok" }));

import AgentConfirmations from "./AgentConfirmations";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = (power: Record<string, unknown>) => ({
  id: "awc_1", kind: "full_access", tool: "admin_request", method: "PUT", path: "/api/admin/roles/g-garden/capabilities",
  summary: "Give Garden Keepers the power to tell the village's story.", platformSays: null,
  detail: { power }, agentSays: { by: "The lead", note: "Yes, you have my permission." },
  createdAt: "2026-12-01T12:00:00.000Z", expiresAt: "2026-12-01T13:00:00.000Z",
});

function stub(waiting: unknown[]) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ waiting }) })));
}

describe("the Yes for a power-group write", () => {
  it("names the group and each power given and taken away", async () => {
    stub([card({ group: "Garden Keepers", adds: ["Tell the village's story"], removes: ["Run gatherings"], person: null, action: null, sentence: "x" })]);
    render(<AgentConfirmations headers={() => ({})} />);
    const box = await screen.findByTestId("agent-confirmation-power");
    expect(box.textContent).toContain("Power group: Garden Keepers");
    expect(box.textContent).toContain("Gives it: Tell the village's story");
    expect(box.textContent).toContain("Takes away: Run gatherings");
    expect(document.body.textContent).toContain('Your agent says The lead approved it: "Yes, you have my permission."');
  });

  it("names the person added, or taken out", async () => {
    stub([card({ group: "Garden Keepers", adds: [], removes: [], person: "Ana Lopez", action: "add", sentence: "x" })]);
    render(<AgentConfirmations headers={() => ({})} />);
    expect((await screen.findByTestId("agent-confirmation-power")).textContent).toContain("Adds as holder: Ana Lopez");
    cleanup();
    stub([card({ group: "Garden Keepers", adds: [], removes: [], person: "Ana Lopez", action: "remove", sentence: "x" })]);
    render(<AgentConfirmations headers={() => ({})} />);
    expect((await screen.findByTestId("agent-confirmation-power")).textContent).toContain("Takes out: Ana Lopez");
  });
});
