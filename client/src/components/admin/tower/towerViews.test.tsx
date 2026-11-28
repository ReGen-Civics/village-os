// @vitest-environment jsdom
/**
 * THE TOWER'S FIRST VIEWS (design/TOWER.md 5.3 steps 1 to 4): the connection line on every Tower page, the one row of
 * pages and rooms, Connection, and Needs you. And nothing in this folder holds or shows a key.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { navGroups } from "@/components/admin/adminNavGroups";
import TowerPlace from "./TowerPlace";
import TowerViews from "./TowerViews";
import { DEFAULT_COMMS_SETTINGS } from "@shared/comms/settings";
import { towerRoomsIn } from "./towerMount";

const SECRET_TAIL = "WXYZ";
const SETTINGS = {
  lifecycle: "members",
  ready: false,
  checklist: [
    { key: "api-key", n: 1, label: "The Resend API key", done: true, required: true, detail: `Saved here, ending in ${SECRET_TAIL}.`, fix: "" },
    { key: "domain", n: 2, label: "The sending domain", done: false, required: true, detail: "No domain yet.", fix: "Add the domain." },
    { key: "sender", n: 3, label: "Sender name and address", done: true, required: true, detail: "Sending as Willow.", fix: "" },
    { key: "delivery-reports", n: 4, label: "Delivery reports", done: false, required: true, detail: "Not connected.", fix: "Connect them." },
    { key: "postal-address", n: 5, label: "Postal address", done: true, required: true, detail: "Set.", fix: "" },
    { key: "test-email", n: 13, label: "Send yourself a test", done: false, required: true, detail: "No test sent yet.", fix: "" },
    { key: "consent-words", n: 8, label: "Consent words", done: true, required: false, detail: "The platform's words.", fix: "" },
  ],
  settings: { ...DEFAULT_COMMS_SETTINGS },
  key: { configured: true, source: "admin", last4: SECRET_TAIL, setAt: "2026-11-01T00:00:00Z", setBy: "Rosa" },
  webhook: { configured: false, source: "none", url: "", events: [], connectedAt: null, connectedBy: null, byHand: false, lastReportAt: null },
  sender: { line: "Willow <hello@willow.test>", source: "admin", name: "Willow", address: "hello@willow.test" },
  paths: [],
  members: [],
  holders: [],
  admins: [],
  testEmail: null,
  me: { email: "rosa@willow.test" },
  secretsKeySet: true,
};

function server() {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.endsWith("/admin/comms/settings")) return reply(SETTINGS);
    if (url.endsWith("/admin/comms/letters")) return reply({ letters: [], choices: { paths: [], gatherings: [] }, limit: { perDay: 3, today: 0, minutesSinceLast: null }, ready: false });
    if (url.endsWith("/admin/comms/overview")) return reply({ failures: [] });
    return reply({ dials: [], variables: [], categories: [] });
  }));
}

beforeEach(() => window.history.replaceState({}, "", "/admin?tab=tower"));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the connection line", () => {
  it("says the connection in one sentence on the desk and on Connection, with its door", async () => {
    server();
    render(<TowerPlace password="pw" onOpenTab={() => {}} />);
    expect(await screen.findByText(/^Mail goes out, and 3 setup steps are left: The sending domain, Delivery reports, Send yourself a test\./)).toBeTruthy();
    // Mail does go (a key and a sender are set), so the line never says nothing leaves, and the join line is not drawn.
    expect(screen.queryByText(/nothing leaves the village/)).toBeNull();
    expect(screen.queryByText(/^Until mail is connected/)).toBeNull();
    const line = document.querySelector("[data-tower-line]") as HTMLElement;
    expect(within(line).getByRole("button", { name: "Send me a test" })).toBeTruthy();
    cleanup();
    window.history.replaceState({}, "", "/admin?tab=tower&view=connection");
    render(<TowerPlace password="pw" onOpenTab={() => {}} />);
    expect(await screen.findByText(/^Mail goes out, and 3 setup steps are left/)).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Connection" })).toBeTruthy();
  });
});

describe("Needs you", () => {
  it("lists only what needs a person, each with its door", async () => {
    server();
    render(<TowerPlace password="pw" onOpenTab={() => {}} />);
    const needs = await screen.findByRole("region", { name: "Needs you" }).catch(() => null);
    const box = needs ?? (await screen.findByText("Needs you")).closest("section")!;
    expect(await within(box as HTMLElement).findByText(/^Mail goes out, and the setup is not finished\./)).toBeTruthy();
    expect(within(box as HTMLElement).getByText(/^Delivery reports are not connected/)).toBeTruthy();
    expect(box.getAttribute("data-tower-needs")).toBe("2");
  });
});

describe("Connection", () => {
  beforeEach(() => window.history.replaceState({}, "", "/admin?tab=tower&view=connection"));

  it("puts the six required steps first, shows which key is saved by its last four as today, and checks the key's rights by the existing route", async () => {
    server();
    render(<TowerPlace password="pw" onOpenTab={() => {}} />);
    expect(await screen.findByText(`Saved here, ending in ${SECRET_TAIL}.`)).toBeTruthy();
    expect(screen.getByText("Paste it here, never into a chat with any AI.")).toBeTruthy();
    expect(screen.getByText("3 of 6")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask Resend what this key may do" })).toBeTruthy();
  });

  it("opens each dial kept elsewhere by its own address", async () => {
    server();
    render(<TowerPlace password="pw" onOpenTab={() => {}} />);
    const door = await screen.findByRole("link", { name: "notify.daily_email_cap" });
    expect(door.getAttribute("href")).toBe("/admin?tab=variables&variable=notify.daily_email_cap");
  });
});

describe("the one row", () => {
  const rooms = towerRoomsIn(navGroups(true));

  it("draws the Tower's own pages on one line, folds the rooms behind More rooms, and opens a room by its own key", () => {
    const opened: string[] = [];
    render(<TowerViews rooms={rooms} tab="tower" onOpenTab={(t) => opened.push(t)} />);
    expect(screen.getByRole("link", { name: "The desk" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Connection" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Letters" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "More rooms" }));
    fireEvent.click(screen.getByRole("link", { name: "Letters" }));
    expect(opened).toEqual(["comms-letters"]);
  });

  it("opens Connection inside the Tower, and More rooms lists every room", () => {
    const opened: string[] = [];
    render(<TowerViews rooms={rooms} tab="tower" onOpenTab={(t) => opened.push(t)} />);
    fireEvent.click(screen.getByRole("link", { name: "Connection" }));
    expect(opened).toEqual(["tower"]);
    expect(new URLSearchParams(window.location.search).get("view")).toBe("connection");
    // Opening Connection closes nothing it should not; More rooms is the kit's own control.
    const more = screen.getByRole("button", { name: "More rooms" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(more);
    expect(more.getAttribute("aria-expanded")).toBe("true");
    for (const r of rooms) expect(screen.getByRole("link", { name: r.label })).toBeTruthy();
  });
});

describe("nothing in the Tower's folder holds a key, and nothing hands one to the guide", () => {
  it("no file carries a key or a secret, and none reaches the guide's dock or her context", () => {
    const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
    const files = fs.readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f));
    expect(files.length).toBeGreaterThan(10);
    for (const f of files) {
      const text = fs.readFileSync(path.join(dir, f), "utf8");
      expect(text, f).not.toMatch(/re_[A-Za-z0-9]{16,}/);
      expect(text, f).not.toMatch(/whsec_[A-Za-z0-9+/=]{8,}/);
      if (f !== "towerViews.test.tsx") expect(text, f).not.toMatch(/RESEND_API_KEY|ANTHROPIC_API_KEY|STRIPE_SECRET/);
      if (f.endsWith(".test.ts") || f.endsWith(".test.tsx")) continue;
      // The guide reads only what her own context hands her: no file here imports her dock or her helper.
      expect(text, f).not.toMatch(/from\s+["'][^"']*(admin\/dock|AdminHelper|scarlet|guide)[^"']*["']/i);
      // The key's characters are read by today's key editor only, never by a file of the Tower.
      expect(text, f).not.toMatch(/\.last4/);
    }
  });

  it("the page never holds more of a key than its last four, which the server alone sends", async () => {
    server();
    window.history.replaceState({}, "", "/admin?tab=tower&view=connection");
    render(<TowerPlace password="pw" onOpenTab={() => {}} />);
    await screen.findByText("Paste it here, never into a chat with any AI.");
    // The settings answer carries no key value at all, only whether one is set and its last four.
    expect(Object.keys(SETTINGS.key).sort()).toEqual(["configured", "last4", "setAt", "setBy", "source"]);
    expect(document.body.textContent).not.toMatch(/re_[A-Za-z0-9]{8,}/);
  });
});

describe("with no key", () => {
  it("says nothing leaves, offers the way to Connection in the test's place, and says joining goes by hand", async () => {
    const original = SETTINGS.key.configured;
    SETTINGS.key.configured = false;
    try {
      server();
      render(<TowerPlace password="pw" onOpenTab={() => {}} />);
      expect(await screen.findByText(/^Mail is not connected yet, so nothing leaves the village\./)).toBeTruthy();
      expect(screen.getByText(/^Until mail is connected, a yes to someone asking to join sends them nothing\./)).toBeTruthy();
      const line = document.querySelector("[data-tower-line]") as HTMLElement;
      expect(within(line).queryByRole("button", { name: "Send me a test" })).toBeNull();
      expect(within(line).getByRole("button", { name: "Open Connection" })).toBeTruthy();
    } finally {
      SETTINGS.key.configured = original;
    }
  });
});
