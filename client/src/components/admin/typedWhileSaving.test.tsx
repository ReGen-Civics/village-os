// @vitest-environment jsdom
/**
 * THE BOXES STAY OPEN WHILE A SAVE IS ON ITS WAY, AND WHAT IS TYPED THEN STAYS.
 *
 * Every panel here used to set its draft to what it had sent, or drop every
 * draft that did not fail, the moment the answer came. Words typed in between
 * vanished while the bar said "Saved". Each case holds the answer back, types
 * more, lets the answer come, and then saves again: the later words are still
 * in the box, still counted, and the second save sends them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { resetUnsavedForTests, unsavedCount } from "@/lib/unsavedChanges";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "me", role: "founder" }, loading: false }) }));

import ContentEditorTab from "./ContentEditorTab";
import { CategoryListEditor } from "./ModuleConfigPanels";
import { OrgChartTab } from "./OrgChartTab";
import PagesEditor from "./pages/PagesEditor";
import PlayersTab from "./PlayersTab";
import PurposeStatementPanel from "./PurposeStatementPanel";

let puts: { path: string; body: any }[];
/** Lets the save that is waiting be answered. */
let release: () => void;
let get: (path: string) => unknown;
/** What a write does to the village, and what it answers. */
let land: (path: string, body: any) => unknown;

beforeEach(() => {
  puts = [];
  get = () => undefined;
  land = () => ({ success: true });
  window.history.replaceState({}, "", "/admin");
  window.scrollTo = vi.fn() as any;
  vi.stubGlobal("fetch", vi.fn(async (url: any, init?: any) => {
    const path = String(url).replace(/^.*\/api/, "");
    if (init?.method === "PUT") {
      const body = JSON.parse(init.body);
      puts.push({ path, body });
      await new Promise<void>((r) => { release = r; });
      return new Response(JSON.stringify(land(path, body)), { status: 200 });
    }
    const found = get(path);
    return new Response(JSON.stringify(found ?? {}), { status: found === undefined ? 404 : 200 });
  }));
});
afterEach(() => { cleanup(); resetUnsavedForTests(); vi.unstubAllGlobals(); });

const press = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Save( all)?$/ })); }); };
const answer = async () => { await act(async () => { release(); await new Promise((r) => setTimeout(r, 0)); }); };
const type = (el: Element, value: string) => fireEvent.change(el, { target: { value } });
/** The bar holds one change and says the rest landed. */
const oneWaits = async () => {
  await waitFor(() => expect(unsavedCount()).toBe(1));
  expect(screen.getByText("1 change not saved yet")).toBeTruthy();
  expect(screen.getByText("The rest is saved.")).toBeTruthy();
};

