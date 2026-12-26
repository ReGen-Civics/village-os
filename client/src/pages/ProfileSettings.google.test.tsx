// @vitest-environment jsdom
/**
 * WHERE A CONFIRMATION LANDS IS WHERE IT IS USED.
 *
 * The server sends every Google confirmation back to one fixed address per act (`CONFIRM_HOME`). Two of those addresses
 * said the profile for a month after the controls had moved to its settings, so nothing used the confirmation and the act
 * asked again without end. So this file opens the server's own address and looks for the control itself, not a stand-in.
 *
 * Whoever left another page for Google goes on to that page. Whoever's tab noted nothing stays, and the confirmation is
 * used here, as it always was.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { i18n } from "@lingui/core";
import { CONFIRM_ACTIONS, confirmReturnUrl } from "../../../server/lib/identityConfirm";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" }, loading: false, logout: vi.fn() }) }));
vi.mock("@/lib/gameApi", () => ({ useGameConfig: () => null, useSeason: () => null, gameFetch: vi.fn(), authToken: () => "a-member", clearAuthToken: vi.fn() }));
vi.mock("@/i18n/LanguagePicker", () => ({ LanguagePicker: () => null }));
vi.mock("@/components/AccountEmailsPanel", () => ({ default: () => null }));
vi.mock("@/components/TimeZoneField", () => ({ default: () => null }));
vi.mock("@/components/BookingLinkField", () => ({ default: () => null }));
vi.mock("@/components/profile/PrivacyPanel", () => ({ default: () => null }));
vi.mock("@/components/guide/GuideChoiceCard", () => ({ default: () => null }));
vi.mock("@/modules/ModuleProvider", () => ({ useModuleOn: () => false }));
vi.mock("@/components/EmailFromVillage", () => ({ default: () => null }));

import ProfileSettings from "./ProfileSettings";
import { setOut } from "@/lib/confirmTrip";
import { endTrip, googleServer, json, leaveForGoogle, settle, standsReady } from "@/test/googleTrip";

i18n.load("en", {});
i18n.activate("en");

const CONFIRM = "POST /api/profile/alignments/confirm";
const YOU = "It's you. One press left.";
const ROW = {
  textId: "at-1",
  title: "Terms for Orchard steward",
  body: "Terms for Orchard steward\n",
  version: 2,
  seatNames: ["Orchard steward"],
  href: "/role-applications/sa-1",
  state: "pending",
  why: null,
  sealed: false,
  money: true,
  parties: [],
  you: { partyKey: "user:u1", aligned: false, alignedAt: null, mayAlign: true },
  contentHash: "d".repeat(64),
  createdAt: "2026-12-20T00:00:00.000Z",
};
const SITE = window.location.origin;
const CONFIRMED_HERE = "Confirmed. You can align for the next fifteen minutes.";

let server: ReturnType<typeof googleServer>;
let deleted: number;
const at = () => window.location.pathname + window.location.search + window.location.hash;
const openAt = (address: string) => {
  window.history.replaceState(null, "", address);
  return render(<ProfileSettings />);
};

beforeEach(() => {
  deleted = 0;
  server = googleServer();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      const answered = await server.answer(url, init);
      if (answered) return answered;
      if (url === "/api/profile/alignments") return init?.method === "POST" ? server.guarded(() => json({ alignment: ROW }, 201)) : json({ alignments: [ROW] });
      if (url === "/api/profile/prefs") return json({ notify: { emailsOff: true, celebrations: "on" } });
      if (url === "/api/profile/delete-account") {
        if (!server.cookie) return json({ error: "That Google confirmation has expired. It lasts five minutes. Confirm with Google again.", confirmWith: "google" }, 403);
        server.cookie = false;
        deleted++;
        return json({ success: true, external: { unconfirmed: ["mail"] }, message: "One connected service has not confirmed yet." });
      }
      return json({});
    }),
  );
});
afterEach(() => {
  cleanup();
  endTrip();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("the address the server returns to holds the control", () => {
  /** The control each act is confirmed with, as the page draws it. Leaving the village has a page of its own. */
  const CONTROL: Record<string, { page: string; drawn: () => Promise<unknown> }> = {
    align: { page: "/profile/settings", drawn: () => screen.findByRole("heading", { name: "What you have aligned with" }) },
    "delete-account": { page: "/profile/settings", drawn: () => screen.findByRole("button", { name: "Delete forever" }) },
    "request-exit": { page: "/exit-policy", drawn: async () => true },
  };
  it.each([...CONFIRM_ACTIONS])("%s", async (action) => {
    const address = confirmReturnUrl(action, `google_confirm=${action}`);
    expect(address.split("?")[0]).toBe(CONTROL[action].page);
    if (CONTROL[action].page !== "/profile/settings") return;
    openAt(address);
    await CONTROL[action].drawn();
  });
});

