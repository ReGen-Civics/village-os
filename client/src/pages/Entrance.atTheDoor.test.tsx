// @vitest-environment jsdom
/**
 * AT THE DOOR THE ENTRANCE IS THE PAGE (23 Dec 2026). On a shared link the shell drew the next step's strip and the
 * breadcrumb of the page behind, above the entrance: two more ways to the same door, and together they pushed "Come in"
 * under a small phone's tab bar. And a stranger who opened one role's link was never told that the role is inside.
 *
 * The shell is the real one here; only what it fetches is stood in for. The nightly rehearsal measures the same on a
 * real screen (scripts/rehearsal/entrance.mjs, `stranger`).
 */
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { Router } from "wouter";
import { OPENED_ROLE_META } from "@shared/entrance";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, token: null, logout: vi.fn() }), useOptionalAuth: () => ({ user: null }) }));
vi.mock("@/modules/ModuleProvider", () => ({ useModules: () => ({ modules: [], loaded: true, failed: false }), useModule: () => null, moduleIsOn: () => false }));
vi.mock("@/lib/gameApi", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGameConfig: () => ({ project: { name: "Hollow Oak" }, currency: { name: "Cheers" }, stages: [] }),
  useVillageLinks: () => ({ siteUrl: "", eventsUrl: "", contactEmail: "", mailTo: () => "" }),
  useBrandImages: () => ({}),
}));
vi.mock("@/hooks/useVillageName", () => ({ useVillageName: () => "Hollow Oak" }));
vi.mock("@/hooks/useTokenNames", () => ({ useTokenName: (f: string) => f }));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ default: () => null }));
vi.mock("@/components/mobile/MobileFab", () => ({ default: () => null }));
vi.mock("@/components/NextStepTrail", () => ({ default: () => <p data-strip="">Find where you belong</p> }));

import Layout from "@/components/Layout";
import Entrance, { KeepInTouch } from "./Entrance";
import EntranceCode from "./EntranceCode";

const AT = "/roles/finance-steward";
const strip = () => document.querySelector("[data-strip]");
const trail = () => document.querySelector("[data-breadcrumbs]");
const stand = (at: string, el: ReactNode) => {
  window.history.replaceState({}, "", at);
  return render(<Router>{el}</Router>);
};
/** The server's tag for a role's own address (server/routes/roleShare.ts). */
const served = (name: string, at: string) => {
  const tag = document.head.appendChild(document.createElement("meta"));
  tag.name = OPENED_ROLE_META;
  tag.content = name;
  tag.dataset.at = at;
};

beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => new Response("{}"))));
afterEach(() => {
  cleanup();
  document.head.querySelectorAll(`meta[name="${OPENED_ROLE_META}"]`).forEach((m) => m.remove());
  window.history.replaceState({}, "", "/");
  vi.unstubAllGlobals();
});

describe("what the shell draws above the page", () => {
  it("control: an ordinary page at this address has the strip and the breadcrumb", () => {
    stand(AT, <Layout><p>a role</p></Layout>);
    expect(strip()).not.toBeNull();
    expect(trail()).not.toBeNull();
  });

  for (const [what, el] of [
    ["the entrance", <Entrance key="e" next={AT} siteKey={null} />],
    ["the keep-in-touch question", <KeepInTouch key="k" village="Hollow Oak" goTo={AT} />],
    ["the code step", <EntranceCode key="c" sentTo="wren@example.test" next={AT} onChangeEmail={() => {}} />],
  ] as const) {
    it(`${what} has neither, at the same address`, () => {
      stand(AT, el);
      expect(strip()).toBeNull();
      expect(trail()).toBeNull();
    });
  }
});

describe("a stranger who opened one role's link", () => {
  it("reads that the role is just inside, before the form asks anything", () => {
    served("Finance Steward", AT);
    stand(AT, <Entrance next={AT} siteKey={null} />);
    const line = screen.getByText("Finance Steward is just inside.");
    expect(line.compareDocumentPosition(document.querySelector("form")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("reads it on the first screen when a film stands behind the entrance, above Come in", () => {
    served("Finance Steward", AT);
    stand(AT, <Entrance next={AT} siteKey={null} backdrop={{ video: "https://media.example.test/film.mp4", mobile: "", poster: "" }} />);
    const line = screen.getByText("Finance Steward is just inside.");
    expect(line.closest("[data-entrance-hero]")).not.toBeNull();
    expect(line.compareDocumentPosition(document.querySelector("[data-entrance-come-in]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("reads nothing of the kind on another address, or on a role page the server did not name", () => {
    served("Finance Steward", AT);
    stand("/quests", <Entrance next="/quests" siteKey={null} />);
    expect(document.querySelector("[data-opened-role]")).toBeNull();
    cleanup();
    document.head.querySelectorAll(`meta[name="${OPENED_ROLE_META}"]`).forEach((m) => m.remove());
    stand("/roles/nobody-knows-it", <Entrance next="/roles/nobody-knows-it" siteKey={null} />);
    expect(document.querySelector("[data-opened-role]")).toBeNull();
  });
});
