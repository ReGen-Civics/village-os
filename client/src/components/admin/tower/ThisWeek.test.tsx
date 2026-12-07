// @vitest-environment jsdom
/**
 * THIS WEEK (design/TOWER.md 2.5, step 6): what goes out by itself in the next 7 days, soonest first, each with its
 * acts over the existing routes, and every stop or change asked in the page, never in a browser dialog.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TowerPlace from "./TowerPlace";
import { nextBrief, weekRows } from "./weekRows";

const NOW = Date.UTC(2026, 10, 28, 12, 0, 0);
const S = Math.floor(NOW / 1000);
const LETTER = "ltr_cccccccccccccccccccccccc";

describe("the list", () => {
  it("is soonest first, an email with no time of its own leads, and nothing past 7 days is listed", () => {
    const rows = weekRows(
      {
        upcoming: {
          days: 7,
          total: 3,
          letters: [{ id: "l1", subject: "Harvest", scheduledFor: S + 2 * 86_400, recipientCount: 14 }, { id: "l2", subject: "Too far", scheduledFor: S + 9 * 86_400, recipientCount: 3 }],
          next: [{ id: "m1", at: null, kind: "journeys", origin: "journey", subject: "Welcome", journeyKey: "welcome", stepKey: "s0" }, { id: "m2", at: S + 3600, kind: "events", origin: "event", subject: "Tomorrow", journeyKey: null, stepKey: null }],
        },
      },
      null,
      NOW,
    );
    expect(rows.map((r) => (r.kind === "brief" ? "brief" : r.id))).toEqual(["m1", "m2", "l1"]);
  });

  it("places the weekly brief at its next evening, and lists it when it is off", () => {
    const at = nextBrief({ enabled: true, day: 0, hour: 18 }, NOW);
    expect(at).not.toBeNull();
    expect(new Date(at! * 1000).getDay()).toBe(0);
    expect(at! * 1000).toBeGreaterThan(NOW);
    expect(nextBrief({ enabled: false, day: 0, hour: 18 }, NOW)).toBeNull();
    const rows = weekRows(null, { enabled: false, day: 0, hour: 18 }, NOW);
    expect(rows).toEqual([{ kind: "brief", at: null, brief: { enabled: false, day: 0, hour: 18 } }]);
  });
});

type Call = { url: string; method: string; body: any };
function server() {
  const calls: Call[] = [];
  const letterAt = Math.floor(Date.now() / 1000) + 86_400;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.endsWith("/admin/comms/overview"))
      return reply({ failures: [], upcoming: { days: 7, total: 2, letters: [{ id: LETTER, subject: "Harvest supper", scheduledFor: letterAt, recipientCount: 14 }], next: [{ id: "msg_1", at: null, kind: "journeys", origin: "journey", subject: "Welcome to the village", journeyKey: "welcome", stepKey: "s0" }] } });
    if (url.endsWith("/admin/events/brief")) return reply({ config: { enabled: true, day: 0, hour: 18 } });
    if (url.endsWith(`/letters/${LETTER}/cancel`)) return reply({ state: "cancelled" });
    if (url.endsWith(`/letters/${LETTER}/reschedule`)) return reply({ state: "scheduled", scheduledFor: "2030-12-05T17:00:00.000Z" });
    if (url.endsWith("/admin/comms/messages/msg_1/cancel")) return reply({ ok: true, status: "cancelled" });
    if (url.endsWith("/admin/comms/letters") && method === "GET")
      return reply({ letters: [{ id: LETTER, subject: "Harvest supper", preheader: "Bring a dish", bodyMd: "Friday at six.", layout: "plain", audience: { kind: "members" }, audienceLabel: "Members", state: "cancelled", createdAt: "", scheduledFor: null, sentAt: null, recipientCount: 14, numbers: {} }], choices: { paths: [], gatherings: [] }, limit: { perDay: 3, today: 0, minutesSinceLast: null }, ready: true });
    return reply({ error: "no" }, 403);
  }));
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");

describe("the acts, each asked in the page", () => {
  it("Cancel asks in the page, Keep it changes nothing, and Yes cancels through the existing route once", async () => {
    const confirm = vi.fn();
    vi.stubGlobal("confirm", confirm);
    const calls = server();
    render(<TowerPlace password="pw" view="week" onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByText("Letter: Harvest supper · to 14 people");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Cancel this letter? It does not go out. You can change it and send it later.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(writes(calls)).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel it" }));
    await screen.findByText("Cancelled. Open it from the Letters room to send it later.");
    expect(writes(calls).map((c) => c.url.replace(/^.*\/api/, ""))).toEqual([`/admin/comms/letters/${LETTER}/cancel`]);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("Move sends the new time to the existing route", async () => {
    const calls = server();
    render(<TowerPlace password="pw" view="week" onOpenTab={() => {}} onOpenView={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Move" }));
    fireEvent.change(screen.getByLabelText("New time"), { target: { value: "2030-12-05T18:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Move it" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toEqual({ scheduledFor: new Date("2030-12-05T18:00").toISOString() });
  });

  it("Change it says the send is cancelled before the press, then opens the letter on the desk with its words", async () => {
    const calls = server();
    const opened: Array<{ view: string; params?: Readonly<Record<string, string>> }> = [];
    const { rerender } = render(<TowerPlace password="pw" view="week" onOpenTab={() => {}} onOpenView={(view, params) => opened.push({ view, params })} />);
    fireEvent.click(await screen.findByRole("button", { name: "Change it" }));
    expect(screen.getByText("This cancels the scheduled send. Nothing goes out until you schedule it again.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yes, change it" }));
    await waitFor(() => expect(opened).toEqual([{ view: "desk", params: { letter: LETTER } }]));
    expect(writes(calls).map((c) => c.url.replace(/^.*\/api/, ""))).toEqual([`/admin/comms/letters/${LETTER}/cancel`]);
    // The desk's address names the letter, so the link opens it with its words.
    rerender(<TowerPlace password="pw" view="desk" params={{ letter: LETTER }} onOpenTab={() => {}} onOpenView={() => {}} />);
    expect(((await screen.findByLabelText("Subject")) as HTMLTextAreaElement).value).toBe("Harvest supper");
    expect((screen.getByLabelText("The letter") as HTMLTextAreaElement).value).toBe("Friday at six.");
  });

  it("a queued email is cancelled through the existing route after its own ask", async () => {
    const calls = server();
    render(<TowerPlace password="pw" view="week" onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByText("Email: Welcome to the village");
    expect(screen.getByText("As soon as the post office runs")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel this email" }));
    expect(screen.getByText("Cancel this email? It will not be sent, and this cannot be undone.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel this email" }));
    await screen.findByText("It will not be sent.");
    expect(writes(calls).map((c) => c.url.replace(/^.*\/api/, ""))).toEqual(["/admin/comms/messages/msg_1/cancel"]);
  });

  it("shows the weekly brief with a door to its switch on the Calendar", async () => {
    server();
    const opened: string[] = [];
    render(<TowerPlace password="pw" view="week" onOpenTab={(t) => opened.push(t)} onOpenView={() => {}} />);
    await screen.findByText("The weekly brief · to every member, as each one chose");
    fireEvent.click(screen.getByRole("button", { name: "Change it on the Calendar" }));
    expect(opened).toEqual(["events-admin"]);
  });
});

describe("a read that FAILED (QA P4-B2)", () => {
  it("P4-B2: the weekly brief's read answering 500 says the brief didn't load, with Try again, and never 'Nothing is waiting to go this week'", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
      if (url.endsWith("/admin/comms/overview")) return reply({ failures: [], upcoming: { days: 7, total: 0, letters: [], next: [] } });
      if (url.endsWith("/admin/events/brief")) return reply({ error: "boom" }, 500);
      return reply({ error: "no" }, 403);
    }));
    const { container } = render(<TowerPlace password="pw" view="week" onOpenTab={() => {}} onOpenView={() => {}} />);
    await waitFor(() => expect(container.textContent).toContain("The weekly brief didn't load."));
    expect(container.textContent).not.toContain("Nothing is waiting to go this week.");
    expect(container.textContent).not.toContain("Nothing this week.");
    expect(container.querySelector("[data-read-failed] button")?.textContent).toBe("Try again");
  });

  it("the brief's read answering 404 (the Events module is off) is a state, never a failure: no alert, and the week says it is empty", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
      if (url.endsWith("/admin/comms/overview")) return reply({ failures: [], upcoming: { days: 7, total: 0, letters: [], next: [] } });
      if (url.endsWith("/admin/events/brief")) return reply({ error: "module_disabled", module: "events" }, 404);
      return reply({ error: "no" }, 403);
    }));
    const { container } = render(<TowerPlace password="pw" view="week" onOpenTab={() => {}} onOpenView={() => {}} />);
    await waitFor(() => expect(container.textContent).toContain("Nothing is waiting to go this week."));
    expect(container.textContent).not.toContain("The weekly brief didn't load.");
    expect(container.querySelector("[data-read-failed]")).toBeNull();
  });
});
