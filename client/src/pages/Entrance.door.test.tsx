// @vitest-environment jsdom
/**
 * THE DOOR'S SMALL FIXES (the visitor audit, 27 Dec 2026).
 *
 * The human check is drawn in the page's own look: asked for "auto" it followed the device and stood white inside
 * the night card. The entrance tells the shell it is the page, so the phone's tab bar and the path strip step aside
 * (Layout.atEntrance.test.tsx holds what the shell then leaves out). And a short phone keeps the one door on the
 * first screen: the ring carries the mark index.css hides below 700px of height.
 */
import type { ReactNode } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Router } from "wouter";

vi.mock("@/components/Layout", () => ({
  default: ({ children, atEntrance }: { children: ReactNode; atEntrance?: boolean }) => (
    <main id="main" data-at-entrance={atEntrance ? "yes" : "no"}>
      {children}
    </main>
  ),
}));
vi.mock("@/hooks/useVillageName", () => ({ useVillageName: () => "Hollow Oak" }));
vi.mock("@/lib/gameApi", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useVillageLinks: () => ({ siteUrl: "", eventsUrl: "", contactEmail: "", mailTo: () => "" }),
}));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ default: () => null }));

import Entrance, { KeepInTouch } from "./Entrance";
import EntranceCode from "./EntranceCode";
import { applyMode } from "@/lib/colourMode";

const backdrop = { video: "https://village.example/v.mp4", mobile: "", poster: "https://village.example/p.jpg" };
let drawn: Array<{ theme?: string; language?: string; sitekey: string }>;

beforeEach(() => {
  drawn = [];
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.resolve());
  window.turnstile = {
    render: (_el, opts) => {
      drawn.push({ theme: opts.theme, language: opts.language, sitekey: opts.sitekey });
      return `widget-${drawn.length}`;
    },
    reset: () => {},
    remove: () => {},
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete window.turnstile;
  delete document.documentElement.dataset.mode;
});

describe("the entrance's human check", () => {
  it("is drawn in the page's own look, dark in the night look and light in the paper look, never left to the device", async () => {
    for (const look of ["dark", "light"] as const) {
      document.documentElement.dataset.mode = look;
      drawn = [];
      render(<Router><Entrance next="/roles" siteKey="site-key" /></Router>);
      await waitFor(() => expect(drawn).toHaveLength(1));
      expect(drawn[0]).toMatchObject({ theme: look, sitekey: "site-key" });
      cleanup();
    }
  });

  it("is drawn again in the new look when the visitor changes it from the header", async () => {
    document.documentElement.dataset.mode = "dark";
    render(<Router><Entrance next="/roles" siteKey="site-key" /></Router>);
    await waitFor(() => expect(drawn).toHaveLength(1));
    act(() => applyMode("light", false));
    await waitFor(() => expect(drawn).toHaveLength(2));
    expect(drawn.map((d) => d.theme)).toEqual(["dark", "light"]);
  });
});

describe("what the code step says when a code is not taken", () => {
  const typed = async (body: unknown) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 400, headers: { "content-type": "application/json" } })));
    render(<Router><EntranceCode sentTo="wren@example.test" next="/roles" onChangeEmail={() => {}} /></Router>);
    fireEvent.change(screen.getByLabelText("Your code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Keep exploring" }));
    const text = (await screen.findByRole("alert")).textContent;
    vi.unstubAllGlobals();
    cleanup();
    return text;
  };

  it("reads the words the code was given in the reader's language, which lib/serverWords puts in `error`", async () => {
    expect(await typed({ code: "entrance.codeRunOut", error: "Ese código ya venció. Pida uno nuevo.", message: "That code has run out. Ask for a new one." })).toBe("Ese código ya venció. Pida uno nuevo.");
    // CONTROL: an answer with no code shows its message, never its bare name.
    expect(await typed({ error: "wrong_code", message: "That code is not right." })).toBe("That code is not right.");
  });
});

describe("the entrance and the shell", () => {
  it("tells the shell it is the page, so the tab bar and the path strip step aside; the steps after it do not", () => {
    render(<Router><Entrance next="/roles" siteKey={null} /></Router>);
    expect(document.querySelector("main")?.getAttribute("data-at-entrance")).toBe("yes");
    cleanup();
    render(<Router><KeepInTouch village="Hollow Oak" goTo="/roles" /></Router>);
    expect(document.querySelector("main")?.getAttribute("data-at-entrance")).toBe("no");
    cleanup();
    render(<Router><EntranceCode sentTo="wren@example.test" next="/roles" onChangeEmail={() => {}} /></Router>);
    expect(document.querySelector("main")?.getAttribute("data-at-entrance")).toBe("no");
  });

  it("marks the first screen's ring, which a short phone does not draw so the one door stays on the first screen; index.css does the rest", () => {
    render(<Router><Entrance next="/roles" siteKey={null} backdrop={backdrop} /></Router>);
    const ring = document.querySelector("[data-entrance-hero] [data-entrance-ring]");
    expect(ring?.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector("[data-entrance-hero] [data-entrance-come-in]")).not.toBeNull();
    const css = readFileSync(path.join(__dirname, "../index.css"), "utf8");
    expect(css).toMatch(/@media \(max-width: 639px\) and \(max-height: 700px\) \{\s*\[data-entrance-hero\] \{\s*padding-top: 1rem;\s*\}\s*\[data-entrance-hero\] \[data-entrance-ring\] \{\s*display: none;\s*\}\s*\}/);
  });
});
