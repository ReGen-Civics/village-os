// @vitest-environment jsdom
/**
 * THE FOURTEEN STONES COME FIRST (the coordinator, 23 Dec 2026): the way to the old launch page and to the old setup game
 * stands at the foot of the road, after the last stone, in both of the road's views.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ROAD_STONE_IDS } from "@shared/roadStones";
import RoadFrame from "./RoadFrame";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1", role: "admin" }, loading: false }), useOptionalAuth: () => ({ user: { id: "u1", role: "admin" }, loading: false }) }));

const ROAD = {
  stones: ROAD_STONE_IDS.map((id, i) => ({ id, n: i + 1, state: i ? "ahead" : "current", blocking: 0, recommended: 0, seedsOpen: 0, items: [], conditions: [] })),
  walked: 0, total: 14, current: "host", blocking: 0, recommended: 0, rows: { blockingOpen: 0, recommendedOpen: 0, carriedByVote: 0 }, vote: { carried: false, open: false, canOpen: false }, frozen: false,
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the road's foot", () => {
  it("holds the old pages, after every stone, as stones and as every item", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, status: 200, json: async () => (String(url).includes("/admin/road") ? ROAD : {}) })));
    render(<RoadFrame token="t" stone={null} params={{}} go={() => {}} isFounder />);
    await waitFor(() => expect(document.querySelectorAll("[data-road-open]")).toHaveLength(14));
    const after = (last: Element) => {
      const old = Array.from(document.querySelectorAll("[data-road-old]"));
      expect(old.map((a) => a.getAttribute("data-road-old"))).toEqual(["launch", "setup"]);
      for (const a of old) expect(last.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    };
    after(Array.from(document.querySelectorAll("[data-road-open]")).at(-1)!);
    fireEvent.click(screen.getByRole("button", { name: "Every item" }));
    after(document.querySelector("[data-road-list]")!);
  });
});
