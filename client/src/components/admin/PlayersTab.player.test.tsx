// @vitest-environment jsdom
/** Admin search lands on one person with `?player=<name>` (QA pass 8, P8-1): the roster opens filtered to that name. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me", role: "founder" }, loading: false }) }));

import PlayersTab from "./PlayersTab";

const rowOf = (name: RegExp) => screen.queryByRole("button", { name });

const PLAYERS = [
  { id: "z", name: "Aster (agent)", email: "aster@village.test", handle: null, role: "admin", paths: [], joinedAt: "2026-11-03T00:00:00Z", balance: 0, stageComputed: "s1", stageGranted: null },
  { id: "a", name: "Wren Welcomer", email: "wren@village.test", handle: null, role: "member", paths: [], joinedAt: "2026-11-01T00:00:00Z", balance: 0, stageComputed: "s1", stageGranted: null },
  { id: "b", name: "Omar Okafor", email: "omar@village.test", handle: null, role: "member", paths: [], joinedAt: "2026-11-02T00:00:00Z", balance: 0, stageComputed: "s1", stageGranted: null },
];

let asked: string[] = [];
let puts: Array<{ url: string; body: unknown }> = [];
let listsFail = false;
beforeEach(() => {
  asked = [];
  puts = [];
  listsFail = false;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    asked.push(String(url));
    const u = String(url);
    const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
    if (init?.method === "PUT") { puts.push({ url: u, body: JSON.parse(String(init.body)) }); return ok({ ok: true }); }
    if (u.endsWith("/admin/players")) return ok(PLAYERS);
    if (u.endsWith("/admin/agent-accounts")) return ok({ agents: ["z"] });
    if (u.endsWith("/admin/agent-admin-paths")) return ok({ document: { paths: [] }, shipped: { paths: [] }, edited: false, alwaysAPerson: [] });
    if (u.endsWith("/admin/letter-drafts")) return ok({ letters: [] });
    if (u.endsWith("/admin/member-tasks/access")) return listsFail ? { ok: false, status: 500, json: async () => ({}) } : ok({ on: ["a"] });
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
    expect(await screen.findByRole("button", { name: /Wren Welcomer/ })).toBeTruthy();
    expect(rowOf(/Omar Okafor/)).toBeNull();
    // The one person found opens by themselves.
    expect(screen.getByLabelText("Access for Wren Welcomer")).toBeTruthy();
  });

  it("follows a second search while the page is open", async () => {
    window.history.replaceState({}, "", "/admin?tab=players");
    render(<PlayersTab password="pw" />);
    expect(await screen.findByRole("button", { name: /Omar Okafor/ })).toBeTruthy();
    await act(async () => {
      window.history.pushState({}, "", "/admin?tab=players&player=Omar%20Okafor");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(rowOf(/Wren Welcomer/)).toBeNull();
    expect(rowOf(/Omar Okafor/)).toBeTruthy();
  });
});

describe("the people come first (the lead, 24 Dec 2026)", () => {
  const open = async (search = "/admin?tab=players") => {
    window.history.replaceState({}, "", search);
    render(<PlayersTab password="pw" />);
    await screen.findByRole("button", { name: /Omar Okafor/ });
    await waitFor(() => expect(screen.getByText("2 people, 1 agent")).toBeTruthy());
  };
  const before = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it("draws the search, then one row a person by name, the agents after them, and the folds last", async () => {
    await open();
    const names = Array.from(document.querySelectorAll("[data-player]")).map((e) => e.getAttribute("data-player"));
    expect(names).toEqual(["b", "a", "z"]);
    const row = rowOf(/Omar Okafor/)!;
    expect(before(screen.getByRole("searchbox"), row)).toBe(true);
    for (const fold of [/^Task lists and Organisational Memory/, /^How to read this page/, /^Agents/]) {
      expect(before(rowOf(/Aster/)!, rowOf(fold)!)).toBe(true);
      expect(rowOf(fold)!.getAttribute("aria-expanded")).toBe("false");
    }
    expect(within(rowOf(/Aster/)!).getByText("Agent")).toBeTruthy();
    // Nothing about one person is drawn, and no fold has read its own routes.
    expect(screen.queryByLabelText(/^Access for/)).toBeNull();
    expect(asked.some((u) => /agent-admin-paths|member-tasks\/bridge/.test(u))).toBe(false);
  });

  it("opens the one person a search leaves, a press closes them, and a new search opens again", async () => {
    await open();
    const type = (value: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
    type("oma");
    expect(screen.getByLabelText("Access for Omar Okafor")).toBeTruthy();
    fireEvent.click(rowOf(/Omar Okafor/)!);
    expect(screen.queryByLabelText("Access for Omar Okafor")).toBeNull();
    type("wre");
    expect(screen.getByLabelText("Access for Wren Welcomer")).toBeTruthy();
    type("village");
    expect(screen.queryByLabelText(/^Access for/)).toBeNull();
  });

  it("picks several only when asked, and stopping clears them", async () => {
    await open();
    expect(screen.queryByLabelText("Select Omar Okafor")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Select" }));
    fireEvent.click(screen.getByLabelText("Select Omar Okafor"));
    expect(screen.getByRole("region", { name: "Grant a stage to the selected players" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("region", { name: "Grant a stage to the selected players" })).toBeNull();
  });

  it("reads the task list tools only once their fold is opened", async () => {
    await open();
    fireEvent.click(rowOf(/^Task lists and Organisational Memory/)!);
    expect(await screen.findByText("Bring in tasks from Organisational Memory")).toBeTruthy();
    expect(asked.some((u) => u.endsWith("/admin/member-tasks/bridge"))).toBe(true);
  });

  it("turns one person's task list off from their own card", async () => {
    await open();
    fireEvent.click(rowOf(/Wren Welcomer/)!);
    const list = screen.getByRole("region", { name: "Wren Welcomer's task list" });
    expect(list.textContent).toContain("List on");
    fireEvent.click(within(list).getByRole("button", { name: "Turn off" }));
    await waitFor(() => expect(list.textContent).toContain("List off"));
    expect(puts).toEqual([{ url: "/api/admin/member-tasks/access/a", body: { on: false } }]);
  });

  it("says so when the lists could not be read, and offers no switch that would guess", async () => {
    listsFail = true;
    await open();
    fireEvent.click(rowOf(/Wren Welcomer/)!);
    const list = screen.getByRole("region", { name: "Wren Welcomer's task list" });
    await waitFor(() => expect(list.textContent).toContain("Could not read whose lists are on."));
    expect((within(list).getByRole("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it.each(["z", "full-access", "letters"])("an address that names %s opens the agents' fold", async (agent) => {
    await open(`/admin?tab=players&agent=${agent}`);
    expect(rowOf(/^Agents/)!.getAttribute("aria-expanded")).toBe("true");
    expect(await screen.findByRole("region", { name: "Agent accounts" })).toBeTruthy();
    if (agent === "letters") await waitFor(() => expect(document.activeElement?.id).toBe("agent-account-letters"));
  });

  it("puts the cursor in the search with a mouse on a wide screen, and never on a touch screen", async () => {
    const mouse = (yes: boolean) => vi.stubGlobal("matchMedia", (media: string) => ({ matches: yes && media.includes("hover: hover"), media, addEventListener: () => {}, removeEventListener: () => {} }));
    mouse(true);
    await open();
    expect(document.activeElement).toBe(screen.getByRole("searchbox"));
    cleanup();
    mouse(false);
    await open();
    expect(document.activeElement).toBe(document.body);
  });
});
