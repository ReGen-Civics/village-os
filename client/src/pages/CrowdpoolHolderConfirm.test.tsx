// @vitest-environment jsdom
/**
 * K16, THE CONFIRM PAGE: a person named on an offer opens FLOW's link (`/crowdpool/holders/confirm?token=`), reads
 * why, and presses yes; only the press posts the token to ENGINE's POST /api/crowdpool/holders/confirm. The token
 * leaves the address bar as soon as it is read. A used or unknown link, a cut link and a slow-down each get a
 * sentence and what to do.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("wouter", () => ({
  Link: ({ children, href, ...rest }: { children: ReactNode; href?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
/** The manifest as the viewer gets it: signed in with the module on, signed out (members-only), or the module off. */
let viewer: "member" | "signed-out" | "off" = "member";
vi.mock("@/modules/ModuleProvider", () => ({
  useModule: () => (viewer === "member" ? { id: "crowdpool", lifecycle: "members" } : undefined),
  useModules: () => ({ loaded: true, signInToSee: viewer === "signed-out" ? ["crowdpool"] : [] }),
}));
vi.mock("@/components/modules/ModuleGate", () => ({ default: () => <p data-module-gate="">gate</p> }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => null, useGameConfig: () => null }));

import CrowdpoolHolderConfirm from "./CrowdpoolHolderConfirm";

/** A link key shaped like the real one (20 to 64 of A-Z, a-z, 0-9, _ and -). A fixture, never a credential. */
const LINK_FIXTURE = "test-token-not-a-secret-0001";
const posted: string[] = [];
let answer: { status: number; body: unknown } = { status: 200, body: { ok: true } };
beforeEach(() => {
  viewer = "member";
  posted.length = 0;
  answer = { status: 200, body: { ok: true } };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      posted.push(`${init?.method ?? "GET"} ${url} ${init?.body ?? ""}`);
      return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "Content-Type": "application/json" } });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
function openAt(search: string) {
  window.history.replaceState(null, "", `/crowdpool/holders/confirm${search}`);
  render(<CrowdpoolHolderConfirm />);
}

describe("a named person confirms their address (K16)", () => {
  it("posts the token only when they press yes, and takes it out of the address bar at once", async () => {
    openAt(`?token=${LINK_FIXTURE}`);
    expect(window.location.search).toBe("");
    expect(window.location.pathname).toBe("/crowdpool/holders/confirm");
    expect(q('[data-holder-confirm="ask"]')?.textContent).toContain("Nothing is recorded in your name without your yes.");
    expect(posted).toEqual([]);
    fireEvent.click(q("[data-holder-confirm-button]") as HTMLElement);
    await waitFor(() => expect(q('[data-holder-confirm="done"]')).not.toBeNull());
    expect(posted).toEqual([`POST /api/crowdpool/holders/confirm {"token":"${LINK_FIXTURE}"}`]);
    expect(q('[data-holder-confirm="done"]')?.textContent).toContain("Thank you. Your address is confirmed.");
  });

  it("names the person and the campaign when ENGINE says them", async () => {
    answer = { status: 200, body: { ok: true, name: "Sam", campaign: { slug: "test-campaign", title: "The north field" } } };
    openAt(`?token=${LINK_FIXTURE}`);
    fireEvent.click(q("[data-holder-confirm-button]") as HTMLElement);
    await waitFor(() => expect(q('[data-holder-confirm="done"]')).not.toBeNull());
    expect(q('[data-holder-confirm="done"]')?.textContent).toContain("Thank you, Sam. Your address is confirmed.");
    expect(q('[data-holder-confirm="done"]')?.textContent).toContain("in The north field.");
    expect(q('[data-holder-confirm="done"] a')?.getAttribute("href")).toBe("/crowdpool/test-campaign");
  });

  it("says what to do with a used or unknown link, and offers no second press", async () => {
    answer = { status: 404, body: { error: "NO_OFFER" } };
    openAt(`?token=${LINK_FIXTURE}`);
    fireEvent.click(q("[data-holder-confirm-button]") as HTMLElement);
    await waitFor(() => expect(q('[data-holder-confirm-refused="used"]')).not.toBeNull());
    expect(q("[data-holder-confirm-refused]")?.textContent).toContain("ask the person who named you to check the email address on their offer");
    expect(q("[data-holder-confirm-button]")).toBeNull();
  });

  it("words a slow-down by ENGINE's code and keeps the yes to press again", async () => {
    answer = { status: 429, body: { error: "SLOW_DOWN" } };
    openAt(`?token=${LINK_FIXTURE}`);
    fireEvent.click(q("[data-holder-confirm-button]") as HTMLElement);
    await waitFor(() => expect(q('[data-holder-confirm-refused="other"]')).not.toBeNull());
    expect(q("[data-holder-confirm-refused]")?.textContent).toBe("That was a lot at once. Wait a minute and try again.");
    expect(q("[data-holder-confirm-button]")).not.toBeNull();
  });

  it("a link without its key, or a cut one, says to open it whole and posts nothing", () => {
    openAt("");
    expect(q('[data-holder-confirm="no-token"]')?.textContent).toContain("copy the whole of it");
    expect(q("[data-holder-confirm-button]")).toBeNull();
    cleanup();
    openAt("?token=Abc_def");
    expect(q('[data-holder-confirm="no-token"]')).not.toBeNull();
    expect(posted).toEqual([]);
  });
});

