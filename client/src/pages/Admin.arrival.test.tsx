// @vitest-environment jsdom
/**
 * EVERY ROOM OPENS AT ITS TOP (23 Dec 2026). On a desktop every one of 41 rooms opened already moved: 23 of them by more
 * than 100 px, one by 520, with the room's name and its row of rooms under the header. Scarlet's panel took the keyboard
 * as she was ready and rolled her last line into view, and the Tower's desk asked for the cursor; each moved the page.
 *
 * A DOM with no layout does not scroll, so this file adds the one thing a browser does that matters here: a focus without
 * `preventScroll`, a `scrollIntoView` and a `scrollTo` below the top each MOVE THE PAGE, and are written down with what
 * asked. Then each room is opened by its address, as a person arrives, with Scarlet on and in her panel, and the page
 * must not have moved. A room that needs the cursor may take it with `preventScroll: true`.
 *
 * The same is measured in a real browser by the walk in the pull request that added this.
 */
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const person = { id: 7, name: "Ana Ruiz", role: "admin" };
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: person, loading: false }),
  useOptionalAuth: () => ({ user: person, loading: false }),
}));
vi.mock("@/components/admin/AdminGate", () => ({
  default: function Gate({ onAuth }: { onAuth: (token: string) => void }) {
    useEffect(() => { onAuth("pw"); }, [onAuth]);
    return null;
  },
}));

import Admin from "./Admin";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { ADMIN_TABS } from "@shared/adminTabs";
import { gardenPlaceOf } from "@shared/gardenMounts";
import { viewAddress, viewsOf } from "@/components/admin/gardenMount/placeKit";
import { GARDEN_DIAL } from "@/components/admin/gardenMount/useGardenDial";

/** What moved the page since the room was asked for, and what asked. */
const moved: string[] = [];
const who = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} "${el.getAttribute("aria-label") ?? el.getAttribute("name") ?? el.className}"`;
const focus = HTMLElement.prototype.focus;
const into = Element.prototype.scrollIntoView;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  moved.length = 0;
  HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    focus.call(this, options);
    if (!options?.preventScroll) moved.push(`${who(this)} took the focus`);
  };
  Element.prototype.scrollIntoView = function (this: Element) { moved.push(`${who(this)} was scrolled into view`); };
  vi.stubGlobal("scrollTo", (to: ScrollToOptions | number, y?: number) => {
    const top = typeof to === "object" ? to.top ?? 0 : y ?? 0;
    if (top > 0) moved.push(`the page was scrolled to ${top}`);
  });
  // A desktop: wide and tall, worked with a mouse.
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: /min-width/.test(q) && !/max-/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }));
  window.matchMedia = globalThis.matchMedia;
  vi.stubGlobal("fetch", vi.fn(async (url: unknown) => {
    const u = String(url);
    const body = u.endsWith("/admin/variables")
      ? { categories: [{ id: "platform", variables: [{ key: GARDEN_DIAL, value: "true", default: "true" }] }] }
      : u.endsWith("/admin/modules")
        ? { modules: [] }
        : u.endsWith("/admin/helper")
          // Scarlet is on, with the village's own key: what moved every page.
          ? { on: true, guide: "Sol", off: null, provider: "anthropic", available: ["anthropic"], names: { anthropic: "Sol" }, dock: true, rules: { wide: true, moneyDials: true } }
          : {};
    return { ok: true, status: 200, headers: new Headers(), json: async () => body, text: async () => JSON.stringify(body) };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  HTMLElement.prototype.focus = focus;
  Element.prototype.scrollIntoView = into;
});

/** Every room of a place, by the address a person opens it at: its own views, and every page of the tab table it holds. */
const roomsOf = (place: (typeof GARDEN_PLACE_KEYS)[number]) => [
  ...viewsOf(place).map((v) => viewAddress(place, v.key)),
  ...ADMIN_TABS.filter((t) => gardenPlaceOf({ tab: t.key }) === place && !t.sameAs).map((t) => `/admin?tab=${t.key}`),
];

async function open(address: string) {
  moved.length = 0;
  window.history.replaceState({}, "", address);
  render(<Admin />);
  // The place is drawn, and Scarlet stands in her panel with her box ready: the moment that used to move it.
  await waitFor(() => expect(document.querySelector("[data-garden-place]"), address).toBeTruthy());
  await waitFor(() => expect(screen.getByRole("textbox", { name: "Your question" }), address).toBeTruthy());
  await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
}

describe("every room opens at its top, with Scarlet beside it", () => {
  for (const place of GARDEN_PLACE_KEYS) {
    const rooms = roomsOf(place);
    it(`the ${place}'s ${rooms.length} rooms`, async () => {
      expect(rooms.length).toBeGreaterThan(0);
      const came: Record<string, string[]> = {};
      for (const address of rooms) {
        await open(address);
        if (moved.length) came[address] = [...moved];
        cleanup();
      }
      expect(came).toEqual({});
    }, 120_000);
  }

  it("CONTROL: a room that takes the focus the old way is caught, and one that keeps the page still is not", () => {
    const Room = ({ still }: { still: boolean }) => {
      useEffect(() => { document.getElementById("box")?.focus(still ? { preventScroll: true } : undefined); }, [still]);
      return <input id="box" />;
    };
    render(<Room still={false} />);
    expect(moved).toEqual(['input#box "" took the focus']);
    cleanup();
    moved.length = 0;
    render(<Room still />);
    expect(moved).toEqual([]);
    // And React's own `autoFocus`, which is a focus like any other.
    cleanup();
    render(<input autoFocus aria-label="Name" />);
    expect(moved).toEqual(['input "Name" took the focus']);
  });
});