describe("whoever left another page goes on to it", () => {
  it.each([
    ["a proposal", "/role-applications/sa-1#decide"],
    ["the wizard's draft", "/propose?draft=pd-1"],
    ["the season page", "/season#aligned"],
  ])("%s, address and all, and nothing of the confirmation is spent here", async (_, page) => {
    window.history.replaceState(null, "", page);
    setOut("an-act");
    server.cookie = true;
    openAt(confirmReturnUrl("align", "google_confirm=align"));
    await waitFor(() => expect(at()).toBe(page));
    await settle();
    expect(server.sent).toEqual([]);
    expect(screen.queryByRole("heading", { name: "Profile settings" })).toBeNull();
  });

  it("goes back there with a no as well", async () => {
    window.history.replaceState(null, "", "/propose?draft=pd-1");
    setOut("an-act");
    openAt(confirmReturnUrl("align", "google_confirm=error&for=align&reason=cancelled"));
    await waitFor(() => expect(at()).toBe("/propose?draft=pd-1"));
  });

  it.each(["https://elsewhere.example/season", "//elsewhere.example/season", "javascript:alert(1)", "not an address"])("goes to no page but this site's: %s", async (from) => {
    sessionStorage.setItem("village-confirm-trip", JSON.stringify({ act: "an-act", from, at: Date.now() }));
    server.cookie = true;
    openAt(confirmReturnUrl("align", "google_confirm=align"));
    expect(await screen.findByText(CONFIRMED_HERE)).toBeTruthy();
    expect(window.location.origin).toBe(SITE);
    expect(window.location.pathname).toBe("/profile/settings");
  });

  it("forgets a trip nobody came back from in time", async () => {
    sessionStorage.setItem("village-confirm-trip", JSON.stringify({ act: "an-act", from: `${window.location.origin}/season`, at: Date.now() - 16 * 60_000 }));
    server.cookie = true;
    openAt(confirmReturnUrl("align", "google_confirm=align"));
    expect(await screen.findByText(CONFIRMED_HERE)).toBeTruthy();
    expect(window.location.pathname).toBe("/profile/settings");
  });
});

describe("whoever was on this page stays", () => {
  it("finds the terms they left ready for one press, and nothing gone before it", async () => {
    openAt("/profile/settings#account");
    fireEvent.click(await screen.findByRole("button", { name: "Align" }));
    await leaveForGoogle();
    cleanup();
    server.cookie = true;
    server.sent.length = 0;
    openAt(confirmReturnUrl("align", "google_confirm=align"));
    const button = await standsReady("Align");
    expect(at()).toBe("/profile/settings#account");
    expect(screen.getByRole("status").textContent).toBe(YOU);
    expect(server.sent).toEqual([]);
    fireEvent.click(button);
    await waitFor(() => expect(server.sent).toEqual([CONFIRM, "POST /api/profile/alignments"]));
  });

  it("with nothing noted, uses the confirmation here, so the next act goes in one click", async () => {
    server.cookie = true;
    openAt(confirmReturnUrl("align", "google_confirm=align"));
    expect(await screen.findByText(CONFIRMED_HERE)).toBeTruthy();
    expect(server.sent).toEqual([CONFIRM]);
    expect(at()).toBe("/profile/settings#account");
  });
});

describe("deleting the account", () => {
  const back = () => openAt(confirmReturnUrl("delete-account", "google_confirm=delete-account"));

  it("stands ready with what it does said beside the button, and deletes nothing by itself or on a reload", async () => {
    server.cookie = true;
    back();
    const button = await standsReady("Delete forever");
    expect(screen.getByText(YOU)).toBeTruthy();
    expect(document.getElementById(button.getAttribute("aria-describedby")!)!.textContent).toBe("This deletes your account.");
    await settle();
    cleanup();
    openAt(at());
    await screen.findByText("Delete my account");
    await settle();
    expect(deleted).toBe(0);
    expect(server.sent).toEqual([]);
  });

  it("deletes on the press, and does not offer it again after", async () => {
    server.cookie = true;
    back();
    fireEvent.click(await standsReady("Delete forever"));
    await waitFor(() => expect(deleted).toBe(1));
    await waitFor(() => expect(screen.queryByText("This deletes your account.")).toBeNull());
  });

  it("says why Google did not confirm, with the way to try again in focus", async () => {
    openAt(confirmReturnUrl("delete-account", "google_confirm=error&for=delete-account&reason=cancelled"));
    expect((await screen.findByRole("alert")).textContent).toBe("The Google confirmation was cancelled. Nothing has changed.");
    const again = await screen.findByRole("link", { name: "Confirm with Google" });
    await waitFor(() => expect(document.activeElement).toBe(again));
    expect((screen.getByRole("button", { name: "Delete forever" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
