// @vitest-environment jsdom
/**
 * THE SHELL AT THE PORTAL ENTRANCE (the visitor audit, 27 Dec 2026). While the entrance is the page, the phone's tab
 * bar and the path strip are not drawn: every place they offer leads back to the same form, and at 360 by 640 in
 * Spanish the bar covered the first screen's one door. Every other page keeps both. The header's navigation has a
 * name on every page, as the phone's bar does, so a screen reader's landmark list tells the two apart.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Router } from "wouter";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, logout: vi.fn() }) }));
vi.mock("@/modules/ModuleProvider", () => ({ useModules: () => ({ modules: [], loaded: true, failed: false }) }));
vi.mock("@/lib/gameApi", () => ({
  useGameConfig: () => ({ project: { name: "Willowbrook", siteUrl: "https://willowbrook.example" }, images: {} }),
  altOr: (value: string | undefined, fallback: string) => (typeof value === "string" ? value : fallback),
}));
vi.mock("@/components/NotificationBell", () => ({ default: () => null }));
vi.mock("@/components/NotificationToasts", () => ({ default: () => null }));
vi.mock("@/components/RewardMoment", () => ({ default: () => null }));
vi.mock("./mobile/MobileTabBar", () => ({ default: () => <nav data-testid="tab-bar" aria-label="Bottom navigation" />, isBareRoute: () => false }));
vi.mock("./mobile/MobileFab", () => ({ default: () => null }));
vi.mock("./NextStepTrail", () => ({ default: () => <aside data-testid="path-strip" /> }));

import Layout from "./Layout";

afterEach(cleanup);

const shell = (atEntrance?: boolean) =>
  render(
    <Router>
      <Layout atEntrance={atEntrance}>
        <p>page body</p>
      </Layout>
    </Router>,
  );

describe("the shell at the portal entrance", () => {
  it("draws the phone's tab bar and the path strip on every other page, with room kept for the bar", () => {
    const { container } = shell();
    expect(screen.getByTestId("tab-bar")).toBeTruthy();
    expect(screen.getByTestId("path-strip")).toBeTruthy();
    expect(container.querySelector('div[aria-hidden="true"][style*="--tabbar-h"]')).not.toBeNull();
  });

  it("draws neither while the entrance is the page, and gives the bar's band back to it", () => {
    const { container } = shell(true);
    expect(screen.queryByTestId("tab-bar")).toBeNull();
    expect(screen.queryByTestId("path-strip")).toBeNull();
    expect(container.querySelector('div[aria-hidden="true"][style*="--tabbar-h"]')).toBeNull();
    // The entrance's first screen pads its foot by the bar's height; with no bar that height is nothing.
    expect((container.firstElementChild as HTMLElement).style.getPropertyValue("--tabbar-h")).toBe("0px");
    expect(screen.getByText("page body")).toBeTruthy();
  });

  it("names the header's navigation, at the entrance and everywhere else", () => {
    for (const at of [false, true]) {
      shell(at);
      expect(screen.getByRole("banner").querySelector("nav")?.getAttribute("aria-label")).toBe("Main");
      cleanup();
    }
  });
});
