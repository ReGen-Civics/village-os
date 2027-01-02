// @vitest-environment jsdom
/** The Hypha page sends whoever runs the village straight to the setup, and shows that button to nobody else. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const page = vi.hoisted(() => ({ mode: "steward", id: "hypha" }));
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/components/modules/ModuleArt", () => ({ default: () => null }));
vi.mock("@/components/admin/ModuleStewardPanel", () => ({ default: () => <p>The panel</p> }));
vi.mock("@/hooks/useVillageMenu", () => ({ useVillageMenu: () => ({ labels: {} }) }));
vi.mock("@/components/nav/crumbLeaf", () => ({ useCrumbLeaf: () => undefined }));
vi.mock("wouter", async (original) => ({ ...(await original<typeof import("wouter")>()), useRoute: () => [true, { id: page.id }] }));
vi.mock("@/components/modules/catalog", async (original) => {
  const real = await original<typeof import("@/components/modules/catalog")>();
  const row = () => ({ id: page.id, name: "A module", core: false, on: true, lifecycle: "members", requires: [], recommends: [], dataClass: "none" });
  return {
    ...real,
    useCatalog: () => ({ data: { groups: [], builder: {}, modules: [row()], viewer: { mode: page.mode, launched: false, canSwitch: true, canPause: true } }, failed: false, reload: () => {} }),
    useAdminModules: (steward: boolean) => ({ all: steward ? [row()] : null, extra: null, reload: () => {} }),
    useModuleHistory: () => ({ history: null, reload: () => {} }),
  };
});

import ModuleDetail from "./ModuleDetail";

const door = () => screen.queryByRole("link", { name: "Set it up" });

describe("the Hypha module's page", () => {
  afterEach(cleanup);

  it("gives whoever runs the village a button to the setup, above everything that describes the module", async () => {
    Object.assign(page, { mode: "steward", id: "hypha" });
    render(<ModuleDetail />);
    expect(door()?.getAttribute("href")).toBe("#setting-config");
    const support = screen.getByRole("heading", { name: "Support" });
    expect(door()!.compareDocumentPosition(support) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it.each([["member", "hypha"], ["visitor", "hypha"], ["steward", "events"]])("offers it to no %s on %s", (mode, id) => {
    Object.assign(page, { mode, id });
    render(<ModuleDetail />);
    expect(screen.getByRole("heading", { name: "A module" })).toBeInTheDocument();
    expect(door()).toBeNull();
  });
});
