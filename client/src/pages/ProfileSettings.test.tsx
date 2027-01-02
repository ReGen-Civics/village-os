// @vitest-environment jsdom
/**
 * Profile settings (Direction D): six groups, a search that narrows them, a group opened by tap or by its
 * address, and the moved panels each drawn in their group. The panels themselves have their own tests;
 * here they are stand-ins, so this file is about the page's shape.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, loading: false, logout: vi.fn() }) }));
vi.mock("@/lib/gameApi", () => ({ useGameConfig: () => null, gameFetch: vi.fn(), authToken: () => "a-session" }));
let hypha: { id: string } | undefined;
vi.mock("@/modules/ModuleProvider", () => ({ useModule: (id: string) => (id === "hypha" ? hypha : undefined) }));
vi.mock("@/i18n/LanguagePicker", () => ({ LanguagePicker: () => <div data-stub="language" /> }));
vi.mock("@/components/AccountEmailsPanel", () => ({ default: () => <div data-stub="emails" /> }));
vi.mock("@/components/TimeZoneField", () => ({ default: () => <div data-stub="time-zone" /> }));
vi.mock("@/components/BookingLinkField", () => ({ default: () => <div data-stub="booking" /> }));
vi.mock("@/components/profile/AlignedSection", () => ({ default: () => <div data-stub="agreements" /> }));
vi.mock("@/components/profile/PrivacyPanel", () => ({ default: () => <div data-stub="privacy" /> }));
vi.mock("@/components/NotifyPrefsPanel", () => ({ default: () => <div data-stub="notify" /> }));
vi.mock("@/components/guide/GuideChoiceCard", () => ({ default: () => <div data-stub="guide" /> }));

import ProfileSettings, { SETTINGS_GROUPS } from "./ProfileSettings";

const stub = (name: string) => document.querySelector(`[data-stub="${name}"]`);
const panel = () => document.querySelector("[data-settings-panel]")?.getAttribute("data-settings-panel");

beforeEach(() => window.history.replaceState(null, "", "/profile/settings"));
afterEach(() => cleanup());

describe("ProfileSettings", () => {
  it("lists six groups and opens Account first", () => {
    render(<ProfileSettings />);
    expect(SETTINGS_GROUPS).toEqual(["account", "privacy", "notifications", "look", "inner", "agents"]);
    expect(document.querySelectorAll("[data-settings-group]").length).toBe(6);
    expect(panel()).toBe("account");
    expect(stub("emails")).toBeTruthy();
    expect(stub("time-zone")).toBeTruthy();
    expect(stub("booking")).toBeTruthy();
    expect(stub("agreements")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy();
  });

  it("opens a group by tap, puts it in the address, and draws its panels", () => {
    render(<ProfileSettings />);
    fireEvent.click(document.querySelector('[data-settings-group="agents"]')!);
    expect(panel()).toBe("agents");
    expect(window.location.hash).toBe("#agents");
    expect(stub("guide")).toBeTruthy();
    // Your agent lives in the Macaw Nest now (the lead, 8 Dec 2026): the group holds the door to it, at the old anchor.
    const door = document.getElementById("your-agent")!;
    expect(door.getAttribute("data-testid")).toBe("settings-nest-door");
    expect(door.querySelector("a")!.getAttribute("href")).toBe("/nest");
  });

  it("leads to linking Hypha from the agents group, and from a search for it, where linking is open", async () => {
    const serve = (body: object) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => body })));
    const nothing = { open: true, signIn: false, linked: null, request: null, moving: false };
    try {
      hypha = { id: "hypha" };
      serve(nothing);
      render(<ProfileSettings />);
      fireEvent.change(screen.getByLabelText("Search settings"), { target: { value: "hypha" } });
      expect(Array.from(document.querySelectorAll("[data-settings-group]")).map((b) => b.getAttribute("data-settings-group"))).toEqual(["agents"]);
      fireEvent.click(document.querySelector('[data-settings-group="agents"]')!);
      expect((await screen.findByRole("link", { name: "Link your Hypha account" })).getAttribute("href")).toBe("/profile#hypha");
      cleanup();
      serve({ ...nothing, linked: { address: "0x1", proof: "signed", profileSlug: null } });
      render(<ProfileSettings />);
      expect((await screen.findByRole("link", { name: "Open your Hypha account" })).getAttribute("href")).toBe("/profile#hypha");
      cleanup();
      // Closed here, and nothing of this member's: no door to an empty place.
      hypha = undefined;
      serve({ ...nothing, open: false });
      render(<ProfileSettings />);
      await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 20));
      expect(screen.queryByTestId("settings-hypha-door")).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("opens the group its address names", () => {
    window.history.replaceState(null, "", "/profile/settings#privacy");
    render(<ProfileSettings />);
    expect(panel()).toBe("privacy");
    expect(stub("privacy")).toBeTruthy();
  });

  it("narrows the groups as you type, by name or by what is inside", () => {
    render(<ProfileSettings />);
    const search = screen.getByLabelText("Search settings");
    fireEvent.change(search, { target: { value: "badges" } });
    expect(Array.from(document.querySelectorAll("[data-settings-group]")).map((b) => b.getAttribute("data-settings-group"))).toEqual(["privacy"]);
    fireEvent.change(search, { target: { value: "email" } });
    expect(Array.from(document.querySelectorAll("[data-settings-group]")).map((b) => b.getAttribute("data-settings-group"))).toEqual(["account", "notifications"]);
    fireEvent.change(search, { target: { value: "zzz" } });
    expect(document.querySelectorAll("[data-settings-group]").length).toBe(0);
    expect(screen.getByText("Nothing matches. Try email, privacy or language.")).toBeTruthy();
  });

  it("chooses light or dark, the same choice the header's switch makes", () => {
    render(<ProfileSettings />);
    fireEvent.click(document.querySelector('[data-settings-group="look"]')!);
    fireEvent.click(screen.getByRole("button", { name: "Dark" }));
    expect(document.documentElement.dataset.mode).toBe("dark");
    expect(screen.getByRole("button", { name: "Dark" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Light" }));
    expect(document.documentElement.dataset.mode).toBe("light");
  });
});
