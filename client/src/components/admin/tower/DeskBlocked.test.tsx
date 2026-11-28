// @vitest-environment jsdom
/**
 * NO DEAD BUTTON (design/TOWER.md 2.4, D1): when the press cannot work the desk says why before the press and offers
 * the way forward, and draws no send control that would do nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import TowerPlace from "./TowerPlace";
import type { LettersAnswer, PreviewAnswer } from "@/components/admin/comms/lettersApi";

const ID = "ltr_bbbbbbbbbbbbbbbbbbbbbbbb";
const letters = (over: Partial<LettersAnswer> = {}): LettersAnswer => ({
  letters: [],
  choices: { paths: [], gatherings: [] },
  limit: { perDay: 3, today: 0, minutesSinceLast: null },
  ready: true,
  ...over,
});
const preview = (over: Partial<PreviewAnswer> = {}): PreviewAnswer => ({
  count: 2, names: ["Ada", "Bea"], inGroup: 2, leftOut: 0, note: null, sampleFor: "Ada", subject: "S", preheader: "", html: "", text: "", voice: [],
  confirmToken: "token-2", expiresAt: Date.now() + 900_000, ...over,
});

function server(opts: { letters?: LettersAnswer; lettersStatus?: number; preview?: PreviewAnswer; settings?: unknown }) {
  const sends: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.endsWith("/admin/comms/letters") && method === "GET") {
      if (opts.lettersStatus) return reply(opts.lettersStatus === 404 ? { error: "module_disabled", module: "comms" } : { error: "Sending the village's letters is an appointment" }, opts.lettersStatus);
      return reply(opts.letters ?? letters());
    }
    if (url.endsWith("/admin/comms/settings")) return opts.settings ? reply(opts.settings) : reply({ error: "no" }, 403);
    if (url.endsWith("/admin/comms/letters") && method === "POST") return reply({ letter: { id: ID, state: "draft" } }, 201);
    if (url.endsWith("/preview")) return reply(opts.preview ?? preview());
    if (url.endsWith("/send")) { sends.push(url); return reply({ state: "sent", duplicate: false, counts: { posted: 2, skipped: 0, pending: 0 }, scheduledFor: null }); }
    return reply({}, 404);
  }));
  return sends;
}

async function writeAndCheck() {
  render(<TowerPlace password="pw" onOpenTab={() => {}} />);
  fireEvent.change(await screen.findByLabelText("Subject"), { target: { value: "Harvest supper" } });
  fireEvent.change(screen.getByLabelText("The letter"), { target: { value: "Friday at six." } });
  fireEvent.click(screen.getByRole("button", { name: "Check who it reaches" }));
}

const noPress = () => {
  expect(screen.queryByRole("button", { name: /^Send to/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /^Schedule for/ })).toBeNull();
};

beforeEach(() => window.history.replaceState({}, "", "/admin?tab=tower"));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("a letter with nobody to send to", () => {
  it("says so, says how people say yes, opens the way forward, and draws no send control", async () => {
    const sends = server({ preview: preview({ count: 0, names: [], inGroup: 3, leftOut: 3, confirmToken: null, expiresAt: null }) });
    await writeAndCheck();
    expect(await screen.findByText("Nobody in this group has said yes to letters yet.")).toBeTruthy();
    expect(screen.getByText(/^Members say yes in their own settings, under Email from the village\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "See what members see" }).getAttribute("href")).toBe("/profile/settings");
    fireEvent.click(screen.getByRole("button", { name: "Choose another group" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Who it goes to"));
    noPress();
    expect(sends).toHaveLength(0);
  });
});

describe("the other reasons, each said before the press", () => {
  it("mail not connected: says the draft is saved and opens the connection, with no send control", async () => {
    const opened: string[] = [];
    server({ letters: letters({ ready: false }) });
    render(<TowerPlace password="pw" onOpenTab={(t) => opened.push(t)} />);
    fireEvent.change(await screen.findByLabelText("Subject"), { target: { value: "S" } });
    fireEvent.change(screen.getByLabelText("The letter"), { target: { value: "B" } });
    fireEvent.click(screen.getByRole("button", { name: "Check who it reaches" }));
    expect(await screen.findByText("Mail is not connected yet, so nothing can be sent or scheduled. Your draft is saved.")).toBeTruthy();
    noPress();
    // The connection line says so too, with its own door; the desk's door is the one inside the desk.
    const desk = screen.getByText("Mail is not connected yet, so nothing can be sent or scheduled. Your draft is saved.").closest("[data-tower-blocked]")!;
    fireEvent.click(desk.querySelector("button")!);
    expect(opened).toEqual(["tower"]);
    expect(new URLSearchParams(window.location.search).get("view")).toBe("connection");
  });

  it("today's limit: the server's own rule and sentence, and Schedule it instead opens the time", async () => {
    server({ letters: letters({ limit: { perDay: 1, today: 1, minutesSinceLast: 30 } }) });
    await writeAndCheck();
    expect(await screen.findByText(/^This village sends at most 1 letter a day/)).toBeTruthy();
    noPress();
    fireEvent.click(screen.getByRole("button", { name: "Schedule it instead" }));
    fireEvent.change(screen.getByLabelText("Date and time"), { target: { value: "2030-12-05T18:00" } });
    expect(screen.getByRole("button", { name: /^Schedule for / })).toBeTruthy();
  });

  it("rehearsing and paused: the press stays, with what each means said above it", async () => {
    server({ settings: { lifecycle: "preview", settings: { rehearsalTo: ["rehearse@example.test"], paused: true }, holders: [] } });
    await writeAndCheck();
    expect(await screen.findByText("Comms is rehearsing: this letter goes only to the rehearsal inbox, rehearse@example.test.")).toBeTruthy();
    expect(screen.getByText("Pause all is on, so this letter waits in the queue until mail flows again.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send to 2 people now" })).toBeTruthy();
  });

  it("a person the letters routes refuse: who holds it, a door to Power groups, and no fields to fill", async () => {
    server({ lettersStatus: 403 });
    render(<TowerPlace password="pw" onOpenTab={() => {}} />);
    expect(await screen.findByText(/^Running the village's email is an appointment/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Power groups" })).toBeTruthy();
    expect(screen.queryByLabelText("Subject")).toBeNull();
  });

  it("comms off: says what opens when it is on, with its doors", async () => {
    server({ lettersStatus: 404 });
    render(<TowerPlace password="pw" onOpenTab={() => {}} />);
    expect(await screen.findByText(/^The village's letters open when Village Comms is on\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Module Library" })).toBeTruthy();
    expect(screen.queryByLabelText("Subject")).toBeNull();
  });
});
