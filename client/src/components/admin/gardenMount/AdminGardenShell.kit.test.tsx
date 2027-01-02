// @vitest-environment jsdom
/**
 * THE GARDEN'S LAYOUT (PASS-2, Rye: "extend the grounds to be 2/3 the screen and have the Scarlet/agent and explore box
 * be the other 1/3"): the shell mounts the kit's page once, the work in two thirds and one side panel in the last third
 * with Find anything above the guide. The panel is the same element on the grounds and in every place, so what a person
 * typed or said there survives a move.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("./useLanterns", () => ({ useLanterns: () => ({ phase: "ready", decisions: 0, byPlace: {}, firstAt: {}, bySource: {}, split: true }) }));

import AdminGardenShell, { PHONE, type AdminGardenShellProps } from "./AdminGardenShell";
import { navGroups } from "@/components/admin/adminNavGroups";
import { ADMIN_TABS } from "@shared/adminTabs";
import { forgetPageCopy } from "@/components/admin/garden/gardenMemory";

const props = (over: Partial<AdminGardenShellProps> = {}): AdminGardenShellProps => ({
  personKey: "u1", villageName: "Willow Bend", tabs: ADMIN_TABS, launch: null, groups: navGroups(true), tab: null,
  onOpenTab: vi.fn(), onHome: vi.fn(), onSeeOldAdmin: vi.fn(), header: <div />, pagesClass: "admin-root sheet-night",
  find: <input data-testid="find" aria-label="Search Admin" />, children: <main data-testid="page">the page</main>, ...over,
});

beforeEach(() => {
  localStorage.clear();
  forgetPageCopy();
  // A wide screen: it says yes to every question but the phone's, which would make it both at once.
  vi.stubGlobal("matchMedia", vi.fn((q: string) => ({ matches: q !== PHONE, media: q, addEventListener: () => {}, removeEventListener: () => {} })));
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the kit's page in the garden", () => {
  it("draws one side panel with Find anything, beside the grounds", () => {
    render(<AdminGardenShell {...props()} />);
    const panel = document.querySelector("[data-kit-side-panel]");
    expect(panel).toBeTruthy();
    expect(panel!.contains(screen.getByTestId("find"))).toBe(true);
    expect(document.querySelector("[data-garden-home]")).toBeTruthy();
    expect(document.querySelectorAll("[data-kit-side-panel]").length).toBe(1);
  });

  it("keeps the very same panel when a person moves from the grounds into a place", () => {
    const { rerender } = render(<AdminGardenShell {...props()} />);
    const before = document.querySelector("[data-kit-side-panel]");
    (screen.getByTestId("find") as HTMLInputElement).value = "ledger";
    rerender(<AdminGardenShell {...props({ tab: "ledger" })} />);
    expect(document.querySelector('[data-garden-place="store"]')).toBeTruthy();
    expect(document.querySelector("[data-kit-side-panel]")).toBe(before);
    expect((screen.getByTestId("find") as HTMLInputElement).value).toBe("ledger");
    expect(screen.getByTestId("page")).toBeTruthy();
  });

  it("starts the side panel under the way back in a place, so Scarlet's box is on the screen as the room opens", () => {
    const top = () => (document.querySelector("[data-garden-kit]") as HTMLElement).style.getPropertyValue("--kit-panel-top");
    const { rerender } = render(<AdminGardenShell {...props()} />);
    expect(top()).toBe("10rem");
    // The way back's row in a place: its own 24 px above and the button's 44 px (measured 68 px at 1440, 23 Dec 2026).
    rerender(<AdminGardenShell {...props({ tab: "ledger" })} />);
    expect(document.querySelector("[data-garden-back-row]")!.className).toContain("sm:p-6 sm:pb-0");
    expect(top()).toBe(`${10 + (24 + 44) / 16}rem`);
  });

  it("hands the place's name and rooms to the kit's head, so a phone reads them before the place's rail (mobile pass, 7 Dec 2026)", () => {
    render(<AdminGardenShell {...props({ tab: "ledger" })} />);
    const head = document.querySelector("[data-kit-head] [data-garden-place-head='store']");
    expect(head).toBeTruthy();
    expect(head!.querySelector("nav")).toBeTruthy();
    // The section keeps the page and labels itself by the name, which now stands in the head.
    const section = document.querySelector('section[data-garden-place="store"]')!;
    expect(section.querySelector("nav")).toBeNull();
    expect(document.getElementById(section.getAttribute("aria-labelledby")!)!.closest("[data-kit-head]")).toBeTruthy();
    // CONTROL: without the kit, the name and rooms stay at the top of the section.
    cleanup();
    render(<AdminGardenShell {...props({ tab: "ledger", find: undefined })} />);
    expect(document.querySelector("[data-kit-head]")).toBeNull();
    expect(document.querySelector('section[data-garden-place="store"] nav')).toBeTruthy();
  });

  it("the header names every place, so on a phone the place's own name is kept for a screen reader alone", () => {
    const header = (title: { place?: string } | null) => <div data-testid="header">{title?.place ?? "unnamed"}</div>;
    // With views of its own, and without them.
    for (const over of [{ onOpenView: vi.fn() }, {}]) {
      render(<AdminGardenShell {...props({ tab: "ledger", header, ...over })} />);
      expect(screen.getByTestId("header").textContent).toBe("The Store");
      const name = document.querySelector("[data-garden-place-name]")!;
      expect(name.className).toContain("max-md:sr-only");
      // It stays in the page for a screen reader: hidden by class, never removed.
      expect(name.querySelector("h2")?.textContent).toBeTruthy();
      cleanup();
    }
    // CONTROL: the grounds are no place, so the header is given no place's name there and none is drawn.
    render(<AdminGardenShell {...props({ header })} />);
    expect(screen.getByTestId("header").textContent).toBe("unnamed");
    expect(document.querySelector("[data-garden-place-name]")).toBeNull();
  });

  it("without Find handed in, the garden is drawn as before, with the guide in the frame's own slot", () => {
    render(<AdminGardenShell {...props({ find: undefined })} />);
    expect(document.querySelector("[data-kit-side-panel]")).toBeNull();
    expect(document.querySelector("[data-garden-kit]")).toBeNull();
  });
});
