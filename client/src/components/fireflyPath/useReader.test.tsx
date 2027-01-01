// @vitest-environment jsdom
/**
 * WHO IS READING (useReader.ts): the account, the visitor who proved an address, or nobody we know. When somebody is known
 * here and who it is cannot be read, the answer is null, never "nobody", so no page offers them the wrong words.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { forgetEntranceStatusRead } from "@/lib/entranceStatus";
import { TOKEN_KEY } from "@/lib/gameApi";

const auth = vi.hoisted(() => ({ now: { user: null, loading: false } as { user: { name: string; email: string } | null; loading: boolean } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth.now }));

import { useFreshPageFor, useReader } from "./useReader";

const NOBODY = { name: "", email: "" };
let me: () => Response;
let asked: string[];
beforeEach(() => {
  auth.now = { user: null, loading: false };
  asked = [];
  me = () => new Response(JSON.stringify({ profile: { name: "Rowan", email: "rowan@example.test" } }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      asked.push(String(url));
      return String(url) === "/api/entrance" ? new Response(JSON.stringify({ required: true, entered: true, verifiedVisitor: true })) : me();
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  document.cookie = "vos_gate=; path=/; max-age=0";
  forgetEntranceStatusRead();
});
const read = () => renderHook(() => useReader()).result;
const keptEntrance = () => (document.cookie = "vos_gate=1; path=/");

describe("who is reading", () => {
  it("is the account signed in, and is not known while that is read", () => {
    auth.now = { user: null, loading: true };
    expect(read().current).toBeUndefined();
    auth.now = { user: { name: "Ana", email: "ana@example.test" }, loading: false };
    expect(read().current).toEqual({ name: "Ana", email: "ana@example.test" });
    expect(asked).toEqual([]);
  });

  it("is nobody at once, with nothing asked, where the village keeps no entrance", () => {
    expect(read().current).toEqual(NOBODY);
    expect(asked).toEqual([]);
  });

  it("is the visitor who proved their address at the entrance", async () => {
    keptEntrance();
    const who = read();
    expect(who.current).toBeUndefined();
    await waitFor(() => expect(who.current).toEqual({ name: "Rowan", email: "rowan@example.test" }));
  });

  it("is nobody when the server says it knows no visitor here", async () => {
    keptEntrance();
    me = () => new Response("{}", { status: 401 });
    const who = read();
    await waitFor(() => expect(who.current).toEqual(NOBODY));
  });

  it.each([["the visitor", 503], ["the visitor, asked too often", 429]])("is null, never nobody, when %s cannot be read", async (_what, status) => {
    keptEntrance();
    me = () => new Response("{}", { status });
    const who = read();
    await waitFor(() => expect(who.current).toBeNull());
  });

  it("is null when a sign-in is kept and the account could not be read", () => {
    window.localStorage.setItem(TOKEN_KEY, "kept");
    expect(read().current).toBeNull();
  });
});

describe("signing out with a form open", () => {
  const reload = vi.fn();
  const real = window.location;
  beforeEach(() => {
    reload.mockClear();
    Object.defineProperty(window, "location", { configurable: true, value: { ...real, reload } });
  });
  afterEach(() => Object.defineProperty(window, "location", { configurable: true, value: real }));

  it("reads the page again, so nothing they wrote stays on it", () => {
    const page = renderHook(({ reader }) => useFreshPageFor(reader), { initialProps: { reader: "" } });
    page.rerender({ reader: "ana@example.test" }); // told who it is, a moment after the page opened
    expect(reload).not.toHaveBeenCalled();
    page.rerender({ reader: "" });
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
