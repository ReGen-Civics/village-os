// @vitest-environment jsdom
/**
 * THE ONE ORG CHART'S STATES (the lead, 2 Dec 2026: one chart for the Map and the Hall). The Hall's Org chart always
 * said when it was reading, when it could not read, and when the village had nothing yet; the shared chart says all
 * three, in both places. Embedded in the Hall it reads its own source whether or not the village runs the map module.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { I18nProvider } from "@lingui/react";
import { i18n } from "@lingui/core";

const moduleOn = { value: false };
vi.mock("@/modules/ModuleProvider", () => ({
  useModules: () => ({ loaded: true, modules: [], failed: false }),
  useModule: (id: string) => (id === "map" && moduleOn.value ? { id: "map" } : undefined),
  useHypha: () => ({ on: false }),
  moduleIsOn: () => false,
}));
vi.mock("@/components/ExamplesBanner", () => ({ ExamplesBanner: () => null, useExampleModules: () => ({ modules: [] }) }));
vi.mock("@/components/map/useHearths", () => ({ useHearths: () => null }));
vi.mock("@/components/modules/ModuleGate", () => ({ default: () => <p data-testid="module-door">off</p> }));

import OrgChart from "./OrgChart";

i18n.loadAndActivate({ locale: "en", messages: {} });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  moduleOn.value = false;
});

const EMPTY = {
  circles: [], roles: [], quests: [], relationTypes: [], relations: [],
  power: { shape: "circle", decidesBy: "consent", glossary: { shapes: [], decidesBy: [], domains: [], howChosen: [] } },
  season: { current: null, nextRollAt: null },
  viewer: { viewPeople: true, canContact: false },
  vacantHighlight: false, conciergeEnabled: false,
};

const show = () => render(<I18nProvider i18n={i18n}><OrgChart frame="embed" source="/api/org/chart" authHeaders={() => ({ "x-admin": "1" })} /></I18nProvider>);

describe("the shared org chart, embedded in a place", () => {
  it("says it is reading, then that the village has no circles or roles yet, read from its own source with the map module off", async () => {
    let answer: (r: Response) => void = () => {};
    const fetch = vi.fn((url: string) => (url === "/api/org/chart" ? new Promise<Response>((r) => { answer = r; }) : Promise.resolve(new Response("{}", { status: 404 }))));
    vi.stubGlobal("fetch", fetch);
    const { container } = show();
    expect(container.querySelector('[data-org-chart-state="loading"]')).not.toBeNull();
    expect(fetch).toHaveBeenCalledWith("/api/org/chart", { headers: { "x-admin": "1" } });
    answer(new Response(JSON.stringify(EMPTY), { status: 200 }));
    await waitFor(() => expect(container.querySelector('[data-org-chart-state="empty"]')).not.toBeNull());
    expect(screen.getByText("No circles or roles yet.")).toBeTruthy();
  });

  it("says a read that failed as failed, never as an empty village, and reads again on request", async () => {
    const fetch = vi.fn(async (url: string) => (url === "/api/org/chart" ? new Response("{}", { status: 500 }) : new Response("{}", { status: 404 })));
    vi.stubGlobal("fetch", fetch);
    const { container } = show();
    await waitFor(() => expect(container.querySelector('[data-org-chart-state="failed"]')).not.toBeNull());
    expect(container.querySelector('[data-org-chart-state="empty"]')).toBeNull();
    const before = fetch.mock.calls.filter(([u]) => u === "/api/org/chart").length;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(fetch.mock.calls.filter(([u]) => u === "/api/org/chart").length).toBe(before + 1));
  });

  it("as the Map's page, reads nothing while the map module is off", () => {
    const fetch = vi.fn(async (_url: string) => new Response("{}", { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    render(<I18nProvider i18n={i18n}><OrgChart /></I18nProvider>);
    expect(screen.getByTestId("module-door")).toBeTruthy();
    expect(fetch.mock.calls.some(([u]) => String(u).startsWith("/api/map"))).toBe(false);
  });
});
