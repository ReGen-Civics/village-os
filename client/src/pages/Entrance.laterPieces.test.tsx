// @vitest-environment jsdom
/**
 * THE CHECK OF A TYPED ADDRESS COMES WHEN ONE IS TYPED (23 Dec 2026). "Did you mean wren@gmail.com?" is no part of a
 * first visitor's first view, so it is fetched once an address has been typed. It may never stand in a visitor's way:
 * when it cannot be fetched, or the address has changed since, the form says nothing and works.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Router } from "wouter";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <main id="main">{children}</main> }));
vi.mock("@/hooks/useVillageName", () => ({ useVillageName: () => "Hollow Oak" }));
vi.mock("@/modules/ModuleProvider", () => ({ useModule: () => undefined }));
vi.mock("@/lib/gameApi", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useVillageLinks: () => ({ siteUrl: "", eventsUrl: "", contactEmail: "", mailTo: () => "" }),
}));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ default: () => null }));

const settled = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
const email = () => document.querySelector<HTMLInputElement>("input[name=email]")!;
const type = (value: string) => fireEvent.change(email(), { target: { value } });
const offered = () => screen.queryByRole("button", { name: "wren@gmail.com" });

/** The check as the page fetches it: counted, or out of reach. */
let fetched = 0;
function theCheckIs(reachable: boolean): void {
  vi.doMock("@shared/emailCheck", async (real) => {
    fetched += 1;
    if (!reachable) throw new Error("no connection");
    return real();
  });
}

async function open() {
  const { default: Entrance } = await import("./Entrance");
  render(
    <Router>
      <Entrance next="/" siteKey={null} />
    </Router>,
  );
  await settled();
}

beforeEach(() => {
  vi.resetModules();
  fetched = 0;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, next: "/", code: null }), { status: 201 })));
});
afterEach(() => {
  cleanup();
  vi.doUnmock("@shared/emailCheck");
  vi.unstubAllGlobals();
});

describe("the check of a typed address", () => {
  it("is no part of the first view, comes with the first typed address, and its answer can be taken", async () => {
    theCheckIs(true);
    await open();
    fireEvent.blur(email());
    await settled();
    expect(fetched).toBe(0);
    type("wren@gmial.com");
    fireEvent.blur(email());
    await settled();
    expect(fetched).toBe(1);
    fireEvent.click(offered()!);
    expect(email().value).toBe("wren@gmail.com");
  });

  it("says nothing about an address that changed while it was on its way", async () => {
    theCheckIs(true);
    await open();
    type("wren@gmial.com");
    fireEvent.blur(email());
    type("wren@hollowoak.example");
    await settled();
    expect(offered()).toBeNull();
  });

  it("lets a visitor in when it cannot be fetched", async () => {
    theCheckIs(false);
    await open();
    type("wren@gmial.com");
    fireEvent.blur(email());
    await settled();
    expect(fetched).toBe(1);
    expect(offered()).toBeNull();
    fireEvent.change(document.querySelector("input[name=name]")!, { target: { value: "Wren" } });
    fireEvent.submit(document.querySelector("form")!);
    await settled();
    expect(document.querySelector("[data-entrance-updates]")).not.toBeNull();
  });
});
