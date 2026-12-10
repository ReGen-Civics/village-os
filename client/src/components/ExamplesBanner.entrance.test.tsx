// @vitest-environment jsdom
/**
 * THE EXAMPLES READ WAITS FOR THE ENTRANCE, SIGNED OUT (QA, 9 Dec 2026; the lead, 10 Dec 2026). The roles page
 * draws an examples banner (OrgChart), and a visitor in front of the portal entrance, or one whose short look was
 * over, logged GET /api/examples refused 401 in the console. Signed out, it is now asked only past the entrance;
 * a member's read is unchanged and never asks the entrance.
 */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetExamplesCache, useExampleModules } from "./ExamplesBanner";
import { forgetEntranceStatusRead } from "@/lib/entranceStatus";
import { TOKEN_KEY } from "@/lib/gameApi";

let entrance: unknown;
let asked: Array<{ url: string; auth: string | null }>;

const LOOK = { needsCode: true, startedAt: 0, pages: 4, lookMs: 180000, lookPages: 3, sentTo: "a@example.org" };

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i++) await new Promise((done) => setTimeout(done, 0));
  });
}

beforeEach(() => {
  asked = [];
  entrance = { required: true, entered: false };
  localStorage.clear();
  sessionStorage.clear();
  forgetEntranceStatusRead();
  forgetExamplesCache();
  document.cookie = "vos_gate=1; path=/";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? null;
      asked.push({ url: String(url), auth });
      if (url === "/api/entrance") return new Response(JSON.stringify(entrance), { status: 200 });
      if (url === "/api/examples") return new Response(JSON.stringify({ modules: ["roles"], triggers: {} }), { status: 200 });
      return new Response("{}", { status: 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = "vos_gate=; path=/; max-age=0";
});

const urls = () => asked.map((a) => a.url);

describe("the examples read, signed out on a village with an entrance", () => {
  it("is not asked in front of the entrance, and no module is showing examples", async () => {
    const { result } = renderHook(() => useExampleModules());
    await settle();
    expect(urls()).toEqual(["/api/entrance"]);
    expect(result.current).toEqual({ modules: [], loaded: true });
  });

  it("is not asked once the short look is over: the entrance would answer 401 code_required", async () => {
    entrance = { required: true, entered: true, look: { ...LOOK, over: true } };
    renderHook(() => useExampleModules());
    await settle();
    expect(urls()).toEqual(["/api/entrance"]);
  });

  it("CONTROL: is asked once this device has entered, inside its look", async () => {
    entrance = { required: true, entered: true, look: { ...LOOK, pages: 1, over: false } };
    const { result } = renderHook(() => useExampleModules());
    await settle();
    expect(urls()).toEqual(["/api/entrance", "/api/examples"]);
    expect(result.current.modules).toEqual(["roles"]);
  });

  it("is asked where the village keeps no entrance, without asking the entrance anything", async () => {
    document.cookie = "vos_gate=; path=/; max-age=0";
    renderHook(() => useExampleModules());
    await settle();
    expect(urls()).toEqual(["/api/examples"]);
  });
});

describe("the examples read, signed in", () => {
  it("is asked with the member's token and never waits on the entrance", async () => {
    localStorage.setItem(TOKEN_KEY, "member-token");
    const { result } = renderHook(() => useExampleModules());
    await settle();
    expect(asked).toEqual([{ url: "/api/examples", auth: "Bearer member-token" }]);
    expect(result.current.modules).toEqual(["roles"]);
  });
});
