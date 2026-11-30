// @vitest-environment jsdom
/** Admin search lands on one person with `?player=<name>` (QA pass 8, P8-1): the roster opens filtered to that name. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me", role: "founder" }, loading: false }) }));

import PlayersTab from "./PlayersTab";

const PLAYERS = [
  { id: "a", name: "Wren Welcomer", email: "wren@village.test", handle: null, role: "member", paths: [], joinedAt: "2026-11-01T00:00:00Z", balance: 0, stageComputed: "s1", stageGranted: null },
  { id: "b", name: "Omar Okafor", email: "omar@village.test", handle: null, role: "member", paths: [], joinedAt: "2026-11-02T00:00:00Z", balance: 0, stageComputed: "s1", stageGranted: null },
];

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = String(url);
    const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
    if (u.endsWith("/admin/players")) return ok(PLAYERS);
    if (u.endsWith("/game/config")) return ok({ stages: [{ id: "s1", name: "Seed" }], paths: [] });
    if (u.endsWith("/game/mechanics")) return ok({ gameStart: { started: true } });
    return { ok: false, status: 404, json: async () => ({}) };
  }));
});
afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/admin");
  vi.unstubAllGlobals();
});

describe("the Players page opened by search", () => {
  it("shows only the person named in the address", async () => {
    window.history.replaceState({}, "", "/admin?tab=players&player=Wren%20Welcomer");
    render(<PlayersTab password="pw" />);
    expect(await screen.findByLabelText("Select Wren Welcomer")).toBeTruthy();
    expect(screen.queryByLabelText("Select Omar Okafor")).toBeNull();
  });

  it("follows a second search while the page is open", async () => {
    window.history.replaceState({}, "", "/admin?tab=players");
    render(<PlayersTab password="pw" />);
    expect(await screen.findByLabelText("Select Omar Okafor")).toBeTruthy();
    await act(async () => {
      window.history.pushState({}, "", "/admin?tab=players&player=Omar%20Okafor");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.queryByLabelText("Select Wren Welcomer")).toBeNull();
    expect(screen.getByLabelText("Select Omar Okafor")).toBeTruthy();
  });
});
