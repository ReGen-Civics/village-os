// @vitest-environment jsdom
/**
 * THE SIDE PANEL'S FOOT (train 153's review, item 2): it said "The guide is off for this village. Turn her on" even
 * while she answered. It says she is off only while she is not drawn, and why: for want of the village's own AI key
 * ("Add the key", where the key is added) or by the switch ("Turn her on").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

vi.mock("./useLanterns", () => ({ useLanterns: () => ({ phase: "ready", decisions: 0, byPlace: {}, firstAt: {}, bySource: {}, items: [], split: true }) }));
const seat = vi.hoisted(() => ({ present: false }));
vi.mock("@/components/admin/dock/guideSeat", async (load) => ({ ...(await load<typeof import("@/components/admin/dock/guideSeat")>()), useGuidePresent: () => seat.present }));
const status = vi.hoisted(() => ({ off: null as "switch" | "key" | null, asked: 0 }));
vi.mock("@/components/admin/adminHelperApi", async (load) => ({
  ...(await load<typeof import("@/components/admin/adminHelperApi")>()),
  fetchHelperStatus: async () => {
    status.asked += 1;
    return { on: status.off === null, guide: "Scarlet", off: status.off, provider: null, available: [], names: {} };
  },
}));

import AdminGardenShell from "./AdminGardenShell";
import { navGroups } from "@/components/admin/adminNavGroups";
import { ADMIN_TABS } from "@shared/adminTabs";
import { forgetPageCopy } from "@/components/admin/garden/gardenMemory";

const show = () =>
  render(
    <AdminGardenShell personKey="u1" villageName="Willow Bend" tabs={ADMIN_TABS} launch={null} groups={navGroups(true)} tab={null} token="tok"
      onOpenTab={vi.fn()} onHome={vi.fn()} onSeeOldAdmin={vi.fn()} header={<div />} pagesClass="admin-root sheet-night" find={<input aria-label="Search Admin" />}>
      <main>the page</main>
    </AdminGardenShell>,
  );
const foot = () => document.querySelector<HTMLElement>("[data-kit-side-guide-off]");

beforeEach(() => {
  localStorage.clear();
  forgetPageCopy();
  seat.present = false;
  status.off = null;
  status.asked = 0;
  vi.stubGlobal("matchMedia", vi.fn((q: string) => ({ matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} })));
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the side panel's foot", () => {
  it("says nothing about the guide being off while she is drawn, and asks nothing", async () => {
    seat.present = true;
    show();
    await new Promise((r) => setTimeout(r, 20));
    expect(foot()).toBeNull();
    expect(status.asked).toBe(0);
  });

  it("while she is off for want of the village's own key, says so and links to where the key is added", async () => {
    status.off = "key";
    show();
    await waitFor(() => expect(foot()?.textContent).toMatch(/until the village adds its own AI key/));
    const link = screen.getByRole("link", { name: "Add the key" });
    expect(link.getAttribute("href")).toBe("/admin?tab=integrations");
  });

  it("while her switch is off, says the guide is off and offers to turn her on", async () => {
    status.off = "switch";
    show();
    await waitFor(() => expect(status.asked).toBe(1));
    expect(foot()?.textContent).toMatch(/The guide is off for this village/);
    expect(screen.getByRole("link", { name: "Turn her on" }).getAttribute("href")).toBe("/admin?tab=variables&variable=platform.admin_guide_dock");
  });
});
