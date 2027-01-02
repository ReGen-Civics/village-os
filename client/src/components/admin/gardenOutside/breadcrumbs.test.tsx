// @vitest-environment jsdom
/**
 * BREADCRUMBS BETWEEN PLACES (the lead, 1 Dec 2026): a room that moved keeps one line in the place it left, opening it
 * where it lives now. Rooms audit, move 1: Compare proposals lives at the Gate, and the Hall keeps "Explore role
 * proposals in the Gate".
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import { ADMIN_TABS, tabEntry } from "@shared/adminTabs";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { LANTERN_OF } from "@shared/gardenLanternOf";
import { GARDEN_OUTSIDE_PAGES } from "@shared/gardenOutsidePages";
import { BREADCRUMBS, breadcrumbsIn } from "./breadcrumbs";
import OutsideRow from "./OutsideRow";

vi.mock("@/modules/ModuleProvider", () => ({ useModules: () => ({ loaded: true }), moduleIsOn: () => true }));

i18n.loadAndActivate({ locale: "en", messages: {} });
afterEach(cleanup);

describe("the breadcrumb table", () => {
  it("points every breadcrumb at a real tab that lives somewhere else", () => {
    for (const b of BREADCRUMBS) {
      expect((GARDEN_PLACE_KEYS as readonly string[]).includes(b.in)).toBe(true);
      // Exactly one of a tab or a door.
      expect(!!b.tab !== !!b.href, `${b.label.id ?? b.tab ?? b.href} names a tab or a door`).toBe(true);
      if (b.tab) {
        const tab = tabEntry(b.tab);
        expect(tab, `${b.tab} is a tab`).toBeDefined();
        expect(tab!.place, `${b.tab} has left ${b.in}`).not.toBe(b.in);
      } else {
        // A door breadcrumb names a page some OTHER place lists now.
        const home = GARDEN_OUTSIDE_PAGES.find((m) => m.pages.some((p) => p.href === b.href));
        expect(home, `${b.href} is a page with an address`).toBeDefined();
        expect(home!.place, `${b.href} has left ${b.in}`).not.toBe(b.in);
      }
    }
  });

  it("puts Feedback and Reports at the Fire, rooms and lanterns together, with breadcrumbs in the Hall", () => {
    // A room and the lantern that says it waits move together, or the Hall would light for work it no longer holds.
    expect(tabEntry("feedback")?.place).toBe("fire");
    expect(tabEntry("reports")?.place).toBe("fire");
    expect(LANTERN_OF.feedback).toBe("fire");
    expect(LANTERN_OF.report).toBe("fire");
    expect(breadcrumbsIn("hall").map((b) => b.tab)).toEqual(expect.arrayContaining(["feedback", "reports"]));
  });

  it("puts the five unsure rooms in their most likely homes, each with its breadcrumb (the lead, 1 Dec 2026)", () => {
    const homes = { "art-library": ["library", "hall"], "badges-admin": ["hall", "greenhouse"], "exchange-admin": ["store", "greenhouse"], "crowdpool-admin": ["store", "greenhouse"], "calls-admin": ["tower", "greenhouse"] } as const;
    for (const [tab, [home, left]] of Object.entries(homes)) {
      expect(tabEntry(tab)?.place, tab).toBe(home);
      expect(breadcrumbsIn(left).map((b) => b.tab), `${tab} breadcrumb in ${left}`).toContain(tab);
    }
  });

  it("puts Compare proposals at the Gate, and leaves its breadcrumb in the Hall", () => {
    expect(ADMIN_TABS.find((t) => t.key === "compare")?.place).toBe("gate");
    expect(breadcrumbsIn("hall").map((b) => b.tab)).toContain("compare");
  });
});

const show = (place: "hall" | "gate", canOpen: (k: string) => boolean, onOpenTab = vi.fn()) => {
  render(<I18nProvider i18n={i18n}><OutsideRow place={place} current={null} onOpenTab={onOpenTab} canOpen={canOpen} /></I18nProvider>);
  return onOpenTab;
};

describe("a breadcrumb in its place's row", () => {
  it("links a moved door from the place it left (Meeting templates from the Stage, Village health from the Spring)", () => {
    show("stage" as never, () => true);
    expect(screen.getByRole("link", { name: /Meeting templates are in the Library/ }).getAttribute("href")).toBe("/sessions");
    cleanup();
    show("spring" as never, () => true);
    expect(screen.getByRole("link", { name: /The land's health ledger is in the Greenhouse/ }).getAttribute("href")).toBe("/village-health");
  });

  it("opens Compare proposals from the Hall, where it lives now", () => {
    const open = show("hall", () => true);
    fireEvent.click(screen.getByRole("button", { name: /Explore role proposals in the Gate/ }));
    expect(open).toHaveBeenCalledWith("compare");
  });

  it("is drawn apart from the pages beside Admin when a place asks for one part", () => {
    const one = (part: "pages" | "moved") => render(<I18nProvider i18n={i18n}><OutsideRow place="hall" part={part} current={null} onOpenTab={vi.fn()} canOpen={() => true} /></I18nProvider>);
    one("pages");
    expect(document.querySelector("[data-garden-outside-row]")).toBeTruthy();
    expect(document.querySelector("[data-garden-breadcrumbs]")).toBeNull();
    cleanup();
    one("moved");
    expect(document.querySelector("[data-garden-outside-row]")).toBeNull();
    expect(screen.getByRole("button", { name: /Explore role proposals in the Gate/ })).toBeTruthy();
  });

  it("is not drawn for a person who cannot open the room", () => {
    show("hall", () => false);
    expect(screen.queryByRole("button", { name: /Explore role proposals/ })).toBeNull();
  });

  it("is not drawn in the place the room moved to", () => {
    show("gate", () => true);
    expect(screen.queryByRole("button", { name: /Explore role proposals/ })).toBeNull();
  });
});

describe("All forms' breadcrumbs (the rooms audit, 1 Dec 2026)", () => {
  it("opens All forms at the Fire from the Hall and from the Gate", () => {
    expect(ADMIN_TABS.find((t) => t.key === "submissions")?.place).toBe("fire");
    for (const [place, name] of [["hall", /Forms people sent are at the Fire/], ["gate", /Every form, members' included, is at the Fire/]] as const) {
      const open = show(place, () => true);
      fireEvent.click(screen.getByRole("button", { name }));
      expect(open).toHaveBeenCalledWith("submissions");
      cleanup();
    }
  });
});

describe("the decision pages' breadcrumb", () => {
  it("links the Hall to Decisions, which waits at the Fire", () => {
    render(<I18nProvider i18n={i18n}><OutsideRow place="hall" current={null} onOpenTab={vi.fn()} canOpen={() => true} /></I18nProvider>);
    expect(screen.getByRole("link", { name: /Changes to decide are at the Fire/ }).getAttribute("href")).toBe("/governance/decisions");
  });
});

describe("the investors rule's breadcrumb", () => {
  it("opens the investor page in the Library from the Store", () => {
    expect(ADMIN_TABS.find((t) => t.key === "investor-summary")?.place).toBe("library");
    const open = vi.fn();
    render(<I18nProvider i18n={i18n}><OutsideRow place="store" current={null} onOpenTab={open} canOpen={() => true} /></I18nProvider>);
    fireEvent.click(screen.getByRole("button", { name: /The investor page and vault are in the Library/ }));
    expect(open).toHaveBeenCalledWith("investor-summary");
  });
});
