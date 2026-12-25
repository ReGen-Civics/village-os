// @vitest-environment jsdom
/**
 * ADMIN IS THE GARDEN, for every village and every admin (the old dashboard went in December 2026).
 *
 * The garden's own behaviour is held by gardenMount/AdminGardenShell.test.tsx. This file renders `Admin()` signed in and
 * holds what only the page decides:
 *
 *   HOME        an address that names no tab opens on the grounds, asking nothing first.
 *   OLD LINKS   an address that names a tab opens that tab's page inside its place, or the view that serves it now. The
 *               way back clears the tab from the address, and a door writes one.
 *   THE OLD CHOICE  a device that remembered the old dashboard opens on the garden, with one plain line, until "Got it".
 *   NOTHING LOST    leaving a page with unsaved edits asks first, however a person leaves.
 */
import { useEffect } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const person: { id: number; name: string; role: string; adminAccess?: boolean } = { id: 7, name: "Ana Ruiz", role: "admin" };
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: person, loading: false }),
  useOptionalAuth: () => ({ user: person, loading: false }),
}));
// Signed in at once: the gate hands the page a token the way a real sign-in does.
vi.mock("@/components/admin/AdminGate", () => ({
  default: function Gate({ onAuth }: { onAuth: (token: string) => void }) {
    useEffect(() => { onAuth("pw"); }, [onAuth]);
    return null;
  },
}));

import Admin from "./Admin";

const asked: string[] = [];
/** What /api/admin/modules answers: null fails the read. */
let modules: Array<{ id: string; lifecycle: string }> | null = [];
/** The connections as /api/admin/integrations answers them. */
let cards: unknown[] = [];

function serve() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => {
      const u = String(url);
      asked.push(u);
      if (u.endsWith("/admin/modules")) return { ok: !!modules, status: modules ? 200 : 500, json: async () => ({ modules }) };
      if (u.endsWith("/admin/integrations")) return { ok: true, status: 200, json: async () => ({ cards }) };
      return { ok: true, status: 200, json: async () => ({}) };
    }),
  );
}

const here = () => `${window.location.pathname}${window.location.search}`;
const garden = () => document.querySelector("[data-admin-garden]");

// The garden's own code is loaded once here, so the first test is not the one that waits for it on a busy machine.
beforeAll(async () => { await import("@/components/admin/gardenMount/AdminGardenShell"); }, 120_000);

beforeEach(() => {
  localStorage.clear();
  asked.length = 0;
  modules = [];
  cards = [];
  person.role = "admin";
  delete person.adminAccess;
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn((q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })));
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/**
 * An old tab's page drawn inside its place: its button in the place's row is the current one and today's page is in the
 * work area. The header is not asked: inside a place that draws its own views (the Library holds FAQs on the composed
 * tree), the shell's header names the place, never an old tab (AdminGardenShell.tsx, `placeTitle`).
 */
const tabDrawn = (key: string): boolean =>
  // The place's row is the kit page's head (beside the section, above the rail on a phone), or in the section without the kit.
  document.querySelector(`:is([data-garden-place], [data-garden-place-head]) [data-admin-tab="${key}"]`)?.getAttribute("aria-current") === "page" &&
  !!document.querySelector("[data-garden-pages] main");

describe("Admin(): the light look", () => {
  afterEach(() => localStorage.removeItem("admin.look"));
  it("the page opens at night; the switch in the You menu brings daylight to the page and the land, and leaving takes it off", async () => {
    serve();
    window.history.replaceState({}, "", "/admin");
    const { unmount } = render(<Admin />);
    await waitFor(() => expect(garden()).toBeTruthy());
    const root = document.documentElement;
    const land = () => (document.querySelector(".gd-land") as HTMLElement).style.getPropertyValue("--gd-land-image");
    expect([root.dataset.mode, root.dataset.adminLook]).toEqual(["dark", undefined]);
    expect(land()).toContain("/ground-forest.webp");
    fireEvent.click(screen.getByRole("button", { name: /^Your settings/ }));
    fireEvent.click(screen.getByRole("switch", { name: "Light look" }));
    expect([root.dataset.mode, root.dataset.adminLook]).toEqual(["light", "day"]);
    expect(land()).toContain("/ground-forest-day.webp");
    unmount();
    expect(root.dataset.adminLook).toBeUndefined();
  });
});

