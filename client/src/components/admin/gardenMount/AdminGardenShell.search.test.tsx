// @vitest-environment jsdom
/**
 * THE GARDEN'S OWN PLACES AND VIEWS ARE FOUND BY NAME (QA pass 8, P8-2): the shell hands search every place it draws as
 * a door, and every page of those places, and Enter on one lands on `/admin?place=<place>&view=<view>`. With the real
 * place declarations (no mock of placeKit), so a place added or a view renamed is held here the day it lands.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { i18n } from "@lingui/core";

vi.mock("./useLanterns", () => ({ useLanterns: () => ({ phase: "ready", decisions: 0, byPlace: {}, firstAt: {}, bySource: {}, split: true }) }));

import AdminGardenShell from "./AdminGardenShell";
import AdminSearch from "@/components/admin/search/AdminSearch";
import { navGroups } from "@/components/admin/adminNavGroups";
import { ADMIN_TABS } from "@shared/adminTabs";
import { forgetPageCopy } from "@/components/admin/garden/gardenMemory";
import { GARDEN_PLACES, GARDEN_PLACE_KEYS } from "@/components/admin/garden/places";
import { firstView, servedWhole, viewsOf, viewAddress } from "./placeKit";

function show() {
  return render(
    <AdminGardenShell personKey="u1" villageName="Willow Bend" tabs={ADMIN_TABS} launch={null} groups={navGroups(true)} tab={null}
      onOpenTab={vi.fn()} onOpenView={vi.fn()} token="tok" onHome={vi.fn()} onSeeOldAdmin={vi.fn()} header={() => <div />} pagesClass="admin-root sheet-night"
      find={<AdminSearch password="pw" groups={navGroups(true)} />}>
      <main>the old page</main>
    </AdminGardenShell>,
  );
}

async function find(words: string) {
  await userEvent.click(screen.getByRole("button", { name: "Search Admin" }));
  const dialog = screen.getByRole("dialog", { name: "Search Admin" });
  await userEvent.type(within(dialog).getByRole("combobox"), words);
  return dialog;
}

beforeEach(() => {
  localStorage.clear();
  forgetPageCopy();
  window.history.replaceState({}, "", "/admin");
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ entries: [{ id: "dial.admin.signin_gate", kind: "dial", tab: "variables", title: "Admin sign-in gate", help: "", synonyms: ["gate"] }] }) })));
  vi.stubGlobal("matchMedia", vi.fn((q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} })));
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Admin search finds the garden's places", () => {
  it.each(GARDEN_PLACE_KEYS.map((k) => [k] as const))("%s: its name, typed whole, lands on that place", async (key) => {
    show();
    const name = i18n._(GARDEN_PLACES[key].name);
    const dialog = await find(name);
    await waitFor(() => expect(within(dialog).getAllByRole("option")[0].textContent).toContain(name));
    await userEvent.keyboard("{Enter}");
    // A place that declares pages of its own opens its first page. The Hall's review views moved to the Fire (6B
    // step 4) and are hidden there, so the Hall has none to show until its organisation views land: it opens its door
    // page among its old tabs, in the Hall.
    if (key === "hall") {
      expect(firstView(key)).toBeNull();
      expect(window.location.search).toMatch(/^\?tab=[a-z-]+$/);
      return;
    }
    expect(firstView(key), `${key} declares a first page`).toBeTruthy();
    expect(window.location.pathname + window.location.search).toBe(viewAddress(key, firstView(key)!));
  });

  it("before a word is typed, lists every page of every place: its own pages, its old rooms and the pages beside Admin", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Search Admin" }));
    const dialog = screen.getByRole("dialog", { name: "Search Admin" });
    // Drawn at the garden's root, so a phone's shut sheet cannot take it along.
    expect(dialog.closest("[data-kit-panel]")).toBeNull();
    expect(dialog.closest("[data-admin-garden]")).toBeTruthy();
    const listed = new Set(within(dialog).getAllByRole("option").map((o) => o.textContent));
    for (const key of GARDEN_PLACE_KEYS) {
      const place = within(dialog).getByRole("group", { name: i18n._(GARDEN_PLACES[key].name) });
      for (const v of viewsOf(key)) expect(within(place).getByRole("option", { name: typeof v.label === "string" ? v.label : i18n._(v.label) })).toBeTruthy();
    }
    // Nothing the menu holds is missing: each row is listed, or is the page a place now draws in its stead.
    const missing = navGroups(true).flatMap((g) => g.items).filter((r) => !listed.has(r.label) && !servedWhole(r.key)).map((r) => r.key);
    expect(missing).toEqual([]);
    expect(within(within(dialog).getByRole("group", { name: "The Stage" })).getByRole("option", { name: "Build Progress" })).toBeTruthy();
  });

  it("'The Gate' returns the Gate, never the Admin sign-in gate dial", async () => {
    show();
    const dialog = await find("The Gate");
    await waitFor(() => expect(within(dialog).getAllByRole("option")[0].textContent).toContain("The Gate"));
    expect(within(dialog).getAllByRole("option")[0].textContent).not.toContain("Admin sign-in gate");
    await userEvent.keyboard("{Enter}");
    expect(window.location.search).toBe("?place=gate&view=board");
    // The Gate opens on its one board (the lead, 30 Nov 2026: "The board" and "Coming in" become one place).
  });

  it("every page a place shows in its row is found by its name, at its own address", async () => {
    for (const key of GARDEN_PLACE_KEYS) {
      for (const v of viewsOf(key)) {
        cleanup();
        window.history.replaceState({}, "", "/admin");
        show();
        const label = typeof v.label === "string" ? v.label : i18n._(v.label);
        const dialog = await find(`${i18n._(GARDEN_PLACES[key].name)} ${label}`);
        await waitFor(() => expect(within(dialog).getAllByRole("option")[0].textContent).toContain(label));
        await userEvent.keyboard("{Enter}");
        expect(window.location.search, `${key}/${v.key}`).toBe(viewAddress(key, v.key).replace("/admin", ""));
      }
    }
  }, 60_000);
});
