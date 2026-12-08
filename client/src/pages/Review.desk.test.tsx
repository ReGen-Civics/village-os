// @vitest-environment jsdom
/**
 * THE APPROVALS DESK ON THE REVIEW PAGE (the lead, 8 Dec 2026: option A, slice 2). Pinned:
 *   1. The connector's held-back suggestions are read into the desk as a group of their own, with its count, so the
 *      Fire's Held room is no longer the only place to find them.
 *   2. A reader the connector's desk refuses gets no such group.
 *   3. A group folds the section under it.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router } from "wouter";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "a-token", useGameConfig: () => ({ currency: { names: {} } }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import Review from "./Review";

const QUEUE = { batches: [], quests: [], drops: [], counts: { proposals: 0, quests: 0 } };
const HELD = {
  id: "st_1",
  kind: "dial",
  where: { label: "Start after open", href: null },
  code: "over_cap",
  fields: { limit: "10" },
  receivedAt: "2026-12-01T10:00:00.000Z",
  filerKind: "agent",
  reconsider: null,
  released: false,
};

function serve(connector: "reader" | "refused") {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = String(url);
      const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
      if (path.startsWith("/api/admin/proposals/held")) return connector === "reader" ? answer(200, { held: [HELD] }) : answer(403, { error: "forbidden" });
      if (path.startsWith("/api/admin/proposals")) return connector === "reader" ? answer(200, { timezone: "UTC", changes: [], decided: [] }) : answer(403, { error: "forbidden" });
      if (path.startsWith("/api/admin/quest-claims/owed")) return answer(200, []);
      if (path.startsWith("/api/admin/quest-claims")) return answer(403, { error: "stewards only" });
      if (path.startsWith("/api/review/queue")) return answer(200, QUEUE);
      return answer(403, { error: "not for you" });
    }),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const renderReview = () => render(<Router><Review /></Router>);

describe("the approvals desk on the review page", () => {
  it("reads the connector's held-back suggestions into a group of their own, and folds it", async () => {
    serve("reader");
    renderReview();
    const group = await screen.findByTestId("desk-group-connector");
    await waitFor(() => expect(within(group).getByText("Held back, waiting on a person")).toBeTruthy());
    expect(within(group).getByTestId("desk-count-connector").textContent).toBe("1");
    fireEvent.click(within(group).getByTestId("desk-toggle-connector"));
    expect(within(group).getByText("Held back, waiting on a person").closest("[hidden]")).not.toBeNull();
  });

  it("draws no connector group for a reader its desk refuses", async () => {
    serve("refused");
    renderReview();
    await screen.findByTestId("desk-group-outside");
    await waitFor(() => expect(screen.queryByTestId("desk-group-connector")).toBeNull());
  });
});
