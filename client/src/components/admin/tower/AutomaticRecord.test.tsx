// @vitest-environment jsdom
/**
 * AUTOMATIC AND THE RECORD (design/TOWER.md 2.5, steps 7 and 8), over the existing reads.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import TowerPlace from "./TowerPlace";
import { byPerson, recordFilters } from "./Record";
import { PLACE } from "./place";

type Call = { url: string; method: string; body: any };
function server() {
  const calls: Call[] = [];
  let state: "on" | "off" = "on";
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    const path = url.replace(/^.*\/api/, "");
    if (path === "/admin/comms/journeys") return reply({ journeys: [{ key: "welcome", title: "Welcome for a new member", kind: "member", emailKind: "paths", state, version: 1, own: false, active: 8, steps: [{ key: "s0", label: "Welcome", timing: "Day 0" }, { key: "s3", label: "Settling in", timing: "Day 3" }] }] });
    if (path === "/admin/comms/journeys/welcome/state") {
      state = init?.body && JSON.parse(String(init.body)).state === "on" ? "on" : "off";
      return reply({ state, adopted: [] });
    }
    if (path === "/admin/comms/words") return reply({ groups: [{ id: "g1", title: "A gathering is coming", journeyKey: null, items: [{ key: "event.reminder", label: "Your gathering is tomorrow", kind: "events", subject: "Tomorrow", source: "platform", version: 1, platformVersion: 1, upgradeAvailable: false }] }], postalAddressSet: true });
    if (path === "/admin/events/brief") return reply({ config: { enabled: true, day: 0, hour: 18 } });
    if (path === "/admin/comms/letter-previews") return reply({ letters: [{ id: "join", label: "Join answers", subject: "Welcome in", preheader: "", html: "<p>Welcome in, Rowan.</p>", text: "" }] });
    if (path === "/admin/comms/letter-previews/send") return reply({ sentTo: "sol@example.test", results: [{ key: "join", status: "sent" }] });
    if (path.startsWith("/admin/comms/messages?origin=journey")) return reply({ messages: [{ id: "m9", createdAt: "2026-11-27T10:00:00.000Z" }] });
    if (path.startsWith("/admin/comms/messages?origin=")) return reply({ messages: [] });
    if (path.startsWith("/admin/comms/messages/m1")) return reply({ message: { id: "m1", createdAt: "2026-11-27T10:00:00.000Z", sentAt: null, toEmail: "bea@example.test", kind: "letters", origin: "letter", subject: "Harvest supper", status: "delivered", bodyHtml: "<p>Friday at six.</p>" } });
    if (path.startsWith("/admin/comms/messages")) return reply({ messages: [{ id: "m1", createdAt: "2026-11-27T10:00:00.000Z", sentAt: null, toEmail: "bea@example.test", kind: "letters", origin: "letter", subject: "Harvest supper", status: "delivered" }, { id: "m2", createdAt: "2026-11-27T09:00:00.000Z", sentAt: null, toEmail: "cal@example.test", kind: "essential", origin: "auth.reset", subject: "Set your password", status: "bounced" }], total: 2, page: 0, pageSize: 50 });
    return reply({ error: "no" }, 403);
  }));
  return calls;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Tower's pages", () => {
  it("are the desk, This week, Automatic, Record and Connection, and the review list's agent letters light it", () => {
    expect(PLACE.views?.map((v) => v.key)).toEqual(["desk", "week", "automatic", "record", "connection"]);
    expect(PLACE.lights).toEqual(["letter"]);
  });
});

describe("Automatic", () => {
  it("lists each journey with its switch, what starts it, who gets it and when its kind last went", async () => {
    server();
    render(<TowerPlace password="pw" view="automatic" onOpenTab={() => {}} onOpenView={() => {}} />);
    expect(await screen.findByText("Welcome for a new member")).toBeTruthy();
    expect(screen.getByText("Day 0 · Day 3. People on the path who said yes to path emails.")).toBeTruthy();
    expect(screen.getByText("8 people on it now")).toBeTruthy();
    expect((await screen.findAllByText(/^Last went: /)).length).toBeGreaterThan(0);
    expect(screen.getByText("Your gathering is tomorrow")).toBeTruthy();
    expect(screen.getByText("Join answers")).toBeTruthy();
  });

  it("a letter written in code is seen as it arrives, in a frame that runs nothing, and sent to yourself alone (the lead's audit, 2 Dec 2026)", async () => {
    const calls = server();
    render(<TowerPlace password="pw" view="automatic" onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByText("Join answers");
    const frame = screen.getByTitle("Join answers") as HTMLIFrameElement;
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("srcdoc")).toBe("<p>Welcome in, Rowan.</p>");
    fireEvent.click(document.querySelector("[data-tower-code-test='join']") as Element);
    expect(await screen.findByText("Thanks. A test went to sol@example.test.")).toBeTruthy();
    const sent = calls.filter((c) => c.method === "POST");
    expect(sent.map((c) => [c.url.replace(/^.*\/api/, ""), c.body])).toEqual([["/admin/comms/letter-previews/send", { keys: ["join"] }]]);
  });

  it("switching a journey off shows its one line before the press and calls today's route; switching on opens the full panel and the confirm on the press", async () => {
    const calls = server();
    render(<TowerPlace password="pw" view="automatic" onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByText("Welcome for a new member");
    expect(screen.getByText(/^No email of it goes while it is off\. Nobody is told\./)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    await screen.findByText("It is off. No email of it goes until it is on again.");
    const writes = () => calls.filter((c) => c.method !== "GET");
    expect(writes().map((c) => [c.url.replace(/^.*\/api/, ""), c.body])).toEqual([["/admin/comms/journeys/welcome/state", { state: "off" }]]);
    // Turn on starts email to people: its full panel and the confirm open on the press, and nothing is written before.
    const turnOn = await screen.findByRole("button", { name: "Turn on" });
    expect(screen.queryByText("What this does")).toBeNull();
    fireEvent.click(turnOn);
    expect(screen.getByText("Turn this journey on?")).toBeTruthy();
    expect(screen.getByText("What this does")).toBeTruthy();
    expect(writes()).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Yes, turn it on" }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1].body).toEqual({ state: "on" });
  });
});

describe("the Record", () => {
  it("reads its filters from the address and asks the existing list with them", async () => {
    const calls = server();
    render(<TowerPlace password="pw" view="record" params={{ kind: "letters", status: "delivered", from: "2026-11-01", junk: "x" }} onOpenTab={() => {}} onOpenView={() => {}} />);
    await screen.findByText("Harvest supper");
    const list = calls.find((c) => c.url.includes("/admin/comms/messages?"))!;
    expect(new URL(list.url, "http://x").searchParams.toString()).toBe("kind=letters&status=delivered&from=2026-11-01");
    expect(screen.getByText("Letters · A person's press")).toBeTruthy();
    expect(screen.getByText("Essential · Sent by itself")).toBeTruthy();
    expect(screen.getByText(/^The record cannot show who pressed send on a letter/)).toBeTruthy();
  });

  it("a row opens the email as sent, by an address of its own", async () => {
    server();
    const opened: Array<{ view: string; params?: Readonly<Record<string, string>> }> = [];
    const { rerender } = render(<TowerPlace password="pw" view="record" params={{}} onOpenTab={() => {}} onOpenView={(view, params) => opened.push({ view, params })} />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Open it as sent" }))[0]);
    expect(opened).toEqual([{ view: "record", params: { open: "m1" } }]);
    rerender(<TowerPlace password="pw" view="record" params={{ open: "m1" }} onOpenTab={() => {}} onOpenView={() => {}} />);
    const frame = (await screen.findByTitle("The letter as it arrives")) as HTMLIFrameElement;
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("srcdoc")).toContain("Friday at six.");
  });

  it("keeps only filters it knows, and tells a person's press from what went by itself", () => {
    expect(recordFilters({ kind: "letters", status: "nope", from: "2026-1-1", q: "  bea ", page: "0" })).toEqual({ kind: "letters", q: "bea" });
    expect(byPerson("letter")).toBe(true);
    expect(byPerson("journey")).toBe(false);
  });
});
