// @vitest-environment jsdom
/**
 * THE CROWDPOOL ROOM (tasks.md section 4, ROOM-1 to ROOM-9). Invented people, lots and figures (CrowdpoolRoom.fixture.ts).
 * What it holds, each rule with a control in the lane's report:
 *
 *   ROOM-1  the view is registered in the Store; with the module off the room reads nothing and says so
 *   ROOM-2  every blank setting has a sentence and a door that opens its field
 *   ROOM-3  every tally in the room is `tallyOf`'s figure, and the member page's line is `publicTally` of the same tally
 *   ROOM-4  a waitlist or decline cannot leave without a reason, a decline without an alternative; the log names roles
 *   ROOM-5  accept all has no button until `acceptAll().ok`; its preview lists exactly `toAccept`, and the press sends it
 *   ROOM-7  the recorder's own second key is refused before the press, with both names shown
 *   ROOM-8  each chase list's count is the board's own
 *   R23     no masterplan: the room says so and offers the map's own upload
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { formatMoney } from "@shared/money";
import { defaultCampaignSettings } from "@shared/crowdpool/model";
import { acceptAll, publicTally, tallyOf, toTallyRow } from "@shared/crowdpool/tally";
import { settingsProblems } from "@shared/crowdpool/checks";
import { fixtureBoard, fixtureBoardOpen } from "./CrowdpoolRoom.fixture";
import type { BoardRead } from "./CrowdpoolApi";

const modules = vi.hoisted(() => ({ state: { modules: [] as Array<{ id: string; lifecycle: string }>, loaded: true, failed: false } }));
vi.mock("@/modules/ModuleProvider", async (orig) => {
  const real = await orig<typeof import("@/modules/ModuleProvider")>();
  return { ...real, useModules: () => modules.state };
});

import CrowdpoolRoom, { BoardReady, type PartKey } from "./CrowdpoolRoom";
import { PLACE, storeView } from "./place";

let calls: Array<{ url: string; method: string; body: unknown }> = [];
let masterplan: unknown = { masterplan: null };
let campaigns: unknown = { campaigns: [fixtureBoard().campaign] };
let board: BoardRead = fixtureBoard();

beforeEach(() => {
  calls = [];
  masterplan = { masterplan: null };
  campaigns = { campaigns: [fixtureBoard().campaign] };
  board = fixtureBoard();
  modules.state = { modules: [{ id: "crowdpool", lifecycle: "members" }], loaded: true, failed: false };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      calls.push({ url: u, method, body: init?.body && typeof init.body === "string" ? JSON.parse(init.body) : null });
      if (method !== "GET") return new Response(JSON.stringify({ ok: true }), { status: 200 });
      if (u.includes("/map/masterplan")) return new Response(JSON.stringify(masterplan), { status: 200 });
      if (u.endsWith("/admin/crowdpool/campaigns")) return new Response(JSON.stringify(campaigns), { status: 200 });
      if (u.includes("/board")) return new Response(JSON.stringify(board), { status: 200 });
      return new Response("{}", { status: 200 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const money = (minor: number) => formatMoney(minor, "EUR", undefined, "en");
const room = (b: BoardRead, part: PartKey) => render(<BoardReady token="tok" board={b} reload={() => {}} firstPart={part} />);
const posts = () => calls.filter((c) => c.method !== "GET");

describe("ROOM-1: the view in the Store, and the module switch", () => {
  it("is one of the Store's own views, by its key", () => {
    expect(PLACE.views?.some((v) => v.key === "crowdpool")).toBe(true);
    expect(storeView("crowdpool")).toBe("crowdpool");
  });
  it("with the module off, reads nothing and says it opens when the module is on", async () => {
    modules.state = { modules: [], loaded: true, failed: false };
    render(<CrowdpoolRoom token="tok" />);
    expect(document.querySelector('[data-crowdpool-module="off"]')).toBeTruthy();
    await new Promise((r) => setTimeout(r, 20));
    expect(calls.filter((c) => c.url.includes("/crowdpool"))).toEqual([]);
    expect(document.querySelector("[data-crowdpool-board]")).toBeNull();
  });
  it("with the module on, reads the campaign and draws the room", async () => {
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-board]")).toBeTruthy());
    expect(calls.some((c) => c.url.endsWith("/api/admin/crowdpool/campaigns"))).toBe(true);
    expect(calls.some((c) => c.url.endsWith("/api/admin/crowdpool/campaigns/camp/board"))).toBe(true);
  });
  it("a module the server says is off reads as off, never as a failure", async () => {
    campaigns = { error: "module_disabled", module: "crowdpool" };
    vi.mocked(fetch).mockImplementationOnce(async () => new Response(JSON.stringify(campaigns), { status: 404 }));
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(screen.queryByText(/could not be read/)).toBeNull());
    expect(document.querySelector("[data-crowdpool-failed]")).toBeNull();
  });
});

describe("the old Crowdpool page, which the Store's row drops by name", () => {
  it("stays one press away through the room's door, with the module off", () => {
    modules.state = { modules: [], loaded: true, failed: false };
    const onOpenTab = vi.fn();
    render(<CrowdpoolRoom token="tok" onOpenTab={onOpenTab} />);
    fireEvent.click(screen.getByRole("button", { name: "Campaigns on the hub this village reads" }));
    expect(onOpenTab).toHaveBeenCalledWith("crowdpool-admin");
  });
  it("and when the room's own read failed", async () => {
    vi.mocked(fetch).mockImplementation(async () => new Response("{}", { status: 500 }));
    const onOpenTab = vi.fn();
    render(<CrowdpoolRoom token="tok" onOpenTab={onOpenTab} />);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-failed]")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Campaigns on the hub this village reads" }));
    expect(onOpenTab).toHaveBeenCalledWith("crowdpool-admin");
  });
});

describe("ROOM-2: every blank setting is named in words, with a door to its field", () => {
  const blank = (): BoardRead => ({ ...fixtureBoard(), settings: { ...defaultCampaignSettings(), mode: "lots" }, offers: [], facts: [], deliveries: [] });
  it("says each of the contract's problems, once each", () => {
    const b = blank();
    const expected = settingsProblems(b.settings);
    expect(expected.length).toBeGreaterThan(0);
    room(b, "settings");
    const shown = Array.from(document.querySelectorAll("[data-crowdpool-problem]")).map((e) => e.getAttribute("data-crowdpool-problem"));
    expect(shown).toEqual(expected);
    for (const p of expected) {
      const row = document.querySelector(`[data-crowdpool-problem="${p}"]`)!;
      expect(row.textContent!.trim().length).toBeGreaterThan(20);
      expect(row.querySelector(`[data-crowdpool-problem-door="${p}"]`)).toBeTruthy();
    }
  });
  it("each door opens the part and the field it names", async () => {
    room(blank(), "settings");
    fireEvent.click(document.querySelector('[data-crowdpool-problem-door="currency"]')!);
    await waitFor(() => expect(document.activeElement?.id).toBe("cp-field-currency"));
    fireEvent.click(screen.getAllByRole("link", { name: "Settings" })[0]!);
    fireEvent.click(document.querySelector('[data-crowdpool-problem-door="categories"]')!);
    await waitFor(() => expect(document.querySelector('[data-crowdpool-part="lots"]')).toBeTruthy());
    await waitFor(() => expect(document.activeElement?.id).toBe("cp-field-categories"));
  });
  it("a whole campaign says so and lists nothing", () => {
    room(fixtureBoard(), "settings");
    expect(settingsProblems(fixtureBoard().settings)).toEqual([]);
    expect(document.querySelectorAll("[data-crowdpool-problem]").length).toBe(0);
    expect(screen.getByText("Every setting is whole. The campaign can take offers.")).toBeTruthy();
  });
});

describe("ROOM-3: the room's numbers are tallyOf's, and the member page's are publicTally of the same tally", () => {
  it("each tally tile shows tallyOf's value, cash and offers", () => {
    const b = fixtureBoard();
    const tally = tallyOf(b.offers.map((o) => toTallyRow(o, b.settings, b.table)));
    room(b, "shortlist");
    for (const key of ["shortlisted", "confirmed", "delivered"] as const) {
      const value = document.querySelector(`[data-crowdpool-tally-value="${key}"]`)!.textContent;
      expect(value).toBe(money(tally[key].valueMinor));
      const line = document.querySelector(`[data-crowdpool-tally-line="${key}"]`)!.textContent!;
      expect(line).toContain(`${tally[key].offers} offers, ${money(tally[key].cashMinor)} of it cash`);
    }
    // The fixture is not trivial: the tiers differ and confirmed is below the public floor.
    expect(tally.shortlisted.valueMinor).toBeGreaterThan(tally.confirmed.valueMinor);
    expect(tally.confirmed.offers).toBeLessThan(b.settings.publicFloor);
  });
  it("the member page's line is publicTally of that same tally: totals hidden below the floor", () => {
    const b = fixtureBoard();
    const shown = publicTally(tallyOf(b.offers.map((o) => toTallyRow(o, b.settings, b.table))), b.settings);
    room(b, "shortlist");
    const sl = document.querySelector('[data-crowdpool-member-tier="shortlisted"]')!.textContent!;
    const cf = document.querySelector('[data-crowdpool-member-tier="confirmed"]')!.textContent!;
    expect(shown.shortlisted.valueMinor).not.toBeNull();
    expect(sl).toContain(`${shown.shortlisted.offers} offers, ${money(shown.shortlisted.valueMinor!)}`);
    expect(shown.confirmed.valueMinor).toBeNull();
    expect(cf).toContain(`${shown.confirmed.offers} offers, totals hidden below the public floor of ${shown.floor}`);
  });
  it("the meters read the shortlisted tier against acceptAll's floors", () => {
    const b = fixtureBoard();
    const v = acceptAll(b.offers, b.settings, b.table);
    const sl = tallyOf(b.offers.map((o) => toTallyRow(o, b.settings, b.table))).shortlisted;
    room(b, "shortlist");
    expect(document.querySelector('[data-crowdpool-meter="value"]')!.textContent).toBe(`${money(sl.valueMinor)} of ${money(v.floors.valueMinor)}`);
    expect(document.querySelector('[data-crowdpool-meter="cash"]')!.textContent).toBe(`${money(sl.cashMinor)} of ${money(v.floors.cashMinor)}`);
  });
});

describe("a blank figure is said once, never drawn as zeros", () => {
  it("no currency: one line with its door, and no tally tile", () => {
    const b: BoardRead = { ...fixtureBoard(), settings: { ...fixtureBoard().settings, currency: "" } };
    room(b, "shortlist");
    expect(document.querySelector("[data-crowdpool-no-currency]")).toBeTruthy();
    expect(document.querySelector("[data-crowdpool-tally-value]")).toBeNull();
  });
  it("no token rate: one line for the deliveries, never one per row", () => {
    const b: BoardRead = { ...fixtureBoard(), table: { ...fixtureBoard().table, tokensPerUnit: null } };
    room(b, "deliveries");
    expect(document.querySelectorAll("[data-crowdpool-rate-blank]").length).toBe(1);
    room(fixtureBoard(), "deliveries");
    expect(document.querySelectorAll("[data-crowdpool-rate-blank]").length).toBe(1);
  });
});

describe("ROOM-4: answers carry a reason, a decline one alternative, and the log names roles", () => {
  const openCard = (id: string) => {
    room(fixtureBoard(), "offers");
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    return document.querySelector(`[data-crowdpool-offer="${id}"]`) as HTMLElement;
  };
  it("a waitlist with no reason never leaves the room", () => {
    const card = openCard("o3");
    fireEvent.click(within(card).getByText("Waitlist"));
    const send = card.querySelector('[data-crowdpool-answer-send="waitlisted"]') as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.click(send);
    expect(posts()).toEqual([]);
    expect(within(card).getByText("A reason is needed to waitlist or decline.")).toBeTruthy();
  });
  it("with a reason, the move carries it", async () => {
    const card = openCard("o3");
    fireEvent.click(within(card).getByText("Waitlist"));
    fireEvent.change(card.querySelector("[data-crowdpool-answer-reason]")!, { target: { value: "Category A is full for now" } });
    const send = card.querySelector('[data-crowdpool-answer-send="waitlisted"]') as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/offers/o3/move");
    expect(posts()[0]!.body).toEqual({ to: "waitlisted", reason: "Category A is full for now", alternative: null, lotId: null });
  });
  it("a decline needs its alternative as well as its reason", async () => {
    const card = openCard("o3");
    fireEvent.click(within(card).getByText("Decline"));
    fireEvent.change(card.querySelector("[data-crowdpool-answer-reason]")!, { target: { value: "The lot is taken" } });
    const send = card.querySelector('[data-crowdpool-answer-send="declined"]') as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(within(card).getByText("A decline carries one real alternative.")).toBeTruthy();
    fireEvent.change(card.querySelector("[data-crowdpool-answer-alternative]")!, { target: { value: "A partner place with no lot" } });
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.body).toMatchObject({ to: "declined", reason: "The lot is taken", alternative: "A partner place with no lot" });
  });
  it("a shortlist by lots carries the lot it is held for", async () => {
    const card = openCard("o3");
    fireEvent.click(within(card).getByText("Shortlist"));
    fireEvent.change(card.querySelector("[data-crowdpool-answer-lot]")!, { target: { value: "a2" } });
    fireEvent.click(card.querySelector('[data-crowdpool-answer-send="shortlisted"]')!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.body).toMatchObject({ to: "shortlisted", lotId: "a2" });
  });
  it("the log names a role and never the offer's people", () => {
    const card = openCard("o5");
    const entries = Array.from(card.querySelectorAll("[data-crowdpool-log-entry]")).map((e) => e.textContent!);
    expect(entries.length).toBe(2);
    expect(entries.some((e) => e.includes("steward"))).toBe(true);
    expect(entries.some((e) => e.includes("co-founder"))).toBe(true);
    for (const e of entries) expect(e).not.toContain("Noor");
  });
  it("a cash-only offer reads as refused with the investor route named", () => {
    const card = openCard("o4");
    expect(card.querySelector('[data-crowdpool-refusal="CASH_ONLY"]')!.textContent).toContain("investor route");
  });
});

describe("ROOM-5: accept all", () => {
  it("has no button while acceptAll is not ok, and says why with each gap", () => {
    const b = fixtureBoard();
    const v = acceptAll(b.offers, b.settings, b.table);
    expect(v.ok).toBe(false);
    room(b, "shortlist");
    expect(document.querySelector('[data-crowdpool-accept="shut"]')).toBeTruthy();
    expect(document.querySelector("[data-crowdpool-accept-press]")).toBeNull();
    const codes = Array.from(document.querySelectorAll("[data-crowdpool-accept-code]")).map((e) => e.getAttribute("data-crowdpool-accept-code"));
    expect(codes).toEqual(v.codes);
    expect(document.querySelector('[data-crowdpool-accept-code="VALUE_FLOOR_NOT_MET"]')!.textContent).toContain(`short of the value floor of ${money(v.floors.valueMinor)}`);
  });
  it("opens with acceptAll, and its preview lists exactly toAccept", () => {
    const b = fixtureBoardOpen();
    const v = acceptAll(b.offers, b.settings, b.table);
    expect(v.ok).toBe(true);
    room(b, "shortlist");
    const listed = Array.from(document.querySelectorAll("[data-crowdpool-to-accept-offer]")).map((e) => e.getAttribute("data-crowdpool-to-accept-offer"));
    expect(listed).toEqual(v.toAccept);
    // The accepted and confirmed offers in the shortlisted tier are not emailed again.
    expect(listed).not.toContain("o6");
    expect(listed).not.toContain("o7");
    expect(document.querySelector("[data-crowdpool-if-all-confirm]")!.textContent).toContain(money(v.ifAllConfirm.valueMinor));
  });
  it("the press sends the preview's own list", async () => {
    const b = fixtureBoardOpen();
    const v = acceptAll(b.offers, b.settings, b.table);
    room(b, "shortlist");
    fireEvent.click(document.querySelector("[data-crowdpool-accept-press]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/campaigns/camp/accept-all");
    expect(posts()[0]!.body).toEqual({ offerIds: v.toAccept });
  });
  it("shows the lot conflicts the contract finds", () => {
    room(fixtureBoard(), "shortlist");
    const lots = Array.from(document.querySelectorAll("[data-crowdpool-conflict]")).map((e) => e.getAttribute("data-crowdpool-conflict"));
    expect(lots).toEqual(["a1", "c1"]);
  });
});

describe("ROOM-7: the second key", () => {
  it("the recorder's own second key is refused before the press, both names shown", () => {
    room(fixtureBoard(), "deliveries");
    const d3 = document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
    expect(d3.querySelector('[data-crowdpool-delivery-open="second-key"]')).toBeNull();
    expect(d3.querySelector("[data-crowdpool-second-key-refused]")!.textContent).toContain("Recorded by You Reading; second key: nobody yet.");
  });
  it("someone else's record can take this person's second key", () => {
    const b = fixtureBoard();
    b.deliveries = b.deliveries.map((d) => (d.id === "d3" ? { ...d, confirmedBy: { id: "u-steward", name: "Lia Brandt" } } : d));
    room(b, "deliveries");
    const d3 = document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
    expect(d3.querySelector('[data-crowdpool-delivery-open="second-key"]')).toBeTruthy();
    expect(d3.querySelector("[data-crowdpool-delivery-keys]")!.textContent).toContain("Recorded by Lia Brandt");
  });
  it("names the token the contract routes each part to", () => {
    room(fixtureBoard(), "deliveries");
    const tokensOf = (id: string) => document.querySelector(`[data-crowdpool-delivery="${id}"] [data-crowdpool-delivery-tokens]`)!.textContent!;
    expect(tokensOf("d1")).toContain("3,000.00 Earned Equity issued");
    expect(tokensOf("d3")).toBe("40,000.00 invested equity owed");
  });
  it("each delivery's state is the contract's deliveryState", () => {
    room(fixtureBoard(), "deliveries");
    const state = (id: string) => document.querySelector(`[data-crowdpool-delivery="${id}"]`)!.getAttribute("data-state");
    expect(state("d6")).toBe("behind");
    expect(state("d5")).toBe("due");
    expect(state("d7")).toBe("upcoming");
    expect(state("d2")).toBe("delivered");
    // Recorded once, waiting for the second key: arrived, so never chased as due.
    expect(state("d3")).toBe("delivered");
  });
});

describe("ROOM-8: chase lists", () => {
  it("each filter's count is the board's own", () => {
    const b = fixtureBoard();
    const tally = tallyOf(b.offers.map((o) => toTallyRow(o, b.settings, b.table)));
    room(b, "chase");
    const count = (k: string) => Number(document.querySelector(`[data-crowdpool-chase-filter="${k}"]`)!.getAttribute("data-count"));
    expect(count("answer")).toBe(b.offers.filter((o) => o.state === "submitted").length);
    expect(count("person")).toBe(tally.waitingOnPerson);
    expect(count("behind")).toBe(1);
    expect(count("due")).toBe(1);
    fireEvent.click(document.querySelector('[data-crowdpool-chase-filter="answer"]')!);
    expect(document.querySelectorAll('[data-crowdpool-chase-list="answer"] li').length).toBe(count("answer"));
  });
  it("each list holds exactly the board's own offers and deliveries", () => {
    const b = fixtureBoard();
    room(b, "chase");
    const listed = (k: string) => {
      fireEvent.click(document.querySelector(`[data-crowdpool-chase-filter="${k}"]`)!);
      return Array.from(document.querySelectorAll(`[data-crowdpool-chase-list="${k}"] [data-crowdpool-chase-item]`)).map((e) => e.getAttribute("data-crowdpool-chase-item"));
    };
    expect(listed("answer")).toEqual(b.offers.filter((o) => o.state === "submitted").map((o) => o.id));
    expect(listed("person")).toEqual(b.offers.filter((o) => o.state === "accepted").map((o) => o.id));
    expect(listed("behind")).toEqual(["d6"]);
    expect(listed("due")).toEqual(["d5"]);
  });
});

describe("R23: the masterplan is the map's own", () => {
  it("none uploaded: the room says so and offers the map's upload", async () => {
    room(fixtureBoard(), "lots");
    await waitFor(() => expect(document.querySelector('[data-crowdpool-masterplan="none"]')).toBeTruthy());
    expect(screen.getByText(/No masterplan is uploaded yet/)).toBeTruthy();
    await waitFor(() => expect(screen.getByText("Upload your masterplan")).toBeTruthy());
    expect(calls.some((c) => c.url === "/api/map/masterplan")).toBe(true);
  });
  it("kept: the room names it", async () => {
    masterplan = { masterplan: { url: "/api/uploads/plan.pdf", originalName: "Site plan v3.pdf", filename: "plan.pdf", uploadedAt: "2026-11-01T10:00:00.000Z" } };
    room(fixtureBoard(), "lots");
    await waitFor(() => expect(document.querySelector('[data-crowdpool-masterplan="kept"]')).toBeTruthy());
    expect(document.querySelector("[data-crowdpool-masterplan-kept]")!.textContent).toContain("Site plan v3.pdf");
  });
});
