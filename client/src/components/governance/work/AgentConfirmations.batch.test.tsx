// @vitest-environment jsdom
/**
 * One Yes for a batch (the lead, 8 Dec 2026; server/lib/agentMcpBatch.ts). What each case pins:
 *
 *   1. A batch card lists every write in order, with the platform's line, the approval quoted, and exactly what is sent.
 *   2. A single write's card shows exactly what is sent too: an org draft's payload is on the card, never hidden.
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

const seat = (name: string) => ({ op: "create_seat", orgRoleId: `draft-${name.toLowerCase().replace(/\s+/g, "-")}`, payload: { name } });
const write = (n: number, name: string) => ({
  method: "POST", path: "/api/admin/org/drafts/d1/changes", summary: `Add the ${name} role card to the draft.`,
  platformSays: `Change ${n} to the draft`, body: seat(name), agentSays: { by: "The lead", note: "Yes, add all five." },
});

function stub(waiting: unknown[]) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ waiting }) })));
}

describe("the Yes for a batch", () => {
  it("lists every write in order, each with exactly what it sends", async () => {
    stub([{
      id: "awc_9", kind: "batch", tool: "admin_batch", method: null, path: null,
      summary: "Add two role cards to the Land circle's draft.", platformSays: "2 changes, made in this order with one yes",
      detail: { writes: [write(1, "Water Steward"), write(2, "Seed Keeper")] }, agentSays: null,
      createdAt: "2026-12-08T19:00:00.000Z", expiresAt: "2026-12-08T20:00:00.000Z",
    }]);
    render(<AgentConfirmations headers={() => ({})} />);
    const list = await screen.findByTestId("agent-confirmation-writes");
    const items = list.querySelectorAll(":scope > li");
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain("Add the Water Steward role card to the draft.");
    expect(items[1]!.textContent).toContain("Add the Seed Keeper role card to the draft.");
    expect(items[1]!.textContent).toContain("The platform describes it as: Change 2 to the draft");
    expect(items[1]!.textContent).toContain('Your agent says The lead approved it: "Yes, add all five."');
    expect(items[1]!.textContent).toContain("POST /api/admin/org/drafts/d1/changes");
    expect(items[1]!.textContent).toContain('"payload"');
    expect(items[1]!.textContent).toContain("Seed Keeper");
    // One card, one pair of buttons.
    expect(screen.getAllByRole("button", { name: "Yes, make it" })).toHaveLength(1);
  });

  it("shows a single write's body too", async () => {
    stub([{
      id: "awc_2", kind: "full_access", tool: "admin_request", method: "POST", path: "/api/admin/org/drafts/d1/changes",
      summary: "Add the Water Steward role card to the draft.", platformSays: null,
      detail: { writes: [write(1, "Water Steward")] }, agentSays: null,
      createdAt: "2026-12-08T19:00:00.000Z", expiresAt: "2026-12-08T20:00:00.000Z",
    }]);
    render(<AgentConfirmations headers={() => ({})} />);
    const exact = await screen.findByTestId("agent-confirmation-exact");
    expect(exact.textContent).toContain('"payload"');
    expect(exact.textContent).toContain("Water Steward");
    expect(screen.queryByTestId("agent-confirmation-writes")).toBeNull();
  });
  it("says whether the platform read what each write changes", async () => {
    stub([{
      id: "awc_3", kind: "batch", tool: "admin_batch", method: null, path: null,
      summary: "Replace two pathways' questions.", platformSays: null,
      detail: { writes: [{ ...write(1, "Water Steward"), target: "seen" }, { ...write(2, "Seed Keeper"), target: "none" }] }, agentSays: null,
      createdAt: "2026-12-09T15:00:00.000Z", expiresAt: "2026-12-09T16:00:00.000Z",
    }]);
    render(<AgentConfirmations headers={() => ({})} />);
    const lines = await screen.findAllByTestId("agent-confirmation-target");
    expect(lines).toHaveLength(2);
    expect(lines[0]!.textContent).toContain("If it is edited first, nothing is written and your agent asks again.");
    expect(lines[1]!.textContent).toContain("does not read what this changes first");
  });
});
