// @vitest-environment jsdom
/**
 * THE EMPTY QUEST BOARD SAYS "Propose the first one." (the founder's ruling of 28 Nov 2026).
 *
 * R49 picked "No Quests posted yet. Post the first one." and the founder changed the verb the same day: a member's
 * Quest waits for a steward before it is on the board, and the door under the line says "Propose a Quest". The line and
 * the door now say the same thing. The page still takes a village's own line first (`useAppWords`), and still says
 * nothing about posting where the board is not empty.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ loading: false, user: null }), useOptionalAuth: () => ({ loading: false, user: null }) }));
vi.mock("@/lib/gameApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/gameApi")>()),
  authToken: () => null,
  fetchGameMe: async () => null,
  useGameConfig: () => ({ project: { name: "Sample Village" } }),
}));

import Quests from "./Quests";

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });

/** The board's reads: an empty board by default, and a village's own words when it has set any. */
function serve(opts: { quests?: unknown[]; words?: unknown } = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const u = String(url);
      if (u === "/api/quests") return json(opts.quests ?? []);
      if (u.startsWith("/api/app-words") || u.includes("/app-words")) return json(opts.words ?? {});
      return json({});
    }),
  );
}

beforeEach(() => window.history.replaceState(null, "", "/quests"));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the empty Quest Board", () => {
  it("says what is missing, then asks for a proposal, with the same verb as the door under it", async () => {
    serve();
    render(<Quests />);
    expect(await screen.findByText("No Quests posted yet. Propose the first one.")).toBeTruthy();
    // The door under the line says Propose too, for every reader, a visitor included.
    expect(screen.getAllByRole("link", { name: "Propose a Quest" })[0]!.getAttribute("href")).toBe("/propose-quest");
    // The old verb is gone from the page.
    expect(screen.queryByText(/Post the first one/)).toBeNull();
  });
});
