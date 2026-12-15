// @vitest-environment jsdom
/**
 * THE VILLAGE'S CROWDPOOLING LIST (/crowdpool, MEMBER-9), for K46: a TEST campaign is marked where it is listed, so
 * nobody takes it for a real one when a real campaign is open beside it. ENGINE's list items carry `test` (7f052314).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

const navigate = vi.fn();
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("wouter", () => ({
  useLocation: () => ["/crowdpool", navigate],
  Link: ({ children, href, ...rest }: { children: ReactNode; href?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/modules/ModuleProvider", () => ({ useModule: () => ({ id: "crowdpool", lifecycle: "members" }), useModules: () => ({ loaded: true }) }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => null, useGameConfig: () => null }));

import CrowdpoolHome from "./CrowdpoolHome";

let campaigns: unknown[] = [];
beforeEach(() => {
  navigate.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url === "/api/crowdpool/village"
        ? new Response(JSON.stringify({ campaigns }), { status: 200, headers: { "Content-Type": "application/json" } })
        : new Response("{}", { status: 404 }),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;

describe("K46: a TEST campaign in the village's list", () => {
  it("is marked TEST beside its status, and a real campaign beside it is not", async () => {
    campaigns = [
      { slug: "north-field", title: "The north field", status: "open", test: false },
      { slug: "tryout", title: "Try it out", status: "open", test: true },
    ];
    render(<CrowdpoolHome />);
    await waitFor(() => expect(q("[data-campaign-list]")).not.toBeNull());
    expect(q('[data-campaign-link="tryout"] [data-campaign-test]')?.textContent).toBe("TEST");
    expect(q('[data-campaign-link="north-field"] [data-campaign-test]')).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("marks nothing for an item without the mark, or one marked with anything but true", async () => {
    campaigns = [
      { slug: "a", title: "A", status: "open" },
      { slug: "b", title: "B", status: "open", test: "true" },
    ];
    render(<CrowdpoolHome />);
    await waitFor(() => expect(q("[data-campaign-list]")).not.toBeNull());
    expect(document.querySelectorAll("[data-campaign-test]")).toHaveLength(0);
  });
});
