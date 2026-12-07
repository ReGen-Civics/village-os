// @vitest-environment jsdom
/**
 * THE HALL DRAWS THE ONE ORG CHART (the lead, 2 Dec 2026): the Org chart's top level is the Map's own chart, read from
 * /api/org/chart with the admin's sign-in, its cards linking to each role's full page. The circles as a list stay one
 * press away, and a role's address still opens that role's full page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const seen: Array<Record<string, any>> = [];
vi.mock("@/components/power/OrgChart", () => ({
  default: (p: Record<string, any>) => {
    seen.push(p);
    return <p data-testid="shared-chart">the one org chart</p>;
  },
}));

import { OrgChartTab } from "./OrgChartTab";
import { resetUnsavedForTests } from "@/lib/unsavedChanges";

const org = {
  circles: [{ id: "c-land", name: "Land Circle", status: "active", purpose: "", isExample: false }],
  roles: [{ id: "r-water", name: "Water Steward", circleId: "c-land", seats: 1, state: "open", holders: [], holderCount: 0, accountabilities: [] }],
};

beforeEach(() => {
  seen.length = 0;
  window.scrollTo = vi.fn() as any;
  vi.stubGlobal("fetch", vi.fn(async (url: any) => {
    const path = String(url);
    const body = /\/org(\?|$)/.test(path) ? org : [];
    return { ok: true, status: 200, json: async () => body };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetUnsavedForTests();
});

describe("the Hall's Org chart", () => {
  it("draws the one org chart at its top level, read from the Hall's address with this sign-in, the list beneath", async () => {
    window.history.replaceState({}, "", "/admin?tab=org-chart");
    const { container } = render(<OrgChartTab password="secret" />);
    expect(await screen.findByTestId("shared-chart")).toBeTruthy();
    const props = seen[seen.length - 1];
    expect(props.frame).toBe("embed");
    expect(props.source).toBe("/api/org/chart");
    expect(JSON.stringify(props.authHeaders())).toContain("secret");
    // A card's "Edit the whole role" opens that role's full page, the Org chart's own role address.
    expect(props.roleHref("r-water")).toBe("/admin?tab=org-chart&role=r-water");
    expect(container.querySelector("[data-org-chart-list]")).not.toBeNull();
  });

  it("opens a role's full page by its address, with no chart drawn over it", async () => {
    window.history.replaceState({}, "", "/admin?tab=org-chart&role=r-water");
    render(<OrgChartTab password="secret" />);
    await waitFor(() => expect(screen.getAllByText("Water Steward").length).toBeGreaterThan(0));
    expect(screen.queryByTestId("shared-chart")).toBeNull();
  });
});
