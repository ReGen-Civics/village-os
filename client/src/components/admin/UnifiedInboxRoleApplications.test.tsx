// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import UnifiedInbox from "./UnifiedInbox";

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, "", "/admin?tab=home");
});

/** Every list the inbox reads, empty and answered, except the paths in `lost`, which are refused. */
function lists(lost: string[] = [], over: Record<string, unknown> = {}) {
  const empty: Record<string, unknown> = { "/admin/open-proposals": { proposals: [] }, "/governance/role-applications": { applications: [] }, "/admin/submissions": [], "/admin/feedback": { items: [] }, "/admin/member-tasks/bridge": { review: [] }, "/admin/quest-claims": [], ...over };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const path = Object.keys(empty).find((p) => String(url).endsWith(p));
    if (!path || lost.includes(path)) return { ok: false, status: 403, json: async () => ({ error: "forbidden" }) };
    return { ok: true, json: async () => empty[path] };
  }));
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("inbox role applications", () => {
  it("shows waiting role applications as an open section, whichever view is chosen", async () => {
    localStorage.setItem("admin.inboxView", "feedback");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const u = String(url);
      if (u.endsWith("/admin/open-proposals")) return { ok: true, json: async () => ({ links: [], proposals: [{ id: "op1", name: "Graham", roles: [{ name: "Legal, Finance & Structure Steward (Anchor Circle)" }], confirmedAt: "2026-11-16T10:05:00Z" }] }) };
      if (u.endsWith("/submissions")) return { ok: true, json: async () => [] };
      return { ok: true, json: async () => ({}) };
    }));
    const { container } = render(<UnifiedInbox password="tok" onOpen={vi.fn()} />);
    expect(await screen.findByText("1 role application is waiting.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Role proposals" })).toBeTruthy();
    expect(screen.getByText("Graham").closest("a")?.getAttribute("href")).toBe("/open-proposals/op1");
    expect(container.querySelector("details")).toBeNull();
  });

  it("draws no section when nothing waits", async () => {
    lists();
    render(<UnifiedInbox password="tok" onOpen={vi.fn()} />);
    expect(await screen.findByText("Nothing in this view.")).toBeTruthy();
    expect(screen.queryByText(/role application/)).toBeNull();
    expect(screen.queryByText(/did not load/i)).toBeNull();
  });
});

describe("a list that did not load is said, never drawn as empty (X5)", () => {
  it("names the refused lists, keeps the rows that loaded, and reads again on a press", async () => {
    lists(["/admin/feedback", "/admin/member-tasks/bridge"], { "/admin/submissions": [{ id: "s1", type: "visit", status: "new", data: { name: "TEST Ana" } }] });
    render(<UnifiedInbox password="tok" onOpen={vi.fn()} />);
    expect(await screen.findByText("Did not load: Feedback, Sera tasks. More may be waiting there.")).toBeTruthy();
    expect(screen.getByText(/TEST Ana/)).toBeTruthy();
    // A view whose own list loaded says nothing about the others; a view whose list did not load never says it is empty.
    await userEvent.click(screen.getByRole("button", { name: "Requests" }));
    expect(screen.queryByText(/Did not load/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Feedback" }));
    expect(screen.getByText("Did not load: Feedback. More may be waiting there.")).toBeTruthy();
    expect(screen.queryByText("Nothing in this view.")).toBeNull();
    lists();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Nothing in this view.")).toBeTruthy();
    expect(screen.queryByText(/Did not load/)).toBeNull();
  });

  it("quest work that did not load counts as requests, and refused role proposals are said above", async () => {
    lists(["/admin/quest-claims", "/admin/open-proposals", "/governance/role-applications"]);
    render(<UnifiedInbox password="tok" onOpen={vi.fn()} />);
    expect(await screen.findByText("Did not load: Requests. More may be waiting there.")).toBeTruthy();
    expect(screen.getByText("Role proposals did not load.")).toBeTruthy();
  });
});
