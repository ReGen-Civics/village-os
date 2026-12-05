// @vitest-environment jsdom
/**
 * THE FOOTER'S OBVIOUS WAY INTO FIXES & FEATURES (the founder's first words for the fix desk: "an obvious button in
 * the footer for 'fixes & features'"; the live test of 1.4.47 found only a plain text link among nine). The footer's
 * first column, under the village's own line, now holds a real button with the form's mark and the words, drawn in the
 * band's own button look; the Community column keeps its text link, so nothing people learned moves. Both open the same
 * form, and the button holds focus so the panel can give it back on close.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Router } from "wouter";
import { OPEN_FEEDBACK_EVENT } from "@/lib/guideFeedback";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, logout: vi.fn() }) }));
vi.mock("@/modules/ModuleProvider", () => ({ useModules: () => ({ modules: [], loaded: true, failed: false }) }));
vi.mock("@/lib/gameApi", () => ({
  useGameConfig: () => ({ project: { name: "Willowbrook", tagline: "", memberName: "", location: "", adminPath: "/admin", footerBlurb: "A village by the river." }, images: {} }),
  altOr: (value: string | undefined, fallback: string) => (typeof value === "string" ? value : fallback),
}));
vi.mock("@/components/NotificationBell", () => ({ default: () => null }));
vi.mock("@/components/NotificationToasts", () => ({ default: () => null }));
vi.mock("@/components/RewardMoment", () => ({ default: () => null }));
vi.mock("./mobile/MobileTabBar", () => ({ default: () => null, isBareRoute: () => false }));
vi.mock("./mobile/MobileFab", () => ({ default: () => null }));
vi.mock("./NextStepTrail", () => ({ default: () => null }));

import Layout from "./Layout";
import { BAND_BUTTON } from "./feedback/FooterFixes";

const opened = vi.fn();
beforeEach(() => {
  opened.mockReset();
  window.addEventListener(OPEN_FEEDBACK_EVENT, opened);
});
afterEach(() => {
  window.removeEventListener(OPEN_FEEDBACK_EVENT, opened);
  cleanup();
});

const footer = () => {
  render(
    <Router>
      <Layout>
        <p>page body</p>
      </Layout>
    </Router>,
  );
  return screen.getByRole("contentinfo");
};

describe("the footer's Fixes & features button", () => {
  it("is a real button with the form's mark in the footer's first column, under the village's line", () => {
    const foot = footer();
    const all = within(foot).getAllByRole("button", { name: "Fixes & features" });
    expect(all).toHaveLength(2);
    const button = foot.querySelector<HTMLButtonElement>("[data-footer-fixes]")!;
    expect(all).toContain(button);
    expect(button.querySelector("svg[data-fixes-mark]")).not.toBeNull();
    // The first column: the one holding the village's own line.
    const firstColumn = foot.querySelector(".grid")!.firstElementChild!;
    expect(firstColumn.contains(button)).toBe(true);
    expect(within(firstColumn as HTMLElement).getByText("A village by the river.")).toBeInTheDocument();
    // The band's own button look, the header's "Main Site" button's classes.
    for (const cls of BAND_BUTTON.split(/\s+/)) expect(button.classList).toContain(cls);
  });

  it("opens the same form the Community link opens, and holds focus so the panel can give it back", () => {
    const foot = footer();
    const button = foot.querySelector<HTMLButtonElement>("[data-footer-fixes]")!;
    fireEvent.click(button);
    expect(opened).toHaveBeenCalledTimes(1);
    expect(button).toHaveFocus();
    const link = within(foot).getAllByRole("button", { name: "Fixes & features" }).find((b) => b !== button)!;
    fireEvent.click(link);
    expect(opened).toHaveBeenCalledTimes(2);
  });
});
