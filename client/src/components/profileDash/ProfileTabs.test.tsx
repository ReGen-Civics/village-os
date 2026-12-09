// @vitest-environment jsdom
/**
 * THE SHEET'S TABS (B+, the lead's pick, 8 Dec 2026): Road, Roles, Powers, Inventory and Party, a real tablist at
 * every width, one panel at a time. Every /profile#anchor the rest of the app links to still opens its place: a tab,
 * or the quest log above them ("log"). The earlier round's tabs (Today, My work, My roles, My treasury, Sheet) were
 * the phone's alone.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";
import ProfileTabs, { PLACE_KEY, PROFILE_TABS, TAB_OF_ANCHOR, cameBack, panelId, savePlace, savedPlace, scrollWhenShown, tabOfAnchor } from "./ProfileTabs";

i18n.load("en", {});
i18n.activate("en");

describe("the sheet's tabs", () => {
  it("are Today, Road, Roles, Powers, Inventory and Party, as a tablist with counts where there are some", () => {
    render(
      <I18nProvider i18n={i18n}>
        <ProfileTabs tab="today" onTab={() => {}} counts={{ roles: 3, powers: 28, party: 0 }} />
      </I18nProvider>,
    );
    expect(screen.getByRole("tablist")).toBeTruthy();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((b) => b.textContent?.trim())).toEqual(["Today", "Road", "Roles3", "Powers28", "Inventory", "Party", "Agents"]);
    expect(PROFILE_TABS.length).toBeLessThanOrEqual(7);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(tabs[0].getAttribute("aria-controls")).toBe(panelId("today"));
    // Only the selected tab is in the page's tab order; the arrows move between the rest.
    expect(tabs.map((b) => b.tabIndex)).toEqual([0, -1, -1, -1, -1, -1, -1]);
  });

  it("move and select with the arrow keys, Home and End, wrapping at the ends", () => {
    const chosen: string[] = [];
    render(
      <I18nProvider i18n={i18n}>
        <ProfileTabs tab="today" onTab={(t) => chosen.push(t)} />
      </I18nProvider>,
    );
    const road = screen.getByRole("tab", { name: "Today" });
    fireEvent.keyDown(road, { key: "ArrowRight" });
    fireEvent.keyDown(road, { key: "ArrowLeft" });
    fireEvent.keyDown(road, { key: "End" });
    fireEvent.keyDown(road, { key: "Home" });
    expect(chosen).toEqual(["road", "agents", "agents", "today"]);
  });

  it("say the chosen tab in the address, replaced and never pushed, and Today clears it", () => {
    history.replaceState({ kept: 1 }, "", "/profile#cash-owed");
    const before = history.length;
    const chosen: string[] = [];
    render(
      <I18nProvider i18n={i18n}>
        <ProfileTabs tab="today" onTab={(t) => chosen.push(t)} />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Road" }));
    expect(window.location.hash).toBe("#road");
    // The reader's saved place stays in the entry.
    expect(history.state).toEqual({ kept: 1 });
    expect(tabOfAnchor("road")).toBe("road");
    fireEvent.click(screen.getByRole("tab", { name: "Today" }));
    expect(window.location.hash).toBe("");
    expect(history.length).toBe(before);
    expect(chosen.slice(-2)).toEqual(["road", "today"]);
  });

  it("hands the browser its own scroll restore back as the profile goes, whatever it found", () => {
    // An entry the profile had already taken reads "manual" on the way in. Handing that on left a reload or Back on
    // every later page at the top (QA round 5), so the page after the profile always gets "auto".
    history.scrollRestoration = "manual";
    const { unmount } = render(
      <I18nProvider i18n={i18n}>
        <ProfileTabs tab="road" onTab={() => {}} />
      </I18nProvider>,
    );
    unmount();
    expect(history.scrollRestoration).toBe("auto");
  });

  it("open the place each anchor the rest of the app links to lives on", () => {
    expect(TAB_OF_ANCHOR["my-tasks"]).toBe("log");
    expect(TAB_OF_ANCHOR["waiting"]).toBe("log");
    expect(TAB_OF_ANCHOR["cash-owed"]).toBe("inventory");
    expect(TAB_OF_ANCHOR["ledger"]).toBe("inventory");
    expect(TAB_OF_ANCHOR["sheet-paths"]).toBe("road");
    expect(TAB_OF_ANCHOR["invite"]).toBe("party");
    expect(TAB_OF_ANCHOR["powers"]).toBe("powers");
    // The Road's fold of the member's own words opens for a link into it (/profile#gene-keys from the Gene Keys page).
    expect(TAB_OF_ANCHOR["gene-keys"]).toBe("words");
    expect(TAB_OF_ANCHOR["journal"]).toBe("words");
  });

  it("open Roles for the role cards, the section and each role, and the Road for a path's card", () => {
    expect(tabOfAnchor("sheet-roles")).toBe("roles");
    expect(tabOfAnchor("role-seat-garden")).toBe("roles");
    expect(tabOfAnchor("my-moon")).toBe("roles");
    expect(tabOfAnchor("path-resident")).toBe("road");
    expect(tabOfAnchor("nowhere")).toBeUndefined();
  });

  /** A target jsdom can place: drawn, visible, and at `at.top` on the page (jsdom has no layout). */
  const target = (id: string, at: { top: number }) => {
    const el = document.createElement("div");
    el.id = id;
    el.scrollIntoView = vi.fn();
    el.getClientRects = () => [{}] as unknown as DOMRectList;
    el.getBoundingClientRect = () => ({ top: at.top }) as DOMRect;
    return el;
  };

  it("scroll to an anchor once its tab draws it, and again each time the reads above push it down", () => {
    vi.useFakeTimers();
    try {
      const at = { top: 1600 };
      const el = target("my-moon", at);
      scrollWhenShown("my-moon");
      expect(el.scrollIntoView).not.toHaveBeenCalled();
      // Drawn a moment later.
      document.body.appendChild(el);
      vi.advanceTimersByTime(100);
      expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
      // The cards above land and push it 6,900px down: it follows.
      at.top = 8500;
      vi.advanceTimersByTime(100);
      expect(el.scrollIntoView).toHaveBeenCalledTimes(2);
      // A pause between reads is no reason to stop: a read that lands two seconds later is followed too.
      vi.advanceTimersByTime(2000);
      expect(el.scrollIntoView).toHaveBeenCalledTimes(2);
      at.top = 9000;
      vi.advanceTimersByTime(100);
      expect(el.scrollIntoView).toHaveBeenCalledTimes(3);
      // Ten seconds on, it has let go.
      vi.advanceTimersByTime(10000);
      at.top = 9500;
      vi.advanceTimersByTime(500);
      expect(el.scrollIntoView).toHaveBeenCalledTimes(3);
      el.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  /** Where the page sits, as jsdom cannot scroll. */
  const pageAt = (y: number) => Object.defineProperty(window, "scrollY", { value: y, configurable: true });

  it("never yanks a reader who moved before the target was drawn", () => {
    vi.useFakeTimers();
    try {
      pageAt(0);
      const el = target("my-moon", { top: 1600 });
      scrollWhenShown("my-moon");
      // The reader scrolls (a wheel before the listeners, or a scrollbar) while the reads are still out.
      pageAt(900);
      vi.advanceTimersByTime(100);
      document.body.appendChild(el);
      vi.advanceTimersByTime(5000);
      expect(el.scrollIntoView).not.toHaveBeenCalled();
      el.remove();
    } finally {
      pageAt(0);
      vi.useRealTimers();
    }
  });

  it("does not follow on arrival when the page is already scrolled and nothing is drawn yet", () => {
    vi.useFakeTimers();
    try {
      pageAt(640); // the browser put a reader back where they were, or they scrolled first
      const el = target("roles", { top: 300 });
      scrollWhenShown("roles", { arrival: true });
      document.body.appendChild(el);
      vi.advanceTimersByTime(3000);
      expect(el.scrollIntoView).not.toHaveBeenCalled();
      // A jump made on the page (not an arrival) still follows from wherever the page sits.
      scrollWhenShown("roles");
      expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
      window.dispatchEvent(new Event("wheel"));
      el.remove();
    } finally {
      pageAt(0);
      vi.useRealTimers();
    }
  });

  it("keeps following through a key or a press inside a dialog, and holds off the browser's restore and anchoring", () => {
    vi.useFakeTimers();
    try {
      pageAt(0);
      const at = { top: 1200 };
      const el = target("my-moon", at);
      document.body.appendChild(el);
      const dialog = document.createElement("div");
      dialog.setAttribute("role", "dialog");
      const close = document.createElement("button");
      dialog.appendChild(close);
      document.body.appendChild(dialog);
      history.scrollRestoration = "auto";
      scrollWhenShown("my-moon");
      expect(history.scrollRestoration).toBe("manual");
      expect(document.documentElement.style.overflowAnchor).toBe("none");
      expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
      // Escape closes the level-up moment: that is not the reader taking the page.
      close.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      close.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      at.top = 2400;
      vi.advanceTimersByTime(100);
      expect(el.scrollIntoView).toHaveBeenCalledTimes(2);
      // A key outside the dialog is: it lets go, and the browser's own restore comes back.
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      at.top = 3000;
      vi.advanceTimersByTime(300);
      expect(el.scrollIntoView).toHaveBeenCalledTimes(2);
      // The page keeps its own place for this entry, so the browser's restore stays off for it; anchoring comes back.
      expect(history.scrollRestoration).toBe("manual");
      expect(document.documentElement.style.overflowAnchor).toBe("");
      history.scrollRestoration = "auto";
      dialog.remove();
      el.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it("puts a reader who comes back where they were beside the anchor, however the reads above it land", () => {
    vi.useFakeTimers();
    const to = vi.fn();
    const scrollTo = window.scrollTo;
    window.scrollTo = to as unknown as typeof window.scrollTo;
    try {
      pageAt(0);
      const at = { top: 1600 };
      const el = target("my-moon", at);
      // The reader sat 140px past the top of My moon when they left.
      scrollWhenShown("my-moon", { offset: 140, back: true });
      // The browser's own restore moves the page before anything is drawn: not the reader, so it carries on.
      pageAt(296);
      vi.advanceTimersByTime(100);
      document.body.appendChild(el);
      at.top = 1600 - 296;
      vi.advanceTimersByTime(100);
      expect(to).toHaveBeenLastCalledWith({ top: 1740, behavior: "instant" });
      expect(el.scrollIntoView).not.toHaveBeenCalled();
      // The cards above land: it follows the anchor and keeps the reader's place beside it.
      at.top = 8000 - 296;
      vi.advanceTimersByTime(100);
      expect(to).toHaveBeenLastCalledWith({ top: 8140, behavior: "instant" });
      window.dispatchEvent(new Event("wheel"));
      el.remove();
    } finally {
      window.scrollTo = scrollTo;
      pageAt(0);
      vi.useRealTimers();
    }
  });

  it("keeps the reader's place in the page's own history entry, for that anchor only", () => {
    const el = target("my-moon", { top: -140 });
    document.body.appendChild(el);
    history.replaceState({ kept: 1 }, "");
    savePlace("my-moon");
    expect(history.state).toEqual({ kept: 1, [PLACE_KEY]: { id: "my-moon", offset: 140 } });
    expect(savedPlace("my-moon")).toBe(140);
    expect(savedPlace("roles")).toBeUndefined();
    expect(savedPlace("my-moon", null)).toBeUndefined();
    el.remove();
    history.replaceState(null, "");
  });

  it("knows a reload or a Back of this very address from an arrival", () => {
    const entries = vi.spyOn(performance, "getEntriesByType");
    try {
      entries.mockReturnValue([{ type: "reload", name: window.location.href }] as unknown as PerformanceEntryList);
      expect(cameBack()).toBe(true);
      entries.mockReturnValue([{ type: "back_forward", name: window.location.href }] as unknown as PerformanceEntryList);
      expect(cameBack()).toBe(true);
      // A reload of another page, then a link here, is an arrival.
      entries.mockReturnValue([{ type: "reload", name: "http://localhost/quests" }] as unknown as PerformanceEntryList);
      expect(cameBack()).toBe(false);
      entries.mockReturnValue([{ type: "navigate", name: window.location.href }] as unknown as PerformanceEntryList);
      expect(cameBack()).toBe(false);
    } finally {
      entries.mockRestore();
    }
  });

  it("counts the page's own instant scroll that leaves the target at its margin as a placement", () => {
    vi.useFakeTimers();
    try {
      pageAt(0);
      const at = { top: 900 };
      const el = target("role-seat-welcome", at);
      el.style.scrollMarginTop = "160px";
      document.body.appendChild(el);
      scrollWhenShown("role-seat-welcome");
      expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
      // Somebody else scrolls the card exactly under the bars: the target holds still on the page.
      pageAt(740);
      at.top = 160;
      vi.advanceTimersByTime(100);
      // Still following: when a read lands above, it is placed again.
      at.top = 160 + 51;
      vi.advanceTimersByTime(100);
      expect(el.scrollIntoView).toHaveBeenCalledTimes(2);
      window.dispatchEvent(new Event("wheel"));
      el.remove();
    } finally {
      pageAt(0);
      vi.useRealTimers();
    }
  });

  it("let go the moment the reader scrolls, and give up after ten seconds", () => {
    vi.useFakeTimers();
    try {
      const at = { top: 500 };
      const el = target("about", at);
      document.body.appendChild(el);
      scrollWhenShown("about");
      expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
      window.dispatchEvent(new Event("wheel"));
      at.top = 4000;
      vi.advanceTimersByTime(500);
      expect(el.scrollIntoView).toHaveBeenCalledTimes(1);
      el.remove();

      // A scrollbar drag fires no event: the page moved while the target held still, so it lets go too.
      const still = { top: 700 };
      const held = target("wallet", still);
      document.body.appendChild(held);
      scrollWhenShown("wallet");
      expect(held.scrollIntoView).toHaveBeenCalledTimes(1);
      // The reader drags 400px down: the target moves up the screen and stays where it is on the page.
      Object.defineProperty(window, "scrollY", { value: 400, configurable: true });
      still.top = 300;
      vi.advanceTimersByTime(100);
      still.top = 0;
      Object.defineProperty(window, "scrollY", { value: 700, configurable: true });
      vi.advanceTimersByTime(300);
      expect(held.scrollIntoView).toHaveBeenCalledTimes(1);
      Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
      held.remove();

      // A target that never settles is chased for ten seconds at most.
      const moving = { top: 0 };
      const restless = target("ledger", moving);
      document.body.appendChild(restless);
      scrollWhenShown("ledger");
      for (let i = 0; i < 150; i++) {
        moving.top += 50;
        vi.advanceTimersByTime(100);
      }
      expect((restless.scrollIntoView as ReturnType<typeof vi.fn>).mock.calls.length).toBeLessThanOrEqual(101);
      restless.remove();
    } finally {
      vi.useRealTimers();
    }
  });

  it("stand at the top of the page, with the plate and the quest log on Today", () => {
    const page = readFileSync(resolve(__dirname, "../../pages/Profile.tsx"), "utf8");
    const tabsAt = page.indexOf("<ProfileTabs");
    const todayAt = page.indexOf('panelId("today")');
    expect(tabsAt).toBeGreaterThan(-1);
    expect(tabsAt).toBeLessThan(todayAt);
    expect(page.indexOf("<SheetTopRow")).toBeGreaterThan(todayAt);
    expect(page.indexOf("<ProfileHero")).toBeGreaterThan(todayAt);
    const roles = page.slice(page.indexOf('"roles",'), page.indexOf('"powers",', page.indexOf('"roles",')));
    expect(roles).toContain("<ProposeBanner");
    expect(roles).toContain("<RolesBand");
  });

  it("put an applicant's card before the plate on a phone, read once, and leave the wide layout alone", () => {
    const page = readFileSync(resolve(__dirname, "../../pages/Profile.tsx"), "utf8");
    // One ApplicantCards on the page: the card reads /api/me/application-next once.
    expect(page.match(/<ApplicantCards \/>/g)).toHaveLength(1);
    const log = page.slice(page.indexOf('data-quest-log=""') - 200, page.indexOf('data-quest-log=""'));
    // Below lg the quest log column dissolves into the page's one column; from lg up it is the same column as before.
    expect(log).toContain('className="contents min-w-0 lg:flex lg:flex-col lg:gap-8 lg:pt-16"');
    const cards = page.slice(page.indexOf("<ApplicantCards />") - 120, page.indexOf("<ApplicantCards />"));
    expect(cards).toContain("max-lg:order-first");
  });
});
