// @vitest-environment jsdom
/**
 * ONE DIAL, TWO SHELLS, THE SAME PAGE (the mount of the garden on /admin).
 *
 * `Admin()` draws today's shell or the garden's around the very same header,
 * helper and pages. The garden's own behaviour is held by
 * gardenMount/AdminGardenShell.test.tsx and the dial's read by
 * useGardenDial.test.ts. This file renders `Admin()` signed in and holds what
 * only the page decides:
 *
 *   DIAL OFF   today's shell: the menu rail and the page, and no garden on
 *              screen. An answer without the dial is off.
 *   NOT KNOWN  the garden: nobody waits for the switch, and a read that fails
 *              never brings the old frame.
 *   DIAL ON    the garden. An address that names no tab opens on the grounds.
 *              An address that names a tab opens that tab's page inside its
 *              place, so every old link still lands. The way back clears the
 *              tab from the address, and a door writes one.
 *   SAME PAGE  the open tab's page is drawn in both, with the same heading.
 */
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const person = { id: 7, name: "Ana Ruiz", role: "admin" };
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
import { GARDEN_DIAL, GARDEN_DIAL_KEPT } from "@/components/admin/gardenMount/useGardenDial";

type Dial = "on" | "off" | "absent" | "fails" | "refused";
const asked: string[] = [];
/** What /api/admin/modules answers: null fails the read. */
let modules: Array<{ id: string; lifecycle: string }> | null = [];

function serve(dial: Dial) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => {
      const u = String(url);
      asked.push(u);
      if (u.endsWith("/admin/variables")) {
        if (dial === "fails") throw new Error("offline");
        if (dial === "refused") return { ok: false, status: 401, json: async () => ({}) };
        const variables = dial === "absent" ? [] : [{ key: GARDEN_DIAL, value: dial === "on" ? "true" : "false", default: "false" }];
        return { ok: true, status: 200, json: async () => ({ categories: [{ id: "platform", variables }] }) };
      }
      if (u.endsWith("/admin/modules")) return { ok: !!modules, status: modules ? 200 : 500, json: async () => ({ modules }) };
      return { ok: true, status: 200, json: async () => ({}) };
    }),
  );
}

const here = () => `${window.location.pathname}${window.location.search}`;
const garden = () => document.querySelector("[data-admin-garden]");
const rail = () => screen.queryByRole("button", { name: /^(Collapse|Expand) menu$/ });
const dialAsked = () => asked.some((u) => u.endsWith("/admin/variables"));