describe("Admin(): nothing is asked before the garden is drawn", () => {
  it("opens on the garden though every read is still on its way", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    window.history.replaceState({}, "", "/admin");
    render(<Admin />);
    await waitFor(() => expect(document.querySelector("[data-garden-home]")).toBeTruthy());
  });

  it("and though the village's settings cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(tabDrawn("faqs")).toBe(true));
  });
});

describe("Admin(): the garden's rooms follow the modules that run, before any room is opened", () => {
  const rooms = async () => {
    window.history.replaceState({}, "", "/admin?place=greenhouse&view=shelf");
    render(<Admin />);
    fireEvent.click(await waitFor(() => {
      const more = document.querySelector<HTMLElement>("[data-more-rooms]");
      expect(more).toBeTruthy();
      return more!;
    }));
    return () => Array.from(document.querySelectorAll("[data-more-rooms-list] [data-admin-tab]")).map((b) => b.getAttribute("data-admin-tab"));
  };

  it("leaves out the room of a module that is off, and brings it in when the module is switched on", async () => {
    modules = [{ id: "stays", lifecycle: "off" }, { id: "library", lifecycle: "public" }];
    serve();
    const shown = await rooms();
    await waitFor(() => expect(shown()).toContain("library-admin"));
    expect(shown()).not.toContain("stays-admin");
    expect(shown()).toContain("land");
    modules = [{ id: "stays", lifecycle: "members" }, { id: "library", lifecycle: "public" }];
    window.dispatchEvent(new Event("modules:changed"));
    await waitFor(() => expect(shown()).toContain("stays-admin"));
  });

  it("a read of the modules that fails leaves every room in, never a menu with rooms missing", async () => {
    modules = null;
    serve();
    const shown = await rooms();
    await waitFor(() => expect(shown()).toContain("stays-admin"));
    expect(shown()).toContain("library-admin");
  });
});

