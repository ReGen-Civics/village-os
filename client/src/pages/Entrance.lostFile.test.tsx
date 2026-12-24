// @vitest-environment jsdom
/**
 * TYPED WORDS ARE NEVER LOST TO A FILE THAT DID NOT ARRIVE (23 Dec 2026). The shell's later pieces are asked for from a
 * visitor's first touch, so they arrive while a name and an address are being typed. A tab left open across a release
 * asks for files that are gone, and a weak line drops them. Neither may reload the form or put a card in its place.
 */
import { Suspense, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Router } from "wouter";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <main id="main">{children}</main> }));
vi.mock("@/hooks/useVillageName", () => ({ useVillageName: () => "Hollow Oak" }));
vi.mock("@/modules/ModuleProvider", () => ({ useModule: () => undefined }));
vi.mock("@/lib/gameApi", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useVillageLinks: () => ({ siteUrl: "", eventsUrl: "", contactEmail: "", mailTo: () => "" }),
}));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ default: () => null }));

import ErrorBoundary from "@/components/ErrorBoundary";
import { lateExtra } from "@/lib/lateExtra";
import { installStaleChunkRecovery, isTyping, resetStaleChunkStateForTests, RELOAD_MARKER, type RecoveryEnv } from "@/lib/staleChunk";
import Entrance from "./Entrance";

const settled = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
const name = () => document.querySelector<HTMLInputElement>("input[name=name]")!;
let online = true;
let page: EventTarget;
let reload: ReturnType<typeof vi.fn<() => void>>;

/** The page with one of its later pieces, whose file is gone: the build's helper says so before any catch of ours. */
async function open() {
  const Late = lateExtra(
    () => {
      page.dispatchEvent(new Event("vite:preloadError", { cancelable: true }));
      return Promise.reject(new TypeError("Failed to fetch dynamically imported module"));
    },
    () => true,
  );
  const draw = (late: boolean) => (
    <ErrorBoundary>
      <Router>
        <Entrance next="/" siteKey={null} />
        <Suspense fallback={null}>{late ? <Late /> : null}</Suspense>
      </Router>
    </ErrorBoundary>
  );
  const { rerender } = render(draw(false));
  await settled();
  return async () => {
    rerender(draw(true));
    await settled();
  };
}

beforeEach(() => {
  online = true;
  page = new EventTarget();
  reload = vi.fn<() => void>();
  sessionStorage.clear();
  const env: RecoveryEnv = { store: () => sessionStorage, reload, now: () => Date.now(), online: () => online, typing: () => isTyping() };
  installStaleChunkRecovery(page as unknown as Window, env);
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
});
afterEach(() => {
  cleanup();
  resetStaleChunkStateForTests();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a file lost while somebody fills the form", () => {
  for (const line of ["online", "offline"]) {
    it(`keeps the form and every typed word, ${line}`, async () => {
      const lose = await open();
      fireEvent.change(name(), { target: { value: "Wren" } });
      online = line === "online";
      await lose();
      expect(name().value).toBe("Wren");
      expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Hollow Oak");
      expect(reload).not.toHaveBeenCalled();
      expect(sessionStorage.getItem(RELOAD_MARKER)).toBeNull();
    });
  }

  it("keeps the form for somebody who has just stepped into a field", async () => {
    const lose = await open();
    name().focus();
    await lose();
    expect(reload).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(name());
  });

  it("control: with nobody typing, the page still gets itself back, once", async () => {
    const lose = await open();
    await lose();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe("whether somebody is typing", () => {
  const on = (html: string) => {
    const doc = document.implementation.createHTMLDocument("x");
    doc.body.innerHTML = html;
    return isTyping(doc);
  };
  it("is true for a text field that holds words, and for no other kind", () => {
    expect(on(`<textarea>a line</textarea>`)).toBe(true);
    expect(on(`<input type="email" value="wren@example.test">`)).toBe(true);
    expect(on(`<input value="  "><textarea></textarea>`)).toBe(false);
    expect(on(`<input readonly value="a link to copy"><input type="checkbox" value="on" checked><input type="hidden" value="x"><input disabled value="y">`)).toBe(false);
    expect(on(`<p>no field at all</p>`)).toBe(false);
  });
});
