// @vitest-environment jsdom
/**
 * THE /roles FOUNDING SEEDER TILE WITH CROWDPOOLING ON (MEMBER-9; Q25, R27; research REC-02): it leads to the
 * village's crowdpooling, since a lot-taking co-founder IS the Founding Seeder. With the module off the tile is
 * exactly what it was, and a village's own words on the tile stay its own.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { OTHER_WAYS_DEFAULTS, SEEDER_FALLBACK_HREF, otherWaysOf } from "@shared/otherWays";

let lifecycle: "off" | "members" | null = null;
vi.mock("@/modules/ModuleProvider", () => ({ useModule: (id: string) => (id === "crowdpool" && lifecycle ? { id, lifecycle } : undefined) }));
vi.mock("wouter", () => ({
  Link: ({ children, href, ...rest }: { children: ReactNode; href?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import OtherWaysTiles from "./OtherWaysTiles";

afterEach(cleanup);

const ways = otherWaysOf(null);
const seeder = () => document.querySelector('[data-other-way="seeder"] a') as HTMLAnchorElement | null;
const line = () => document.querySelector('[data-other-way="seeder"] p')?.textContent ?? "";

describe("the seeder tile and crowdpooling", () => {
  it("with crowdpooling on, leads to /crowdpool even where the resident page is not served", () => {
    lifecycle = "members";
    render(<OtherWaysTiles otherWays={ways} newcomer shown={() => false} />);
    expect(seeder()?.getAttribute("href")).toBe("/crowdpool");
    expect(line()).toBe("Live here one day? Co-found the village through its crowdpooling.");
  });

  it("with crowdpooling off, or absent, the tile is what it was", () => {
    for (const state of ["off", null] as const) {
      lifecycle = state;
      render(<OtherWaysTiles otherWays={ways} newcomer shown={() => true} />);
      expect(seeder()?.getAttribute("href")).toBe(ways.seeder.href);
      expect(ways.seeder.href).toBe(SEEDER_FALLBACK_HREF);
      expect(line()).toBe(OTHER_WAYS_DEFAULTS.seederLine);
      cleanup();
      render(<OtherWaysTiles otherWays={ways} newcomer shown={() => false} />);
      expect(seeder()).toBeNull();
      cleanup();
    }
  });

  it("a village's own line stays its own", () => {
    lifecycle = "members";
    const own = { ...ways, seeder: { ...ways.seeder, line: "Our own words." } };
    render(<OtherWaysTiles otherWays={own} newcomer shown={() => true} />);
    expect(line()).toBe("Our own words.");
  });
});
