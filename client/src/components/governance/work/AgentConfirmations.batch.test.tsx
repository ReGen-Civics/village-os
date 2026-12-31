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

  it("shows a change of words open, the new beside the old, as they read", async () => {
    const changes = [{ where: "page.about", was: "Five days.", now: "Hello, beautiful humans!\n\nCome." }, { where: "page.expect", was: "", now: "Two meals a day." }];
    const one = (body: unknown) => ({
      id: "awc_3", kind: "full_access", tool: "admin_request", method: "PATCH", path: "/api/camp/desk/words", summary: "Change two texts.", platformSays: null,
      detail: { writes: [{ method: "PATCH", path: "/api/camp/desk/words", summary: "Change two texts.", platformSays: null, body, agentSays: null }] }, agentSays: null,
      createdAt: "2026-12-31T19:00:00.000Z", expiresAt: "2026-12-31T20:00:00.000Z",
    });
    stub([one({ changes })]);
    render(<AgentConfirmations headers={() => ({})} />);
    const exact = await screen.findByTestId("agent-confirmation-exact");
    expect((exact as HTMLDetailsElement).open).toBe(true);
    for (const words of ["page.about", "Five days.", "Hello, beautiful humans!\n\nCome.", "page.expect", "Two meals a day.", "Nothing yet"]) expect(exact.textContent).toContain(words);
    cleanup();
    // Anything beside the three fields is shown raw, so nothing sent is left off the card.
    stub([one({ changes: [{ ...changes[0], shown: true }] })]);
    render(<AgentConfirmations headers={() => ({})} />);
    expect((await screen.findByTestId("agent-confirmation-exact")).textContent).toContain('"shown": true');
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
});