describe("typed while a save is on its way", () => {
  it("Pages keeps the later words and the next save sends them", async () => {
    get = (p) => (p === "/admin/content" ? {} : undefined);
    render(<PagesEditor password="pw" />);
    type(await screen.findByLabelText("Headline"), "A valley");
    await press();
    type(screen.getByLabelText("Headline"), "A valley that remembers");
    await answer();
    expect((screen.getByLabelText("Headline") as HTMLInputElement).value).toBe("A valley that remembers");
    await oneWaits();
    await press();
    expect(puts.map((p) => p.body)).toEqual([{ hero: { headline: "A valley" } }, { hero: { headline: "A valley that remembers" } }]);
    await answer();
    await waitFor(() => expect(unsavedCount()).toBe(0));
  });

  it("the content editor keeps the later words and the next save sends them", async () => {
    get = (p) => (p === "/content/covenant" ? { opening: "Old" } : undefined);
    render(<ContentEditorTab password="pw" sectionKey="covenant" sectionLabel="Covenant" />);
    const box = () => document.getElementById("content-raw-json") as HTMLTextAreaElement;
    await waitFor(() => expect(box()?.value).toContain("Old"));
    type(box(), JSON.stringify({ opening: "New" }));
    await press();
    type(box(), JSON.stringify({ opening: "New and more" }));
    await answer();
    expect(JSON.parse(box().value)).toEqual({ opening: "New and more" });
    await oneWaits();
    await press();
    expect(puts.map((p) => p.body)).toEqual([{ opening: "New" }, { opening: "New and more" }]);
    await answer();
    await waitFor(() => expect(unsavedCount()).toBe(0));
  });

  it("the org chart keeps a role begun during the save of its circle", async () => {
    const circle = { id: "c-land", name: "Land Circle", status: "active", purpose: "", isExample: false };
    const role = { id: "r-water", name: "Water Steward", circleId: "c-land", seats: 1, state: "open", holders: [], holderCount: 0, accountabilities: [] };
    get = (p) => (p.startsWith("/org/seat-claims") || p.includes("expiring") || p === "/admin/players" ? [] : /^\/org(\?|$)/.test(p) ? { circles: [circle], roles: [role] } : undefined);
    land = (p, body) => { Object.assign(p.endsWith("c-land") ? circle : role, body); return { ok: true }; };
    window.history.replaceState({}, "", "/admin?tab=org-chart&circle=c-land");
    render(<OrgChartTab password="pw" />);
    type(await screen.findByLabelText("Circle name"), "Land and Water");
    await press();
    fireEvent.click(screen.getByRole("link", { name: /Water Steward/ }));
    type(screen.getByLabelText("Why this role matters"), "The spring.");
    await answer();
    expect((screen.getByLabelText("Why this role matters") as HTMLTextAreaElement).value).toBe("The spring.");
    await oneWaits();
    await press();
    expect(puts.map((p) => p.path)).toEqual(["/admin/circles/c-land", "/admin/org/roles/r-water"]);
    expect(puts[1].body.whyItMatters).toBe("The spring.");
    await answer();
    await waitFor(() => expect(unsavedCount()).toBe(0));
  });

  it("Players keeps a change begun on another person, and a second part of the same one", async () => {
    const person = (id: string, name: string) => ({ id, name, email: `${id}@village.test`, handle: null, role: "member", paths: [], joinedAt: "2026-11-01T00:00:00Z", balance: 0, stageComputed: "s1", stageGranted: null as string | null });
    const players = [person("a", "Ada"), person("b", "Bea")];
    get = (p) => (p === "/admin/players" ? players : p === "/game/config" ? { stages: [{ id: "s1", name: "Seed" }, { id: "s2", name: "Sprout" }], paths: [] } : p === "/game/mechanics" ? { gameStart: { started: true } } : undefined);
    land = (p, body) => {
      const who = players.find((x) => p.includes(`/${x.id}/`))!;
      if (p.endsWith("/role")) who.role = body.role; else who.stageGranted = body.stageId;
      return { success: true };
    };
    const card = async (name: string) => {
      const row = await screen.findByRole("button", { name: new RegExp(`^.?${name}`) });
      if (row.getAttribute("aria-expanded") !== "true") fireEvent.click(row);
      return within(row.closest("article")!);
    };
    render(<PlayersTab password="pw" />);
    type((await card("Ada")).getByLabelText("Access for Ada"), "admin");
    await press();
    fireEvent.click((await card("Ada")).getByLabelText("Sprout"));
    type((await card("Bea")).getByLabelText("Access for Bea"), "admin");
    await answer();
    await waitFor(() => expect(unsavedCount()).toBe(2));
    await press();
    await answer();
    await answer();
    await waitFor(() => expect(unsavedCount()).toBe(0));
    expect(puts).toEqual([
      { path: "/admin/users/a/role", body: { role: "admin" } },
      { path: "/admin/players/a/stage", body: { stageId: "s2" } },
      { path: "/admin/users/b/role", body: { role: "admin" } },
    ]);
  });

  it("a module's settings keep the later words, and lock the id that was stored", async () => {
    const config = { categories: [{ id: "life", label: "Life", sortOrder: 1 }] };
    get = (p) => (p === "/admin/modules" ? { modules: [{ id: "forum", config, lifecycle: "members" }] } : undefined);
    land = (_p, body) => { Object.assign(config, body.config); return { config: body.config }; };
    render(<CategoryListEditor moduleId="forum" moduleName="Forum" password="pw" title="Forum categories" blurb="" icon={null} />);
    await screen.findByDisplayValue("Life");
    fireEvent.click(screen.getByRole("button", { name: "Add a category" }));
    const openIds = () => (screen.getAllByLabelText("Id") as HTMLInputElement[]).filter((el) => !el.disabled);
    type(openIds()[0], "land");
    type(screen.getAllByLabelText("What people read")[1], "Land");
    await press();
    await waitFor(() => expect(puts).toHaveLength(1));
    type(screen.getAllByLabelText("What people read")[1], "Land and water");
    await answer();
    expect(screen.getByDisplayValue("Land and water")).toBeTruthy();
    expect(puts[0].body.config.categories[1]).toMatchObject({ id: "land", label: "Land" });
    expect(openIds()).toEqual([]);
    await oneWaits();
  });

  it("a category begun during a save stays open, though its id so far reads like another's", async () => {
    const config = { categories: [{ id: "events", label: "Events", sortOrder: 1 }] };
    get = (p) => (p === "/admin/modules" ? { modules: [{ id: "forum", config, lifecycle: "members" }] } : undefined);
    land = (_p, body) => { Object.assign(config, body.config); return { config: body.config }; };
    render(<CategoryListEditor moduleId="forum" moduleName="Forum" password="pw" title="Forum categories" blurb="" icon={null} />);
    type(await screen.findByDisplayValue("Events"), "All events");
    await press();
    await waitFor(() => expect(puts).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Add a category" }));
    const openIds = () => (screen.getAllByLabelText("Id") as HTMLInputElement[]).filter((el) => !el.disabled);
    type(openIds()[0], "events");
    await answer();
    expect(openIds()).toHaveLength(1);
    type(openIds()[0], "events-2");
    expect(screen.getByDisplayValue("events-2")).toBeTruthy();
  });

  it("a panel that reads again after its save keeps the later words", async () => {
    let statement = "Old";
    get = (p) => (p === "/admin/purpose" ? { statement, founderHoldsPen: true } : undefined);
    land = (_p, body) => { statement = body.statement; return { success: true }; };
    render(<PurposeStatementPanel password="pw" />);
    type(await screen.findByDisplayValue("Old"), "New");
    await press();
    type(screen.getByDisplayValue("New"), "New and more");
    await answer();
    expect(screen.getByDisplayValue("New and more")).toBeTruthy();
    await oneWaits();
  });
});
