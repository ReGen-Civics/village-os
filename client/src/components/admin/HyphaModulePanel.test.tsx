// @vitest-environment jsdom
/** The module's setup: how each part stands, what opening one draws, and a choice the server refuses. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { HyphaPart, HyphaParts } from "@shared/hyphaParts";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/hypha/parts/LaunchPart", () => ({ default: () => <p>Launch screen</p> }));
vi.mock("@/components/hypha/parts/TokensPart", () => ({ default: () => <p>Tokens screen</p> }));
vi.mock("@/components/hypha/parts/DecisionsPart", () => ({ default: () => <p>Decisions screen</p> }));
vi.mock("@/components/hypha/parts/PeoplePart", () => ({ default: () => <p>People screen</p> }));
vi.mock("@/components/hypha/parts/BooksPart", () => ({ default: () => <p>Books screen</p> }));
vi.mock("@/components/hypha/parts/SignalsPart", () => ({ default: () => <p>Signals screen</p> }));
vi.mock("@/components/hypha/parts/AutomaticPart", () => ({ default: () => <p>Automatic screen</p> }));

import HyphaModulePanel, { HYPHA_PANEL_KEYS } from "./HyphaModulePanel";

const QUIET: HyphaPart[] = [
  { id: "tokens", choice: "village", needs: [] }, { id: "decisions", choice: "village", needs: [] }, { id: "people", choice: "off", needs: [] },
  { id: "books", choice: "off", needs: [] }, { id: "signals", choice: "off", needs: [] }, { id: "automatic", choice: "people", needs: [] },
];
const view = (over: Partial<HyphaParts> = {}, ...parts: HyphaPart[]): HyphaParts =>
  ({ moduleOn: true, open: true, spaceSlug: null, ...over, parts: QUIET.map((p) => parts.find((o) => o.id === p.id) ?? p) });
const VARS = [
  { key: "hypha.bridge_mode", value: "off" }, { key: "hypha.bridge_paused", value: "false" }, { key: "hypha.people", value: "off" },
  { key: "hypha.seal", value: "off" }, { key: "hypha.signals", value: "off" }, { key: "hypha.delivery", value: "people" },
];

let answer: HyphaParts | null;
let puts: Array<{ url: string; value: string }>;
let put: () => { status: number; body: any };
beforeEach(() => {
  answer = view();
  puts = [];
  put = () => ({ status: 200, body: {} });
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") {
      puts.push({ url: String(url), value: JSON.parse(String(init.body)).value });
      const a = put();
      return { ok: a.status < 400, status: a.status, json: async () => a.body };
    }
    if (String(url).endsWith("/admin/hypha/parts") && answer) return { ok: true, status: 200, json: async () => answer };
    return { ok: false, status: 404, json: async () => ({}) };
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const onSaved = vi.fn();
const draw = () => render(<HyphaModulePanel password="secret" vars={VARS} onVariableSaved={onSaved} />);
const section = (id: string) => document.querySelector<HTMLElement>(`[data-section="${id}"]`)!;
const openPart = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("HyphaModulePanel", () => {
  it("says nothing is used until somebody chooses, and keeps every part closed", async () => {
    draw();
    await screen.findByText(/^Nothing yet\./);
    expect(document.querySelectorAll("[data-section]")).toHaveLength(8);
    expect(document.querySelectorAll("[data-state]")).toHaveLength(0);
    expect(screen.queryByText("Tokens screen")).toBeNull();
  });

  it("says what each used part stands at, and what it waits for once opened", async () => {
    answer = view({ spaceSlug: "river" }, { id: "tokens", choice: "both", needs: ["link", "live"] }, { id: "books", choice: "on", needs: [] });
    draw();
    await screen.findByText("Parts in use: 2. Not ready yet: 1.");
    expect(within(section("tokens")).getByText("Both places")).toBeInTheDocument();
    expect(within(section("tokens")).getByText("Not ready yet")).toBeInTheDocument();
    expect(within(section("books")).getByText("Working")).toBeInTheDocument();
    expect(within(section("launch")).getByText("river")).toBeInTheDocument();
    openPart(/^Tokens/);
    await screen.findByText("Tokens screen");
    expect(within(section("tokens")).getByText("A token made on Hypha and linked below.")).toBeInTheDocument();
  });

  it("never says Working while the module is off", async () => {
    answer = view({ moduleOn: false }, { id: "books", choice: "on", needs: [] });
    draw();
    await screen.findByText(/The module is off, so no part does anything yet/);
    expect(screen.queryByText("Working")).toBeNull();
  });

  it("never says Working for a part that waits until members are let in", async () => {
    answer = view({ moduleOn: true, open: false }, { id: "tokens", choice: "hypha", needs: [] }, { id: "decisions", choice: "both", needs: [] }, { id: "signals", choice: "on", needs: [] });
    draw();
    await screen.findByText(/Members are not let into the module yet, so nothing is posted/);
    expect(screen.queryByText("Working")).toBeNull();
    expect(screen.getAllByText("Ready. Members are not let in yet")).toHaveLength(3);
  });

  it("opens one part at a time and draws only that one", async () => {
    draw();
    openPart(/^Books/);
    await screen.findByText("Books screen");
    openPart(/^Signals/);
    await screen.findByText("Signals screen");
    expect(screen.queryByText("Books screen")).toBeNull();
    openPart(/^Signals/);
    expect(screen.queryByText("Signals screen")).toBeNull();
  });

  it("saves a choice as one setting, reads again and tells the page", async () => {
    draw();
    await screen.findByText(/^Nothing yet\./);
    openPart(/^Books/);
    answer = view({}, { id: "books", choice: "on", needs: [] });
    const heard = vi.fn();
    window.addEventListener("module:saved", heard);
    fireEvent.click(within(section("books")).getByRole("radio", { name: /^On/ }));
    await screen.findByText("Parts in use: 1.");
    expect(puts).toEqual([{ url: expect.stringMatching(/\/admin\/variables\/hypha\.seal$/), value: "on" }]);
    expect(onSaved).toHaveBeenCalled();
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener("module:saved", heard);
  });

  it("shows the server's reason for a refusal beside the choice, and the way to propose when the village decides", async () => {
    put = () => ({ status: 409, body: { error: "x", message: "Nothing is ready for automatic delivery." } });
    draw();
    openPart(/^Automatic/);
    fireEvent.click(within(section("automatic")).getByRole("radio", { name: /^Automatic/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Nothing is ready for automatic delivery.");
    put = () => ({ status: 403, body: { error: "x", message: "The village decides this now.", proposeInstead: true } });
    fireEvent.click(within(section("automatic")).getByRole("radio", { name: /^Automatic/ }));
    await waitFor(() => expect(document.querySelector('[data-propose-instead="hypha.delivery"]')).not.toBeNull());
  });

  it("still opens every part when the answer does not come", async () => {
    answer = null;
    draw();
    await screen.findByText(/didn't load/);
    expect(document.querySelectorAll("[data-state]")).toHaveLength(0);
    openPart(/^Launch on Hypha/);
    await screen.findByText("Launch screen");
  });

  it.each([["hypha.decisions_confirm", "Decisions screen"], ["hypha.space_id", "Launch screen"], ["hypha.bridge_mode", "Tokens screen"]])("opens the part that holds %s when a link names it", async (key, screenOf) => {
    const at = (focusKey: string | null) => <HyphaModulePanel password="secret" vars={VARS} onVariableSaved={onSaved} focusKey={focusKey} />;
    const { rerender } = render(at(key));
    await screen.findByText(screenOf);
    // The page lets go of the link once it has landed, and what it opened stays open.
    rerender(at(null));
    expect(screen.getByText(screenOf)).toBeInTheDocument();
  });

  it("opens nothing for a link to a setting it does not hold", () => {
    render(<HyphaModulePanel password="secret" vars={VARS} onVariableSaved={onSaved} focusKey="hypha.oauth_issuer" />);
    expect(document.querySelector('[aria-expanded="true"]')).toBeNull();
  });

  it("gives every setting it holds one place a link can land, with a button to focus", async () => {
    draw();
    for (const key of HYPHA_PANEL_KEYS) {
      expect(document.querySelectorAll(`[id="module-setting-${key}"]`), key).toHaveLength(1);
      expect(document.getElementById(`module-setting-${key}`)!.querySelector("button"), key).not.toBeNull();
    }
  });
});
