// @vitest-environment jsdom
/**
 * MY MOON HEARS A ROLE START. The Roles tab is mounted behind the Road, so it had read "you hold no role" before the
 * last agreement was aligned with, and went on saying it after. Once it holds a role it stops listening: a second read
 * hands the goals panel a new list, and goals typed and not saved would go with the old one.
 */
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOON_WORDS } from "@shared/moonRecap";

const fetchMyMoon = vi.fn();
vi.mock("./moonApi", async (orig) => ({
  ...(await orig<typeof import("./moonApi")>()),
  fetchMyMoon: (...a: unknown[]) => fetchMyMoon(...a),
  fetchVillageRoles: async () => [],
}));

import MyMoon from "./MyMoon";
import { myMoon } from "./myMoon.fixture";
import { announceProfileChange } from "@/lib/profileRefresh";

const held = myMoon();
const none = myMoon({ roles: [], items: [], coverage: { ...held.coverage, roles: [] } });

beforeEach(() => {
  fetchMyMoon.mockReset();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("My moon, on a page where a role starts", () => {
  it("reads itself again while it holds no role, and leaves what is typed alone once it does", async () => {
    fetchMyMoon.mockResolvedValue({ ok: true, data: none });
    render(<MyMoon />);
    await screen.findByText(MOON_WORDS.noRecapRoles);
    fetchMyMoon.mockResolvedValue({ ok: true, data: held });
    act(() => announceProfileChange());
    await waitFor(() => expect(screen.queryByText(MOON_WORDS.noRecapRoles)).toBeNull());
    expect(screen.getByTestId("coverage-role").textContent).toContain("Seed keeper");
    expect(fetchMyMoon).toHaveBeenCalledTimes(2);
    act(() => announceProfileChange());
    await new Promise((done) => setTimeout(done, 20));
    expect(fetchMyMoon).toHaveBeenCalledTimes(2);
  });
});
