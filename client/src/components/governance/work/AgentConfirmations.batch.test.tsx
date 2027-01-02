// @vitest-environment jsdom
/**
 * One Yes for a batch (the lead, 8 Dec 2026; server/lib/agentMcpBatch.ts). What each case pins:
 *
 *   1. A batch card lists every write in order, with the platform's line, the approval quoted, and exactly what is sent.
 *   2. A single write's card shows exactly what is sent too: an org draft's payload is on the card, never hidden.
 *   3. A camp's texts, its new week and the answers its guests gave by email are drawn as they read, and any other shape
 *      is shown raw.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => "tok" }));

import AgentConfirmations from "./AgentConfirmations";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const seat = (name: string) => ({ op: "create_seat", orgRoleId: `draft-${name.toLowerCase().replace(/\s+/g, "-")}`, payload: { name } });
const write = (n: number, name: string) => ({
  method: "POST", path: "/api/admin/org/drafts/d1/changes", summary: `Add the ${name} role card to the draft.`,
  platformSays: `Change ${n} to the draft`, body: seat(name), agentSays: { by: "The lead", note: "Yes, add all five." },
});

function stub(waiting: unknown[]) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ waiting }) })));
}

describe("the Yes for a batch", () => {
  it("lists every write in order, each with exactly what it sends", async () => {
    stub([{
      id: "awc_9", kind: "batch", tool: "admin_batch", method: null, path: null,
      summary: "Add two role cards to the Land circle's draft.", platformSays: "2 changes, made in this order with one yes",
      detail: { writes: [write(1, "Water Steward"), write(2, "Seed Keeper")] }, agentSays: null,
      createdAt: "2026-12-08T19:00:00.000Z", expiresAt: "2026-12-08T20:00:00.000Z",
    }]);
    render(<AgentConfirmations headers={() => ({})} />);
    const list = await screen.findByTestId("agent-confirmation-writes");
    const items = list.querySelectorAll(":scope > li");
    expect(items).toHaveLength(2);
    expect(items[0]!.textContent).toContain("Add the Water Steward role card to the draft.");
    expect(items[1]!.textContent).toContain("Add the Seed Keeper role card to the draft.");
    expect(items[1]!.textContent).toContain("The platform describes it as: Change 2 to the draft");
    expect(items[1]!.textContent).toContain('Your agent says The lead approved it: "Yes, add all five."');
    expect(items[1]!.textContent).toContain("POST /api/admin/org/drafts/d1/changes");
    expect(items[1]!.textContent).toContain('"payload"');
    expect(items[1]!.textContent).toContain("Seed Keeper");
    // One card, one pair of buttons.
    expect(screen.getAllByRole("button", { name: "Yes, make it" })).toHaveLength(1);
  });

  it("shows a change of words open, the new beside the old, as they read", async () => {
    const changes = [{ where: "page.about", was: "Five days.", now: "Hello, beautiful humans!\n\nCome." }, { where: "page.expect", was: "", now: "Two meals a day." }];
    const one = (body: unknown) => ({
      id: "awc_3", kind: "full_access", tool: "admin_request", method: "PATCH", path: "/api/camp/desk/words", summary: "Change two texts.", platformSays: null,
      detail: { writes: [{ method: "PATCH", path: "/api/camp/desk/words", summary: "Change two texts.", platformSays: null, body, agentSays: null }] }, agentSays: null,
      createdAt: "2026-12-31T19:00:00.000Z", expiresAt: "2026-12-31T20:00:00.000Z",
    });
    stub([one({ changes })]);
    render(<AgentConfirmations headers={() => ({})} />);
    const exact = await screen.findByTestId("agent-confirmation-exact");
    expect((exact as HTMLDetailsElement).open).toBe(true);
    for (const words of ["page.about", "Five days.", "Hello, beautiful humans!\n\nCome.", "page.expect", "Two meals a day.", "Nothing yet"]) expect(exact.textContent).toContain(words);
    cleanup();
    // Anything beside the three fields is shown raw, so nothing sent is left off the card.
    stub([one({ changes: [{ ...changes[0], shown: true }] })]);
    render(<AgentConfirmations headers={() => ({})} />);
    expect((await screen.findByTestId("agent-confirmation-exact")).textContent).toContain('"shown": true');
  });

  it("shows a camp's new week open, day by day, with what is new, what changed and what goes away", async () => {
    const time = (day: string, start: string, end: string, title: string, more: Record<string, unknown> = {}) => ({ day, start, end, kind: "held", title, titleEs: "", text: "", textEs: "", ...more });
    const lunch = time("2027-01-26", "12:30", "13:30", "Lunch", { kind: "meal", text: "Beans.", textEs: "Frijoles." });
    /** A time as the list says it, with a mark when a place is written. */
    const stood = (x: Record<string, unknown>, placeMark = "") => ({ ...x, hasOffer: false, placeMark });
    const arrive = time("2027-01-25", "15:00", "16:00", "Arrive", { titleEs: "Llegada" });
    const was = [stood(time("2027-01-26", "07:30", "08:30", "Land walk", { text: "By the creek." }), "k3Jx_90aQz-1"), stood(lunch, "Zz81aa_-40Pq"), stood(arrive)];
    const now = [{ ...lunch, end: "14:00", text: "Beans and rice." }, time("2027-01-26", "7:30", "8:30", "Morning movement", { kind: "open", titleEs: "Movimiento", text: "Bring water.", textEs: "Traiga agua." }), arrive];
    const card = async (body: unknown) => {
      cleanup();
      stub([{
        id: "awc_4", kind: "full_access", tool: "admin_request", method: "PUT", path: "/api/camp/desk/schedule", summary: "Set the week.", platformSays: null,
        detail: { writes: [{ method: "PUT", path: "/api/camp/desk/schedule", summary: "Set the week.", platformSays: null, body, agentSays: null }] }, agentSays: null,
        createdAt: "2026-12-31T19:00:00.000Z", expiresAt: "2026-12-31T20:00:00.000Z",
      }]);
      render(<AgentConfirmations headers={() => ({})} />);
      return (await screen.findByTestId("agent-confirmation-exact")) as HTMLDetailsElement;
    };
    const exact = await card({ was, now });
    expect(exact.open).toBe(true);
    expect(Array.from(exact.querySelectorAll("h3"), (h) => h.textContent)).toEqual(["Monday 25 January", "Tuesday 26 January", "Tuesday 26 January"]);
    expect(Array.from(exact.querySelectorAll("li"), (li) => Array.from(li.querySelectorAll("p"), (p) => p.textContent))).toEqual([
      ["15:00 to 16:00 Arrive / Llegada", "Held by the hosts"],
      ["New", "7:30 to 8:30 Morning movement / Movimiento", "Open for guests", "Bring water.", "Traiga agua."],
      ["Changed", "12:30 to 14:00 Lunch", "A meal", "Beans and rice.", "Frijoles.", "It says now", "12:30 to 13:30 Lunch", "A meal", "Beans.", "Frijoles."],
      ["7:30 to 8:30 Land walk", "Held by the hosts", "By the creek.", "Its place goes with it. Somebody writes it again by hand."],
    ]);
    expect(exact.textContent!.indexOf("Goes away")).toBeGreaterThan(exact.textContent!.indexOf("Beans and rice."));
    // Two open times side by side, left as they are: both are drawn, and neither is new.
    const side = time("2027-01-26", "14:00", "15:30", "Open time", { kind: "open" });
    const twins = await card({ was: [stood(side), stood(lunch), stood(side)], now: [side, side, time("2027-01-26", "16:00", "17:00", "Tea")] });
    expect(Array.from(twins.querySelectorAll("li"), (li) => li.querySelector("p")?.textContent)).toEqual(["14:00 to 15:30 Open time", "14:00 to 15:30 Open time", "New", "12:30 to 13:30 Lunch"]);
    // Anything the card could not draw whole is shown raw, so nothing sent is left off it.
    for (const [body, raw] of [
      [{ was, now: [{ ...lunch, place: "Rancho" }] }, '"place": "Rancho"'], [{ was, now, force: true }, '"force": true'], [{ was, now: [{ ...lunch, text: 7 }] }, '"text": 7'], [{ was, now: "all" }, '"now": "all"'],
      [{ was, now: [{ ...lunch, day: "2027-02-31" }] }, "2027-02-31"], [{ was, now: [{ ...lunch, start: "noon" }] }, "noon"], [{ was, now: [{ ...lunch, kind: "party" }] }, "party"], [{ was, now: [lunch, { ...lunch, text: "Twice." }] }, "Twice."], [{ was: [side, side], now: [side] }, "Open time"],
      [{ was: [arrive], now }, '"was"'], [{ was: [{ ...stood(lunch), placeMark: 7 }], now }, '"placeMark": 7'],
    ] as const) expect((await card(body)).querySelector("pre")?.textContent, raw).toContain(raw);
  });

  it("shows the answers guests gave by email open, each name with its days, or that they can't come", async () => {
    const card = async (body: unknown) => {
      cleanup();
      stub([{
        id: "awc_5", kind: "full_access", tool: "admin_request", method: "PUT", path: "/api/camp/desk/replies", summary: "Write down three answers.", platformSays: null,
        detail: { writes: [{ method: "PUT", path: "/api/camp/desk/replies", summary: "Write down three answers.", platformSays: null, body, agentSays: null }] }, agentSays: null,
        createdAt: "2026-12-31T19:00:00.000Z", expiresAt: "2026-12-31T20:00:00.000Z",
      }]);
      render(<AgentConfirmations headers={() => ({})} />);
      return (await screen.findByTestId("agent-confirmation-exact")) as HTMLDetailsElement;
    };
    const gale = { name: "Gale Winds", reply: "coming", days: ["2027-01-25", "2027-01-26"] };
    const finn = { name: "Finn Moss", reply: "cant", days: [] as string[] };
    const exact = await card({ replies: [gale, finn, { ...gale, name: "gale winds", days: ["2027-01-29"] }] });
    expect(exact.open).toBe(true);
    expect(Array.from(exact.querySelectorAll("li"), (li) => [li.querySelector("strong")?.textContent, ...Array.from(li.querySelectorAll("p"), (p) => p.textContent)])).toEqual([
      ["Gale Winds", "Monday 25 January", "Tuesday 26 January"], ["Finn Moss", "Can't come"], ["gale winds", "Friday 29 January"],
    ]);
    expect(exact.textContent, "a line may be left out, and the holder reads so before the Yes").toContain("Only people with a yes and no answer yet are changed. Ask your agent who was left out.");
    expect(exact.querySelector("pre")).toBeNull();
    // Anything the card could not draw whole is shown raw, so nothing sent is left off it.
    for (const [body, raw] of [
      [{ replies: [{ ...gale, food: "No nuts" }] }, '"food": "No nuts"'], [{ replies: [gale], note: "x" }, '"note": "x"'], [{ replies: [{ ...finn, days: ["2027-01-25"] }] }, "2027-01-25"], [{ replies: [{ ...gale, days: [] }] }, '"coming"'],
      [{ replies: [{ ...gale, days: ["2027-02-31"] }] }, "2027-02-31"], [{ replies: [{ ...gale, name: " " }] }, '"name": " "'], [{ replies: [{ ...finn, reply: "maybe" }] }, "maybe"], [{ replies: "all" }, '"replies": "all"'],
    ] as const) expect((await card(body)).querySelector("pre")?.textContent, raw).toContain(raw);
  });

  it("shows a single write's body too", async () => {
    stub([{
      id: "awc_2", kind: "full_access", tool: "admin_request", method: "POST", path: "/api/admin/org/drafts/d1/changes",
      summary: "Add the Water Steward role card to the draft.", platformSays: null,
      detail: { writes: [write(1, "Water Steward")] }, agentSays: null,
      createdAt: "2026-12-08T19:00:00.000Z", expiresAt: "2026-12-08T20:00:00.000Z",
    }]);
    render(<AgentConfirmations headers={() => ({})} />);
    const exact = await screen.findByTestId("agent-confirmation-exact");
    expect(exact.textContent).toContain('"payload"');
    expect(exact.textContent).toContain("Water Steward");
    expect(screen.queryByTestId("agent-confirmation-writes")).toBeNull();
  });
});
