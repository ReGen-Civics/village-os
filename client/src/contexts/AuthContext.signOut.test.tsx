// @vitest-environment jsdom
/**
 * A SESSION THAT ENDS TAKES THE VISIT WITH IT, in a village with an entrance (gameApi.ts `clearAuthToken`,
 * lib/entranceStatus.ts): somebody signed out, whether or not the server heard it, or the server refused their session.
 * Nothing is asked of the entrance before the visit has ended, however much later that is.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { AuthProvider, useAuth } from "./AuthContext";
import { forgetEntranceStatusRead, readEntranceStatus } from "@/lib/entranceStatus";
import { TOKEN_KEY } from "@/lib/gameApi";

const END = "/api/visitor/me/sign-out";
const noLine = () => Promise.reject(new TypeError("Failed to fetch"));
/** The page read again, with the address it had at that moment (lib/freshPage.ts). */
const readAgainAt = vi.fn();
const real = window.location;
let asked: string[];
let answers: Record<string, () => Response | Promise<Response>>;
beforeEach(() => {
  asked = [];
  answers = {
    "/api/profile": () => Response.json({ id: "u1", name: "Ana", email: "ana@example.test" }),
    "/api/auth/logout": () => Response.json({ success: true }),
    [END]: () => Response.json({ ok: true }),
    "/api/entrance": () => Response.json({ required: true, entered: false }),
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (asked.push(String(url)), answers[String(url)]())));
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  readAgainAt.mockClear();
  window.history.replaceState({}, "", `/propose-a-role?role=r-gate#resume=${"T".repeat(43)}`); // a saved copy's private link
  const at = (k: string | symbol) => { const v = (real as any)[k]; return typeof v === "function" ? v.bind(real) : v; };
  Object.defineProperty(window, "location", { configurable: true, value: new Proxy({} as Location, { get: (_t, k) => (k === "reload" ? () => readAgainAt(real.pathname + real.search + real.hash) : at(k)) }) });
  window.localStorage.setItem(TOKEN_KEY, "t");
  document.cookie = "vos_gate=1; path=/";
  forgetEntranceStatusRead();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Object.defineProperty(window, "location", { configurable: true, value: real });
  document.cookie = "vos_gate=; path=/; max-age=0";
  window.localStorage.clear();
  window.history.replaceState({}, "", "/");
});

function Who() {
  const { user, loading, logout } = useAuth();
  return <button type="button" onClick={() => void logout()}>{loading ? "reading" : user ? user.name : "nobody"}</button>;
}
const signOut = async () => {
  render(<AuthProvider><Who /></AuthProvider>);
  const press = await screen.findByRole("button", { name: "Ana" });
  await act(async () => press.click());
  await screen.findByRole("button", { name: "nobody" });
  expect(window.localStorage.getItem(TOKEN_KEY)).toBeNull();
  asked.length = 0;
};
/** The page read again: what it asks, in order, before it knows how things stand at the entrance. */
const readAgain = async () => {
  asked.length = 0;
  forgetEntranceStatusRead();
  const status = await readEntranceStatus();
  return { status, asked: [...asked] };
};

describe("the visit at the entrance", () => {
  it.each([
    ["the server heard it", () => Response.json({ success: true })],
    ["the line dropped", noLine],
    ["the server had a fault", () => new Response("", { status: 503 })],
  ])("ends when somebody signs out: %s", async (_what, answer) => {
    answers["/api/auth/logout"] = answer;
    await signOut();
    // The entrance stands in front of this page now, and no private link goes along with it.
    expect(readAgainAt.mock.calls).toEqual([["/propose-a-role?role=r-gate"]]);
    expect(await readAgain()).toEqual({ status: { required: true, entered: false }, asked: [END, "/api/entrance"] });
    // Ended once, and not asked for again: somebody else may have entered since.
    expect((await readAgain()).asked).toEqual(["/api/entrance"]);
  });

  it("with still no line, nobody is taken for anybody, and it is tried again", async () => {
    await signOut();
    answers[END] = noLine;
    expect(await readAgain()).toEqual({ status: null, asked: [END] });
    answers[END] = () => Response.json({ ok: true });
    expect((await readAgain()).asked).toEqual([END, "/api/entrance"]);
  });

  it("ends when the server refuses the session, though the entrance was asked before that was known", async () => {
    answers["/api/entrance"] = () => Response.json({ required: true, entered: true, verifiedVisitor: true });
    expect(await readEntranceStatus()).toMatchObject({ verifiedVisitor: true });
    answers["/api/profile"] = () => new Response("{}", { status: 401 });
    render(<AuthProvider><Who /></AuthProvider>);
    await screen.findByRole("button", { name: "nobody" });
    asked.length = 0;
    await readEntranceStatus();
    expect(asked).toEqual([END, "/api/entrance"]);
  });

  it("in a village with no entrance there is none to end: nothing is kept for it, and the page stays as it is", async () => {
    document.cookie = "vos_gate=; path=/; max-age=0";
    await signOut();
    expect(readAgainAt).not.toHaveBeenCalled();
    await waitFor(() => expect(Object.keys(window.localStorage)).toEqual([]));
    expect((await readAgain()).asked).toEqual(["/api/entrance"]);
  });
});
