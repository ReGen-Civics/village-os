// @vitest-environment jsdom
/**
 * FIND LISTS EVERY PAGE BEFORE A WORD IS TYPED, grouped by its place, so a page a person knows is one press after Find.
 * The garden hands over its places (placeIndex.ts); outside it the menu's own groups stand in. By keyboard and by touch.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { navGroups } from "../adminNavGroups";
import AdminSearch, { FindDoor } from "./AdminSearch";
import { placeGroups, setPlaces, type PlaceFind } from "./placeIndex";
import { RECENT_KEY } from "./adminSearchModel";

const PLACES: PlaceFind[] = [
  { key: "fire", name: "The Fire", platformName: "The Fire", holds: "", door: "/admin?place=fire&view=today", views: [{ key: "today", label: "Today", href: "/admin?place=fire&view=today" }], rooms: [{ key: "reports", label: "Reports", href: "/admin?tab=reports" }] },
  { key: "store", name: "Our Purse", platformName: "The Store", holds: "", door: "/admin?place=store&view=now", views: [{ key: "now", label: "Now", href: "/admin?place=store&view=now" }], rooms: [{ key: "ledger", label: "Ledger", href: "/admin?tab=ledger" }, { key: "tokens", label: "Tokens", href: "/admin?tab=tokens" }] },
];
let coarse = false;

beforeEach(() => {
  localStorage.clear();
  coarse = false;
  window.history.replaceState({}, "", "/admin?tab=ledger");
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ entries: [] }), { status: 200 })));
  window.matchMedia = ((q: string) => ({ matches: q.includes("coarse") && coarse, media: q, addEventListener: () => {}, removeEventListener: () => {} })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  act(() => setPlaces([]));
  vi.unstubAllGlobals();
});

const open = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Search Admin" }));
  return screen.getByRole("dialog", { name: "Search Admin" });
};
const address = () => window.location.pathname + window.location.search;
const chosen = () => screen.getByRole("option", { selected: true }).textContent;

describe("Find, before a word is typed", () => {
  it("lists every page under its place's own name, and one press opens it", async () => {
    act(() => setPlaces(PLACES));
    render(<AdminSearch password="pw" groups={navGroups(true)} />);
    const dialog = await open();
    const purse = within(dialog).getByRole("group", { name: "Our Purse" });
    expect(within(purse).getAllByRole("option").map((o) => o.textContent)).toEqual(["Now", "Ledger", "Tokens"]);
    expect(within(dialog).getAllByRole("group")).toHaveLength(2);
    // The page open now is marked.
    expect(within(purse).getByRole("option", { name: "Ledger" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(purse).getByRole("option", { name: "Tokens" }));
    expect(address()).toBe("/admin?tab=tokens");
    expect(screen.queryByRole("dialog")).toBeNull();
    // And it is the first of the recent places next time.
    expect(JSON.parse(localStorage.getItem(RECENT_KEY)!)[0].href).toBe("/admin?tab=tokens");
  });

  it("outside the garden the menu's own groups are listed, with every page of the menu", async () => {
    const groups = navGroups(true);
    render(<AdminSearch password="pw" groups={groups} />);
    const dialog = await open();
    expect(within(dialog).getAllByRole("option")).toHaveLength(groups.flatMap((g) => g.items).length);
  });

  it("works by keyboard: the arrows move, Page Down goes to the next place, Enter opens, Escape gives the focus back", async () => {
    act(() => setPlaces(PLACES));
    render(<AdminSearch password="pw" groups={navGroups(true)} />);
    await open();
    expect(document.activeElement).toBe(screen.getByRole("combobox"));
    expect(chosen()).toBe("Today");
    await userEvent.keyboard("{ArrowRight}");
    expect(chosen()).toBe("Reports");
    await userEvent.keyboard("{PageDown}");
    expect(chosen()).toBe("Now");
    expect(screen.getByRole("combobox").getAttribute("aria-activedescendant")).toBe(screen.getByRole("option", { selected: true }).id);
    await userEvent.keyboard("{ArrowRight}{Enter}");
    expect(address()).toBe("/admin?tab=ledger");
    await open();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Search Admin" })));
  });

  it("a typed word replaces the list with results, and the arrows are the text's own again", async () => {
    act(() => setPlaces(PLACES));
    render(<AdminSearch password="pw" groups={navGroups(true)} />);
    const dialog = await open();
    await userEvent.type(within(dialog).getByRole("combobox"), "ledger");
    expect(within(dialog).queryAllByRole("group")).toHaveLength(0);
    expect(within(dialog).getAllByRole("option")[0].textContent).toContain("Ledger");
  });

  it("on a touch screen a door elsewhere opens it, and no keyboard is raised over the list", async () => {
    coarse = true;
    act(() => setPlaces(PLACES));
    render(<><AdminSearch password="pw" groups={navGroups(true)} /><FindDoor>Every page</FindDoor></>);
    await userEvent.click(screen.getByRole("button", { name: "Every page" }));
    const dialog = screen.getByRole("dialog", { name: "Search Admin" });
    expect(document.activeElement).toBe(dialog);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Every page" })));
  });

  it("a page reached by two names is listed once", () => {
    const twice = [{ ...PLACES[0], rooms: [{ key: "today-again", label: "Home", href: "/admin?place=fire&view=today" }] }];
    expect(placeGroups(twice)[0].pages.map((p) => p.title)).toEqual(["Today"]);
  });
});
