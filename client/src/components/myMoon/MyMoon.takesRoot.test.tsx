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

  it("does not read again for a change announced in the moment its role is known and not yet drawn", async () => {
    let answer: (r: unknown) => void = () => {};
    fetchMyMoon.mockReturnValue(new Promise((done) => { answer = done; }));
    render(<MyMoon />);
    // Outside act nothing is drawn yet and no effect has run: only what the answer itself said can decide.
    answer({ ok: true, data: held });
    await Promise.resolve();
    await Promise.resolve();
    announceProfileChange();
    expect((await screen.findByTestId("coverage-role")).textContent).toContain("Seed keeper");
    expect(fetchMyMoon).toHaveBeenCalledTimes(1);
  });

  it("hears a role that starts while its first read is on its way, and never draws the older answer over the newer", async () => {
    let answerFirst: (r: unknown) => void = () => {};
    fetchMyMoon.mockReturnValueOnce(new Promise((done) => { answerFirst = done; }));
    fetchMyMoon.mockResolvedValue({ ok: true, data: held });
    render(<MyMoon />);
    expect(fetchMyMoon).toHaveBeenCalledTimes(1);
    act(() => announceProfileChange());
    expect((await screen.findByTestId("coverage-role")).textContent).toContain("Seed keeper");
    expect(fetchMyMoon).toHaveBeenCalledTimes(2);
    // The first read left before the role started, so it answers "no role", and it answers last.
    await act(async () => answerFirst({ ok: true, data: none }));
    expect(screen.queryByText(MOON_WORDS.noRecapRoles)).toBeNull();
    expect(screen.getByTestId("coverage-role").textContent).toContain("Seed keeper");
  });
});
