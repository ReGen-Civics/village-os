// @vitest-environment jsdom
/**
 * WHETHER THIS DEVICE IS A VERIFIED VISITOR, WITHOUT A 401 (QA, 9 Dec 2026; the lead, 10 Dec 2026). /visitor/characters
 * used to learn it by asking GET /api/visitor/me and reading the status, so every reader without a proved address
 * logged a refused read. The entrance's own status answers it now; /api/visitor/me is never asked to find out.
 */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useVisitorSignedIn } from "./useVisitorSignedIn";
import { forgetEntranceStatusRead } from "./entranceStatus";

let entrance: unknown;
let asked: string[];

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((done) => setTimeout(done, 0));
  });
}

beforeEach(() => {
  asked = [];
  entrance = { required: true, entered: true, verifiedVisitor: false };
  forgetEntranceStatusRead();
  document.cookie = "vos_gate=1; path=/";
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      asked.push(String(url));
      if (url === "/api/entrance") return new Response(JSON.stringify(entrance), { status: 200 });
      return new Response("{}", { status: url === "/api/visitor/me" ? 401 : 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = "vos_gate=; path=/; max-age=0";
});

describe("useVisitorSignedIn", () => {
  it("an entered visitor whose address is not proved is false, and no refused read is made", async () => {
    const { result } = renderHook(() => useVisitorSignedIn(true));
    expect(result.current).toBeNull();
    await settle();
    expect(result.current).toBe(false);
    expect(asked).toEqual(["/api/entrance"]);
  });

  it("CONTROL: a verified visitor is true, from the same one read", async () => {
    entrance = { required: true, entered: true, verifiedVisitor: true };
    const { result } = renderHook(() => useVisitorSignedIn(true));
    await settle();
    expect(result.current).toBe(true);
    expect(asked).toEqual(["/api/entrance"]);
  });

  it("where the village keeps no entrance it is false at once, and nothing is asked", async () => {
    document.cookie = "vos_gate=; path=/; max-age=0";
    const { result } = renderHook(() => useVisitorSignedIn(true));
    await settle();
    expect(result.current).toBe(false);
    expect(asked).toEqual([]);
  });

  it("not enabled (a member's page): false, and nothing is asked", async () => {
    const { result } = renderHook(() => useVisitorSignedIn(false));
    await settle();
    expect(result.current).toBe(false);
    expect(asked).toEqual([]);
  });
});