describe("the person confirming usually has no account (K16)", () => {
  it("opens for a signed-out visitor while the module is members-only, and the yes goes through", async () => {
    viewer = "signed-out";
    openAt(`?token=${LINK_FIXTURE}`);
    expect(q("[data-module-gate]")).toBeNull();
    fireEvent.click(q("[data-holder-confirm-button]") as HTMLElement);
    await waitFor(() => expect(q('[data-holder-confirm="done"]')).not.toBeNull());
    expect(posted).toEqual([`POST /api/crowdpool/holders/confirm {"token":"${LINK_FIXTURE}"}`]);
  });

  it("shows the module's gate when the module is off, and posts nothing", () => {
    viewer = "off";
    openAt(`?token=${LINK_FIXTURE}`);
    expect(q("[data-module-gate]")).not.toBeNull();
    expect(q("[data-holder-confirm-button]")).toBeNull();
    expect(posted).toEqual([]);
  });
});
/** K46: the banner is there, drawn as the app's own layer, never pressed, hidden from screen readers, with one line read. */
function expectTestBanner(word = "TEST") {
  const layer = document.querySelector("[data-test-banner]") as HTMLElement | null;
  expect(layer).not.toBeNull();
  expect(layer?.getAttribute("aria-hidden")).toBe("true");
  for (const cls of ["pointer-events-none", "fixed", "inset-0", "z-40"]) expect(layer?.className.split(" ")).toContain(cls);
  expect(layer?.textContent).toBe(word);
  expect(document.querySelectorAll("[data-test-campaign-said]")).toHaveLength(1);
  expect(document.querySelector("[data-test-campaign-said]")?.className).toBe("sr-only");
}

describe("K46: a TEST campaign on the confirm page", () => {
  it("shows the banner once ENGINE's answer marks the campaign TEST (the link carries no campaign before)", async () => {
    // ENGINE's answer as served (93e3faff): no name, ever (the route names nobody), and the campaign with its mark.
    answer = { status: 200, body: { ok: true, campaign: { slug: "test-campaign", title: "The north field", test: true } } };
    openAt(`?token=${LINK_FIXTURE}`);
    expect(q("[data-test-banner]")).toBeNull();
    fireEvent.click(q("[data-holder-confirm-button]") as HTMLElement);
    await waitFor(() => expect(q('[data-holder-confirm="done"]')).not.toBeNull());
    expectTestBanner();
    // No name is served, so the thanks needs none; the campaign is named.
    expect(q('[data-holder-confirm="done"]')?.textContent).toContain("Thank you. Your address is confirmed.");
    expect(q('[data-holder-confirm="done"]')?.textContent).toContain("in The north field.");
  });
  it("shows nothing when the answer does not mark it", async () => {
    answer = { status: 200, body: { ok: true, campaign: { slug: "test-campaign", title: "The north field", test: false } } };
    openAt(`?token=${LINK_FIXTURE}`);
    fireEvent.click(q("[data-holder-confirm-button]") as HTMLElement);
    await waitFor(() => expect(q('[data-holder-confirm="done"]')).not.toBeNull());
    expect(q("[data-test-banner]")).toBeNull();
  });
});
