// @vitest-environment jsdom
/**
 * SIGN OUT IN ADMIN IS THE SITE'S OWN SIGN-OUT: the server is told, the browser forgets, and Admin asks for a sign-in,
 * then and after a reload. Drawn with the site's real sign-in (AuthContext) and Admin's real sign-in card (AdminGate), so
 * nothing between the press and what comes after it is a stand-in.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { AuthProvider } from "@/contexts/AuthContext";
import { TOKEN_KEY } from "@/lib/gameApi";
import Admin from "./Admin";

/** Who each sign-out was for, as the server heard it. */
const signedOut: Array<string | null> = [];
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const passwordField = () => document.querySelector('input[autocomplete="current-password"]');
const open = () => render(<AuthProvider><Admin /></AuthProvider>);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  signedOut.length = 0;
  localStorage.setItem(TOKEN_KEY, "tok");
  window.history.replaceState({}, "", "/admin");
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("matchMedia", vi.fn((q: string) => ({ matches: /min-width/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })));
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia;
  vi.stubGlobal("fetch", vi.fn(async (url: unknown, init?: RequestInit) => {
    const u = String(url);
    if (u.endsWith("/api/auth/logout")) {
      // A moment on the way, as a real server takes: Admin must not let the person back in while it is being told.
      await new Promise((r) => setTimeout(r, 20));
      signedOut.push(new Headers(init?.headers).get("authorization"));
      return answer({ success: true });
    }
    if (u.endsWith("/api/profile")) return signedOut.length ? answer({ error: "Not signed in" }, 401) : answer({ id: "7", name: "Ana Ruiz", email: "ana@village.example", role: "admin" });
    return answer({});
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Sign out in Admin", () => {
  it("ends the session through the site's own sign-out, and a sign-in is asked for then and after a reload", async () => {
    const page = open();
    fireEvent.click(await screen.findByRole("button", { name: /^Your settings/ }, { timeout: 10_000 }));
    expect(passwordField()).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(passwordField()).toBeTruthy());
    expect(signedOut).toEqual(["Bearer tok"]);
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
    // It stays asked for: nothing hands the old sign-in back a moment later.
    await new Promise((r) => setTimeout(r, 60));
    expect(passwordField()).toBeTruthy();
    page.unmount();
    open();
    await waitFor(() => expect(passwordField()).toBeTruthy());
    expect(screen.queryByRole("button", { name: /^Your settings/ })).toBeNull();
  }, 30_000);
});
