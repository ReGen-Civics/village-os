// @vitest-environment jsdom
/**
 * WHAT THE ENTRANCE FETCHES ONLY WHEN IT IS NEEDED (23 Dec 2026). The first view of a first visitor carries neither the
 * check of a typed address nor the doors into crowdpooling: the one is asked for once an address has been typed, the
 * other once somebody has come in. Neither may ever stand in a visitor's way: when it cannot be fetched, the form works
 * and the page they asked for opens.
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Router } from "wouter";

let crowdpool: { lifecycle: string } | undefined;
const fetched: string[] = [];
let broken = false;

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <main id="main">{children}</main> }));
vi.mock("@/hooks/useVillageName", () => ({ useVillageName: () => "Hollow Oak" }));
vi.mock("@/modules/ModuleProvider", () => ({ useModule: () => crowdpool }));
vi.mock("@/lib/gameApi", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useVillageLinks: () => ({ siteUrl: "", eventsUrl: "", contactEmail: "", mailTo: () => "" }),
}));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ default: () => null }));
vi.mock("@shared/emailCheck", async (real) => {
  fetched.push("the address check");
  if (broken) throw new Error("no connection");
  return real();
});
vi.mock("@/components/crowdpool/doors", async (real) => {
  fetched.push("the crowdpool doors");
  if (broken) throw new Error("no connection");
  return real();
});

const settled = () => act(async () => void (await new Promise((r) => setTimeout(r, 30))));
const field = (name: string) => document.querySelector<HTMLInputElement>(`input[name=${name}]`)!;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });

beforeEach(() => {
  vi.resetModules();
  fetched.length = 0;
  broken = false;
  crowdpool = { lifecycle: "on" };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, next: "/", code: null }), { status: 201 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open() {
  const { default: Entrance } = await import("./Entrance");
  render(
    <Router>
      <Entrance next="/" siteKey={null} />
    </Router>,
  );
  await settled();
}
/** Comes in as somebody looking for a home, and answers where the next step will send them. */
async function comeIn(): Promise<string> {
  type("name", "Wren");
  type("email", "wren@example.com");
  fireEvent.click(screen.getByText("A home here"));
  fireEvent.submit(document.querySelector("form")!);
  await settled();
  const assign = vi.fn();
  vi.stubGlobal("location", { ...window.location, assign });
  fireEvent.click(document.querySelector("[data-answer=no]")!);
  await settled();
  return String(assign.mock.calls[0]?.[0]);
}

describe("the entrance's later pieces", () => {
  it("are not part of the first view, and the address check comes with the first typed address", async () => {
    await open();
    expect(fetched).toEqual([]);
    type("email", "wren@gmial.com");
    fireEvent.blur(field("email"));
    await settled();
    expect(fetched).toEqual(["the address check"]);
    fireEvent.click(screen.getByRole("button", { name: "wren@gmail.com" }));
    expect(field("email").value).toBe("wren@gmail.com");
  });

  it("says nothing about an address that changed while the check was on its way", async () => {
    await open();
    type("email", "wren@gmial.com");
    fireEvent.blur(field("email"));
    type("email", "wren@hollowoak.example");
    await settled();
    expect(screen.queryByText("wren@gmail.com")).toBeNull();
  });

  it("the crowdpool doors come once somebody is in, and send a home seeker to them", async () => {
    await open();
    expect(await comeIn()).toBe("/crowdpool");
    expect(fetched).toEqual(["the crowdpool doors"]);
  });

  it("control: with crowdpooling off the page they asked for stands", async () => {
    crowdpool = undefined;
    await open();
    expect(await comeIn()).toBe("/");
  });

  it("lets a visitor in when neither can be fetched", async () => {
    broken = true;
    await open();
    type("email", "wren@gmial.com");
    fireEvent.blur(field("email"));
    await settled();
    expect(screen.queryByText("wren@gmail.com")).toBeNull();
    expect(await comeIn()).toBe("/");
  });
});
