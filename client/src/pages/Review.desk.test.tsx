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
const CHANGE = {
  draft: null, status: "proposed", error: null, by: "Sera Companion", byKind: "agent", labels: {},
  id: "pc_3", code: "B-3.1", batchId: "pcb_3", batchCode: "B-3", position: 0, kind: "page_content", target: { section: "page-home" },
  targetLabel: "Home page", route: { method: "PUT", path: "/api/admin/content/page-home" }, summary: "Reword the headline.",
  body: { hero: { headline: "A home for families" } }, live: { hero: { headline: "Welcome home" } },
  where: { label: "Home page", href: "/" }, at: "2026-11-14T10:00:00.000Z",
};
const RECONSIDER = {
  id: "sg_1", kind: "page_content", where: { label: "Home page", href: "/" }, code: "reconsider_waits", fields: { discarded: "B-9.1" },
  receivedAt: "2026-12-05T10:00:00.000Z", filerKind: "agent", reconsider: { code: "B-9.1" }, released: false,
};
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

function serve(connector: "reader" | "refused", stock: { changes?: unknown[]; held?: unknown[]; erasure?: unknown; slowConnector?: boolean } = {}) {
  const calls: Array<{ url: string; method: string; body: any }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = String(url);
      const method = init?.method ?? "GET";
      calls.push({ url: path, method, body: init?.body ? JSON.parse(String(init.body)) : null });
      const answer = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
      if (method === "POST" && path === "/api/review/erasure/retry") return answer(200, { success: true });
      if (path === "/api/review/erasure") return stock.erasure ? answer(200, stock.erasure) : answer(403, { error: "forbidden" });
      if (method === "POST" && path === "/api/admin/proposals/accept") return answer(200, { results: [{ id: "pc_3", ok: true }] });
      if (method === "POST" && path.startsWith("/api/admin/proposals/held/")) return answer(200, { success: true });
      // The connector's desk answers after the page has drawn, when a test says so.
      if (stock.slowConnector && path.startsWith("/api/admin/proposals")) await new Promise((r) => setTimeout(r, 150));
      if (path.startsWith("/api/admin/proposals/held")) return connector === "reader" ? answer(200, { held: stock.held ?? [HELD] }) : answer(403, { error: "forbidden" });
      if (path.startsWith("/api/admin/proposals")) return connector === "reader" ? answer(200, { timezone: "UTC", changes: stock.changes ?? [], decided: [] }) : answer(403, { error: "forbidden" });
      if (path.startsWith("/api/admin/quest-claims/owed")) return answer(200, []);
      if (path.startsWith("/api/admin/quest-claims")) return answer(403, { error: "stewards only" });
      if (path.startsWith("/api/review/queue")) return answer(200, QUEUE);
      return answer(403, { error: "not for you" });
    }),
  );
  return calls;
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
    // It starts folded (the lead, 8 Dec 2026), opens on a press, and folds again.
    expect(within(group).getByText("Held back, waiting on a person").closest("[hidden]")).not.toBeNull();
    fireEvent.click(within(group).getByTestId("desk-toggle-connector"));
    expect(within(group).getByText("Held back, waiting on a person").closest("[hidden]")).toBeNull();
    fireEvent.click(within(group).getByTestId("desk-toggle-connector"));
    expect(within(group).getByText("Held back, waiting on a person").closest("[hidden]")).not.toBeNull();
  });

  it("draws no connector group for a reader its desk refuses", async () => {
    serve("refused");
    renderReview();
    await screen.findByTestId("desk-group-outside");
    await waitFor(() => expect(screen.queryByTestId("desk-group-connector")).toBeNull());
  });
  it("accepts a connector change from the desk, through the same route the Waiting room uses", async () => {
    const calls = serve("reader", { changes: [CHANGE], held: [] });
    renderReview();
    const group = await screen.findByTestId("desk-group-connector");
    fireEvent.click(await within(group).findByTestId("accept-pc_3"));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.url === "/api/admin/proposals/accept")).toBe(true));
    expect(calls.find((c) => c.url === "/api/admin/proposals/accept")?.body.items[0].id).toBe("pc_3");
  });

  it("lets a held suggestion through, or clears it, from the desk, through the same routes the Held room uses", async () => {
    const calls = serve("reader", { held: [RECONSIDER, HELD] });
    renderReview();
    const group = await screen.findByTestId("desk-group-connector");
    const first = await within(group).findByTestId("held-sg_1");
    // Each reason in words, with who sent it and how long it has waited, as the Held room said them.
    expect(first.textContent).toContain("Sent again after B-9.1 was discarded, with a reason. Let it through to be read, or clear it.");
    expect(first.textContent).toContain("From an agent");
    // Only a reconsider may be let through the window.
    expect(within(within(group).getByTestId("held-st_1")).queryByTestId("held-release-st_1")).toBeNull();
    fireEvent.click(within(group).getByTestId("held-release-sg_1"));
    fireEvent.click(within(group).getByTestId("held-clear-st_1"));
    await waitFor(() =>
      expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual(["/api/admin/proposals/held/sg_1/release", "/api/admin/proposals/held/st_1/clear"]),
    );
  });
  it("finishes a stopped erasure from the desk's Members who left group, through its own route", async () => {
    const erasure = { count: 0, waitingOn: {}, oldestSince: null, local: { count: 1, stoppedAt: { "the ledger": 1 }, oldestSince: null } };
    const calls = serve("refused", { erasure });
    renderReview();
    const group = await screen.findByTestId("desk-group-left");
    await waitFor(() => expect(group.hidden).toBe(false));
    fireEvent.click(within(group).getByText("Finish them"));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.url === "/api/review/erasure/retry")).toBe(true));
  });

  it("hides the witness group from a reader who may not witness: its wrapper alone draws nothing (Night QA 2)", async () => {
    serve("reader", { held: [HELD] });
    renderReview();
    await screen.findByTestId("desk-group-connector");
    await waitFor(() => expect(screen.getByTestId("desk-group-witness").hidden).toBe(true));
  });

  for (const [how, address] of [
    ["#group-connector", "/governance/work#group-connector"],
    ["?focus=group-connector, which every old Held address carries", "/governance/work?focus=group-connector"],
  ] as const) {
    it(`lands on the connector's group from ${how}, waiting for the group that draws after its own read (Night QA 2)`, async () => {
      const scrolled: string[] = [];
      const was = Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView = function (this: Element) {
        scrolled.push(this.id);
      };
      window.history.replaceState(null, "", address);
      try {
        serve("reader", { held: [HELD], slowConnector: true });
        renderReview();
        await screen.findByTestId("desk-group-connector");
        await waitFor(() => expect(scrolled).toContain("group-connector"));
        // Once, not on every read after.
        expect(scrolled.filter((x) => x === "group-connector")).toHaveLength(1);
      } finally {
        Element.prototype.scrollIntoView = was;
        window.history.replaceState(null, "", "/");
      }
    });
  }
});