describe("Admin(): the page is the garden", () => {
  it("an address that names no tab opens on the grounds, with no page drawn", async () => {
    serve();
    window.history.replaceState({}, "", "/admin");
    render(<Admin />);
    await waitFor(() => expect(document.querySelector("[data-garden-home]")).toBeTruthy());
    expect(garden()).toBeTruthy();
    expect(document.querySelector("main")).toBeNull();
    // On the grounds the header names the grounds: no page is open to name.
    expect(screen.getByRole("heading", { level: 1, name: "The grounds" })).toBeTruthy();
    expect(here()).toBe("/admin");
  });

  it("an old address that names a tab opens that tab's page inside its place", async () => {
    serve();
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(document.querySelector("[data-garden-place]")).toBeTruthy());
    const place = document.querySelector<HTMLElement>("[data-garden-place]")!;
    // The page stands inside the place, under the header's own first heading.
    expect(place.querySelector("[data-garden-pages] main")).toBeTruthy();
    expect(tabDrawn("faqs")).toBe(true);
    expect(here()).toBe("/admin?tab=faqs");
  });

  it("the way back clears the tab from the address, and a door writes one", async () => {
    serve();
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(document.querySelector("[data-garden-home-door]")).toBeTruthy());
    fireEvent.click(document.querySelector("[data-garden-home-door]")!);
    await waitFor(() => expect(document.querySelector("[data-garden-home]")).toBeTruthy());
    expect(here()).toBe("/admin");
    expect(document.querySelector("main")).toBeNull();

    // Back in through a door: the address names the first page behind it, so the place has an address of its own. The
    // Store draws its own views, so its door writes its first view's address and draws that view.
    const door = document.querySelector<HTMLElement>('[data-garden-home] [data-place="store"]');
    expect(door).toBeTruthy();
    fireEvent.click(door!);
    await waitFor(() => expect(document.querySelector('[data-garden-place="store"]')).toBeTruthy());
    expect(here()).toBe("/admin?place=store&view=now");
    await waitFor(() => expect(document.querySelector('[data-place-page="store:now"]')).toBeTruthy());
  });

  it("a link to an old tab's address pressed inside a place draws that tab with no reload, and Back returns", async () => {
    // The Hall's "Open the form" and "Read the report" are the review list's own links (wouter's navigate), not doors.
    const { navigate } = await import("wouter/use-browser-location");
    serve();
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(tabDrawn("faqs")).toBe(true));
    navigate("/admin?tab=submissions");
    await waitFor(() => expect(document.querySelector('[data-admin-tab="submissions"]')?.getAttribute("aria-current")).toBe("page"));
    expect(tabDrawn("faqs")).toBe(false);
    expect(here()).toBe("/admin?tab=submissions");
    window.history.back();
    await waitFor(() => expect(tabDrawn("faqs")).toBe(true));
    expect(here()).toBe("/admin?tab=faqs");
  });

  it("with unsaved edits open, that link asks first with the tab switch's words: stay keeps the page, the edits and the address", async () => {
    const { navigate } = await import("wouter/use-browser-location");
    const { setUnsaved, unsavedCount, resetUnsavedForTests } = await import("@/lib/unsavedChanges");
    serve();
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(tabDrawn("faqs")).toBe(true));
    setUnsaved("faq-draft", 2);
    const ask = vi.fn(() => false);
    vi.stubGlobal("confirm", ask);
    window.confirm = ask;
    navigate("/admin?tab=submissions");
    await waitFor(() => expect(here()).toBe("/admin?tab=faqs"));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(String((ask.mock.calls[0] as unknown[])[0])).toMatch(/changes that are not saved/);
    expect(tabDrawn("faqs")).toBe(true);
    expect(unsavedCount()).toBe(2);

    // Leave anyway: asked once more, and the other tab draws.
    ask.mockImplementation(() => true);
    navigate("/admin?tab=submissions");
    await waitFor(() => expect(document.querySelector('[data-admin-tab="submissions"]')?.getAttribute("aria-current")).toBe("page"));
    expect(ask).toHaveBeenCalledTimes(2);
    expect(here()).toBe("/admin?tab=submissions");
    resetUnsavedForTests();
  });

  it("with unsaved edits open, a link to a place's VIEW asks first too, and staying keeps the panel (review of train 154)", async () => {
    const { navigate } = await import("wouter/use-browser-location");
    const { setUnsaved, unsavedCount, resetUnsavedForTests } = await import("@/lib/unsavedChanges");
    serve();
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(tabDrawn("faqs")).toBe(true));
    setUnsaved("faq-draft", 2);
    const ask = vi.fn(() => false);
    vi.stubGlobal("confirm", ask);
    window.confirm = ask;
    navigate("/admin?place=store&view=now");
    await waitFor(() => expect(here()).toBe("/admin?tab=faqs"));
    // Give the router's own effect its turn: it must not draw the view over the kept panel.
    await new Promise((r) => setTimeout(r, 50));
    expect(ask).toHaveBeenCalled();
    expect(document.querySelector('[data-place-page="store:now"]')).toBeNull();
    expect(tabDrawn("faqs")).toBe(true);
    expect(unsavedCount()).toBe(2);
    resetUnsavedForTests();
  });

  it("on a place's OWN page with unsaved edits, Back asks before the map, another place or a search result takes them", async () => {
    const { setUnsaved, unsavedCount, resetUnsavedForTests } = await import("@/lib/unsavedChanges");
    serve();
    // Reached from the map, as a person does: the map is what Back goes to.
    window.history.replaceState({}, "", "/admin");
    window.history.pushState({}, "", "/admin?place=store&view=now");
    render(<Admin />);
    const drawn = () => document.querySelector('[data-place-page="store:now"]');
    await waitFor(() => expect(drawn()).toBeTruthy());
    setUnsaved("a-dial", 1);
    const ask = vi.fn(() => false);
    vi.stubGlobal("confirm", ask);
    window.confirm = ask;
    const back = async (address: string) => {
      window.history.pushState({}, "", address);
      window.dispatchEvent(new PopStateEvent("popstate"));
      await new Promise((r) => setTimeout(r, 50));
    };
    let times = 0;
    for (const to of ["/admin", "/admin?place=hall&view=people", "/admin?place=store&view=mint", "/admin?tab=faqs"]) {
      await back(to);
      times += 1;
      // Asked once, not twice: the browser's step and the router's own redraw are one leaving.
      expect(ask, to).toHaveBeenCalledTimes(times);
      expect(here(), to).toBe("/admin?place=store&view=now");
      expect(drawn(), to).toBeTruthy();
      expect(unsavedCount(), to).toBe(1);
    }
    // The page that is open is not a leaving.
    await back("/admin?place=store&view=now");
    expect(ask).toHaveBeenCalledTimes(times);

    ask.mockImplementation(() => true);
    await back("/admin");
    await waitFor(() => expect(document.querySelector("[data-garden-home]")).toBeTruthy());
    expect(ask).toHaveBeenCalledTimes(times + 1);
    expect(drawn()).toBeNull();
    resetUnsavedForTests();
  });

  it("a tab opened from a place's view leaves no place or view in the address, and stays drawn", async () => {
    // A view's door to an old room calls the same setActiveTab a door on the grounds does (the Spring's "Open What is
    // failing"). The view's whole address goes, its own parameters too, or the follower would draw the view again.
    serve();
    // The address names a place's view with a parameter (every place draws views on this tree): the Fire's Today. One
    // of the place's old rooms, pressed in its row while the view is open, calls the shell's own setActiveTab.
    window.history.replaceState({}, "", "/admin?place=fire&view=today&id=7");
    render(<Admin />);
    // With a view open, the old rooms fold behind "More rooms", a button in the row whose rooms open under it.
    const more = await waitFor(() => {
      const m = document.querySelector<HTMLElement>(':is([data-garden-place="fire"], [data-garden-place-head="fire"]) [data-more-rooms]');
      expect(m).toBeTruthy();
      return m!;
    });
    fireEvent.click(more);
    const room = await waitFor(() => {
      const r = document.querySelector<HTMLElement>(':is([data-garden-place="fire"], [data-garden-place-head="fire"]) [data-admin-tab]');
      expect(r).toBeTruthy();
      return r!;
    });
    const key = room.getAttribute("data-admin-tab")!;
    fireEvent.click(room);
    await waitFor(() => expect(here()).toBe(`/admin?tab=${key}`));
    // And it stays: the follower finds no view in the address to put back.
    await new Promise((r) => setTimeout(r, 50));
    expect(here()).toMatch(/^\/admin\?tab=[a-z-]+$/);
    expect(document.querySelector("[data-garden-pages] main")).toBeTruthy();
  });

});

