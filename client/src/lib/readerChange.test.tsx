// @vitest-environment jsdom
/**
 * AN ANSWER KEPT FOR ONE READER NEVER REACHES THE NEXT (lib/readerChange.ts). /api/examples answers per reader: an admin
 * is told of modules still in preview, a visitor is not. Signing in and out changes the reader with no reload, so the
 * answer goes with them, whether or not the examples label is on the page. And the sign-in, which every page carries,
 * does not carry the label.
 */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let examples: string[] | "never";
let profile: () => Response;

async function settle() {
  await act(async () => {
    for (let i = 0; i < 6; i++) await new Promise((done) => setTimeout(done, 0));
  });
}

beforeEach(() => {
  vi.resetModules();
  localStorage.clear();
  sessionStorage.clear();
  examples = ["quests"];
  profile = () => json({ error: "no" }, 401);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url === "/api/examples") return examples === "never" ? new Promise<Response>(() => {}) : json({ modules: examples, triggers: {} });
      if (url === "/api/auth/login") return json({ token: "t.reader.one", user: { id: "u1", name: "Wren", role: "admin" } });
      if (url === "/api/profile") return profile();
      return json({});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.doUnmock("@/components/ExamplesBanner");
  vi.unstubAllGlobals();
});

describe("the reader changes", () => {
  it("tells whoever keeps something, at signing in, signing out and a session that ran out, and never loads the label", async () => {
    let label = 0;
    vi.doMock("@/components/ExamplesBanner", () => {
      label += 1;
      return {};
    });
    const { EXAMPLES_HINT_KEY, onReaderChange } = await import("./readerChange");
    const { AuthProvider, useAuth } = await import("@/contexts/AuthContext");
    const { TOKEN_KEY } = await import("./gameApi");
    const forgot = vi.fn();
    onReaderChange(forgot);
    const keep = () => sessionStorage.setItem(EXAMPLES_HINT_KEY, JSON.stringify({ modules: ["quests"], triggers: {} }));

    keep();
    const { result, unmount } = renderHook(() => useAuth(), { wrapper: AuthProvider });
    await settle();
    expect(forgot).not.toHaveBeenCalled();
    await act(() => result.current.login("wren@example.test", "a password"));
    expect(forgot).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(EXAMPLES_HINT_KEY)).toBeNull();

    keep();
    await act(() => result.current.logout());
    expect(forgot).toHaveBeenCalledTimes(2);
    expect(sessionStorage.getItem(EXAMPLES_HINT_KEY)).toBeNull();
    unmount();

    keep();
    localStorage.setItem(TOKEN_KEY, "t.reader.gone");
    renderHook(() => useAuth(), { wrapper: AuthProvider });
    await settle();
    expect(forgot).toHaveBeenCalledTimes(3);
    expect(sessionStorage.getItem(EXAMPLES_HINT_KEY)).toBeNull();
    expect(label).toBe(0);
  });

  it("an answer on the page is asked again for the new reader", async () => {
    const { readerChanged } = await import("./readerChange");
    localStorage.setItem((await import("./gameApi")).TOKEN_KEY, "t.reader.one");
    const { useExampleModules } = await import("@/components/ExamplesBanner");
    const { result } = renderHook(() => useExampleModules());
    await settle();
    expect(result.current).toEqual({ modules: ["quests"], loaded: true });
    examples = [];
    act(() => readerChanged());
    await settle();
    expect(result.current).toEqual({ modules: [], loaded: true });
  });

  it("a page that loads the label later does not paint the last reader's answer, and does paint one's own", async () => {
    const first = async () => {
      vi.resetModules();
      const { useExampleModules } = await import("@/components/ExamplesBanner");
      return renderHook(() => useExampleModules()).result.current.modules;
    };
    const { EXAMPLES_HINT_KEY, readerChanged } = await import("./readerChange");
    localStorage.setItem((await import("./gameApi")).TOKEN_KEY, "t.reader.one");
    examples = "never";
    sessionStorage.setItem(EXAMPLES_HINT_KEY, JSON.stringify({ modules: ["quests"], triggers: {} }));
    expect(await first()).toEqual(["quests"]);
    readerChanged();
    expect(await first()).toEqual([]);
  });
});