beforeEach(() => {
  localStorage.clear();
  asked.length = 0;
  modules = [];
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

describe("Admin(): the dial is off, so the page is today's", () => {
  for (const dial of ["off", "absent"] as const) {
    it(`draws the menu rail and the page, and no garden (${dial})`, async () => {
      serve(dial);
      window.history.replaceState({}, "", "/admin?tab=faqs");
      render(<Admin />);
      await waitFor(() => expect(dialAsked()).toBe(true));
      expect(await screen.findByRole("heading", { level: 1, name: "FAQs" })).toBeTruthy();
      await waitFor(() => expect(rail()).toBeTruthy());
      expect(garden()).toBeNull();
      expect(document.querySelector("main")).toBeTruthy();
      // And it stays that way on the next visit: nothing is kept that would open the garden.
      expect(localStorage.getItem(GARDEN_DIAL_KEPT)).not.toBe("1");
      expect(here()).toBe("/admin?tab=faqs");
    });
  }

  it("an address that names no tab opens Home, as it always has", async () => {
    serve("off");
    window.history.replaceState({}, "", "/admin");
    render(<Admin />);
    await waitFor(() => expect(dialAsked()).toBe(true));
    await waitFor(() => expect(rail()).toBeTruthy());
    expect(garden()).toBeNull();
    expect(document.querySelector("[data-garden-home]")).toBeNull();
    expect(document.querySelector("main")).toBeTruthy();
  });
});

describe("Admin(): the switch is not known, so the page is the garden, the main admin (the founder, 1 Jan 2027)", () => {
  it("opens on the garden whether the read fails, is refused or is still on its way, and keeps nothing from it", async () => {
    for (const dial of ["fails", "refused", "never"] as const) {
      if (dial === "never") vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
      else serve(dial);
      window.history.replaceState({}, "", "/admin");
      render(<Admin />);
      await waitFor(() => expect(document.querySelector("[data-garden-home]"), dial).toBeTruthy());
      await new Promise((r) => setTimeout(r, 20));
      expect(garden(), dial).toBeTruthy();
      expect(rail(), dial).toBeNull();
      expect(localStorage.getItem(GARDEN_DIAL_KEPT), dial).toBeNull();
      cleanup();
    }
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
    serve("on");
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
    serve("on");
    const shown = await rooms();
    await waitFor(() => expect(shown()).toContain("stays-admin"));
    expect(shown()).toContain("library-admin");
  });
});

describe("Admin(): the dial is on, so the page is the garden", () => {
  it("an address that names no tab opens on the grounds, with no page drawn and no rail", async () => {
    serve("on");
    window.history.replaceState({}, "", "/admin");
    render(<Admin />);
    await waitFor(() => expect(document.querySelector("[data-garden-home]")).toBeTruthy());
    expect(garden()).toBeTruthy();
    expect(rail()).toBeNull();
    expect(document.querySelector("main")).toBeNull();
    // The header is today's, and on the grounds it names the grounds: no page is open to name.
    expect(screen.getByRole("heading", { level: 1, name: "The grounds" })).toBeTruthy();
    expect(here()).toBe("/admin");
  });

  it("an old address that names a tab opens that tab's page inside its place", async () => {
    serve("on");
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(document.querySelector("[data-garden-place]")).toBeTruthy());
    const place = document.querySelector<HTMLElement>("[data-garden-place]")!;
    // The page is the one today's shell draws, inside the place, under the header's own first heading.
    expect(place.querySelector("[data-garden-pages] main")).toBeTruthy();
    expect(tabDrawn("faqs")).toBe(true);
    expect(rail()).toBeNull();
    expect(here()).toBe("/admin?tab=faqs");
  });

  it("the way back clears the tab from the address, and a door writes one", async () => {
    serve("on");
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
    serve("on");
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
    serve("on");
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
    serve("on");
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

  it("a tab opened from a place's view leaves no place or view in the address, and stays drawn", async () => {
    // A view's door to an old room calls the same setActiveTab a door on the grounds does (the Spring's "Open What is
    // failing"). The view's whole address goes, its own parameters too, or the follower would draw the view again.
    serve("on");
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

  it("a village that turned it on opens on the garden at once on the next visit", async () => {
    localStorage.setItem(GARDEN_DIAL_KEPT, "1");
    serve("on");
    window.history.replaceState({}, "", "/admin");
    render(<Admin />);
    await waitFor(() => expect(garden()).toBeTruthy());
    expect(rail()).toBeNull();
  });

  it("and one that turned it off again is back on today's page as soon as the answer arrives", async () => {
    localStorage.setItem(GARDEN_DIAL_KEPT, "1");
    serve("off");
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(rail()).toBeTruthy());
    expect(garden()).toBeNull();
    expect(localStorage.getItem(GARDEN_DIAL_KEPT)).toBe("0");
  });
});

describe("Admin(): the way to the old admin dashboard, and back (the founder, 28 Nov 2026)", () => {
  it("with the garden on, a person can see the old admin, it stays chosen on the next visit, and they can return", async () => {
    serve("on");
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(garden()).toBeTruthy());
    // This window is a phone's too (matchMedia answers yes to all), whose header is one row: the way stands in the You menu.
    expect(screen.queryByRole("button", { name: /old admin/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Your settings/ }));
    fireEvent.click(await screen.findByRole("button", { name: "See the old admin dashboard" }));
    // Today's shell, with the same page open and a way back above it.
    await waitFor(() => expect(rail()).toBeTruthy());
    expect(garden()).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "FAQs" })).toBeTruthy();
    const back = await screen.findByRole("button", { name: /return to the garden/i });
    expect(here()).toBe("/admin?tab=faqs");

    // Remembered in this person's own browser: the next visit opens on the old admin too.
    cleanup();
    render(<Admin />);
    await waitFor(() => expect(rail()).toBeTruthy());
    expect(garden()).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: /return to the garden/i }));
    await waitFor(() => expect(garden()).toBeTruthy());
    expect(rail()).toBeNull();
    expect(back).toBeTruthy();
  });

  it("with the garden off there is no way back to show, because there is nowhere to go back to", async () => {
    serve("off");
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(rail()).toBeTruthy());
    await waitFor(() => expect(dialAsked()).toBe(true));
    expect(screen.queryByRole("button", { name: /return to the garden/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /old admin/i })).toBeNull();
  });
});

