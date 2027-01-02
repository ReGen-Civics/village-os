// @vitest-environment jsdom
/**
 * NO DOOR TO CONNECTION FOR A MEMBER WHO RUNS THE MAIL (the lead, 17 Dec 2026). The Tower opens to `comms.manage` without
 * an admin sign-in (shared/gardenOpensTo.ts) and keeps Connection an admin's. So on the Tower's other pages that person
 * sees the connection line's sentence with no "Open Connection", and the page itself, asked for by address, draws the
 * desk. An admin (the prop left out) keeps every door.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import TowerPlace from "./TowerPlace";
import NeedsYou from "./NeedsYou";
import { View } from "./panel";
import { DEFAULT_COMMS_SETTINGS } from "@shared/comms/settings";
import type { TowerWords } from "./towerWords";

const SETTINGS = {
  lifecycle: "members",
  ready: false,
  checklist: [
    { key: "api-key", n: 1, label: "The Resend API key", done: true, required: true, detail: "Saved.", fix: "" },
    { key: "domain", n: 2, label: "The sending domain", done: false, required: true, detail: "No domain yet.", fix: "Add the domain." },
    { key: "test-email", n: 13, label: "Send yourself a test", done: false, required: true, detail: "No test sent yet.", fix: "" },
  ],
  settings: { ...DEFAULT_COMMS_SETTINGS },
  key: { configured: true, source: "admin", last4: "WXYZ", setAt: "2026-11-01T00:00:00Z", setBy: "Rosa" },
  webhook: { configured: false, source: "none", url: "", events: [], connectedAt: null, connectedBy: null, byHand: false, lastReportAt: null },
  sender: { line: "Willow <hello@willow.test>", source: "admin", name: "Willow", address: "hello@willow.test" },
  paths: [],
  members: [],
  holders: [],
  admins: [],
  testEmail: null,
  me: { email: "via@willow.test" },
  secretsKeySet: true,
};

function server() {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.endsWith("/admin/comms/settings")) return reply(SETTINGS);
    if (url.endsWith("/admin/comms/letters")) return reply({ letters: [], choices: { paths: [], gatherings: [] }, limit: { perDay: 3, today: 0, minutesSinceLast: null }, ready: false });
    if (url.endsWith("/admin/comms/overview")) return reply({ failures: [] });
    return reply({}, 404);
  }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Tower for a viewer who may not open Connection", () => {
  it("says the connection line's sentence with no door, and keeps no Open Connection anywhere on the desk", async () => {
    server();
    render(<TowerPlace password="t" view="desk" connection={false} onOpenTab={() => {}} onOpenView={() => {}} />);
    const found = await screen.findByText(/setup steps are left/);
    const line = found.closest("[data-tower-line]") as HTMLElement;
    expect(within(line).queryByRole("button", { name: "Open Connection" })).toBeNull();
    expect(screen.queryAllByRole("button", { name: "Open Connection" })).toEqual([]);
  });

  it("asked for Connection by address, draws the desk and nothing of Connection's", async () => {
    server();
    render(<TowerPlace password="t" view="connection" connection={false} onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByText(/setup steps are left/);
    expect(document.querySelector('[data-tower-place="desk"]')).toBeTruthy();
    expect(document.querySelector('[data-tower-place="connection"]')).toBeNull();
    // Connection's own controls (the sender's editor, Pause all) are not drawn; the desk's line is the short one.
    expect(screen.queryByRole("button", { name: /Pause all/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /sender/i })).toBeNull();
  });

  it("the shell's mayOpen reaches the page: a viewer who may not open Connection gets no door to it", async () => {
    server();
    render(<View view="desk" params={{}} token="t" onOpenTab={() => {}} onOpenView={() => {}} mayOpen={(v) => v !== "connection"} />);
    await screen.findByText(/setup steps are left/);
    expect(screen.queryAllByRole("button", { name: "Open Connection" })).toEqual([]);
  });

  it("an admin, the prop left out, keeps the door", async () => {
    server();
    render(<TowerPlace password="t" view="desk" onOpenTab={() => {}} onOpenView={() => {}} />);
    const found = await screen.findByText(/setup steps are left/);
    expect(within(found.closest("[data-tower-line]") as HTMLElement).getByRole("button", { name: "Open Connection" })).toBeTruthy();
  });
});

describe("Needs you with no door to Connection", () => {
  it("says the row's sentence alone, and keeps the doors to other pages", () => {
    const words = { needsHeading: "Needs you", loading: "", needsUnknown: "", needsNone: "", needTestFailed: "The last test failed.", openConnection: "Open Connection", needFailed: () => "2 failed.", openSentMail: "Open Sent mail" } as unknown as TowerWords;
    render(<NeedsYou rows={[{ kind: "test-failed" }, { kind: "failed", count: 2 }] as never} words={words} onOpenTab={() => {}} onOpenConnection={null} />);
    expect(screen.getByText("The last test failed.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Open Connection" })).toBeNull();
    expect(screen.getByRole("button", { name: "Open Sent mail" })).toBeTruthy();
  });
});
