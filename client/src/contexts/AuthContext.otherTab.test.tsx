// @vitest-environment jsdom
/** A page drawn for one member follows a session another tab ended or changed (the `storage` event). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const readAgain = vi.hoisted(() => vi.fn());
vi.mock("@/lib/freshPage", () => ({ freshPage: readAgain }));
import { AuthProvider, useAuth } from "./AuthContext";
import { TOKEN_KEY } from "@/lib/gameApi";

/** A token in the server's shape (server/lib/memberTokens.ts): a base64url payload, a dot, a signature. */
const tokenOf = (userId: string, v: number) =>
  `${Buffer.from(JSON.stringify({ userId, email: "á@example.test", timestamp: 1, v })).toString("base64url")}.sig`;

function Who() {
  const { user, token, loading } = useAuth();
  return <p>{loading ? "reading" : `${user?.name ?? "nobody"} ${token ?? "none"}`}</p>;
}
/** What another tab wrote: the store changes, then this tab hears of it. */
const otherTab = (token: string | null, key: string | null = TOKEN_KEY) =>
  act(async () => {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
    window.dispatchEvent(new StorageEvent("storage", { key }));
  });
const ANA = tokenOf("u-ana", 1);

beforeEach(async () => {
  readAgain.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) =>
    init?.headers ? Response.json({ id: "u-ana", name: "Ana" }) : Response.json({}, { status: 401 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});
const asAna = async () => {
  window.localStorage.setItem(TOKEN_KEY, ANA);
  render(<AuthProvider><Who /></AuthProvider>);
  await screen.findByText(`Ana ${ANA}`);
  // The name is on the page a moment before the page listens (an effect): act lets the effect run first.
  await act(async () => {});
};

describe("a session changed in another tab", () => {
  it.each([
    ["signed out there", null, TOKEN_KEY],
    ["the whole store emptied", null, null],
    ["somebody else signed in there", tokenOf("u-ben", 1), TOKEN_KEY],
  ])("reads the page again: %s", async (_what, token, key) => {
    await asAna();
    await otherTab(token, key);
    expect(readAgain).toHaveBeenCalledTimes(1);
  });

  it("the same member signed in again: the page stays, on the new token", async () => {
    await asAna();
    const next = tokenOf("u-ana", 2);
    await otherTab(next);
    expect(screen.getByText(`Ana ${next}`)).toBeTruthy();
    expect(readAgain).not.toHaveBeenCalled();
  });

  it("leaves the page alone for the same token, another key, or where nobody is signed in", async () => {
    await asAna();
    await otherTab(ANA);
    await otherTab(ANA, "something-else");
    cleanup();
    window.localStorage.clear();
    render(<AuthProvider><Who /></AuthProvider>);
    await screen.findByText("nobody none");
    await otherTab(tokenOf("u-ben", 1));
    expect(readAgain).not.toHaveBeenCalled();
  });
});