describe("Admin(): the Module Library's old address", () => {
  it("opens inside the garden, and leaves for the public library from the old dashboard and where the dial is off", async () => {
    serve("on");
    window.history.replaceState({}, "", "/admin?tab=modules");
    render(<Admin />);
    await waitFor(() => expect(garden()).toBeTruthy());
    // The Greenhouse's Shelf serves the Module Library's old tab, so the address names the Shelf.
    await waitFor(() => expect(here()).toBe("/admin?place=greenhouse&view=shelf"));
    cleanup();
    for (const old of ["chosen", "off"] as const) {
      localStorage.clear();
      if (old === "chosen") localStorage.setItem("admin.gardenOldAdmin:7", "1");
      serve(old === "off" ? "off" : "on");
      window.history.replaceState({}, "", "/admin?tab=modules");
      render(<Admin />);
      await waitFor(() => expect(here(), old).toBe("/modules"));
      cleanup();
    }
  });
});

describe("Admin(): a place's view address with the garden off", () => {
  it("lands on that place's first old tab, in place, so a shared link still opens where the person can work", async () => {
    serve("off");
    window.history.replaceState({}, "", "/admin?place=store&view=now");
    render(<Admin />);
    await waitFor(() => expect(here()).toMatch(/^\/admin\?tab=[a-z-]+$/));
    const tab = new URLSearchParams(window.location.search).get("tab");
    const { ADMIN_TABS } = await import("@shared/adminTabs");
    expect(ADMIN_TABS.find((t) => t.key === tab)?.place).toBe("store");
    expect(garden()).toBeNull();
  });

  it("a page beside Admin opens as itself on a device that was never told the garden is off", async () => {
    const page = (p: string) => `page=${encodeURIComponent(p)}`;
    for (const [asked, lands] of [
      [`?tab=outside&${page("/governance/decisions/42?from=mail")}`, "/governance/decisions/42?from=mail"],
      [`?place=fire&view=page&${page("/governance/decisions/42")}`, "/governance/decisions/42"],
      [`?tab=outside&${page("/powers")}`, "/powers"],
      // Pages a place draws in a view of its own, whose address there does not name them.
      [`?tab=outside&${page("/governance/decisions")}`, "/governance/decisions"],
      [`?tab=outside&${page("/governance/work")}`, "/governance/work"],
      [`?tab=outside&${page("/project-history")}`, "/project-history"],
      [`?tab=outside&${page("/admin/role-progress?circle=c1")}`, "/admin/role-progress?circle=c1"],
    ]) {
      // Never told, and a device that remembers the garden from before the village turned it off.
      for (const kept of [null, "1"]) {
        localStorage.clear();
        if (kept) localStorage.setItem(GARDEN_DIAL_KEPT, kept);
        serve("off");
        window.history.replaceState({}, "", `/admin${asked}#why`);
        render(<Admin />);
        await waitFor(() => expect(here(), `${asked} ${kept}`).toBe(lands));
        expect(window.location.hash, `${asked} ${kept}`).toBe("#why");
        cleanup();
      }
    }
  });
});

describe("Admin(): a page beside Admin on a device never told about the garden, where it is on", () => {
  it("says it is opening while the answer is on its way, never an empty page", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    const asked = `/admin?tab=outside&page=${encodeURIComponent("/governance/decisions")}`;
    window.history.replaceState({}, "", asked);
    render(<Admin />);
    await waitFor(() => expect(document.querySelector("[data-garden-wait]")).toBeTruthy());
    expect(here()).toBe(asked);
  });

  it("goes into its place as soon as the village answers, or does not", async () => {
    for (const dial of ["on", "fails"] as const) {
      localStorage.clear();
      serve(dial);
      window.history.replaceState({}, "", `/admin?tab=outside&page=${encodeURIComponent("/governance/decisions/42")}`);
      render(<Admin />);
      await waitFor(() => expect(here(), dial).toMatch(/place=fire&view=page/));
      expect(garden(), dial).toBeTruthy();
      cleanup();
    }
  });
});

describe("Admin(): a person who moves on before the village says its garden is off", () => {
  it("stays where they went, and is not sent back to the page they came by", async () => {
    let say: () => void = () => {};
    const held = new Promise<void>((done) => { say = done; });
    serve("off");
    const answers = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo) => { if (String(url).endsWith("/admin/variables")) await held; return answers(url); }));
    localStorage.setItem(GARDEN_DIAL_KEPT, "1");
    window.history.replaceState({}, "", `/admin?tab=outside&page=${encodeURIComponent("/governance/decisions")}`);
    render(<Admin />);
    await waitFor(() => expect(here()).toBe("/admin?place=fire&view=decisions"));
    window.history.pushState({}, "", "/admin?place=store&view=now");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await new Promise((r) => setTimeout(r, 30));
    say();
    await waitFor(() => expect(here()).toMatch(/^\/admin\?tab=[a-z-]+$/));
    const { ADMIN_TABS } = await import("@shared/adminTabs");
    expect(ADMIN_TABS.find((t) => t.key === new URLSearchParams(window.location.search).get("tab"))?.place).toBe("store");
  });
});

