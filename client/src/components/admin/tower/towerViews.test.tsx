// @vitest-environment jsdom
/**
 * THE TOWER'S FIRST VIEWS (design/TOWER.md 5.3 steps 1 to 4): the connection line on every Tower page, the one row of
 * pages and rooms, Connection, and Needs you. And nothing in this folder holds or shows a key.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import TowerPlace from "./TowerPlace";
import { DEFAULT_COMMS_SETTINGS } from "@shared/comms/settings";
import { PLACE } from "./place";
import { firstView, viewsOf } from "@/components/admin/gardenMount/placeKit";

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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the connection line", () => {
  it("is one sentence and one door on every page but Connection, with no test, no pause and no panel", async () => {
    for (const view of ["desk", "week", "automatic", "record"] as const) {
      server();
      render(<TowerPlace password="pw" view={view} onOpenTab={() => {}} onOpenView={() => {}} />);
      const found = await screen.findByText("Mail goes out, and 3 setup steps are left.");
      const line = found.closest("[data-tower-line]") as HTMLElement;
      expect(within(line).getByRole("button", { name: "Open Connection" })).toBeTruthy();
      expect(within(line).queryByRole("button", { name: "Send me a test" })).toBeNull();
      expect(within(line).queryByRole("button", { name: /Pause all/ })).toBeNull();
      expect(within(line).queryByText("What this does")).toBeNull();
      expect(line.hasAttribute("data-tower-line-warn")).toBe(false);
      cleanup();
      vi.unstubAllGlobals();
    }
  });

  it("on Connection holds the test and Pause all, whose full panel and confirm open only on the press", async () => {
    server();
    render(<TowerPlace password="pw" view="connection" onOpenTab={() => {}} onOpenView={() => {}} />);
    // The line counts the steps; the checklist below names them, so the names are said once.
    const line = (await screen.findByText(/^Mail goes out, and 3 setup steps are left\./)).closest("[data-tower-line]") as HTMLElement;
    expect(line.textContent).not.toContain("The sending domain, Delivery reports");
    expect(within(line).getByRole("button", { name: "Send me a test" })).toBeTruthy();
    expect(within(line).queryByText("What this does")).toBeNull();
    fireEvent.click(within(line).getByRole("button", { name: "Pause all automated email" }));
    expect(within(line).getByText("Pause all automated email?")).toBeTruthy();
    expect(within(line).getByText("What this does")).toBeTruthy();
    expect(within(line).getByRole("button", { name: "Yes, pause all automated email" })).toBeTruthy();
    fireEvent.click(within(line).getByRole("button", { name: "Keep it as it is" }));
    expect(within(line).queryByText("What this does")).toBeNull();
    expect(await screen.findByRole("heading", { name: "Connection" })).toBeTruthy();
  });
});

describe("Needs you", () => {
  it("lists only what needs a person, each with its door", async () => {
    server();
    render(<TowerPlace password="pw" view="desk" onOpenTab={() => {}} onOpenView={() => {}} />);
    const needs = await screen.findByRole("region", { name: "Needs you" }).catch(() => null);
    const box = needs ?? (await screen.findByText("Needs you")).closest("section")!;
    expect(await within(box as HTMLElement).findByText(/^Mail goes out, and the setup is not finished\./)).toBeTruthy();
    expect(within(box as HTMLElement).getByText(/^Delivery reports are not connected/)).toBeTruthy();
    expect(box.getAttribute("data-tower-needs")).toBe("2");
  });
});

describe("Connection", () => {

  it("puts the six required steps first, shows which key is saved by its last four as today, and checks the key's rights by the existing route", async () => {
    server();
    render(<TowerPlace password="pw" view="connection" onOpenTab={() => {}} onOpenView={() => {}} />);
    expect(await screen.findByText(`Saved here, ending in ${SECRET_TAIL}.`)).toBeTruthy();
    expect(screen.getByText("Paste it here, never into a chat with any AI.")).toBeTruthy();
    expect(screen.getByText("3 of 6")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask Resend what this key may do" })).toBeTruthy();
  });

  it("opens each dial kept elsewhere by its own address", async () => {
    server();
    render(<TowerPlace password="pw" view="connection" onOpenTab={() => {}} onOpenView={() => {}} />);
    // Each door says the dial's name, never its key.
    const door = await screen.findByRole("link", { name: "Most emails one member receives per day" });
    expect(door.getAttribute("href")).toBe("/admin?tab=variables&variable=notify.daily_email_cap");
    for (const a of Array.from(document.querySelectorAll("[data-tower-dial-elsewhere]"))) expect(a.textContent).not.toMatch(/^[a-z_]+\.[a-z_.]+$/);
  });
  it("folds the dials, and keeps each step's press beside its title", async () => {
    server();
    render(<TowerPlace password="pw" view="connection" onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByRole("heading", { name: "Connection" });
    const dials = document.querySelector("[data-tower-dials]") as HTMLDetailsElement;
    expect(dials.tagName).toBe("DETAILS");
    expect(dials.open).toBe(false);
    const press = document.querySelector("[data-tower-step] button[aria-expanded]")!;
    expect(press.className).toContain("shrink-0");
    expect(press.parentElement!.className).not.toContain("flex-wrap");
  });
});

describe("the Tower's own pages, declared to the garden", () => {
  it("open the desk first", () => {
    expect(viewsOf("tower").map((v) => v.key)).toEqual(["desk", "week", "automatic", "record", "connection"]);
    expect(PLACE.first).toBe("desk");
    expect(firstView("tower")).toBe("desk");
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
    render(<TowerPlace password="pw" view="connection" onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByText("Paste it here, never into a chat with any AI.");
    // The settings answer carries no key value at all, only whether one is set and its last four.
    expect(Object.keys(SETTINGS.key).sort()).toEqual(["configured", "last4", "setAt", "setBy", "source"]);
    expect(document.body.textContent).not.toMatch(/re_[A-Za-z0-9]{8,}/);
  });
});

describe("with no key", () => {
  it("says nothing leaves, in the warning look, with the door to Connection; joining by hand is said on Connection", async () => {
    const original = SETTINGS.key.configured;
    SETTINGS.key.configured = false;
    try {
      server();
      render(<TowerPlace password="pw" view="desk" onOpenTab={() => {}} onOpenView={() => {}} />);
      const line = (await screen.findByText(/^Mail is not connected yet, so nothing leaves the village\. 3 steps are left\.$/)).closest("[data-tower-line]") as HTMLElement;
      expect(line.hasAttribute("data-tower-line-warn")).toBe(true);
      expect(within(line).getByRole("button", { name: "Open Connection" })).toBeTruthy();
      cleanup();
      render(<TowerPlace password="pw" view="connection" onOpenTab={() => {}} onOpenView={() => {}} />);
      expect(await screen.findByText(/^Until mail is connected, a yes to someone asking to join sends them nothing\./)).toBeTruthy();
      const full = document.querySelector("[data-tower-line]") as HTMLElement;
      expect(within(full).queryByRole("button", { name: "Send me a test" })).toBeNull();
    } finally {
      SETTINGS.key.configured = original;
    }
  });
});