describe("Admin(): a device that remembered the old dashboard", () => {
  const KEY = "admin.gardenOldAdmin:7";
  const line = () => document.querySelector("[data-old-admin-gone]");

  it("opens on the garden, on the page the link named, with one plain line, and forgets the choice at Got it, not before", async () => {
    localStorage.setItem(KEY, "1");
    serve();
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(tabDrawn("faqs")).toBe(true));
    expect(line()?.textContent).toContain("The old admin dashboard has gone.");
    expect(line()?.getAttribute("role")).toBe("status");
    expect(line()?.textContent).toContain("Search Admin lists them all");
    expect(screen.queryByRole("alert")).toBeNull();
    // Left before it was read, it is there the next time.
    expect(localStorage.getItem(KEY)).toBe("1");
    cleanup();
    render(<Admin />);
    await waitFor(() => expect(line()).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(line()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
    // Once: the next visit says nothing.
    cleanup();
    render(<Admin />);
    await waitFor(() => expect(tabDrawn("faqs")).toBe(true));
    expect(line()).toBeNull();
  });

  it("says it too where the village had kept everybody on the old dashboard, and forgets that at Got it", async () => {
    localStorage.setItem("admin.gardenDial", "0");
    localStorage.setItem("admin.look", "day");
    serve();
    window.history.replaceState({}, "", "/admin");
    render(<Admin />);
    await waitFor(() => expect(line()).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(line()).toBeNull();
    expect(localStorage.getItem("admin.gardenDial")).toBeNull();
    // Nothing else the device keeps is touched.
    expect(localStorage.getItem("admin.look")).toBe("day");
  });

  it("says nothing to a person who never chose it, nor to another person on the same device", async () => {
    localStorage.setItem("admin.gardenOldAdmin:8", "1");
    localStorage.setItem(KEY, "0");
    serve();
    window.history.replaceState({}, "", "/admin");
    render(<Admin />);
    await waitFor(() => expect(garden()).toBeTruthy());
    expect(line()).toBeNull();
    expect(localStorage.getItem("admin.gardenOldAdmin:8")).toBe("1");
    // And there is no door to a dashboard that is not there.
    expect(screen.queryByText(/old admin/i)).toBeNull();
  });
});

describe("Admin(): every old address lands in the garden", () => {
  it("every key of the tab table, and every folded key, opens in its place: a page of its own, a view, or a page beside Admin", async () => {
    const { ADMIN_TABS } = await import("@shared/adminTabs");
    const { MOVED_TABS } = await import("@/components/admin/adminTabAliases");
    // Only the address is under test, so every read stays on its way: what a room draws from its answers, and from a
    // refusal, is Admin.arrival.test.tsx's. The places' parts come first, as a browser waits for a file it is fetching.
    for (const part of Object.values(import.meta.glob("../components/admin/*/panel.tsx"))) await part();
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    for (const key of [...ADMIN_TABS.map((t) => t.key), ...Object.keys(MOVED_TABS)]) {
      window.history.replaceState({}, "", `/admin?tab=${key}`);
      render(<Admin />);
      await waitFor(() => expect(document.querySelector("[data-garden-place]"), key).toBeTruthy());
      expect(window.location.pathname, key).toBe("/admin");
      cleanup();
    }
  }, 120_000);

  it("the four tabs a view replaced open that view, with the rest of the address kept", async () => {
    serve();
    for (const [from, to] of [
      ["/admin?tab=variables&variable=gratitude.pool_per_cycle", "/admin?place=greenhouse&view=dials&variable=gratitude.pool_per_cycle"],
      ["/admin?tab=feedback", "/admin?place=fire&view=fixes"],
      ["/admin?tab=modules", "/admin?place=greenhouse&view=shelf"],
    ]) {
      window.history.replaceState({}, "", from);
      render(<Admin />);
      await waitFor(() => expect(here(), from).toBe(to));
      cleanup();
    }
  });
});

describe("Admin(): a place's view never reads as the grounds", () => {
  it("with a view's address open in the garden, the header does not say the grounds", async () => {
    serve();
    window.history.replaceState({}, "", "/admin?place=tower&view=desk");
    render(<Admin />);
    await waitFor(() => expect(garden()).toBeTruthy());
    expect(screen.queryByRole("heading", { level: 1, name: "The grounds" })).toBeNull();
  });
});

describe("Admin(): where it opens on this device", () => {
  it("opens on the Fire's Today where a person asked for that, with its own address, and Back still leaves Admin", async () => {
    localStorage.setItem("admin.opensOnTheFire", "1");
    serve();
    window.history.replaceState({}, "", "/admin");
    const entries = window.history.length;
    render(<Admin />);
    await waitFor(() => expect(document.querySelector('[data-place-page="fire:today"]')).toBeTruthy());
    expect(here()).toBe("/admin?place=fire&view=today");
    expect(window.history.length).toBe(entries);
    // The way back to the map is still the map.
    fireEvent.click(document.querySelector<HTMLElement>("[data-garden-back]") ?? screen.getAllByRole("button", { name: /grounds/i })[0]);
    await waitFor(() => expect(document.querySelector("[data-garden-home]")).toBeTruthy());
  });

  it("never moves a link that names a page", async () => {
    localStorage.setItem("admin.opensOnTheFire", "1");
    serve();
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(tabDrawn("faqs")).toBe(true));
    expect(here()).toBe("/admin?tab=faqs");
  });
});

describe("Admin(): what everybody who holds it sees", () => {
  it("a steward who holds Admin through a power opens a room an admin opens, with nothing hidden and nothing to lift", async () => {
    person.role = "member";
    person.adminAccess = true;
    serve();
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    // Its row holds the room: the short menu left it out and drew the page with no way to it.
    await waitFor(() => expect(tabDrawn("faqs")).toBe(true));
    expect(screen.queryByText("Show everything")).toBeNull();
  });

  it("one line above every room while a connection is broken: a tab's page and a place's own, never the map, and nothing when all is well", async () => {
    const lineFor = async (address: string, there: () => Element | null) => {
      window.history.replaceState({}, "", address);
      render(<Admin />);
      await waitFor(() => expect(there()).toBeTruthy());
      await new Promise((r) => setTimeout(r, 40));
      const n = document.querySelectorAll("[data-broken-connections]").length;
      cleanup();
      return n;
    };
    const room = () => document.querySelector("[data-garden-pages] main");
    const store = () => document.querySelector('[data-place-page="store:now"]');
    const map = () => document.querySelector("[data-garden-home]");
    serve();
    expect([await lineFor("/admin?tab=faqs", room), await lineFor("/admin?place=store&view=now", store)]).toEqual([0, 0]);
    cards = [{ module: "email", health: [{ verdict: "failing" }] }];
    expect([await lineFor("/admin?tab=faqs", room), await lineFor("/admin?place=store&view=now", store), await lineFor("/admin", map)]).toEqual([1, 1, 0]);
  });
});