describe("Admin(): a person who came by such a page and then asks for the old dashboard", () => {
  it("gets the old dashboard, and is not sent back to the page", async () => {
    serve("on");
    localStorage.setItem(GARDEN_DIAL_KEPT, "1");
    window.history.replaceState({}, "", `/admin?tab=outside&page=${encodeURIComponent("/governance/decisions")}`);
    render(<Admin />);
    await waitFor(() => expect(here()).toBe("/admin?place=fire&view=decisions"));
    await waitFor(() => expect(dialAsked()).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    fireEvent.click(await screen.findByRole("button", { name: /^Your settings/ }));
    fireEvent.click(await screen.findByRole("button", { name: "See the old admin dashboard" }));
    await waitFor(() => expect(garden()).toBeNull());
    await new Promise((r) => setTimeout(r, 20));
    expect(here()).not.toMatch(/^\/governance/);
  });
});

describe("Admin(): the old dashboard is the backup it was", () => {
  it("has its way back on a device that could not read the village's switch", async () => {
    serve("fails");
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(garden()).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /^Your settings/ }));
    fireEvent.click(await screen.findByRole("button", { name: "See the old admin dashboard" }));
    await waitFor(() => expect(rail()).toBeTruthy());
    fireEvent.click(await screen.findByRole("button", { name: /return to the garden/i }));
    await waitFor(() => expect(garden()).toBeTruthy());
  });

  const OLD = "admin.gardenOldAdmin:7";
  const root = document.documentElement;

  it("a device that chose it keeps it, with no notice, in the site's own colours, whatever the garden keeps here", async () => {
    localStorage.setItem(OLD, "1");
    localStorage.setItem("admin.look", "day");
    localStorage.setItem("admin.opensOnTheFire", "1");
    root.dataset.mode = "dark";
    serve("on");
    window.history.replaceState({}, "", "/admin");
    render(<Admin />);
    await waitFor(() => expect(rail()).toBeTruthy());
    await new Promise((r) => setTimeout(r, 20));
    expect(garden()).toBeNull();
    expect(screen.queryByRole("status", { name: /gone/i })).toBeNull();
    expect(screen.queryByText(/has gone/i)).toBeNull();
    // The Fire's Today is a garden address: it would have taken the person out of the dashboard they chose.
    expect(here()).toBe("/admin");
    expect([root.dataset.mode, root.dataset.adminLook]).toEqual(["dark", undefined]);
    expect(localStorage.getItem(OLD)).toBe("1");
    // Its own look switch, and never the garden's.
    fireEvent.click(screen.getByRole("button", { name: /^Your settings/ }));
    expect(screen.getByRole("switch", { name: "Night look" })).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "Light look" })).toBeNull();
    delete root.dataset.mode;
  });

  it("the garden's daylight comes off the page as a person leaves for the old dashboard", async () => {
    localStorage.setItem("admin.look", "day");
    serve("on");
    window.history.replaceState({}, "", "/admin?tab=faqs");
    render(<Admin />);
    await waitFor(() => expect(garden()).toBeTruthy());
    expect(root.dataset.adminLook).toBe("day");
    fireEvent.click(screen.getByRole("button", { name: /^Your settings/ }));
    fireEvent.click(await screen.findByRole("button", { name: "See the old admin dashboard" }));
    await waitFor(() => expect(rail()).toBeTruthy());
    expect(root.dataset.adminLook).toBeUndefined();
  });

  it("every old address opens its own page there", async () => {
    const { ADMIN_TABS } = await import("@shared/adminTabs");
    localStorage.setItem(OLD, "1");
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    for (const { key } of ADMIN_TABS.filter((t) => t.key !== "modules" && !t.sameAs)) {
      window.history.replaceState({}, "", `/admin?tab=${key}`);
      render(<Admin />);
      await waitFor(() => expect(rail(), key).toBeTruthy());
      expect(garden(), key).toBeNull();
      expect(document.querySelector("main"), key).toBeTruthy();
      expect(here(), key).toBe(`/admin?tab=${key}`);
      cleanup();
    }
  }, 120_000);
});

describe("Admin(): a place's view never reads as the grounds", () => {
  it("with a view's address open in the garden, the header does not say the grounds", async () => {
    serve("on");
    window.history.replaceState({}, "", "/admin?place=tower&view=desk");
    render(<Admin />);
    await waitFor(() => expect(garden()).toBeTruthy());
    expect(screen.queryByRole("heading", { level: 1, name: "The grounds" })).toBeNull();
  });
});
