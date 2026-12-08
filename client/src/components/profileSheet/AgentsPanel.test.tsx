// @vitest-environment jsdom
/**
 * The sheet's Agents tab reads the Macaw Nest's own two routes: the summary and the acts. With an agent it draws the
 * three figures and every act, the first page and then Show all paging through the rest; with none, one line on how to start. Either way one door to /nest.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Router } from "wouter";

const gameFetch = vi.fn();
vi.mock("@/lib/gameApi", () => ({ authToken: () => "t", gameFetch: (...a: unknown[]) => gameFetch(...a) }));

import AgentsPanel from "./AgentsPanel";

const reply = (status: number, body: unknown) => Promise.resolve({ ok: status < 300, status, json: async () => body });
const answer = (summary: unknown, acts: unknown, actsStatus = 200) =>
  gameFetch.mockImplementation((url: string) =>
    url === "/api/me/nest/summary" ? reply(200, summary) : url.startsWith("/api/agent/nest/acts") ? reply(actsStatus, acts) : reply(404, {}),
  );
const view = () => render(<Router><AgentsPanel /></Router>);

afterEach(() => {
  cleanup();
  gameFetch.mockReset();
});

describe("the Agents tab", () => {
  it("draws the summary and the newest acts, off the Nest's own routes, with one door to the Nest", async () => {
    answer({ setUp: true, connected: true, liveTokens: 2, waiting: 3 }, { acts: [{ id: "a1", what: "Drafted your moon recap", at: "2026-12-08T10:00:00Z" }] });
    view();
    expect(await screen.findByText("Connected")).toBeTruthy();
    expect(screen.getByText("2").nextSibling?.textContent).toBe("tokens live");
    expect(screen.getByText("3").nextSibling?.textContent).toBe("waiting for your yes");
    expect(await screen.findByText("Drafted your moon recap")).toBeTruthy();
    expect(gameFetch).toHaveBeenCalledWith("/api/agent/nest/acts?limit=20");
    // One page and no more: no Show all.
    expect(screen.queryByRole("button", { name: "Show all" })).toBeNull();
    expect(screen.getByRole("link", { name: /Open the Macaw Nest/ }).getAttribute("href")).toBe("/nest");
  });

  it("shows every act: Show all pages through next, in place, until it is null", async () => {
    const act = (id: string, what: string) => ({ id, what, at: "2026-12-08T10:00:00Z" });
    gameFetch.mockImplementation((url: string) => {
      if (url === "/api/me/nest/summary") return reply(200, { setUp: true, connected: true, liveTokens: 1, waiting: 0 });
      if (!url.startsWith("/api/agent/nest/acts")) return reply(404, {});
      if (url.includes("before=c2")) return reply(200, { acts: [act("a3", "Third act")], next: null });
      if (url.includes("before=c1")) return reply(200, { acts: [act("a2", "Second act")], next: "c2" });
      return reply(200, { acts: [act("a1", "First act")], next: "c1" });
    });
    view();
    expect(await screen.findByText("First act")).toBeTruthy();
    expect(screen.queryByText("Second act")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(await screen.findByText("Third act")).toBeTruthy();
    expect(screen.getByText("Second act")).toBeTruthy();
    expect(gameFetch).toHaveBeenCalledWith("/api/agent/nest/acts?limit=200&before=c1");
    expect(gameFetch).toHaveBeenCalledWith("/api/agent/nest/acts?limit=200&before=c2");
    // In order, newest first, and the button goes once the list is whole.
    expect(Array.from(document.querySelectorAll("[data-agents-acts] li")).map((li) => li.textContent?.slice(0, 5))).toEqual(["First", "Secon", "Third"]);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Show all" })).toBeNull());
  });

  it("says how to start when no agent is set up, and lists no acts", async () => {
    answer({ setUp: false, connected: false, liveTokens: 0, waiting: 0 }, { acts: [] });
    view();
    expect(await screen.findByRole("heading", { name: "No agent set up yet" })).toBeTruthy();
    expect(document.querySelector("[data-agents-setup]")).not.toBeNull();
    expect(document.querySelector("[data-agents-summary]")).toBeNull();
    expect(screen.getByRole("link", { name: /Open the Macaw Nest/ })).toBeTruthy();
  });

  it("says a failed list failed, and keeps the summary", async () => {
    answer({ setUp: true, connected: false, liveTokens: 1, waiting: 0 }, {}, 500);
    view();
    expect(await screen.findByText(/This list did not load/)).toBeTruthy();
    expect(screen.getByText("Not yet")).toBeTruthy();
  });
});
