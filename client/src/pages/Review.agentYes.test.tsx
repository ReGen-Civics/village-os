// @vitest-environment jsdom
/**
 * YOUR AGENT'S YES REACHES YOU EVEN WHERE THE QUEUES DO NOT (the Macaw Nest audit, F4, 8 Dec 2026).
 *
 * The bell for an agent's waiting write links to /governance/work#agent-confirmations (shared/agentWriteConfirm.ts),
 * and the yes lapses after an hour. The card was drawn only in the page's main branch, so a member whom the queue,
 * the claims and the approvals all refuse met "This queue is not open to you yet" and never saw what their own agent
 * asked. Their agent's write then lapsed with no way to answer it. Pinned here: the card draws on both refused pages,
 * and a member with nothing waiting sees the refused page exactly as before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Router } from "wouter";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "a-token", useGameConfig: () => ({ currency: { names: {} } }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const keys = vi.hoisted(() => ({ held: new Set<string>() }));
vi.mock("@/lib/myCapabilities", () => ({ mayAsk: async (...caps: string[]) => caps.some((c) => keys.held.has(c)) }));

import Review from "./Review";

const YES = {
  id: "awc_1",
  kind: "accept_proposals",
  tool: "accept_proposals",
  method: null,
  path: null,
  summary: "Accept two proposed changes to the Kitchen role card",
  platformSays: null,
  detail: null,
  agentSays: null,
  createdAt: "2026-12-08T10:00:00.000Z",
  expiresAt: "2026-12-08T11:00:00.000Z",
};

function serve(waiting: unknown[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = String(url);
      const [status, body]: [number, unknown] = path.startsWith("/api/agent/confirmations")
        ? [200, { waiting }]
        : path.startsWith("/api/admin/quest-claims/owed")
          ? [200, []]
          : [403, { error: "no" }];
      return { ok: status >= 200 && status < 300, status, json: async () => body };
    }),
  );
}

const show = () =>
  render(
    <Router>
      <Review />
    </Router>,
  );

describe("an agent's waiting yes on a refused Your work page", () => {
  beforeEach(() => {
    keys.held = new Set();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows the card to a member whom every queue refuses", async () => {
    serve([YES]);
    show();
    expect(await screen.findByText("This queue is not open to you yet")).toBeTruthy();
    expect(await screen.findByText("Accept two proposed changes to the Kitchen role card")).toBeTruthy();
    expect(document.getElementById("agent-confirmations")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Yes, make it" })).toBeTruthy();
  });

  it("draws the refused page as before when nothing waits", async () => {
    serve([]);
    show();
    expect(await screen.findByText("This queue is not open to you yet")).toBeTruthy();
    expect(document.getElementById("agent-confirmations")).toBeNull();
  });
});
