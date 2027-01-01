// @vitest-environment jsdom
/**
 * THE CROWDPOOL ROOM (tasks.md section 4, ROOM-1 to ROOM-9; PROGRAM.md 7a's ROOM block). Invented people, lots and
 * figures (CrowdpoolRoom.fixture.ts), in ENGINE's answer shapes. What it holds, each rule with a control in
 * village-os-ops/internal/spec/crowdpool/room-controls.mjs:
 *
 *   ROOM-1  the view is registered in the Store; with the module off the room reads nothing and says so (K3)
 *   ROOM-2  every blank setting has a sentence and a door; the launch checklist; approvals before offers open (R33)
 *   ROOM-3  every tally is `tallyOf`'s, four of them (R29 item 7); the member line is `publicTally` of the same tally
 *   ROOM-4  answers carry a reason, a decline an alternative; first come leaves the lot to accept all (R27); the log
 *           names roles; acknowledgements (R32); the K6 notice
 *   ROOM-5  accept all has no button until `acceptAll().ok`; its preview is exactly `toAccept`, with first come's lots;
 *           the press sends `expect`
 *   ROOM-7  the recorder's own second key is refused; nobody named on the offer gives a key (K6, K9); both dates (K8)
 *   ROOM-8  each chase list is the board's own
 *   R23     the masterplan is the map's own; drafted lots wait for a steward; the CSV's dry run is the contract's
 *   R35     the legal switch says what off means, and turns on only with a note
 *   W11     the village's zone by its place ("Lisbon time"); a part link focuses the part's heading
 *   R4      money in's state on each delivery in words; a busy issue reads as a key that is in, with Issue it now
 *   K35     a delivery money in answered with its first record names what differed; OFFER_CHANGED in words, and a
 *           value press before the confirm says the person is emailed; an add-on is accepted only once valued
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { defaultCampaignSettings, type Offer } from "@shared/crowdpool/model";
import { acceptAll, publicTally, tallyOf, toTallyRow } from "@shared/crowdpool/tally";
import { settingsProblems } from "@shared/crowdpool/checks";
import { partValueCapMinor, subtotalsByHolder, WHOLE_OFFER } from "@shared/crowdpool/value";
import { cash, goods, role, EUR } from "@shared/crowdpool/__fixtures__/campaign";
import { FIXTURE_TODAY, fixtureBoard, fixtureBoardOpen, fixtureCampaignRead, fixtureCashTokens, fixtureDebts, fixtureDeliveries, fixtureEngineBoard, fixtureOfferLog, fixtureRoleMarks, fixtureRoleSeats, fixtureVariables } from "./CrowdpoolRoom.fixture";
import { dayIn, differsOf, isDeclined, isDisowned, isReversed, leaseStateOf, roomReadOf, stewardPeopleOf } from "./CrowdpoolApi";
import { addOnAwaitsValuation, beforeConfirm } from "./CrowdpoolValue";
import { roomMoney, useCrowdpoolWords, wholeMinor, wholeUpMinor, whenText, zonePlace } from "./CrowdpoolWords";
import { leaseOffers } from "./CrowdpoolLease";
import type { BoardRead, DeliveryRow } from "./CrowdpoolApi";

const modules = vi.hoisted(() => ({ state: { modules: [] as Array<{ id: string; lifecycle: string }>, loaded: true, failed: false } }));
vi.mock("@/modules/ModuleProvider", async (orig) => {
  const real = await orig<typeof import("@/modules/ModuleProvider")>();
  return { ...real, useModules: () => modules.state };
});

const caps = vi.hoisted(() => ({ held: null as ReadonlySet<string> | null }));
vi.mock("@/lib/myCapabilities", async (orig) => {
  const real = await orig<typeof import("@/lib/myCapabilities")>();
  return { ...real, heldCapabilities: () => Promise.resolve(caps.held) };
});

import CrowdpoolRoom, { BoardReady, sharesByCategory, tallyPart, testBannerFontSize, type PartKey } from "./CrowdpoolRoom";
import { TEST_BANNER_LAYER, TEST_BANNER_STYLE, TEST_BANNER_WORD } from "@/components/crowdpool/TestBanner";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { lastAcceptAll } from "./CrowdpoolBoard";
import { asksFirst } from "./CrowdpoolDelivery";
import { boardFigures } from "./CrowdpoolFigures";
import { PLACE, storeView } from "./place";

let calls: Array<{ url: string; method: string; body: unknown }> = [];
let masterplan: unknown = { masterplan: null };
const listBody = { campaigns: [{ id: "camp", slug: "cofound", title: "Co-found the village", status: "open", shared: false, mode: "lots", problems: [], updatedAt: "2026-12-01T00:00:00.000Z" }] };

beforeEach(() => {
  calls = [];
  caps.held = null;
  masterplan = { masterplan: null };
  modules.state = { modules: [{ id: "crowdpool", lifecycle: "members" }], loaded: true, failed: false };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      calls.push({ url: u, method, body: init?.body && typeof init.body === "string" ? JSON.parse(init.body) : null });
      const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
      if (method !== "GET") return json({ ok: true });
      if (u.includes("/map/masterplan")) return json(masterplan);
      if (u.endsWith("/admin/crowdpool/campaigns")) return json(listBody);
      if (u.endsWith("/admin/crowdpool/campaigns/camp")) return json(fixtureCampaignRead());
      if (u.endsWith("/admin/crowdpool/campaigns/camp/board")) return json(fixtureEngineBoard());
      if (u.endsWith("/admin/crowdpool/campaigns/camp/deliveries")) return json({ deliveries: fixtureDeliveries() });
      if (u.endsWith("/admin/crowdpool/offers/o5")) {
        return json({
          ...fixtureEngineBoard().offers.find((s) => s.offer.id === "o5"),
          log: [
            { id: "e3", offerId: "o5", partId: null, kind: "moved", fromState: "draft", toState: "submitted", actorRole: "co-founder", note: null, at: "2026-10-08T15:00:00.000Z" },
            { id: "e4", offerId: "o5", partId: null, kind: "moved", fromState: "submitted", toState: "waitlisted", actorRole: "steward", note: "two offers want the one category C lot", at: "2026-10-20T15:00:00.000Z" },
          ],
        });
      }
      const one = /\/admin\/crowdpool\/offers\/(o\d+)$/.exec(u);
      if (one) return json({ ...fixtureEngineBoard().offers.find((s) => s.offer.id === one[1]), log: fixtureOfferLog(one[1]!) });
      if (u.endsWith("/profile")) return json({ id: "u-you" });
      if (u.endsWith("/admin/variables")) return json(fixtureVariables());
      if (u.endsWith("/admin/crowdpool/roles")) return json({ roles: fixtureRoleMarks() });
      const seats = /\/admin\/crowdpool\/offers\/(o\d+)\/role-seats$/.exec(u);
      if (seats) return json({ seats: fixtureRoleSeats(seats[1]!) });
      if (u.endsWith("/admin/crowdpool/money-in/debts")) return json({ debts: fixtureDebts() });
      if (u.endsWith("/admin/crowdpool/cash-tokens")) return json(fixtureCashTokens());
      return json({ error: "not_here" }, 404);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// W3 and W29 (MEMBER's rule), restated apart from the room's own formatter: whole euros, rounded down.
const money = (minor: number) =>
  new Intl.NumberFormat("en", { style: "currency", currency: "EUR", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format((minor - (((minor % 100) + 100) % 100)) / 100);
const room = (b: BoardRead, part: PartKey) => render(<BoardReady token="tok" board={b} reload={() => {}} firstPart={part} />);
const posts = () => calls.filter((c) => c.method !== "GET");

describe("ROOM-1: the view in the Store, and the module switch (K3)", () => {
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
  it("with the module on, reads ENGINE's campaign and board and draws the room", async () => {
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-board]")).toBeTruthy());
    for (const end of ["/api/admin/crowdpool/campaigns", "/api/admin/crowdpool/campaigns/camp", "/api/admin/crowdpool/campaigns/camp/board"]) {
      expect(calls.some((c) => c.url.endsWith(end))).toBe(true);
    }
  });
  it("a module the server says is off reads as off, never as a failure", async () => {
    vi.mocked(fetch).mockImplementationOnce(async () => new Response(JSON.stringify({ error: "module_disabled", module: "crowdpool" }), { status: 404 }));
    render(<CrowdpoolRoom token="tok" />);
    await new Promise((r) => setTimeout(r, 20));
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
  it("v1.2.4: a fraction rate is kept as a fraction, a decimal as typed, and an unreadable one is never saved", async () => {
    room(fixtureBoard(), "settings");
    const field = document.querySelector('[data-crowdpool-setting="tokensPerUnit"]')!;
    const save = document.querySelector("[data-crowdpool-save-settings]") as HTMLButtonElement;
    fireEvent.change(field, { target: { value: "2 per 3" } });
    expect(document.querySelector("[data-crowdpool-rate-read]")!.getAttribute("data-crowdpool-rate-read")).toBe("2/3");
    fireEvent.change(field, { target: { value: "two thirds" } });
    expect(document.querySelector("[data-crowdpool-rate-unreadable]")).toBeTruthy();
    expect(save.disabled).toBe(true);
    fireEvent.change(field, { target: { value: "16.06" } });
    expect(document.querySelector("[data-crowdpool-rate-read]")!.getAttribute("data-crowdpool-rate-read")).toBe("803/50");
    fireEvent.change(field, { target: { value: "4/6" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(posts().length).toBe(1));
    expect((posts()[0]!.body as { tokensPerUnit?: unknown }).tokensPerUnit).toEqual({ numerator: 4, denominator: 6 });
  });
  it("v1.2.4: a decimal rate is sent as typed, and a stored fraction shows as one", async () => {
    const b = fixtureBoard();
    room({ ...b, table: { ...b.table, tokensPerUnit: { numerator: 2, denominator: 3 } } }, "settings");
    expect((document.querySelector('[data-crowdpool-setting="tokensPerUnit"]') as HTMLInputElement).value).toBe("2/3");
    fireEvent.change(document.querySelector('[data-crowdpool-setting="tokensPerUnit"]')!, { target: { value: "16.06" } });
    fireEvent.click(document.querySelector("[data-crowdpool-save-settings]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect((posts()[0]!.body as { tokensPerUnit?: unknown }).tokensPerUnit).toBe(16.06);
  });
  it("K21: the part cap is read and never written: the formula, or the village's own raise", async () => {
    const b = fixtureBoard();
    room(b, "settings");
    const formula = partValueCapMinor({ ...b.settings, partValueCapWhole: null });
    expect(formula).toBe(10 * 25_000_000);
    const cap = document.querySelector("[data-crowdpool-part-cap]")!;
    expect(cap.getAttribute("data-crowdpool-part-cap")).toBe(String(formula));
    expect(cap.textContent).toContain("ten times the largest place minimum");
    expect(document.querySelector('[data-crowdpool-setting="partCap"]')).toBeNull();
    fireEvent.click(document.querySelector("[data-crowdpool-save-settings]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.body).not.toHaveProperty("partValueCapWhole");
    cleanup();
    // Raised through the village's own setting, the room shows the raise beside the formula.
    room({ ...b, settings: { ...b.settings, partValueCapWhole: 3_000_000 } }, "settings");
    const raised = document.querySelector("[data-crowdpool-part-cap]")!;
    expect(raised.getAttribute("data-crowdpool-part-cap")).toBe(String(300_000_000));
    expect(raised.textContent).toContain("as the village raised it");
  });
  it("saves ENGINE's flat body, the public-tally switches in it", async () => {
    room(fixtureBoard(), "settings");
    fireEvent.click(document.querySelector('[data-crowdpool-public-tally="shortlisted"]')!);
    fireEvent.click(document.querySelector("[data-crowdpool-save-settings]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    const put = posts()[0]!;
    expect(put.method).toBe("PUT");
    expect(put.url).toContain("/api/admin/crowdpool/campaigns/camp");
    expect(put.body).toMatchObject({ slug: "cofound", mode: "lots", currency: "EUR", lotAssignment: "first-come", publicTallies: { offered: true, shortlisted: true, confirmed: true, delivered: false } });
    // R45: public figures are live and exact, so no rounding step is set here.
    expect(put.body).not.toHaveProperty("publicRoundingWhole");
  });
});

describe("R33: approvals before offers open", () => {
  // A draft with every other step done (no drafted lot left, the agreement written), so approvals are the one gap.
  const ready = (approvals: boolean): BoardRead => {
    const b = fixtureBoard();
    const lots = b.settings.lots.filter((l) => l.confirmed === true);
    return { ...b, campaign: { ...b.campaign, status: "draft" }, settings: { ...b.settings, lots, approvals: approvals ? b.settings.approvals : null } };
  };
  const noApprovals = () => ready(false);
  it("with approvals and every other step done, the open press is live", () => {
    room(ready(true), "settings");
    expect((document.querySelector("[data-crowdpool-open-press]") as HTMLButtonElement).disabled).toBe(false);
  });
  it("with none recorded, the step is open, opening is shut and says why", () => {
    room(noApprovals(), "settings");
    expect(document.querySelector('[data-crowdpool-launch-step="approvals"]')!.getAttribute("data-done")).toBe("no");
    expect((document.querySelector("[data-crowdpool-open-press]") as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelector('[data-crowdpool-open-refused="APPROVALS_MISSING"]')).toBeTruthy();
  });
  it("records approvals only with a note, and posts it", async () => {
    room(noApprovals(), "settings");
    const press = document.querySelector("[data-crowdpool-approvals-press]") as HTMLButtonElement;
    expect(press.disabled).toBe(true);
    fireEvent.change(document.querySelector("[data-crowdpool-approvals-note]")!, { target: { value: "Counsel signed off on 1 December" } });
    expect(press.disabled).toBe(false);
    fireEvent.click(press);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/campaigns/camp/approvals");
    expect(posts()[0]!.body).toEqual({ note: "Counsel signed off on 1 December" });
  });
  it("recorded, the step shows who, when and the note", () => {
    room({ ...fixtureBoard(), campaign: { ...fixtureBoard().campaign, status: "draft" } }, "settings");
    const step = document.querySelector('[data-crowdpool-launch-step="approvals"]')!;
    expect(step.getAttribute("data-done")).toBe("yes");
    expect(step.textContent).toContain("Test approvals on record");
  });
});

describe("R35: the legal switch for cash", () => {
  it("off: says what off means, counts the held records, and turns on only with a note", async () => {
    room(fixtureBoard(), "settings");
    const sw = document.querySelector("[data-crowdpool-cash-switch]")!;
    expect(sw.getAttribute("data-crowdpool-cash-switch")).toBe("off");
    expect(sw.textContent).toContain("Off: cash is recorded and signed off, and its village equity and Voice wait until this is on.");
    expect(document.querySelector("[data-crowdpool-held-records]")!.getAttribute("data-crowdpool-held-records")).toBe(String(fixtureDeliveries().filter((d) => d.held).length));
    // K13: no door to the switch until a note is on record, and the note goes to the approvals log, never the dial.
    expect(document.querySelector('[data-crowdpool-cash-switch-door="on"]')).toBeNull();
    const press = document.querySelector("[data-crowdpool-cash-switch-press]") as HTMLButtonElement;
    expect(press.disabled).toBe(true);
    fireEvent.change(document.querySelector("[data-crowdpool-cash-switch-note]")!, { target: { value: "Counsel cleared cash tokens" } });
    fireEvent.click(press);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/campaigns/camp/approvals");
    expect(posts()[0]!.body).toEqual({ note: "Counsel cleared cash tokens" });
    await waitFor(() => expect(document.querySelector('[data-crowdpool-cash-switch-door="on"]')).toBeTruthy());
    expect(document.querySelector('[data-crowdpool-cash-switch-door="on"]')!.getAttribute("href")).toBe("/admin?place=greenhouse&view=dials&variable=crowdpool.cash_tokens_on");
    expect(calls.some((c) => c.url.includes("cash-tokens") && c.method !== "GET")).toBe(false);
  });
  it("a note you put on record today keeps the door open after a reload", () => {
    const b = fixtureBoard();
    const mine = { recordedBy: "u-you", recordedAt: "2026-12-12T09:00:00.000Z", approved: true as const, note: "Counsel cleared cash tokens" };
    room({ ...b, campaign: { ...b.campaign, approvalsLog: [mine, ...(b.campaign.approvalsLog ?? [])] } }, "settings");
    expect(document.querySelector('[data-crowdpool-cash-switch-door="on"]')).toBeTruthy();
    expect(document.querySelector("[data-crowdpool-cash-switch-latest]")!.textContent).toContain("recorded by you");
  });
  it("R36: the cash Voice percent opens ECON's own dial, voice.cash_pct, for all cash", () => {
    room(fixtureBoard(), "settings");
    const voice = document.querySelector("[data-crowdpool-cash-voice]")!;
    expect(voice.getAttribute("data-crowdpool-cash-voice")).toBe("10");
    expect(voice.querySelector("a")!.getAttribute("href")).toBe("/admin?place=greenhouse&view=dials&variable=voice.cash_pct");
  });
  it("on: the deliveries carry no line about it", () => {
    const b = fixtureBoard();
    room({ ...b, dials: { ...b.dials, cashTokensOn: true } }, "deliveries");
    expect(document.querySelector("[data-crowdpool-cash-switch-off]")).toBeNull();
  });
});

describe("ROOM-3: the room's numbers are tallyOf's, and the member page's are publicTally of the same tally", () => {
  it("each of the four tally tiles shows tallyOf's value, cash and offers", () => {
    const b = fixtureBoard();
    const tally = tallyOf(b.offers.map((o) => toTallyRow(o, b.settings, b.table)));
    room(b, "shortlist");
    for (const key of ["offered", "shortlisted", "confirmed", "delivered"] as const) {
      const value = document.querySelector(`[data-crowdpool-tally-value="${key}"]`)!.textContent;
      expect(value).toBe(money(tally[key].valueMinor));
      const line = document.querySelector(`[data-crowdpool-tally-line="${key}"]`)!.textContent!;
      expect(line).toContain(`${tally[key].offers} offers, ${money(tally[key].cashMinor)} of it cash`);
    }
    expect(tally.offered.valueMinor).toBeGreaterThan(tally.shortlisted.valueMinor);
    expect(tally.shortlisted.valueMinor).toBeGreaterThan(tally.confirmed.valueMinor);
  });
  it("marks each tally public or admin only, as the village set it", () => {
    room(fixtureBoard(), "shortlist");
    const line = (k: string) => document.querySelector(`[data-crowdpool-tally-line="${k}"]`)!.textContent!;
    expect(line("offered")).toContain("Public");
    expect(line("confirmed")).toContain("Public");
    expect(line("shortlisted")).toContain("Admin only");
    expect(line("delivered")).toContain("Admin only");
  });
  it("the member page's lines are publicTally of that same tally", () => {
    const b = fixtureBoard();
    const shown = publicTally(tallyOf(b.offers.map((o) => toTallyRow(o, b.settings, b.table))), b.settings);
    room(b, "shortlist");
    const line = (k: string) => document.querySelector(`[data-crowdpool-member-tier="${k}"]`)!.textContent!;
    expect(shown.offered).not.toBeNull();
    expect(line("offered")).toContain(`${shown.offered!.offers} offers, ${money(shown.offered!.valueMinor!)}`);
    expect(shown.shortlisted).toBeNull();
    expect(line("shortlisted")).toContain("kept to the admin side");
    expect(shown.confirmed!.valueMinor).toBeNull();
    expect(line("confirmed")).toContain(`${shown.confirmed!.offers} offers, totals hidden below the public floor of ${shown.floor}`);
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
  });
  it("deliveries not served: the room says so", () => {
    room({ ...fixtureBoard(), deliveries: null }, "deliveries");
    expect(document.querySelector("[data-crowdpool-deliveries-absent]")).toBeTruthy();
  });
});

describe("K55: a press names the offer as its page showed it, and a page that changed reads it again", () => {
  const MARK = "0123456789abcdef0123456789abcdef";
  const marked = (id: string): BoardRead => {
    const b = fixtureBoard();
    return { ...b, facts: b.facts.map((f) => (f.offerId === id ? { ...f, mark: MARK } : f)) };
  };
  it("the answer sends the offer's mark; OFFER_CHANGED says why, reads the room again, and keeps the reason typed", async () => {
    const reload = vi.fn();
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      const u = String(url);
      calls.push({ url: u, method: init?.method ?? "GET", body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
      return new Response(JSON.stringify({ error: "OFFER_CHANGED", field: "basedOn" }), { status: 409 });
    });
    render(<BoardReady token="tok" board={marked("o3")} reload={reload} firstPart="offers" />);
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    const card = document.querySelector('[data-crowdpool-offer="o3"]') as HTMLElement;
    fireEvent.click(within(card).getByText("Waitlist"));
    fireEvent.change(card.querySelector("[data-crowdpool-answer-reason]")!, { target: { value: "Category A is full for now" } });
    fireEvent.click(card.querySelector('[data-crowdpool-answer-send="waitlisted"]')!);
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(posts()[0]!.body).toEqual({ to: "waitlisted", reason: "Category A is full for now", alternative: null, basedOn: MARK });
    expect(within(card).getByText("This offer changed since this page showed it, so nothing was done. It is shown again as it stands now, and what you typed is kept.")).toBeTruthy();
    expect((card.querySelector("[data-crowdpool-answer-reason]") as HTMLTextAreaElement).value).toBe("Category A is full for now");
  });
  it("another refusal reads nothing again", async () => {
    const reload = vi.fn();
    vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify({ error: "NOT_A_MOVE", code: "NOT_A_MOVE" }), { status: 409 }));
    render(<BoardReady token="tok" board={marked("o3")} reload={reload} firstPart="offers" />);
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    const card = document.querySelector('[data-crowdpool-offer="o3"]') as HTMLElement;
    fireEvent.click(within(card).getByText("Waitlist"));
    fireEvent.change(card.querySelector("[data-crowdpool-answer-reason]")!, { target: { value: "Full" } });
    fireEvent.click(card.querySelector('[data-crowdpool-answer-send="waitlisted"]')!);
    await waitFor(() => expect(within(card).getByText("That answer is not open from the offer's state.")).toBeTruthy());
    expect(reload).not.toHaveBeenCalled();
  });
});

describe("K56 point 1: the currency is settled when the campaign opens", () => {
  const field = () => document.getElementById("cp-field-currency") as HTMLInputElement;
  it("a draft campaign's currency is typed; an open one's is read only, and the page says it is settled", () => {
    const b = fixtureBoard();
    room({ ...b, campaign: { ...b.campaign, status: "draft" } }, "settings");
    expect([field().readOnly, field().hasAttribute("data-crowdpool-currency-settled")]).toEqual([false, false]);
    expect(screen.getByText("Three letters, as banks write it. Every figure is in this currency. It is settled when the campaign opens.")).toBeTruthy();
    cleanup();
    room(b, "settings");
    expect([field().readOnly, field().hasAttribute("data-crowdpool-currency-settled")]).toEqual([true, true]);
    expect(screen.getByText("Settled when the campaign opened: every figure is in this currency. A campaign in another currency is a new campaign.")).toBeTruthy();
  });
  it("a save refused CURRENCY_SETTLED says so in its own words", async () => {
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      calls.push({ url: String(url), method: init?.method ?? "GET", body: typeof init?.body === "string" ? JSON.parse(init.body) : null });
      return new Response(JSON.stringify({ error: "CURRENCY_SETTLED" }), { status: 409 });
    });
    room(fixtureBoard(), "settings");
    fireEvent.click(document.querySelector("[data-crowdpool-save-settings]")!);
    await waitFor(() => expect(screen.getByText("The currency was settled when the campaign opened, so it stays. A campaign in another currency is a new campaign.")).toBeTruthy());
  });
});

describe("K57: accept all names each offer as the board drew it (C5), and a chosen button shows as chosen (F19)", () => {
  it("accept all carries each offer's mark from the board", async () => {
    const b = fixtureBoardOpen();
    const v = acceptAll(b.offers, b.settings, b.table);
    const marks = Object.fromEntries(v.toAccept.map((id, i) => [id, String(i).padStart(32, "a")]));
    room({ ...b, facts: b.facts.map((f) => ({ ...f, mark: marks[f.offerId] ?? f.mark })) }, "shortlist");
    fireEvent.click(document.querySelector("[data-crowdpool-accept-press]")!);
    fireEvent.click(document.querySelector("[data-crowdpool-accept-yes]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.body).toEqual({ expect: v.toAccept, marks });
  });
  it("a pressed answer or filter is bolder and underlined, beside the gold border, so it is never told by colour alone", () => {
    // The room's own stylesheet, as the page loads it (a ?raw import reads empty under the test's CSS handling).
    const style = document.createElement("style");
    style.textContent = readFileSync(resolve(__dirname, "CrowdpoolRoom.css"), "utf8");
    document.head.appendChild(style);
    try {
      render(<div data-store-view="crowdpool"><button type="button" aria-pressed="true">All</button><button type="button" aria-pressed="false">Waiting</button></div>);
      const [on, off] = Array.from(document.querySelectorAll("button"));
      expect([getComputedStyle(on!).fontWeight, getComputedStyle(on!).textDecoration]).toEqual(["700", "underline"]);
      expect([getComputedStyle(off!).fontWeight, getComputedStyle(off!).textDecoration]).not.toEqual(["700", "underline"]);
    } finally {
      style.remove();
    }
  });
});

describe("K58 point 5 (F23): cash says how it arrived, and cash money in never recorded is recorded again", () => {
  const cashRow = () => fixtureDeliveries().find((r) => r.id === "d3")!;
  const boardWith = (...rows: DeliveryRow[]): BoardRead => {
    const read = fixtureCampaignRead();
    const b = roomReadOf(read, fixtureEngineBoard(read), { deliveries: [...fixtureDeliveries(), ...rows], youId: "u-other", variables: fixtureVariables(), cashTokens: null, now: new Date(`${FIXTURE_TODAY}T15:00:00.000Z`) });
    return { ...b, you: { id: "u-other" } };
  };
  /** Choose how it arrived, then press through the slip. */
  const pressWith = async (row: HTMLElement, channel: string) => {
    const how = row.querySelector("[data-crowdpool-delivery-channel]") as HTMLSelectElement;
    expect(how.value).toBe("");
    expect(row.querySelector("[data-kit-slip]")).toBeNull();
    fireEvent.change(how, { target: { value: channel } });
    fireEvent.click(row.querySelector("[data-kit-slip-press]")!);
    fireEvent.click(row.querySelector("[data-kit-slip-confirm] button")!);
    await waitFor(() => expect(posts().length).toBe(1));
  };
  it("the first key on cash asks how it arrived, none chosen for the steward, and sends it with the day", async () => {
    room(boardWith({ ...cashRow(), id: "d9", dueOn: "2026-12-05", confirmed: false, recordedBy: null, moneyInId: null, holds: [], tokenUnits: null, receivedOn: null }), "deliveries");
    const row = document.querySelector('[data-crowdpool-delivery="d9"]') as HTMLElement;
    fireEvent.click(row.querySelector('[data-crowdpool-delivery-open="confirm"]')!);
    fireEvent.change(row.querySelector("[data-crowdpool-delivery-arrived]")!, { target: { value: "2026-12-01" } });
    expect(Array.from((row.querySelector("[data-crowdpool-delivery-channel]") as HTMLSelectElement).options).map((o) => o.value)).toEqual(["", "bank", "card", "zeffy", "cash"]);
    await pressWith(row, "bank");
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/deliveries/d9/confirm");
    expect(posts()[0]!.body).toEqual({ receivedOn: "2026-12-01", channel: "bank" });
  });
  it("cash confirmed that money in holds no record of shows Record it again, whose slip asks how it arrived and keeps its day (K60 G5)", async () => {
    room(boardWith({ ...cashRow(), id: "d10", dueOn: "2026-12-06", moneyInId: null, holds: ["refused"], waitsNow: [] }), "deliveries");
    const row = document.querySelector('[data-crowdpool-delivery="d10"]') as HTMLElement;
    expect(row.querySelector("[data-crowdpool-delivery-waits-again]")!.textContent).toBe("Money in has no record of this cash yet, so nothing issues. Record it again with how it arrived; the day it arrived is kept.");
    expect(row.querySelector("[data-crowdpool-second-key-waits]")).toBeNull();
    fireEvent.click(row.querySelector('[data-crowdpool-delivery-open="record-again"]')!);
    expect(row.querySelector("[data-crowdpool-delivery-arrived]")).toBeNull();
    await pressWith(row, "zeffy");
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/deliveries/d10/confirm");
    expect(posts()[0]!.body).toEqual({ receivedOn: "2026-11-15", channel: "zeffy" });
  });
  it("K60 G5: cash with no day kept is asked its day, opening on today", async () => {
    room(boardWith({ ...cashRow(), id: "d11", dueOn: "2026-12-07", moneyInId: null, holds: [], waitsNow: [], receivedOn: null }), "deliveries");
    const row = document.querySelector('[data-crowdpool-delivery="d11"]') as HTMLElement;
    expect(row.querySelector("[data-crowdpool-delivery-waits-again]")!.textContent).toBe("Money in has no record of this cash yet, so nothing issues. Record it again with the day and how it arrived.");
    fireEvent.click(row.querySelector('[data-crowdpool-delivery-open="record-again"]')!);
    expect((row.querySelector("[data-crowdpool-delivery-arrived]") as HTMLInputElement).value).toBe(FIXTURE_TODAY);
    await pressWith(row, "bank");
    expect(posts()[0]!.body).toEqual({ receivedOn: FIXTURE_TODAY, channel: "bank" });
  });
});

/** Opens an offer's fold of finished and later dates (K61). */
function openRest(offerId: string): void {
  const rest = document.querySelector(`[data-crowdpool-delivery-offer="${offerId}"] [data-crowdpool-deliveries-rest]`) as HTMLDetailsElement;
  rest.open = true;
  fireEvent(rest, new Event("toggle"));
}

describe("K61: a role period is confirmed once it has ended, and the list opens on what asks for something", () => {
  const read = fixtureCampaignRead();
  const boardOf = (deliveries: DeliveryRow[]): BoardRead => ({
    ...roomReadOf(read, fixtureEngineBoard(read), { deliveries, youId: "u-other", variables: fixtureVariables(), cashTokens: null, now: new Date(`${FIXTURE_TODAY}T15:00:00.000Z`) }),
    you: { id: "u-other" },
  });
  const rowOf = (id: string) => document.querySelector(`[data-crowdpool-delivery="${id}"]`);
  const role = fixtureDeliveries().find((r) => r.id === "d7")!;
  const cash = { ...fixtureDeliveries().find((r) => r.id === "d3")!, confirmed: false, recordedBy: null, moneyInId: null, receivedOn: null, holds: [], tokenUnits: null, offerId: "o9", partId: "o9-cash" };

  it("a period still running offers no first key and says from which day; on its due day it offers it; cash may arrive early", () => {
    room(boardOf([{ ...role, id: "r1", dueOn: "2026-12-13" }, { ...cash, id: "c1", dueOn: "2027-06-01" }]), "deliveries");
    expect(rowOf("r1")!.querySelector('[data-crowdpool-delivery-open="confirm"]')).toBeNull();
    expect(rowOf("r1")!.querySelector("[data-crowdpool-delivery-running]")!.textContent).toBe("Can be confirmed from Dec 13, 2026, when this period ends.");
    expect(rowOf("c1")!.querySelector('[data-crowdpool-delivery-open="confirm"]')).toBeTruthy();
    cleanup();
    room(boardOf([{ ...role, id: "r1", dueOn: FIXTURE_TODAY }]), "deliveries");
    expect(rowOf("r1")!.querySelector('[data-crowdpool-delivery-open="confirm"]')).toBeTruthy();
    expect(rowOf("r1")!.querySelector("[data-crowdpool-delivery-running]")).toBeNull();
  });

  it("a seven-year role draws what asks for something and each part's next date; the rest wait in one fold, counted", () => {
    const later = Array.from({ length: 84 }, (_, k) => ({ ...role, id: `m${k}`, dueOn: `${2027 + Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}-01` }));
    const done = { ...fixtureDeliveries().find((r) => r.id === "d4")!, id: "done" };
    const behind = { ...role, id: "late", dueOn: "2026-12-01" };
    room(boardOf([...later, done, behind, { ...cash, id: "c1", dueOn: "2027-06-01" }, { ...cash, id: "c2", dueOn: "2027-07-01" }]), "deliveries");
    const drawn = () => Array.from(document.querySelectorAll("[data-crowdpool-delivery]")).map((el) => el.getAttribute("data-crowdpool-delivery"));
    expect(drawn()).toEqual(["late", "m0", "c1"]);
    expect(document.querySelector("[data-crowdpool-deliveries-rest] summary")!.textContent).toBe("85 more dates, finished or still to come");
    openRest("o9");
    expect(drawn()).toHaveLength(88);
    expect(rowOf("done")).toBeTruthy();
  });

  it("a row stays in front after its press, so what the press said is still there", () => {
    const due = { ...role, id: "r1", dueOn: "2026-12-10" };
    const issued = { ...due, confirmed: true, recordedBy: "u-other", issued: true, issuedAt: "2026-12-12T15:00:00.000Z", tokenUnits: 1_500 };
    const v = room(boardOf([due]), "deliveries");
    v.rerender(<BoardReady token="tok" board={boardOf([issued])} reload={() => {}} firstPart="deliveries" />);
    expect(rowOf("r1")).toBeTruthy();
    expect(document.querySelector("[data-crowdpool-deliveries-rest]")).toBeNull();
    // Opened afresh, it is finished and stands in the fold.
    cleanup();
    room(boardOf([issued]), "deliveries");
    expect(rowOf("r1")).toBeNull();
    expect(document.querySelector("[data-crowdpool-deliveries-rest]")).toBeTruthy();
  });

  it("a row pressed inside the fold stays there for the visit, with what the press said", () => {
    const early = { ...cash, id: "early", dueOn: "2027-08-01" };
    const rows = [{ ...cash, id: "next", dueOn: "2027-07-01" }, early];
    const v = room(boardOf(rows), "deliveries");
    openRest("o9");
    const row = rowOf("early");
    v.rerender(<BoardReady token="tok" board={boardOf([rows[0]!, { ...early, confirmed: true, recordedBy: "u-other", moneyInId: "mi-9" }])} reload={() => {}} firstPart="deliveries" />);
    expect(rowOf("early")).toBe(row);
    expect(row!.closest("[data-crowdpool-deliveries-rest]")).toBeTruthy();
  });

  it("money in's reversal of a finished delivery brings it back in front, and so does a second key still to come", () => {
    const d1 = fixtureDeliveries().find((r) => r.id === "d1")!;
    const rows = boardFigures(boardOf([d1, { ...d1, id: "back", moneyInStatus: "reversed" }, { ...cash, id: "early", dueOn: "2027-06-01", recordedBy: "u-steward" }, { ...cash, id: "next", dueOn: "2027-05-01" }])).deliveries!;
    expect(asksFirst(rows)).toEqual(["back", "early", "next"]);
  });
});

describe("K60: deliveries that are never paid", () => {
  const cashRow = () => fixtureDeliveries().find((r) => r.id === "d3")!;
  const roleRow = () => fixtureDeliveries().find((r) => r.id === "d5")!;
  const boardWith = (...rows: DeliveryRow[]): BoardRead => {
    const read = fixtureCampaignRead();
    const b = roomReadOf(read, fixtureEngineBoard(read), { deliveries: [...fixtureDeliveries(), ...rows], youId: "u-other", variables: fixtureVariables(), cashTokens: null, now: new Date(`${FIXTURE_TODAY}T15:00:00.000Z`) });
    return { ...b, you: { id: "u-other" } };
  };
  const rowOf = (id: string) => document.querySelector(`[data-crowdpool-delivery="${id}"]`) as HTMLElement;
  const confirmedCash = (waitsNow: string[]): DeliveryRow => ({ ...cashRow(), id: "d20", dueOn: "2026-12-08", moneyInId: null, holds: ["rate-unset"], tokenUnits: null, waitsNow });
  const confirmedRole = (waitsNow: string[]): DeliveryRow => ({ ...roleRow(), id: "d21", dueOn: "2026-12-09", confirmed: true, saidDelivered: true, recordedBy: "u-steward", holds: ["rate-unset"], tokenUnits: null, waitsNow });

  it("H1: a person who left keeps the press on what was confirmed before they left; a steward the offer names reads why they have none", () => {
    const b = boardWith(confirmedRole([]));
    room({ ...b, offers: b.offers.map((o) => (o.id === "o9" ? { ...o, state: "withdrawn" as const } : o)) }, "deliveries");
    expect(rowOf("d21").querySelector("[data-crowdpool-delivery-issue-again]")).toBeTruthy();
    // What was not confirmed before they left is not confirmed now. K63 (J4): it says it ended when they left, never that its
    // person has not confirmed, and it waits in the fold with what asks for nothing.
    expect(rowOf("d5")).toBeNull();
    openRest("o9");
    expect(rowOf("d5").querySelector("[data-crowdpool-delivery-chip]")!.textContent).toBe("Ended when they left");
    expect(rowOf("d5").querySelector('[data-crowdpool-delivery-open="confirm"]')).toBeNull();
    expect(rowOf("d5").querySelector("[data-crowdpool-delivery-blocked]")).toBeNull();
    // Nor is money that was declined recorded afresh (J2).
    cleanup();
    const declined = boardWith({ ...confirmedCash([]), waitsNow: undefined, offerId: "o9", partId: "o9-cash", holds: ["declined"] });
    expect(declined.deliveries!.some((d) => d.id === "d20" && isDeclined(d))).toBe(true);
    room(declined, "deliveries");
    expect(rowOf("d20").querySelector('[data-crowdpool-delivery-open="record-again"]')).toBeTruthy();
    cleanup();
    room({ ...declined, offers: declined.offers.map((o) => (o.id === "o9" ? { ...o, state: "withdrawn" as const } : o)) }, "deliveries");
    expect(rowOf("d20").querySelector('[data-crowdpool-delivery-open="record-again"]')).toBeNull();
    cleanup();
    const own = boardWith(confirmedRole([]));
    room({ ...own, you: { id: boardFigures(own).facts.get("o9")!.userIds![0]! } }, "deliveries");
    expect(rowOf("d21").querySelector("[data-crowdpool-delivery-issue-again]")).toBeNull();
    expect(rowOf("d21").querySelector('[data-crowdpool-delivery-blocked="own"]')).toBeTruthy();
  });

  it("H2: one whose last press was refused says so, may be pressed again, and is not counted as ready", () => {
    room(boardWith(confirmedRole(["refused"]), confirmedCash(["refused"])), "deliveries");
    expect(rowOf("d21").querySelector('[data-crowdpool-hold="refused"]')).toBeTruthy();
    expect(rowOf("d21").textContent).toContain("its last press was refused. Once that is put right, pressing again issues it, once.");
    expect(rowOf("d21").textContent).not.toContain("Nothing it waited for is missing now");
    expect(rowOf("d21").querySelector("[data-crowdpool-delivery-issue-again]")).toBeTruthy();
    expect(rowOf("d20").querySelector('[data-crowdpool-hold="refused"]')).toBeTruthy();
    expect(rowOf("d20").querySelector('[data-crowdpool-delivery-open="record-again"]')).toBeTruthy();
    expect(document.querySelector("[data-crowdpool-deliveries-waiting]")).toBeNull();
  });

  it("G2: cash confirmed before the rate says it waits for the rate, with no door, and is not counted; once nothing waits, the door shows and it is counted", () => {
    room(boardWith(confirmedCash(["rate-unset"])), "deliveries");
    expect(rowOf("d20").querySelector('[data-crowdpool-delivery-open="record-again"]')).toBeNull();
    expect(rowOf("d20").querySelector("[data-crowdpool-delivery-waits-again]")).toBeNull();
    expect(rowOf("d20").querySelector('[data-crowdpool-hold="rate-unset"]')!.textContent).toBe("Waits for the village's token rate");
    expect(rowOf("d20").querySelector("[data-crowdpool-second-key-waits]")).toBeNull();
    expect(document.querySelector("[data-crowdpool-deliveries-waiting]")).toBeNull();
    cleanup();
    room(boardWith(confirmedCash([])), "deliveries");
    expect(rowOf("d20").querySelector('[data-crowdpool-delivery-open="record-again"]')).toBeTruthy();
    expect(rowOf("d20").querySelector("[data-crowdpool-hold]")).toBeNull();
    expect(document.querySelector("[data-crowdpool-deliveries-waiting]")!.textContent).toBe("Waiting for a steward's press: 1 confirmed delivery.");
  });

  it("G1: confirmed work that issued nothing offers Issue it now only once nothing it waited for is missing, and says what it waits for until then", () => {
    room(boardWith(confirmedRole(["rate-unset", "no-account"])), "deliveries");
    expect(rowOf("d21").querySelector("[data-crowdpool-delivery-issue-again]")).toBeNull();
    expect(Array.from(rowOf("d21").querySelectorAll("[data-crowdpool-hold]")).map((h) => h.textContent)).toEqual(["Waits for the village's token rate", "Waits until the person has an account to receive it"]);
    cleanup();
    room(boardWith(confirmedRole(["not-launched"])), "deliveries");
    expect(rowOf("d21").querySelector("[data-crowdpool-delivery-issue-again]")).toBeNull();
    expect(rowOf("d21").querySelector('[data-crowdpool-hold="not-launched"]')!.textContent).toBe("Waits until the village's tokens are launched");
    cleanup();
    room(boardWith(confirmedRole([])), "deliveries");
    expect(rowOf("d21").querySelector("[data-crowdpool-delivery-issue-again]")!.textContent).toBe("Issue it now");
    expect(rowOf("d21").querySelector("[data-crowdpool-delivery-issue-waits]")!.textContent).toContain("Nothing it waited for is missing now: pressing again issues it, once.");
    expect(rowOf("d21").querySelector("[data-crowdpool-hold]")).toBeNull();
  });

  it("G1: Issue it now on confirmed work presses its first key again, with no day and no channel, and says so", async () => {
    room(boardWith(confirmedRole([])), "deliveries");
    fireEvent.click(rowOf("d21").querySelector("[data-crowdpool-delivery-issue-again]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/deliveries/d21/confirm");
    // The room's own request: no day, no channel (`deliveryBody` sends neither); the server keeps what it holds.
    expect(posts()[0]!.body).toEqual({});
    await waitFor(() => expect(rowOf("d21").textContent).toContain("Pressed again. The lines above say what came of it."));
  });

  it("G2: the deliveries count what waits for a steward's press, cash and work together; what still waits for something else is not counted", () => {
    room(boardWith(confirmedCash([]), confirmedRole([]), { ...confirmedRole(["rate-unset"]), id: "d22", dueOn: "2026-12-10" }), "deliveries");
    expect(document.querySelector("[data-crowdpool-deliveries-waiting]")!.getAttribute("data-crowdpool-deliveries-waiting")).toBe("2");
    expect(document.querySelector("[data-crowdpool-deliveries-waiting]")!.textContent).toBe("Waiting for a steward's press: 2 confirmed deliveries.");
  });

  it("G3: a first key refused before anything is confirmed shows money in's own reason", async () => {
    const reason = "cash in EUR names its value in USD, the currency the village's Voice is counted in (the amount the bank credited, or the day's rate)";
    answering((u, m) => m === "POST" && u.endsWith("/deliveries/d20/confirm"), 409, { error: "CURRENCY_NOT_TAKEN", message: reason });
    room(boardWith(confirmedCash([])), "deliveries");
    const row = rowOf("d20");
    fireEvent.click(row.querySelector('[data-crowdpool-delivery-open="record-again"]')!);
    fireEvent.change(row.querySelector("[data-crowdpool-delivery-channel]")!, { target: { value: "bank" } });
    fireEvent.click(row.querySelector("[data-kit-slip-press]")!);
    fireEvent.click(row.querySelector("[data-kit-slip-confirm] button")!);
    await waitFor(() => expect(row.textContent).toContain(reason));
  });

  it("G3: the settings say money in takes no cash in the campaign's currency, under the currency, while it is set up", () => {
    const b = fixtureBoard();
    const reason = "the village has not said what currency it counts in (Make This Yours, or a saved valuation model), so no cash is recorded until it does";
    room({ ...b, campaign: { ...b.campaign, status: "draft", cashRefusal: reason } }, "settings");
    expect(document.querySelector("[data-crowdpool-cash-refused]")!.textContent).toBe(`Money in takes no cash in this currency yet: ${reason}`);
    cleanup();
    room({ ...b, campaign: { ...b.campaign, status: "draft", cashRefusal: null } }, "settings");
    expect(document.querySelector("[data-crowdpool-cash-refused]")).toBeNull();
  });
});

describe("ROOM-4: answers carry a reason, a decline an alternative, and the log names roles", () => {
  const openCard = (id: string, b: BoardRead = fixtureBoard()) => {
    room(b, "offers");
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
    fireEvent.click(card.querySelector('[data-crowdpool-answer-send="waitlisted"]')!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/offers/o3/move");
    expect(posts()[0]!.body).toEqual({ to: "waitlisted", reason: "Category A is full for now", alternative: null });
  });
  it("a decline needs its alternative as well as its reason", async () => {
    const card = openCard("o3");
    fireEvent.click(within(card).getByText("Decline"));
    fireEvent.change(card.querySelector("[data-crowdpool-answer-reason]")!, { target: { value: "The lot is taken" } });
    const send = card.querySelector('[data-crowdpool-answer-send="declined"]') as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(within(card).getByText("A decline carries one real alternative.")).toBeTruthy();
    fireEvent.change(card.querySelector("[data-crowdpool-answer-alternative]")!, { target: { value: "A partner place with no lot" } });
    fireEvent.click(send);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.body).toMatchObject({ to: "declined", reason: "The lot is taken", alternative: "A partner place with no lot" });
  });
  it("first come: a shortlist may leave the lot to accept all, and sends none", async () => {
    const card = openCard("o3");
    fireEvent.click(within(card).getByText("Shortlist"));
    const send = card.querySelector('[data-crowdpool-answer-send="shortlisted"]') as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.body).toEqual({ to: "shortlisted", reason: null, alternative: null });
  });
  it("by the stewards' criteria: a shortlist needs its lot, and carries it", async () => {
    const b = fixtureBoard();
    const card = openCard("o3", { ...b, settings: { ...b.settings, lotAssignment: "steward" } });
    fireEvent.click(within(card).getByText("Shortlist"));
    const send = card.querySelector('[data-crowdpool-answer-send="shortlisted"]') as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.change(card.querySelector("[data-crowdpool-answer-lot]")!, { target: { value: "a2" } });
    fireEvent.click(send);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.body).toMatchObject({ to: "shortlisted", lotId: "a2" });
  });
  it("only confirmed lots are offered to hold", () => {
    const b = fixtureBoard();
    const card = openCard("o3", { ...b, settings: { ...b.settings, lotAssignment: "steward" } });
    fireEvent.click(within(card).getByText("Shortlist"));
    const options = Array.from(card.querySelectorAll("[data-crowdpool-answer-lot] option")).map((o) => (o as HTMLOptionElement).value);
    expect(options).not.toContain("a4");
    expect(options).toContain("a2");
  });
  it("the log, read when opened, names a role and never the offer's people", async () => {
    const card = openCard("o5");
    const details = card.querySelector("[data-crowdpool-offer-log]") as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    await waitFor(() => expect(card.querySelectorAll("[data-crowdpool-log-entry]").length).toBe(2));
    expect(calls.some((c) => c.url.endsWith("/api/admin/crowdpool/offers/o5"))).toBe(true);
    const entries = Array.from(card.querySelectorAll("[data-crowdpool-log-entry]")).map((e) => e.textContent!);
    expect(entries.some((e) => e.includes("steward"))).toBe(true);
    expect(entries.some((e) => e.includes("co-founder"))).toBe(true);
    for (const e of entries) expect(e).not.toContain("Noor");
  });
  it("a cash-only offer reads as refused with the investor route named", () => {
    const card = openCard("o4");
    expect(card.querySelector('[data-crowdpool-refusal="CASH_ONLY"]')!.textContent).toContain("investor route");
  });
  it("R25: held village equity is valued toward the minimum", () => {
    const card = openCard("o2");
    expect(card.querySelector("[data-crowdpool-offer-held]")!.textContent).toContain(money(1_200_000));
  });
  it("R32: each person's acknowledgement, and who must acknowledge again", () => {
    const ines = openCard("o3").querySelector("[data-crowdpool-ack-person]")!;
    expect(ines.getAttribute("data-current")).toBe("no");
    // Walk 3 (W18): by name, "Ines has not acknowledged the co-founder words yet, ...".
    expect(ines.textContent).toMatch(/^\S.* has not acknowledged the co-founder words yet, and is asked before the crowdpool opens to them\.$/);
    expect(ines.textContent).not.toMatch(/^The person who made the offer/);
    cleanup();
    const o1 = openCard("o1");
    expect(o1.querySelector("[data-crowdpool-ack-person]")!.getAttribute("data-current")).toBe("yes");
    expect(o1.querySelector("[data-crowdpool-ack-version]")!.getAttribute("data-crowdpool-ack-version")).toBe(fixtureCampaignRead().ackVersion);
    cleanup();
    // The second holder is named by their ref's name, and is asked while the maker is done.
    const o10 = openCard("o10");
    const second = o10.querySelector('[data-crowdpool-ack-person="h2"]')!;
    expect(second.getAttribute("data-current")).toBe("no");
    expect(second.textContent).toContain("Ana Moana");
    expect(o10.querySelector('[data-crowdpool-ack-person="maker"]')!.getAttribute("data-current")).toBe("yes");
  });
  it("K6: the member notice on an offer a steward is named on, with the way to its vote", () => {
    const line = openCard("o10").querySelector("[data-crowdpool-offer-notice]")!;
    expect(line.textContent).toContain("A member notice runs on this offer. Its vote closes");
    expect(line.querySelector("a")!.getAttribute("href")).toBe("/decisions/b-notice");
    // K49 point 14: information, never the alarm colour.
    expect(line.className).not.toContain("destructive");
  });
  // K49 point 14: one line a state, as ENGINE serves it. One card each (a room drawn twice in one test keeps both in the page).
  for (const [state, extra, said] of [
    ["open", {}, "Its vote closes"],
    ["passed", { coversUntil: "2027-01-16T12:00:00.000Z", lotId: "a1" }, "shortlist it and accept it on lot a1"],
    ["stopped", { stoppedAt: "2026-12-17T12:00:00.000Z" }, "Somebody else who holds the power answers them."],
    ["expired", {}, "A press asks for a fresh one."],
    ["ended", { endedAt: "2026-12-12T12:00:00.000Z", endReason: "offer-changed" }, "ended without a decision"],
    // K51 point 1: ended, its vote still runs and still counts.
    ["ended", { endedAt: "2026-12-12T12:00:00.000Z", endReason: "offer-changed", voteStillCounts: true }, "nothing goes ahead on it now, and its vote still counts until"],
  ] as const) {
    it(`K49: a notice ${state}${"voteStillCounts" in extra ? " while its vote still counts (K51)" : ""} says so on the offer`, () => {
      const b = fixtureBoard();
      const f = b.facts.find((x) => x.offerId === "o10")!;
      f.notice = { id: "cn-1", state, lotId: null, opensAt: "2026-12-10T12:00:00.000Z", endsAt: "2026-12-17T12:00:00.000Z", coversUntil: null, stoppedAt: null, endedAt: null, endReason: null, ballotId: "b-1", voteStillCounts: false, test: false, ...extra } as never;
      const el = openCard("o10", b).querySelector("[data-crowdpool-offer-notice]")!;
      expect([el.getAttribute("data-crowdpool-offer-notice"), el.textContent]).toEqual([state, expect.stringContaining(said)]);
    });
  }
});

describe("ROOM-5: accept all", () => {
  it("K50 finding 6: the note after the press counts the offers the server accepted, never the list the press sent", async () => {
    const b = fixtureBoardOpen();
    const v = acceptAll(b.offers, b.settings, b.table);
    expect(v.toAccept.length).toBeGreaterThan(1);
    const base = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) =>
      init?.method === "POST" && String(url).includes("/accept-all") ? new Response(JSON.stringify({ accepted: [v.toAccept[0]] }), { status: 200 }) : base(url, init),
    );
    room(b, "shortlist");
    fireEvent.click(document.querySelector("[data-crowdpool-accept-press]")!);
    fireEvent.click(document.querySelector("[data-crowdpool-accept-yes]")!);
    await waitFor(() => expect(document.body.textContent).toContain("Done. 1 person was emailed to confirm."));
  });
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
    expect(listed).not.toContain("o6");
    expect(listed).not.toContain("o7");
    expect(document.querySelector("[data-crowdpool-if-all-confirm]")!.textContent).toContain(money(v.ifAllConfirm.valueMinor));
  });
  it("first come: the preview names the lot each unplaced offer would get", () => {
    const b = fixtureBoardOpen();
    const offers = b.offers.map((o) => (o.id === "o3" ? { ...o, state: "shortlisted" as const } : o));
    const board = { ...b, offers };
    const v = acceptAll(offers, board.settings, board.table);
    expect(v.ok).toBe(true);
    const planned = v.plannedLots.find((p) => p.offerId === "o3")!;
    room(board, "shortlist");
    expect(document.querySelector('[data-crowdpool-to-accept-offer="o3"]')!.getAttribute("data-planned-lot")).toBe(planned.lotId);
  });
  it("v1.2.12 (K33): an offer that ranked no lot is given its category's first free lot, and the preview says so", () => {
    const b = fixtureBoardOpen();
    const offers = b.offers.map((o) => (o.id === "o3" && o.place.kind === "lot" ? { ...o, state: "shortlisted" as const, place: { ...o.place, preferredLotIds: [] } } : o));
    const board = { ...b, offers };
    const v = acceptAll(offers, board.settings, board.table);
    expect(v.ok).toBe(true);
    const planned = v.plannedLots.find((p) => p.offerId === "o3")!;
    expect(planned.rank).toBe(0);
    room(board, "shortlist");
    const line = document.querySelector('[data-crowdpool-to-accept-offer="o3"]')!;
    expect(line.getAttribute("data-planned-lot")).toBe(planned.lotId);
    expect(line.textContent).toContain("assigned the first free lot (they ranked none)");
    expect(line.textContent).not.toContain("their choice 0");
  });
  it("the press sends the preview's own list as expect", async () => {
    const b = fixtureBoardOpen();
    const v = acceptAll(b.offers, b.settings, b.table);
    room(b, "shortlist");
    fireEvent.click(document.querySelector("[data-crowdpool-accept-press]")!);
    fireEvent.click(document.querySelector("[data-crowdpool-accept-yes]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/campaigns/camp/accept-all");
    // K57 C5: the marks ride beside it (the K57 test below holds them).
    expect(posts()[0]!.body).toMatchObject({ expect: v.toAccept });
  });
  it("shows the lot conflicts the contract finds", () => {
    room(fixtureBoard(), "shortlist");
    const lots = Array.from(document.querySelectorAll("[data-crowdpool-conflict]")).map((e) => e.getAttribute("data-crowdpool-conflict"));
    expect(lots).toEqual(["a1", "c1"]);
  });
});

// ENGINE's `CROWDPOOL_ADMIN_CODES` as ENGINE's head `2025b33f` holds them (K34's NO_CATEGORY and BAD_DESCRIPTION, K32's
// VALUE_LOCKED_AT_CONFIRM), and the codes FLOW's delivery and lease routes answer the room's presses, as the integration
// head `294136d9` holds them. On the composed tree the admin list is read from ENGINE's own file instead,
// so a code ENGINE adds there fails this test until the room words it. FINGERPRINT_REQUIRED and NOT_YOURS are left out:
// only the member's own yes route answers them, and the room never calls it.
const ADMIN_CODES_AT_2025B33F = ["ACCEPT_ALL_SHUT", "ACCEPT_THROUGH_ACCEPT_ALL", "APPROVALS_MISSING", "BAD_BODY", "BAD_DESCRIPTION", "BAD_PART", "CASH_AT_FACE", "HOLDER_UNVERIFIED", "LOTS_REFUSED", "LOT_HELD", "LOT_OUT_OF_REACH", "LOT_TAKEN", "LOT_UNASSIGNED", "NOTHING_CHANGED", "NOT_A_MOVE", "NOT_NEXT", "NO_CAMPAIGN", "NO_CATEGORY", "NO_FREE_PLACE", "NO_OFFER", "OFFER_REFUSED", "OWN_OFFER", "OWN_OFFER_NO_OTHER_HOLDER", "PREVIEW_STALE", "SECOND_KEY_SAME_PERSON", "SETTINGS_INCOMPLETE", "SETTINGS_LOCKED", "SLUG_TAKEN", "VALUE_ABOVE_CAP", "VALUE_ABOVE_STATED", "VALUE_BELOW_MINIMUM", "VALUE_LOCKED_AT_CONFIRM", "VALUE_NOT_AGREED", "VALUE_OVER_CAP"];
const FLOW_PRESS_CODES_AT_294136D9 = ["ALREADY_CONFIRMED", "ALREADY_SIGNED_OFF", "CHANNEL_INVALID", "MONEY_IN_REFUSED", "NOT_CONFIRMED", "NOT_FOUND", "NOT_RECORDED_IN_MONEY_IN", "NOT_THROUGH_MONEY_IN", "NO_ACTOR", "NOTICE_REQUIRED", "OFFER_NOT_CONFIRMED", "OFFER_NOT_FOUND", "OWN_DELIVERY", "PAUSED", "PAUSED_REQUIRED", "RECEIVED_ON_INVALID", "RECEIVED_ON_REQUIRED", "USER_ID_INVALID"];
// K35 (fix wave 4): ENGINE's confirm answers OFFER_CHANGED and its add-on accept VALUE_NOT_AGREED; held here before its list carries them.
const K35_CODES = ["OFFER_CHANGED", "VALUE_NOT_AGREED"];
// ENGINE 9546d8fe (K36 b): a counted value cleared on an accepted offer.
const K36_CODES = ["VALUE_REQUIRED_AFTER_ACCEPT"];
// ENGINE (K41 a): 0 on a core part before acceptance, and an add-on accepted at 0.
const K41_CODES = ["VALUE_ZERO_CORE_PART", "VALUE_ZERO_ADD_ON"];
// ENGINE 7f052314 (K46): the test mark and a test campaign's removal.
// ENGINE 39a0dd99, then bc31a99b (TEST_REMOVAL_REFUSED withdrawn): one more after TEST_REACHED_LEDGER, 409 { error, what }.
const K46_CODES = ["TEST_MARK_LOCKED", "TEST_NOT_SHARED", "NOT_A_TEST_CAMPAIGN", "CONFIRM_MISMATCH", "TEST_REMOVAL_UNWIRED", "TEST_REACHED_LEDGER", "TEST_REMOVAL_BUSY"];
const engineRoutes = import.meta.glob("../../../../../shared/crowdpoolRoutes.ts", { eager: true }) as Record<string, { CROWDPOOL_ADMIN_CODES?: readonly string[] }>;

describe("the coordinator's walk (13 Dec): W3 and W8", () => {
  it("W3: a whole amount reads without cents, and under W29 (MEMBER's rule) an amount with cents reads whole, rounded down", () => {
    expect(roomMoney(48_302_900, "USD", "en")).toBe("$483,029");
    expect(roomMoney(1_250, "USD", "en")).toBe("$12");
    expect(roomMoney(1_299, "USD", "en")).toBe("$12");
    expect(roomMoney(20_779_131, "USD", "en")).toBe("$207,791");
    expect(roomMoney(0, "EUR", "en")).toBe("€0");
    expect(roomMoney(500, "JPY", "en")).toBe("¥500");
    room(fixtureBoard(), "shortlist");
    const tile = document.querySelector('[data-crowdpool-tally-value="offered"]')!.textContent!;
    expect(tile).toMatch(/^€[\d,]+$/);
  });
  it("W8: the shortlist's lots fold by category, each fold closed, its name and its count in the line that opens it", () => {
    const b = fixtureBoard();
    room(b, "shortlist");
    const folds = Array.from(document.querySelectorAll<HTMLDetailsElement>("details[data-crowdpool-board-category]"));
    expect(folds.map((f) => f.getAttribute("data-crowdpool-board-category"))).toEqual(b.settings.categories.map((c) => c.id));
    for (const fold of folds) {
      const category = b.settings.categories.find((c) => c.id === fold.getAttribute("data-crowdpool-board-category"))!;
      expect(fold.open).toBe(false);
      const head = fold.querySelector(":scope > summary")!;
      expect(head.textContent).toContain(category.label);
      expect(head.querySelector("[data-crowdpool-board-category-count]")!.textContent).toMatch(/^\d+ taken of \d+ lots?$/);
      // Every confirmed lot of the category is inside its fold, and no other category's.
      const inside = Array.from(fold.querySelectorAll("[data-crowdpool-board-lot]")).map((el) => el.getAttribute("data-crowdpool-board-lot"));
      expect(inside).toEqual(b.settings.lots.filter((l) => l.categoryId === category.id && l.confirmed).map((l) => l.id));
    }
  });
});

describe("K34 (v1.2.13): a lot category's description, beside its minimum", () => {
  const described = (text: string): BoardRead => {
    const b = fixtureBoard();
    return { ...b, settings: { ...b.settings, categories: b.settings.categories.map((c, i) => (i === 0 ? { ...c, description: text } : c)) } };
  };
  const first = () => fixtureBoard().settings.categories[0]!.id;
  const box = (id: string) => document.querySelector(`[data-crowdpool-description-box="${id}"]`) as HTMLTextAreaElement;
  const save = (id: string) => document.querySelector(`[data-crowdpool-description-save="${id}"]`) as HTMLButtonElement;
  it("each category shows its description, or says it has none, in its card under its minimum", () => {
    room(described("Each comes with its condo built."), "lots");
    const id = first();
    const card = document.querySelector(`[data-crowdpool-category="${id}"]`)!;
    expect(card.textContent).toContain("Minimum");
    expect(card.querySelector('[data-crowdpool-description-now="set"]')!.textContent).toBe("Each comes with its condo built.");
    const other = fixtureBoard().settings.categories[1]!.id;
    expect(document.querySelector(`[data-crowdpool-category="${other}"] [data-crowdpool-description-now="none"]`)!.textContent).toContain("No description yet");
  });
  it("the draft is read with descriptionVerdict: a price in figures is a contact detail, a long one is refused whole, and nothing is sent", () => {
    room(fixtureBoard(), "lots");
    const id = first();
    fireEvent.change(box(id), { target: { value: "From $450,000 each" } });
    expect(document.querySelector(`[data-crowdpool-category-description="${id}"] [data-crowdpool-description-refused]`)!.getAttribute("data-crowdpool-description-refused")).toBe("CONTACT_DETAIL");
    expect(document.querySelector(`[data-crowdpool-category-description="${id}"] [data-crowdpool-description-refused]`)!.textContent).toContain("Write a price or a date in words");
    expect(save(id).disabled).toBe(true);
    fireEvent.change(box(id), { target: { value: "a".repeat(281) } });
    expect(document.querySelector(`[data-crowdpool-category-description="${id}"] [data-crowdpool-description-refused]`)!.getAttribute("data-crowdpool-description-refused")).toBe("TOO_LONG");
    expect(document.querySelector(`[data-crowdpool-category-description="${id}"] [data-crowdpool-description-length]`)!.getAttribute("data-crowdpool-description-length")).toBe("281");
    expect(save(id).disabled).toBe(true);
    fireEvent.click(save(id));
    expect(posts()).toEqual([]);
  });
  it("the press sends what the verdict returns, one category's own route, and a blank box clears a stored one", async () => {
    room(fixtureBoard(), "lots");
    const id = first();
    fireEvent.change(box(id), { target: { value: "  Each comes   with its\ncondo built.  " } });
    expect(document.querySelector(`[data-crowdpool-category-description="${id}"] [data-crowdpool-description-kept]`)!.textContent).toContain("Each comes with its condo built.");
    fireEvent.click(save(id));
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.method).toBe("PUT");
    expect(posts()[0]!.url).toContain(`/api/admin/crowdpool/campaigns/camp/categories/${id}/description`);
    expect(posts()[0]!.body).toEqual({ description: "Each comes with its condo built." });
    cleanup();
    calls.length = 0;
    room(described("Each comes with its condo built."), "lots");
    expect(save(id).disabled).toBe(true);
    fireEvent.change(box(id), { target: { value: "   " } });
    expect(save(id).textContent).toBe("Clear the description");
    fireEvent.click(save(id));
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.body).toEqual({ description: null });
  });
  it("a refused press says the contract's reason in the room's words", async () => {
    answering((u, m) => m === "PUT" && u.endsWith("/description"), 400, { error: "BAD_DESCRIPTION", message: "refused", reason: "HIDDEN_CHARACTER" });
    room(fixtureBoard(), "lots");
    const id = first();
    fireEvent.change(box(id), { target: { value: "Each comes with its condo built." } });
    fireEvent.click(save(id));
    await waitFor(() => expect(document.querySelector(`[data-crowdpool-category-description="${id}"] [role="alert"]`)).toBeTruthy());
    expect(document.querySelector(`[data-crowdpool-category-description="${id}"] [role="alert"]`)!.textContent).toContain("It carries a character nobody can see.");
  });
  it("a lot file's category description shows in its dry run; a refused one names the reason, and two that differ are named", async () => {
    room(fixtureBoard(), "lots");
    const input = document.querySelector("[data-crowdpool-import-file]") as HTMLInputElement;
    const good = "lot,category,category_minimum,category_description\nE1,Category E,200000,Each comes with its condo built.\nE2,Category E,200000,\n";
    fireEvent.change(input, { target: { files: [new File([good], "lots.csv", { type: "text/csv" })] } });
    await waitFor(() => expect(document.querySelector('[data-crowdpool-dry-run="clean"]')).toBeTruthy());
    expect(document.querySelector("[data-crowdpool-dry-description]")!.textContent).toBe("Each comes with its condo built.");
    const bad = "lot,category,category_minimum,category_description\nE1,Category E,200000,Call 555 123 4567\n";
    fireEvent.change(input, { target: { files: [new File([bad], "lots.csv", { type: "text/csv" })] } });
    await waitFor(() => expect(document.querySelector('[data-crowdpool-dry-problem="BAD_DESCRIPTION"]')).toBeTruthy());
    expect(document.querySelector('[data-crowdpool-dry-problem="BAD_DESCRIPTION"]')!.textContent).toContain("the category's description is refused");
    expect(document.querySelector('[data-crowdpool-dry-reason="CONTACT_DETAIL"]')!.textContent).toContain("reads as an address or a phone number");
    const differs = "lot,category,category_minimum,category_description\nE1,Category E,200000,Each comes with its condo built.\nE2,Category E,200000,Each has a garden.\n";
    fireEvent.change(input, { target: { files: [new File([differs], "lots.csv", { type: "text/csv" })] } });
    await waitFor(() => expect(document.querySelector('[data-crowdpool-dry-problem="CATEGORY_DESCRIPTION_DIFFERS"]')).toBeTruthy());
    expect((document.querySelector("[data-crowdpool-import-keep]") as HTMLButtonElement).disabled).toBe(true);
  });
});

describe("every code a press can meet has words of its own", () => {
  it("ENGINE's admin codes and FLOW's delivery and lease codes each read in words, never the plain fallback", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const fallback = w.pressRefused("A_CODE_NO_ROUTE_ANSWERS", null);
    const admin = Object.values(engineRoutes)[0]?.CROWDPOOL_ADMIN_CODES ?? ADMIN_CODES_AT_2025B33F;
    const unworded = [...admin, ...FLOW_PRESS_CODES_AT_294136D9, ...K35_CODES, ...K36_CODES, ...K41_CODES, ...K46_CODES].filter((code) => w.pressRefused(code, null) === fallback);
    expect(unworded).toEqual([]);
  });
});

/** Answer one path's POST or PUT with a body of its own; every other call goes to the stub above. */
const answering = (match: (u: string, method: string) => boolean, status: number, body: unknown) => {
  const base = globalThis.fetch;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (match(String(url), init?.method ?? "GET")) {
      calls.push({ url: String(url), method: init?.method ?? "GET", body: init?.body && typeof init.body === "string" ? JSON.parse(init.body) : null });
      return new Response(JSON.stringify(body), { status });
    }
    return base(url, init);
  }));
};

describe("ROLES: the crowdpool's role marks and where each role stands (R3, S1)", () => {
  it("each role shows whether the offer builder offers it, and why not; the press flips the mark", async () => {
    room(fixtureBoard(), "settings");
    await waitFor(() => expect(document.querySelectorAll("[data-crowdpool-role]").length).toBe(3));
    const role = (id: string) => document.querySelector(`[data-crowdpool-role="${id}"]`) as HTMLElement;
    const a = fixtureRoleMarks()[0]!.roleId;
    expect(role(a).getAttribute("data-in-library")).toBe("yes");
    expect(role("role-b").textContent).toContain("its role card is unlisted");
    expect(role("role-c").textContent).toContain("coming soon");
    expect(document.querySelector("[data-crowdpool-roles-empty]")).toBeNull();
    const reads = () => calls.filter((c) => c.method === "GET" && c.url.endsWith("/admin/crowdpool/roles")).length;
    const before = reads();
    fireEvent.click(role("role-c").querySelector("[data-crowdpool-role-press]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.method).toBe("PUT");
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/roles/role-c");
    expect(posts()[0]!.body).toEqual({ listed: true });
    await waitFor(() => expect(reads()).toBe(before + 1));
    fireEvent.click(role(a).querySelector("[data-crowdpool-role-press]")!);
    await waitFor(() => expect(posts().length).toBe(2));
    expect(posts()[1]!.body).toEqual({ listed: false });
  });
  it("with no role in the library, the room says nobody can send an offer, even when a role is marked", async () => {
    answering((u, m) => m === "GET" && u.endsWith("/admin/crowdpool/roles"), 200, { roles: fixtureRoleMarks().map((r) => ({ ...r, inLibrary: false, listed: r.roleId === "role-b" })) });
    room(fixtureBoard(), "settings");
    await waitFor(() => expect(document.querySelector("[data-crowdpool-roles-empty]")).toBeTruthy());
    expect(document.querySelector("[data-crowdpool-roles-empty]")!.textContent).toContain("nobody can send an offer");
  });
  it("a refused mark says ROLES' reason in words", async () => {
    answering((u, m) => m === "PUT" && u.includes("/admin/crowdpool/roles/"), 404, { error: "no_such_role", message: "There is no role by that id." });
    room(fixtureBoard(), "settings");
    await waitFor(() => expect(document.querySelector('[data-crowdpool-role="role-c"] [data-crowdpool-role-press]')).toBeTruthy());
    fireEvent.click(document.querySelector('[data-crowdpool-role="role-c"] [data-crowdpool-role-press]')!);
    await waitFor(() => expect(document.querySelector("#cp-roles [role='alert']")).toBeTruthy());
    expect(document.querySelector("#cp-roles [role='alert']")!.textContent).toContain("That role is not on record any more");
  });
  it("a confirmed offer's roles show their chain, a refused renewal names the steward's decision, and a sent offer reads none", async () => {
    room(fixtureBoard(), "offers");
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    await waitFor(() => expect(document.querySelector('[data-crowdpool-role-seat="o7-role"]')).toBeTruthy());
    const o7 = document.querySelector('[data-crowdpool-role-seat="o7-role"]') as HTMLElement;
    expect(o7.getAttribute("data-refused-renewal")).toBe("yes");
    expect(o7.textContent).toContain("not adopted");
    expect(o7.textContent).toContain("Decide whether to pause this commitment");
    await waitFor(() => expect(document.querySelector('[data-crowdpool-role-seat="o9-role"]')).toBeTruthy());
    expect(document.querySelector('[data-crowdpool-role-seat="o9-role"]')!.textContent).toContain("adopted, term ends");
    expect(document.querySelector('[data-crowdpool-role-seat="o9-role"] [role="alert"]')).toBeNull();
    expect(fixtureRoleSeats("o3")).toEqual([]);
    expect(calls.some((c) => c.url.endsWith("/offers/o3/role-seats"))).toBe(false);
  });
});

describe("ECON: money in's steward acts, the debts and the held count", () => {
  it("before sign-off a record can be declined; once signed off only reversed; both need a reason", async () => {
    // Read by a steward who did not record d3 (K42: Decline is the second key's no, never the recorder's).
    room({ ...fixtureBoard(), you: { id: "u-other" } }, "deliveries");
    const row3 = document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
    const row8 = document.querySelector('[data-crowdpool-delivery="d8"]') as HTMLElement;
    const d3 = document.querySelector('[data-crowdpool-money-in="mi-3"]') as HTMLElement;
    const d8 = document.querySelector('[data-crowdpool-money-in="mi-8"]') as HTMLElement;
    expect(row3.querySelector('[data-crowdpool-delivery-open="decline"]')).toBeTruthy();
    expect(row8.querySelector('[data-crowdpool-delivery-open="decline"]')).toBeNull();
    expect(d8.querySelector("[data-crowdpool-money-in-reverse]")).toBeTruthy();
    fireEvent.click(row3.querySelector('[data-crowdpool-delivery-open="decline"]')!);
    const decline = row3.querySelector('[data-crowdpool-money-in-decline="mi-3"]') as HTMLButtonElement;
    expect(decline.disabled).toBe(true);
    fireEvent.change(row3.querySelector('[data-crowdpool-money-in-decline-reason="mi-3"]')!, { target: { value: "The transfer bounced" } });
    expect(decline.disabled).toBe(false);
    fireEvent.click(decline);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/money-in/mi-3/decline");
    expect(posts()[0]!.body).toEqual({ reason: "The transfer bounced" });
    const reverse = d3.querySelector("[data-crowdpool-money-in-reverse]") as HTMLButtonElement;
    expect(reverse.disabled).toBe(true);
    fireEvent.change(d3.querySelector("[data-crowdpool-money-in-reason]")!, { target: { value: "The transfer bounced" } });
    expect(reverse.disabled).toBe(false);
    fireEvent.click(reverse);
    await waitFor(() => expect(posts().length).toBe(2));
    expect(posts()[1]!.url).toContain("/api/admin/crowdpool/money-in/mi-3/reverse");
  });
  it("a restatement sends the basis in minor units and shows its first press waiting for a second steward at that value", async () => {
    answering((u, m) => m === "POST" && u.endsWith("/money-in/mi-3/restate-voice"), 200, { ok: true, stage: "first", duplicate: false, record: { id: "mi-3", voiceCurrency: "EUR", restateFirstBy: "u-you", restateFirstBasisMinor: 30_000, restateFirstAt: "2026-12-13T09:00:00.000Z" } });
    room(fixtureBoard(), "deliveries");
    const d3 = document.querySelector('[data-crowdpool-restate="mi-3"]') as HTMLElement;
    expect(document.querySelector('[data-crowdpool-restate="mi-6"]')).toBeNull();
    fireEvent.change(d3.querySelector("[data-crowdpool-restate-basis]")!, { target: { value: "300" } });
    fireEvent.click(d3.querySelector("[data-crowdpool-restate-press]")!);
    await waitFor(() => expect(d3.querySelector("[data-crowdpool-restate-waiting]")).toBeTruthy());
    expect(posts()[0]!.body).toEqual({ basisMinor: 30_000 });
    expect(d3.querySelector("[data-crowdpool-restate-waiting]")!.textContent).toContain(money(30_000));
  });
  it("a refused act says ECON's reason in words", async () => {
    answering((u, m) => m === "POST" && u.endsWith("/money-in/mi-8/reverse"), 403, { error: "not_a_holder", message: "not a holder" });
    room(fixtureBoard(), "deliveries");
    const d8 = document.querySelector('[data-crowdpool-money-in="mi-8"]') as HTMLElement;
    fireEvent.change(d8.querySelector("[data-crowdpool-money-in-reason]")!, { target: { value: "Never arrived" } });
    fireEvent.click(d8.querySelector("[data-crowdpool-money-in-reverse]")!);
    await waitFor(() => expect(d8.querySelector('[role="alert"]')).toBeTruthy());
    expect(d8.querySelector('[role="alert"]')!.textContent).toContain("Only someone who holds the power to pay out cash can reverse money in");
  });
  it("each debt names its person; the first write-off press carries its note, a second steward's blank note sends none", async () => {
    answering((u, m) => m === "POST" && u.endsWith("/money-in/mi-8/write-off"), 200, { ok: true, stage: "first", duplicate: false, record: { id: "mi-8", writeOffFirstBy: "u-you", writeOffFirstAt: "2026-12-13T09:00:00.000Z" } });
    room(fixtureBoard(), "deliveries");
    await waitFor(() => expect(document.querySelector('[data-crowdpool-debt="mi-8"]')).toBeTruthy());
    const debt = document.querySelector('[data-crowdpool-debt="mi-8"]') as HTMLElement;
    expect(debt.textContent).toContain("Sade Mensah: 4,000 village equity still owed");
    // The first steward writes the note.
    fireEvent.change(debt.querySelector("[data-crowdpool-debt-note]")!, { target: { value: "The bank will not return it" } });
    fireEvent.click(debt.querySelector("[data-crowdpool-debt-press]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/money-in/mi-8/write-off");
    expect(posts()[0]!.body).toEqual({ note: "The bank will not return it" });
    await waitFor(() => expect(debt.querySelector("[data-crowdpool-debt-waiting]")).toBeTruthy());
    // A second steward may leave it blank: no note is sent, and the first note stands.
    fireEvent.change(debt.querySelector("[data-crowdpool-debt-note]")!, { target: { value: "   " } });
    fireEvent.click(debt.querySelector("[data-crowdpool-debt-press]")!);
    await waitFor(() => expect(posts().length).toBe(2));
    expect(posts()[1]!.body).toEqual({});
    expect(fixtureDebts()).toHaveLength(1);
  });
  it("after a reload, a write-off's first press is read back from the debts list, and says whose it is", async () => {
    answering((u, m) => m === "GET" && u.endsWith("/money-in/debts"), 200, { debts: fixtureDebts().map((d) => ({ ...d, writeOffFirstBy: "u-other", writeOffFirstAt: "2026-12-13T09:00:00.000Z" })) });
    room(fixtureBoard(), "deliveries");
    await waitFor(() => expect(document.querySelector('[data-crowdpool-debt="mi-8"] [data-crowdpool-debt-waiting]')).toBeTruthy());
    const waiting = document.querySelector('[data-crowdpool-debt="mi-8"] [data-crowdpool-debt-waiting]')!;
    expect(waiting.getAttribute("data-crowdpool-debt-waiting")).toBe("other");
    expect(waiting.textContent).toContain("Another steward pressed first");
  });
  it("a delivery's money-in record is read when opened, never before, and shows a waiting restatement in its own currency", async () => {
    answering((u, m) => m === "GET" && u.endsWith("/admin/crowdpool/money-in/mi-3"), 200, { record: { id: "mi-3", voiceCurrency: "USD", restateFirstBy: "u-other", restateFirstBasisMinor: 25_000, restateFirstAt: "2026-12-13T09:00:00.000Z" } });
    room(fixtureBoard(), "deliveries");
    const reads = () => calls.filter((c) => c.method === "GET" && c.url.endsWith("/admin/crowdpool/money-in/mi-3")).length;
    await new Promise((r) => setTimeout(r, 20));
    expect(reads()).toBe(0);
    const details = document.querySelector('[data-crowdpool-money-in="mi-3"]') as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    await waitFor(() => expect(details.querySelector("[data-crowdpool-restate-waiting]")).toBeTruthy());
    expect(reads()).toBe(1);
    const waiting = details.querySelector("[data-crowdpool-restate-waiting]")!;
    expect(waiting.getAttribute("data-by")).toBe("other");
    expect(waiting.textContent).toContain("$250 first");
    expect(details.textContent).toContain("Its Voice basis, in USD");
  });
  it("the held count is ECON's read: units in all, and this campaign's records and units", () => {
    const read = fixtureCampaignRead();
    const b = roomReadOf(read, fixtureEngineBoard(read), { deliveries: fixtureDeliveries(), youId: "u-you", variables: fixtureVariables(), cashTokens: fixtureCashTokens(), now: new Date("2026-12-12T12:00:00Z") });
    expect(b.dials.heldUnits).toBe(14_000);
    expect(b.dials.campaignHeld).toEqual({ records: 1, units: 10_000 });
    room(b, "settings");
    expect(document.querySelector("[data-crowdpool-held-units]")!.getAttribute("data-crowdpool-held-units")).toBe("14000");
    expect(document.querySelector("[data-crowdpool-held-campaign]")!.textContent).toContain("This campaign: 1 record, 10,000 units");
    expect(document.querySelector("[data-crowdpool-held-campaign]")!.textContent).toContain("They hold 14,000 units in all");
  });
});

describe("R19: lot leases (FLOW's lease, its history and the steward's retry)", () => {
  it("each confirmed offer holding a lot shows its NEWEST lease attempt in words", async () => {
    const b = fixtureBoard();
    room(b, "deliveries");
    expect(leaseOffers(b.offers).map((o) => o.id)).toEqual(["o7", "o9"]);
    expect(Array.from(document.querySelectorAll("[data-crowdpool-lease]")).map((e) => e.getAttribute("data-crowdpool-lease"))).toEqual(["o7", "o9"]);
    await waitFor(() => expect(document.querySelector('[data-crowdpool-lease="o7"]')!.getAttribute("data-state")).toBe("leased"));
    const o7 = document.querySelector('[data-crowdpool-lease="o7"]') as HTMLElement;
    expect(o7.textContent).toContain("Leased: 12,000 village equity locked for this lot");
    expect(o7.querySelector("[data-crowdpool-lease-press]")).toBeNull();
    await waitFor(() => expect(document.querySelector('[data-crowdpool-lease="o9"]')!.getAttribute("data-state")).toBe("refused"));
    const o9 = document.querySelector('[data-crowdpool-lease="o9"]') as HTMLElement;
    expect(o9.textContent).toContain("The village has not set its token rate");
    expect(o9.textContent).not.toContain("LEASE_RATE_UNSET");
    expect(o9.querySelector("[data-crowdpool-lease-press]")).toBeTruthy();
  });
  it("Record the lease asks FLOW's retry route, then reads the history again", async () => {
    room(fixtureBoard(), "deliveries");
    await waitFor(() => expect(document.querySelector('[data-crowdpool-lease-press="o9"]')).toBeTruthy());
    const reads = () => calls.filter((c) => c.method === "GET" && c.url.endsWith("/admin/crowdpool/offers/o9")).length;
    const before = reads();
    fireEvent.click(document.querySelector('[data-crowdpool-lease-press="o9"]')!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/offers/o9/lease");
    expect(posts()[0]!.body).toEqual({});
    await waitFor(() => expect(reads()).toBe(before + 1));
  });
  it("a refused retry says FLOW's reason in words", async () => {
    const base = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).endsWith("/offers/o9/lease") && init?.method === "POST") return new Response(JSON.stringify({ error: "LEASE_UNITS_SHORT" }), { status: 409 });
      return base(url, init);
    }));
    room(fixtureBoard(), "deliveries");
    await waitFor(() => expect(document.querySelector('[data-crowdpool-lease-press="o9"]')).toBeTruthy());
    fireEvent.click(document.querySelector('[data-crowdpool-lease-press="o9"]')!);
    await waitFor(() => expect(document.querySelector('[data-crowdpool-lease="o9"] [role="alert"]')).toBeTruthy());
    expect(document.querySelector('[data-crowdpool-lease="o9"] [role="alert"]')!.textContent).toContain("They do not hold the lot's units yet");
  });
  it("the offer's own log words each lease attempt, never the raw note", async () => {
    room(fixtureBoard(), "offers");
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    const card = document.querySelector('[data-crowdpool-offer="o7"]') as HTMLElement;
    const details = card.querySelector("[data-crowdpool-offer-log]") as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event("toggle"));
    await waitFor(() => expect(card.querySelectorAll("[data-crowdpool-log-entry]").length).toBe(2));
    const entries = Array.from(card.querySelectorAll("[data-crowdpool-log-entry]")).map((e) => e.textContent!);
    expect(entries.some((e) => e.includes("lot lease recorded, 12,000 village equity, locked"))).toBe(true);
    expect(entries.some((e) => e.includes("lot lease not recorded: They do not hold the lot's units yet"))).toBe(true);
    for (const e of entries) {
      expect(e).not.toContain("LEASE_UNITS_SHORT");
      expect(e).not.toContain("lease-o7");
    }
  });
  it("the reading is pure: newest by time, a lease with or without its lock, an unknown note kept as said", () => {
    const e = (note: string, day: string) => ({ id: day, offerId: "x", partId: null, kind: "lease", fromState: null, toState: null, actorRole: null, note, at: `${day}T10:00:00.000Z` });
    expect(leaseStateOf([])).toEqual({ kind: "none" });
    expect(leaseStateOf([e("L1: 5 units", "2026-11-02"), e("NO_ACCOUNT", "2026-11-01")])).toMatchObject({ kind: "leased", leaseId: "L1", units: 5, locked: false });
    expect(leaseStateOf([e("L1: 5 units, locked", "2026-11-01"), e("NO_ACCOUNT", "2026-11-02")])).toMatchObject({ kind: "refused", code: "NO_ACCOUNT" });
    expect(leaseStateOf([e("SOMETHING_NEW", "2026-11-01")])).toMatchObject({ kind: "refused", code: null, note: "SOMETHING_NEW" });
  });
});

describe("ROOM-7: deliveries and their keys", () => {
  it("the recorder's own second key is refused before the press, and says who recorded it", () => {
    room(fixtureBoard(), "deliveries");
    const d3 = document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
    expect(d3.querySelector('[data-crowdpool-delivery-open="second-key"]')).toBeNull();
    expect(d3.querySelector("[data-crowdpool-second-key-refused]")!.textContent).toContain("someone other than you gives the second key");
    expect(d3.querySelector("[data-crowdpool-delivery-keys]")!.textContent).toContain("Recorded by you");
  });
  it("a second key waits until goods are recorded as money in; cash money in holds no record of is recorded again instead (K58)", () => {
    const b = fixtureBoard();
    room({ ...b, you: { id: "u-other" }, deliveries: b.deliveries!.map((d) => (d.id === "d3" ? { ...d, moneyInId: null, waitsNow: [] } : d.id === "d6" ? { ...d, confirmed: true, recordedBy: "u-steward" } : d)) }, "deliveries");
    const d6 = document.querySelector('[data-crowdpool-delivery="d6"]') as HTMLElement;
    expect(d6.querySelector('[data-crowdpool-delivery-open="second-key"]')).toBeNull();
    expect(d6.querySelector("[data-crowdpool-second-key-waits]")).toBeTruthy();
    const d3 = document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
    expect(d3.querySelector('[data-crowdpool-delivery-open="second-key"]')).toBeNull();
    expect(d3.querySelector("[data-crowdpool-second-key-waits]")).toBeNull();
    expect(d3.querySelector('[data-crowdpool-delivery-open="record-again"]')).toBeTruthy();
  });
  it("goods and cash: the first key carries the day it arrived, never later than today", async () => {
    room({ ...fixtureBoard(), you: { id: "u-other" } }, "deliveries");
    const d6 = document.querySelector('[data-crowdpool-delivery="d6"]') as HTMLElement;
    fireEvent.click(d6.querySelector('[data-crowdpool-delivery-open="confirm"]')!);
    const day = d6.querySelector("[data-crowdpool-delivery-arrived]") as HTMLInputElement;
    expect(day.value).toBe("2026-12-12");
    fireEvent.change(day, { target: { value: "2026-12-20" } });
    expect(d6.querySelector("[data-kit-slip]")).toBeNull();
    fireEvent.change(day, { target: { value: "2026-12-01" } });
    fireEvent.click(d6.querySelector("[data-kit-slip-press]")!);
    fireEvent.click(d6.querySelector("[data-kit-slip-confirm] button")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/deliveries/d6/confirm");
    expect(posts()[0]!.body).toEqual({ receivedOn: "2026-12-01" });
  });
  it("pause sends FLOW's paused flag", async () => {
    room({ ...fixtureBoard(), you: { id: "u-other" } }, "deliveries");
    fireEvent.click(document.querySelector('[data-crowdpool-delivery-pause="d5"]')!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/deliveries/d5/pause");
    expect(posts()[0]!.body).toEqual({ paused: true });
  });
  it("someone else's record can take this person's second key", () => {
    room({ ...fixtureBoard(), you: { id: "u-other" } }, "deliveries");
    const d3 = document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
    expect(d3.querySelector('[data-crowdpool-delivery-open="second-key"]')).toBeTruthy();
  });
  it("K6, K9: nobody named on the offer gives a key, and the room says why", () => {
    room({ ...fixtureBoard(), you: { id: "u-sade" } }, "deliveries");
    const d2 = document.querySelector('[data-crowdpool-delivery="d2"]') as HTMLElement;
    expect(d2.querySelector('[data-crowdpool-delivery-open="confirm"]')).toBeNull();
    expect(d2.querySelector('[data-crowdpool-delivery-blocked="own"]')).toBeTruthy();
  });
  it("each delivery's state is the contract's deliveryState", () => {
    room(fixtureBoard(), "deliveries");
    const state = (id: string) => document.querySelector(`[data-crowdpool-delivery="${id}"]`)!.getAttribute("data-state");
    expect(state("d6")).toBe("behind");
    expect(state("d5")).toBe("due");
    expect(state("d7")).toBe("upcoming");
    expect(state("d2")).toBe("delivered");
    // FLOW's first key confirms; cash then waits for money in's sign-off, and says so.
    expect(state("d3")).toBe("confirmed");
    expect(document.querySelector('[data-crowdpool-delivery="d3"]')!.textContent).toContain("Waiting for a second key");
    // Confirmed while the legal switch is off (R35).
    expect(state("d8")).toBe("held");
  });
  it("names village equity, at the registry's decimals, with both dates (K8)", () => {
    room(fixtureBoard(), "deliveries");
    const tokensOf = (id: string) => document.querySelector(`[data-crowdpool-delivery="${id}"] [data-crowdpool-delivery-tokens]`)!.textContent!;
    // d1 is finished, so it stands in its offer's fold (K61).
    openRest("o7");
    expect(tokensOf("d1")).toContain("3,000 village equity issued");
    expect(tokensOf("d3")).toContain("30,000 village equity owed: arrived");
  });
  it("the legal switch's state is said where cash is delivered", () => {
    room(fixtureBoard(), "deliveries");
    expect(document.querySelector("[data-crowdpool-cash-switch-off]")).toBeTruthy();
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

describe("v1.2.2 on the offers: K16, K10, K18", () => {
  const card = (id: string, b: BoardRead = fixtureBoard()) => {
    room(b, "offers");
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    return document.querySelector(`[data-crowdpool-offer="${id}"]`) as HTMLElement;
  };
  const withOffer = (b: BoardRead, id: string, change: (o: Offer) => Offer): BoardRead => ({ ...b, offers: b.offers.map((o) => (o.id === id ? change(o) : o)) });
  it("S14: an instalment plan is read as of the village's today, so a past date is refused and a coming one passes", () => {
    const plan = (dueOn: string): BoardRead =>
      withOffer(fixtureBoard(), "o1", (o) => ({ ...o, parts: o.parts.map((p) => (p.kind === "cash" ? { ...p, instalments: [{ dueOn, amountMinor: p.amountMinor / 2 }, { dueOn: "2027-09-01", amountMinor: p.amountMinor / 2 }] } : p)) }));
    expect(card("o1", plan("2027-03-01")).querySelector('[data-crowdpool-refusal="PART_TOO_LONG"]')).toBeNull();
    cleanup();
    expect(card("o1", plan("2026-11-01")).querySelector('[data-crowdpool-refusal="PART_TOO_LONG"]')).toBeTruthy();
  });
  it("K33: a person named with no account and no address is refused in words, since they can never confirm", () => {
    const unreachable = withOffer(fixtureBoard(), "o10", (o) => ({ ...o, holders: o.holders.map((h) => (h.ref === "h2" ? { ...h, hasAddress: false } : h)) }));
    const refused = card("o10", unreachable).querySelector('[data-crowdpool-refusal="HOLDER_UNREACHABLE"]');
    expect(refused!.textContent).toBe("Someone named on it has no account and no address, so nobody can send them the link and they can never confirm.");
    cleanup();
    // An address on file, confirmed or not, reaches them: the offer waits on K16 alone.
    const reachable = withOffer(fixtureBoard(), "o10", (o) => ({ ...o, holders: o.holders.map((h) => (h.ref === "h2" ? { ...h, hasAddress: true } : h)) }));
    expect(card("o10", reachable).querySelector('[data-crowdpool-refusal="HOLDER_UNREACHABLE"]')).toBeNull();
  });
  it("K16: a holder not yet verified is named, and nobody shortlists the offer", () => {
    const o10 = card("o10");
    expect(o10.querySelector("[data-crowdpool-offer-unverified]")!.getAttribute("data-crowdpool-offer-unverified")).toBe("h2");
    expect(o10.querySelector("[data-crowdpool-offer-unverified]")!.textContent).toContain("Ana Moana");
    // v1.2.3, K16 timing: the person's own Send is never refused for it; steward moves are.
    expect(o10.querySelector('[data-crowdpool-refusal="HOLDER_UNVERIFIED"]')).toBeNull();
    fireEvent.click(o10.querySelector('[data-crowdpool-answer-choose="shortlisted"]')!);
    expect((o10.querySelector('[data-crowdpool-answer-send="shortlisted"]') as HTMLButtonElement).disabled).toBe(true);
    expect(o10.querySelector("[data-crowdpool-answer-needs]")!.textContent).toContain("has not confirmed their address");
    cleanup();
    expect(card("o3").querySelector("[data-crowdpool-offer-unverified]")).toBeNull();
  });
  it("K19: a part at the person's own figure awaits valuation, counts for nothing, and the shortlist waits for it", () => {
    const stated = withOffer(fixtureBoard(), "o3", (o) => ({ ...o, parts: o.parts.map((p) => (p.id === "o3-goods" ? { ...p, agreedValueMinor: null, agreedBy: null } : p)) }));
    const o3 = card("o3", stated);
    expect(o3.querySelector('[data-crowdpool-part-awaiting="o3-goods"]')).toBeTruthy();
    expect(o3.querySelector("[data-crowdpool-offer-awaiting]")!.getAttribute("data-crowdpool-offer-awaiting")).toBe("o3-goods");
    expect(o3.querySelector("[data-crowdpool-offer-awaiting]")!.textContent).toContain(money(1_500_000));
    fireEvent.click(o3.querySelector('[data-crowdpool-answer-choose="shortlisted"]')!);
    expect((o3.querySelector('[data-crowdpool-answer-send="shortlisted"]') as HTMLButtonElement).disabled).toBe(true);
    expect(o3.querySelector("[data-crowdpool-answer-needs]")!.textContent).toContain("Agree the value of each part awaiting valuation first: Equipment");
    cleanup();
    // Agreed, it counts, and the same offer may be shortlisted.
    const agreed = card("o3");
    expect(agreed.querySelector("[data-crowdpool-offer-awaiting]")).toBeNull();
    fireEvent.click(agreed.querySelector('[data-crowdpool-answer-choose="shortlisted"]')!);
    expect(agreed.querySelector("[data-crowdpool-answer-needs]")?.textContent ?? "").not.toContain("awaiting valuation");
  });
  it("v1.2.4: a part above the cap, or one that cannot be read, holds the shortlist in words", () => {
    const tractor = (change: Record<string, unknown>) => withOffer(fixtureBoard(), "o3", (o) => ({ ...o, parts: o.parts.map((p) => (p.id === "o3-goods" ? ({ ...p, ...change } as typeof p) : p)) }));
    const shortlistNeeds = (b: BoardRead) => {
      const o3 = card("o3", b);
      fireEvent.click(o3.querySelector('[data-crowdpool-answer-choose="shortlisted"]')!);
      expect((o3.querySelector('[data-crowdpool-answer-send="shortlisted"]') as HTMLButtonElement).disabled).toBe(true);
      const words = o3.querySelector("[data-crowdpool-answer-needs]")!.textContent!;
      cleanup();
      return words;
    };
    expect(shortlistNeeds(tractor({ statedValueMinor: 300_000_000, agreedValueMinor: 300_000_000 }))).toContain("above the most one part may count for");
    expect(shortlistNeeds(tractor({ statedValueMinor: 1.5, agreedValueMinor: null, agreedBy: null }))).toContain("its amount cannot be read");
  });
  it("v1.2.5: a household's figures per holder are subtotalsByHolder's, counted apart from what awaits valuation", () => {
    // Ana (h2) also brings tools at her own figure: it awaits valuation and counts for nothing yet.
    const b = withOffer(fixtureBoard(), "o10", (o) => ({ ...o, parts: [...o.parts, { id: "o10-tools", kind: "equipment", holderRef: "h2", mode: "give", quantity: 1, unit: "toolkit", statedValueMinor: 400_000, years: 1 } as unknown as Offer["parts"][number]] }));
    const o10 = b.offers.find((o) => o.id === "o10")!;
    const subs = subtotalsByHolder(o10, b.settings, b.table);
    const box = card("o10", b).querySelector('[data-crowdpool-holder-figures="o10"]') as HTMLElement;
    const line = (key: string) => box.querySelector(`[data-crowdpool-holder="${key}"]`) as HTMLElement;
    for (const key of ["h1", "h2", WHOLE_OFFER]) {
      expect(line(key).getAttribute("data-counted")).toBe(String(subs[key]!.countedMinor));
      expect(line(key).textContent).toContain(`${money(subs[key]!.countedMinor)} counted`);
    }
    expect(subs.h2!.awaitingMinor).toBe(400_000);
    expect(line("h2").textContent).toContain("Ana Moana");
    expect(line("h2").textContent).toContain(`${money(400_000)} awaiting valuation`);
    expect(line("h1").textContent).not.toContain("awaiting valuation");
    cleanup();
    expect(card("o3").querySelector("[data-crowdpool-holder-figures]")).toBeNull();
  });
  it("K19: the tallies count agreed value, and say what still awaits valuation beside it", () => {
    const b = fixtureBoard();
    const tally = tallyOf(b.offers.map((o) => toTallyRow(o, b.settings, b.table)));
    expect(tally.offered.awaitingMinor).toBeGreaterThan(0);
    room(b, "shortlist");
    expect(document.querySelector('[data-crowdpool-tally-value="offered"]')!.textContent).toBe(money(tally.offered.valueMinor));
    expect(document.querySelector('[data-crowdpool-tally-awaiting="offered"]')!.textContent).toContain(money(tally.offered.awaitingMinor));
  });
  it("K10: only lots the offer reaches are offered to hold, and the rest are named", () => {
    const b = fixtureBoard();
    const far = { id: "a5", label: "A5", categoryId: b.settings.lots.find((l) => l.id === "a1")!.categoryId, minimumMinor: 20_000_000, placeRef: null, source: "csv" as const, confirmed: true };
    const o3 = card("o3", { ...b, settings: { ...b.settings, lotAssignment: "steward", lots: [...b.settings.lots, far] } });
    fireEvent.click(o3.querySelector('[data-crowdpool-answer-choose="shortlisted"]')!);
    const options = Array.from(o3.querySelectorAll("[data-crowdpool-answer-lot] option")).map((e) => (e as HTMLOptionElement).value).filter(Boolean);
    expect(options).toEqual(["a1", "a2", "a3"]);
    expect(o3.querySelector("[data-crowdpool-answer-out-of-reach]")!.getAttribute("data-crowdpool-answer-out-of-reach")).toBe("a5");
  });
  it("K18: a steward agrees at most what the person stated", async () => {
    const o3 = card("o3");
    const box = o3.querySelector('[data-crowdpool-part-value="o3-goods"]') as HTMLElement;
    expect(box.getAttribute("data-ceiling")).toBe("1500000");
    const input = box.querySelector("[data-crowdpool-part-value-input]")!;
    const press = box.querySelector("[data-crowdpool-part-value-press]") as HTMLButtonElement;
    fireEvent.change(input, { target: { value: "20000" } });
    expect(press.disabled).toBe(true);
    expect(box.querySelector("[data-crowdpool-part-value-over]")).toBeTruthy();
    fireEvent.change(input, { target: { value: "12000" } });
    expect(press.disabled).toBe(false);
    fireEvent.click(press);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/offers/o3/parts/o3-goods/agree");
    expect(posts()[0]!.body).toEqual({ valueMinor: 1_200_000 });
  });
  it("K18: a figure with no stated value waits for a second key from someone other than its proposer", async () => {
    // A role band in another currency states no figure here, so its ceiling is the largest place minimum.
    const usd = withOffer(fixtureBoard(), "o3", (o) => ({ ...o, parts: o.parts.map((p) => (p.kind === "role" ? { ...p, band: { amount: 3000, currency: "USD", per: "month" as const } } : p)) }));
    const pend = (by: string): BoardRead => ({ ...usd, facts: usd.facts.map((f) => (f.offerId === "o3" ? { ...f, pending: { "o3-role": { valueMinor: 8_000_000, by } } } : f)) });
    let box = card("o3", pend("u-you")).querySelector('[data-crowdpool-part-value="o3-role"]') as HTMLElement;
    expect(box.getAttribute("data-second-key")).toBe("yes");
    expect(box.querySelector('[data-crowdpool-part-value-pending="yours"]')).toBeTruthy();
    expect(box.querySelector("[data-crowdpool-part-value-second-key]")).toBeNull();
    cleanup();
    box = card("o3", pend("u-other")).querySelector('[data-crowdpool-part-value="o3-role"]') as HTMLElement;
    fireEvent.click(box.querySelector("[data-crowdpool-part-value-second-key]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.body).toEqual({ valueMinor: 8_000_000, secondKey: true });
  });
});

describe("R55 and the live test's card findings (22 Dec 2026)", () => {
  const card = (id: string, b: BoardRead) => {
    room(b, "offers");
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    return document.querySelector(`[data-crowdpool-offer="${id}"]`) as HTMLElement;
  };
  const withOffer = (b: BoardRead, id: string, change: (o: Offer) => Offer): BoardRead => ({ ...b, offers: b.offers.map((o) => (o.id === id ? change(o) : o)) });
  const partsOf = (c: HTMLElement) => Array.from(c.querySelectorAll("[data-crowdpool-offer-parts] li")).map((li) => li.textContent ?? "");
  /** o3's role with no listed pay, at the person's own figure. */
  const byFigure = (over: Record<string, unknown> = {}) =>
    withOffer(fixtureBoard(), "o3", (o) => ({ ...o, parts: o.parts.map((p) => (p.kind === "role" ? { ...p, band: null, statedValueMinor: 9_000_000, ...over } : p)) }));

  it("a role at the person's figure says whose figure it is, and one steward agrees it up to that figure", async () => {
    const c = card("o3", byFigure());
    expect(partsOf(c).find((x) => x.includes("% for "))).toMatch(/as the person states it · awaiting valuation$/);
    const box = c.querySelector('[data-crowdpool-part-value="o3-role"]') as HTMLElement;
    expect([box.getAttribute("data-second-key"), box.getAttribute("data-ceiling")]).toEqual(["no", "9000000"]);
    fireEvent.change(box.querySelector("[data-crowdpool-part-value-input]")!, { target: { value: "85000" } });
    fireEvent.click(box.querySelector("[data-crowdpool-part-value-press]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.body).toEqual({ valueMinor: 8_500_000 });
  });

  it("once agreed the line says so, and a role priced by its card says neither", () => {
    expect(partsOf(card("o3", byFigure({ agreedValueMinor: 8_500_000, agreedBy: "st-1" }))).find((x) => x.includes("% for "))).toMatch(/, agreed$/);
    cleanup();
    expect(partsOf(card("o3", fixtureBoard())).find((x) => x.includes("% for "))).not.toMatch(/agreed|states it/);
  });

  it("L6: an offer whose parts await valuation never says it passes every check", () => {
    const check = (b: BoardRead) => card("o3", b).querySelector("[data-crowdpool-offer-check]") as HTMLElement;
    const waiting = check(byFigure());
    expect(waiting.getAttribute("data-crowdpool-offer-check")).toBe("valuation");
    expect(waiting.textContent).toBe("Passes the checks for sending. Agree the values above to shortlist it.");
    cleanup();
    const settled = withOffer(byFigure({ agreedValueMinor: 9_000_000, agreedBy: "st-1" }), "o3", (o) => ({ ...o, parts: o.parts.filter((p) => p.kind === "role" || p.kind === "cash") }));
    expect(check(settled).textContent).toBe("Passes every check.");
  });

  it("L5: know-how reads by the members' own word, with no count", () => {
    const c = card("o3", withOffer(fixtureBoard(), "o3", (o) => ({ ...o, parts: o.parts.map((p) => (p.id === "o3-goods" ? { ...p, kind: "knowledge" as const, unit: "permaculture design" } as Offer["parts"][number] : p)) })));
    expect(partsOf(c).some((x) => x.startsWith("Know-how (permaculture design): "))).toBe(true);
    expect(partsOf(c).some((x) => x.includes("Knowledge"))).toBe(false);
  });
});

describe("R23: lots from the masterplan", () => {
  it("no masterplan: the room says so and offers the map's upload", async () => {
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
  it("a drafted lot waits apart, off the lot table, until a steward confirms it", async () => {
    room(fixtureBoard(), "lots");
    expect(document.querySelector('[data-crowdpool-draft-lot="a4"]')).toBeTruthy();
    expect(document.querySelector('[data-crowdpool-lot="a4"]')).toBeNull();
    fireEvent.click(document.querySelector("[data-crowdpool-confirm-lots]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/lots/confirm");
    expect(posts()[0]!.body).toEqual({ campaignId: "camp", lotIds: ["a4"] });
  });
  it("the CSV's dry run is the contract's own reading, and a file with a problem keeps nothing", async () => {
    room(fixtureBoard(), "lots");
    const input = document.querySelector("[data-crowdpool-import-file]") as HTMLInputElement;
    const bad = "lot,category,category_minimum\nE1,Category E,two hundred thousand\n";
    fireEvent.change(input, { target: { files: [new File([bad], "lots.csv", { type: "text/csv" })] } });
    await waitFor(() => expect(document.querySelector('[data-crowdpool-dry-run="problems"]')).toBeTruthy());
    expect((document.querySelector("[data-crowdpool-import-keep]") as HTMLButtonElement).disabled).toBe(true);
    const good = "lot,category,category_minimum,lot_minimum\nE1,Category E,200000,\nE2,Category E,200000,250000\n";
    fireEvent.change(input, { target: { files: [new File([good], "lots.csv", { type: "text/csv" })] } });
    await waitFor(() => expect(document.querySelector('[data-crowdpool-dry-run="clean"]')).toBeTruthy());
    fireEvent.click(document.querySelector("[data-crowdpool-import-keep]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/campaigns/camp/lots/import");
    expect(posts()[0]!.url).not.toContain("dryRun");
    expect(posts()[0]!.body).toEqual({ csv: good });
  });
  it("v1.2.2: an amount with a thousands separator makes a ragged row, and the file keeps nothing", async () => {
    room(fixtureBoard(), "lots");
    const input = document.querySelector("[data-crowdpool-import-file]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["lot,category,category_minimum\nE1,Category E,200,000\n"], "lots.csv", { type: "text/csv" })] } });
    await waitFor(() => expect(document.querySelector('[data-crowdpool-dry-problem="BAD_ROW"]')).toBeTruthy());
    expect((document.querySelector("[data-crowdpool-import-keep]") as HTMLButtonElement).disabled).toBe(true);
  });
  it("a minimum under 1,000 is flagged before anything is kept, and the steward decides", async () => {
    room(fixtureBoard(), "lots");
    const input = document.querySelector("[data-crowdpool-import-file]") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["lot,category,category_minimum\nE1,Category E,200\n"], "lots.csv", { type: "text/csv" })] } });
    await waitFor(() => expect(document.querySelector('[data-crowdpool-dry-run="clean"]')).toBeTruthy());
    expect(document.querySelector("[data-crowdpool-dry-low]")!.textContent).toContain("Category E");
    expect((document.querySelector("[data-crowdpool-import-keep]") as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    room(fixtureBoard(), "lots");
    fireEvent.change(document.querySelector("[data-crowdpool-import-file]")!, { target: { files: [new File(["lot,category,category_minimum\nE1,Category E,200000\n"], "lots.csv", { type: "text/csv" })] } });
    await waitFor(() => expect(document.querySelector('[data-crowdpool-dry-run="clean"]')).toBeTruthy());
    expect(document.querySelector("[data-crowdpool-dry-low]")).toBeNull();
  });
});

describe("K35 (fix wave 4): what a steward reads when a record or a value moved", () => {
  const withDiffers = (id: string, names: unknown): BoardRead => {
    const b = fixtureBoard();
    return { ...b, deliveries: b.deliveries!.map((d) => (d.id === id ? { ...d, moneyInDiffers: names as string[] } : d)) };
  };
  it("K35 d: a delivery money in answered with its first record names what differed, and says the first record's figures stand", () => {
    room(withDiffers("d3", ["amountMinor", "receivedOn", "rate"]), "deliveries");
    const lines = document.querySelectorAll("[data-crowdpool-delivery-differs]");
    expect(lines.length).toBe(1);
    const line = document.querySelector('[data-crowdpool-delivery="d3"] [data-crowdpool-delivery-differs]')!;
    expect(line.getAttribute("data-crowdpool-delivery-differs")).toBe("amountMinor receivedOn rate");
    expect(line.textContent).toContain("A later ask for it differed in the amount, the day it arrived, and the token rate.");
    expect(line.textContent).toContain("The first record's figures stand: this delivery counts them and earns its village equity by them");
  });
  it("K35 d: nothing differed, an empty list or a field that is not a list says nothing; a name with no words is kept, never dropped", () => {
    for (const names of [undefined, null, [], "amountMinor", [""]]) {
      room(withDiffers("d3", names), "deliveries");
      expect(document.querySelector("[data-crowdpool-delivery-differs]")).toBeNull();
      cleanup();
    }
    room(withDiffers("d3", ["rate", "channel"]), "deliveries");
    const line = document.querySelector("[data-crowdpool-delivery-differs]")!;
    expect(line.getAttribute("data-crowdpool-delivery-differs")).toBe("rate channel");
    expect(line.textContent).toContain("differed in the token rate and a fact named channel.");
    // Money in's own order, whatever order the list arrives in.
    expect(differsOf({ moneyInDiffers: ["rate", "kind", "receivedOn"] })).toEqual({ known: ["kind", "receivedOn", "rate"], other: [] });
  });

  const offerCard = (id: string, b: BoardRead = fixtureBoard()) => {
    room(b, "offers");
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    return document.querySelector(`[data-crowdpool-offer="${id}"]`) as HTMLElement;
  };
  const withParts = (id: string, add: Offer["parts"]): BoardRead => {
    const b = fixtureBoard();
    return { ...b, offers: b.offers.map((o) => (o.id === id ? { ...o, parts: [...o.parts, ...add] } : o)) };
  };
  const lineOf = (press: Element) => press.closest("[data-kit-act]")!.querySelector(".kit-oneline")!.textContent!;
  const toldOf = (press: Element) => {
    const act = press.closest("[data-kit-act]")!;
    fireEvent.click(act.querySelector(".kit-more")!);
    return act.querySelector("[data-kit-tells]")!.textContent!;
  };

  it("K35 a: OFFER_CHANGED reads in words; before the confirm, a value that changes says the person is emailed and reads the offer again", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    // K55: in the room OFFER_CHANGED answers a steward's own press on an offer that changed since the page showed it.
    expect(w.pressRefused("OFFER_CHANGED", null)).toBe("This offer changed since this page showed it, so nothing was done. It is shown again as it stands now, and what you typed is kept.");
    expect(beforeConfirm("accepted")).toBe(true);
    expect(beforeConfirm("confirmed")).toBe(false);
    const box = offerCard("o3").querySelector('[data-crowdpool-part-value="o3-goods"]')!;
    const agree = box.querySelector("[data-crowdpool-part-value-press]")!;
    expect(lineOf(agree)).toContain("Sets the part's value. The person is emailed.");
    expect(toldOf(agree)).toContain("A yes they give on the offer as they read it before is refused, and they read it again.");
  });
  it("K35 a: a proposal alone changes nothing counted, so it tells nobody until its second key, which tells the person", () => {
    const usd = fixtureBoard();
    const b: BoardRead = { ...usd, offers: usd.offers.map((o) => (o.id === "o3" ? { ...o, parts: o.parts.map((p) => (p.kind === "role" ? { ...p, band: { amount: 3000, currency: "USD", per: "month" as const } } : p)) } : o)) };
    let box = offerCard("o3", b).querySelector('[data-crowdpool-part-value="o3-role"]')!;
    expect(lineOf(box.querySelector("[data-crowdpool-part-value-press]")!)).toContain("Nobody is told.");
    cleanup();
    const pend: BoardRead = { ...b, facts: b.facts.map((f) => (f.offerId === "o3" ? { ...f, pending: { "o3-role": { valueMinor: 8_000_000, by: "u-other" } } } : f)) };
    box = offerCard("o3", pend).querySelector('[data-crowdpool-part-value="o3-role"]')!;
    expect(lineOf(box.querySelector("[data-crowdpool-part-value-second-key]")!)).toContain("Agrees the proposed figure. The person is emailed.");
  });

  it("K35 b: an add-on is valued, then answered; accept stays shut while its value awaits a steward", () => {
    const card = offerCard("o6", withParts("o6", [goods(5_000, { id: "o6-addon", unit: "solar panels", addOn: "pending" })]));
    const addOn = card.querySelector('[data-crowdpool-addon="o6-addon"]') as HTMLElement;
    expect(addOn.getAttribute("data-awaits")).toBe("yes");
    expect(addOn.querySelector('[data-crowdpool-addon-awaits="o6-addon"]')!.textContent).toBe("Agree its value first. An add-on is accepted only once its value is agreed.");
    expect((addOn.querySelector('[data-crowdpool-addon-press="accepted"]') as HTMLButtonElement).disabled).toBe(true);
    expect((addOn.querySelector('[data-crowdpool-addon-press="declined"]') as HTMLButtonElement).disabled).toBe(false);
    // Accepted, the offer is past acceptance: only the add-on is valued here, and o6's core parts are not.
    const values = Array.from(card.querySelectorAll("[data-crowdpool-part-value]")).map((e) => e.getAttribute("data-crowdpool-part-value"));
    expect(values).toEqual(["o6-addon"]);
    // Before the confirm, an answer moves the value version, so a yes on what was read before is refused; and the person
    // is emailed the answer (ENGINE's add-on-answered, FLOW's letter at 5eae769b).
    const decline = addOn.querySelector('[data-crowdpool-addon-press="declined"]')!;
    expect(lineOf(decline)).toBe("Declines the add-on. The person is emailed. more");
    const tells = toldOf(decline);
    expect(tells).toContain("a yes the person gives on the offer as they read it before is refused, and they read it again.");
    expect(tells).toContain("The person who made the offer is emailed the answer.");
    expect(tells).not.toContain("Nobody is told");
  });
  it("K35 b: valued, accept is open and sends ENGINE's add-on answer; decline sends its own", async () => {
    const agreed = goods(5_000, { id: "o6-addon", unit: "solar panels", addOn: "pending", agreedValueMinor: EUR(4_000), agreedBy: "u-steward" });
    const card = offerCard("o6", withParts("o6", [agreed]));
    const addOn = card.querySelector('[data-crowdpool-addon="o6-addon"]') as HTMLElement;
    expect(addOn.getAttribute("data-awaits")).toBe("no");
    expect(addOn.querySelector("[data-crowdpool-addon-awaits]")).toBeNull();
    fireEvent.click(addOn.querySelector('[data-crowdpool-addon-press="accepted"]')!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/offers/o6/parts/o6-addon/agree");
    expect(posts()[0]!.body).toEqual({ addOn: "accepted" });
    fireEvent.click(addOn.querySelector('[data-crowdpool-addon-press="declined"]')!);
    await waitFor(() => expect(posts().length).toBe(2));
    expect(posts()[1]!.body).toEqual({ addOn: "declined" });
  });
  it("K35 b: a cash add-on and a role priced by its card never wait for a valuation", () => {
    const b = withParts("o6", [cash(1_000, { id: "o6-addcash", addOn: "pending" }), role({ id: "o6-addrole", commitmentPct: 20, addOn: "pending" }), goods(5_000, { id: "o6-addon", addOn: "pending" })]);
    const o6 = b.offers.find((o) => o.id === "o6")!;
    expect(addOnAwaitsValuation(o6, "o6-addcash", b.settings, b.table)).toBe(false);
    expect(addOnAwaitsValuation(o6, "o6-addrole", b.settings, b.table)).toBe(false);
    expect(addOnAwaitsValuation(o6, "o6-addon", b.settings, b.table)).toBe(true);
    const card = offerCard("o6", b);
    expect((card.querySelector('[data-crowdpool-addon="o6-addcash"] [data-crowdpool-addon-press="accepted"]') as HTMLButtonElement).disabled).toBe(false);
    expect((card.querySelector('[data-crowdpool-addon="o6-addrole"] [data-crowdpool-addon-press="accepted"]') as HTMLButtonElement).disabled).toBe(false);
  });
  it("K35 b: a refused accept says VALUE_NOT_AGREED for the add-on, and an offer that would not pass names its reasons", async () => {
    const agreed = goods(5_000, { id: "o6-addon", unit: "solar panels", addOn: "pending", agreedValueMinor: EUR(4_000), agreedBy: "u-steward" });
    answering((u, m) => m === "POST" && u.endsWith("/parts/o6-addon/agree"), 409, { error: "VALUE_NOT_AGREED", parts: ["o6-addon"] });
    let addOn = offerCard("o6", withParts("o6", [agreed])).querySelector('[data-crowdpool-addon="o6-addon"]') as HTMLElement;
    fireEvent.click(addOn.querySelector('[data-crowdpool-addon-press="accepted"]')!);
    await waitFor(() => expect(addOn.querySelector('[role="alert"]')).toBeTruthy());
    expect(addOn.querySelector('[role="alert"]')!.textContent).toBe("The add-on was not accepted: its value is still to be agreed. Agree its value above first. An add-on is accepted only once its value is agreed, so nothing is ever locked unvalued.");
    cleanup();
    vi.unstubAllGlobals();
    answering((u, m) => m === "POST" && u.endsWith("/parts/o6-addon/agree"), 422, { error: "OFFER_REFUSED", codes: ["CASH_NEEDS_ROLE"] });
    addOn = offerCard("o6", withParts("o6", [agreed])).querySelector('[data-crowdpool-addon="o6-addon"]') as HTMLElement;
    fireEvent.click(addOn.querySelector('[data-crowdpool-addon-press="accepted"]')!);
    await waitFor(() => expect(addOn.querySelector('[role="alert"]')).toBeTruthy());
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    expect(addOn.querySelector('[role="alert"]')!.textContent).toBe(`The offer would not pass with this add-on, so it was not accepted: ${w.refusal.CASH_NEEDS_ROLE}`);
  });
  it("K35 b: after the confirm, the add-on is still valued and answered, its answer is emailed, and no yes goes stale", () => {
    const card = offerCard("o7", withParts("o7", [goods(5_000, { id: "o7-addon", unit: "solar panels", addOn: "pending" })]));
    expect(Array.from(card.querySelectorAll("[data-crowdpool-part-value]")).map((e) => e.getAttribute("data-crowdpool-part-value"))).toEqual(["o7-addon"]);
    const addOn = card.querySelector('[data-crowdpool-addon="o7-addon"]')!;
    const accept = addOn.querySelector('[data-crowdpool-addon-press="accepted"]')!;
    expect(lineOf(accept)).toBe("Accepts the add-on. The person is emailed. more");
    // After the confirm the answer is still emailed, and no yes is left to go stale.
    const tells = toldOf(accept);
    expect(tells).toContain("The person who made the offer is emailed the answer.");
    expect(tells).not.toContain("is refused");
    expect(lineOf(card.querySelector('[data-crowdpool-part-value="o7-addon"] [data-crowdpool-part-value-press]')!)).toContain("Sets the part's value. Nobody is told.");
  });
});

describe("round 4: money in's state on each delivery, and a busy issue (the coordinator, FLOW c641b6ea)", () => {
  const withRow = (id: string, over: Partial<DeliveryRow>, you = "u-other"): BoardRead => {
    const b = fixtureBoard();
    return { ...b, you: { id: you }, deliveries: b.deliveries!.map((d) => (d.id === id ? { ...d, ...over } : d)) };
  };
  const statusOf = () => document.querySelector('[data-crowdpool-delivery="d3"] [data-crowdpool-delivery-money-in-status]');
  it("each of money in's states reads in words on its delivery; one with no words is said as sent; none says nothing", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const states = ["awaiting_holder_yes", "awaiting_signoff", "in_notice", "held", "signed_off", "issued", "reversed", "disowned", "declined"] as const;
    const seen = new Set<string>();
    for (const state of states) {
      room(withRow("d3", { moneyInStatus: state }), "deliveries");
      expect(statusOf()!.getAttribute("data-crowdpool-delivery-money-in-status")).toBe(state);
      expect(statusOf()!.textContent).toBe(`Money in: ${w.moneyInState[state]}.`);
      seen.add(statusOf()!.textContent!);
      cleanup();
    }
    expect(seen.size).toBe(states.length);
    room(withRow("d3", { moneyInStatus: "awaiting_holder_yes" }), "deliveries");
    expect(statusOf()!.textContent).toBe("Money in: recorded, waiting for the person's yes.");
    cleanup();
    room(withRow("d3", { moneyInStatus: "held" }), "deliveries");
    expect(statusOf()!.textContent).toBe("Money in: signed off and held.");
    cleanup();
    room(withRow("d3", { moneyInStatus: "frozen" }), "deliveries");
    expect(statusOf()!.textContent).toBe("Money in: a state named frozen.");
    cleanup();
    for (const none of [null, undefined, ""]) {
      room(withRow("d3", { moneyInStatus: none }), "deliveries");
      expect(statusOf()).toBeNull();
      cleanup();
    }
  });
  it("signed off and not issued: Issue it now asks FLOW's second-key route again, and busy says the key is in, never refused", async () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    for (const [over, shown] of [
      [{ secondKeyBy: "u-second", moneyInStatus: "held" }, false],
      [{ secondKeyBy: null, moneyInStatus: "signed_off" }, false],
      [{ secondKeyBy: "u-second", moneyInStatus: "signed_off", issuedAt: "2026-12-12T15:00:00.000Z" }, false],
      [{ secondKeyBy: "u-second", moneyInStatus: "signed_off" }, true],
    ] as Array<[Partial<DeliveryRow>, boolean]>) {
      room(withRow("d3", over), "deliveries");
      expect(!!document.querySelector('[data-crowdpool-delivery-issue-again="d3"]')).toBe(shown);
      cleanup();
    }
    answering((u, m) => m === "POST" && u.endsWith("/deliveries/d3/second-key"), 503, { error: "MONEY_IN_REFUSED", moneyInCode: "busy" });
    room(withRow("d3", { secondKeyBy: "u-second", moneyInStatus: "signed_off" }), "deliveries");
    fireEvent.click(document.querySelector('[data-crowdpool-delivery-issue-again="d3"]')!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/deliveries/d3/second-key");
    const d3 = document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
    await waitFor(() => expect(within(d3).getByText(w.issueBusy)).toBeTruthy());
    expect(w.issueBusy).toBe("Your key is in. The village equity is being issued; press again if it does not show in a minute.");
    expect(within(d3).getByText(w.issueBusy).getAttribute("role")).toBe("status");
    expect(d3.textContent).not.toContain("refused the second key");
  });
  it("the second key's slip reads busy as a key that is in: no refusal, and the read-back says it is issuing", async () => {
    answering((u, m) => m === "POST" && u.endsWith("/deliveries/d3/second-key"), 503, { error: "MONEY_IN_REFUSED", moneyInCode: "busy" });
    answering((u, m) => m === "GET" && u.endsWith("/campaigns/camp/deliveries"), 200, { deliveries: fixtureDeliveries().map((d) => (d.id === "d3" ? { ...d, secondKeyBy: "u-other", moneyInStatus: "signed_off" } : d)) });
    room(withRow("d3", {}), "deliveries");
    const d3 = document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
    fireEvent.click(d3.querySelector('[data-crowdpool-delivery-open="second-key"]')!);
    fireEvent.click(d3.querySelector("[data-kit-slip-press]")!);
    fireEvent.click(d3.querySelector("[data-kit-slip-confirm] button")!);
    await waitFor(() => expect(d3.querySelector('[data-kit-slip-part="record"]')).toBeTruthy());
    expect(d3.querySelector("[data-kit-slip-refused]")).toBeNull();
    expect(d3.querySelector('[data-kit-slip-part="record"]')!.textContent).toContain("Its village equity is being issued. If it does not show in a minute, press Issue it now.");
  });
  it("a money in refusal that is not busy still reads as a refusal in the slip", async () => {
    answering((u, m) => m === "POST" && u.endsWith("/deliveries/d3/second-key"), 409, { error: "MONEY_IN_REFUSED", moneyInCode: "signoff_self" });
    room(withRow("d3", {}), "deliveries");
    const d3 = document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
    fireEvent.click(d3.querySelector('[data-crowdpool-delivery-open="second-key"]')!);
    fireEvent.click(d3.querySelector("[data-kit-slip-press]")!);
    fireEvent.click(d3.querySelector("[data-kit-slip-confirm] button")!);
    await waitFor(() => expect(d3.querySelector("[data-kit-slip-refused]")).toBeTruthy());
    expect(d3.querySelector("[data-kit-slip-refused]")!.textContent).toBe("Money in refused the second key. Nothing issued.");
    expect(d3.querySelector('[data-kit-slip-part="record"]')).toBeNull();
  });
});

describe("the coordinator's walk 2 (W11): the zone by its place, and a part link lands on the part", () => {
  it("the village's zone is named by its place, never its database name, in the room's line and in every moment", () => {
    expect(zonePlace("America/Costa_Rica")).toBe("Costa Rica");
    expect(zonePlace("America/Argentina/Buenos_Aires")).toBe("Buenos Aires");
    expect(zonePlace("UTC")).toBe("UTC");
    const at = whenText("2026-12-12T15:00:00.000Z", "America/Costa_Rica");
    expect(at.endsWith("(Costa Rica)")).toBe(true);
    expect(at).not.toContain("America/");
    room(fixtureBoard(), "shortlist");
    const line = document.querySelector('[data-crowdpool-zone="village"]')!;
    expect(line.textContent).toBe("Every date and time here is in Lisbon time, the village's zone.");
    expect(document.querySelector("[data-crowdpool-board]")!.textContent).not.toContain("Europe/Lisbon");
  });
  it("a part link, and a tally that opens a part, focus that part's heading; an anchor of its own still wins", async () => {
    room(fixtureBoard(), "shortlist");
    const link = (part: string) => document.querySelector(`[data-kit-rooms] a[href$="part=${part}"]`) as HTMLElement;
    fireEvent.click(link("deliveries"));
    await waitFor(() => expect(document.activeElement?.id).toBe("cp-deliveries-h"));
    fireEvent.click(link("lots"));
    await waitFor(() => expect(document.activeElement?.id).toBe("cp-lots-h"));
    fireEvent.click(link("settings"));
    await waitFor(() => expect(document.activeElement?.id).toBe("cp-settings-h"));
    // A tally opens the shortlist, and lands on its heading.
    fireEvent.click(document.querySelector('[data-crowdpool-tally-line="shortlisted"]')!.closest(".kit-tile-door")!);
    await waitFor(() => expect(document.activeElement?.id).toBe("cp-shortlist-h"));
    // The currency's door names its own field, which takes focus instead of the heading.
    cleanup();
    const b = fixtureBoard();
    room({ ...b, settings: { ...b.settings, currency: "" } }, "shortlist");
    const door = within(document.querySelector("[data-crowdpool-no-currency]") as HTMLElement).getByRole("button");
    fireEvent.click(door);
    await waitFor(() => expect(document.activeElement?.id).toBe("cp-field-currency"));
  });
});

describe("K36 c: a delivery money in reversed (FLOW 83b73a1e)", () => {
  const withRow = (id: string, over: Partial<DeliveryRow>, you = "u-other"): BoardRead => {
    const b = fixtureBoard();
    return { ...b, you: { id: you }, deliveries: b.deliveries!.map((d) => (d.id === id ? { ...d, ...over } : d)) };
  };
  const d3 = () => document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
  it("reversed before it issued: the hold says nothing issues for it, its units are no longer owed, and money in's state is plain", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const unknown = w.holdOf("no-such-hold");
    room(withRow("d3", { holds: ["reversed"], moneyInStatus: "reversed" }), "deliveries");
    const hold = d3().querySelector('[data-crowdpool-hold="reversed"]')!;
    expect(hold.textContent).toBe("Money in reversed it, so nothing issues for it");
    expect(d3().textContent).not.toContain(unknown);
    const units = d3().querySelector("[data-crowdpool-delivery-tokens]")!.textContent!;
    expect(units).toBe(`30,000 village equity: arrived ${w.day("2026-11-15")}, then reversed in money in`);
    expect(units).not.toContain("owed");
    expect(d3().querySelector("[data-crowdpool-delivery-money-in-status]")!.textContent).toBe("Money in: reversed.");
    expect(d3().querySelector("[data-crowdpool-delivery-chip]")!.textContent).toBe("Reversed in money in");
    cleanup();
    // With no arrival day, the figure still says reversed and never owed.
    room(withRow("d3", { holds: ["reversed"], moneyInStatus: null, receivedOn: null }), "deliveries");
    expect(d3().querySelector("[data-crowdpool-delivery-tokens]")!.textContent).toBe("30,000 village equity: reversed in money in");
  });
  it("issued, then reversed: the hold says its units were taken back or stand as a debt, and the figure keeps its issue time", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const issuedAt = "2026-11-20T15:00:00.000Z";
    room(withRow("d3", { holds: ["reversed"], moneyInStatus: "reversed", secondKeyBy: "u-second", issued: true, issuedAt }), "deliveries");
    expect(d3().querySelector('[data-crowdpool-hold="reversed"]')!.textContent).toBe("Money in reversed it after it issued: its units were taken back, or stand as a debt");
    expect(d3().querySelector("[data-crowdpool-delivery-tokens]")!.textContent).toBe(`30,000 village equity: arrived ${w.day("2026-11-15")}, issued ${whenText(issuedAt, "Europe/Lisbon", w.locale)}, then reversed in money in`);
    expect(w.holdOf("reversed", true)).not.toBe(w.holdOf("reversed"));
    for (const words of [w.holdOf("reversed"), w.holdOf("reversed", true)]) expect(words).not.toBe(w.holdOf("no-such-hold"));
  });
  it("a reversed record is offered no second key and no decline, whoever reads it; one money in has not reversed still is", () => {
    // The control: the same row, not reversed, offers the second key and money in's decline.
    room(withRow("d3", {}), "deliveries");
    expect(d3().querySelector('[data-crowdpool-delivery-open="second-key"]')).toBeTruthy();
    expect(d3().querySelector('[data-crowdpool-delivery-open="decline"]')).toBeTruthy();
    expect(d3().querySelector("[data-crowdpool-delivery-chip]")!.textContent).toBe("Waiting for a second key");
    cleanup();
    for (const over of [{ holds: ["reversed"], moneyInStatus: "reversed" }, { holds: ["awaiting-money-in"], moneyInStatus: "reversed" }, { holds: ["reversed"], moneyInStatus: null }] as Array<Partial<DeliveryRow>>) {
      for (const you of ["u-other", "u-you"]) {
        room(withRow("d3", over, you), "deliveries");
        expect(d3().querySelector('[data-crowdpool-delivery-open="second-key"]')).toBeNull();
        expect(d3().querySelector("[data-crowdpool-second-key-refused]")).toBeNull();
        expect(d3().querySelector('[data-crowdpool-delivery-open="decline"]')).toBeNull();
        expect(d3().querySelector('[data-crowdpool-money-in-reverse="mi-3"]')).toBeTruthy();
        cleanup();
      }
    }
  });
  it("reversed is FLOW's hold or money in's own state, and nothing else", () => {
    expect(isReversed({ holds: [], moneyInStatus: null })).toBe(false);
    expect(isReversed({ holds: ["awaiting-money-in"], moneyInStatus: "signed_off" })).toBe(false);
    expect(isReversed({ holds: ["reversed"], moneyInStatus: null })).toBe(true);
    expect(isReversed({ holds: [], moneyInStatus: "reversed" })).toBe(true);
    expect(isReversed({ holds: ["Reversed"], moneyInStatus: "issued" })).toBe(false);
  });
});

describe("K36 b: a value on an accepted offer is changed, never emptied (ENGINE 9546d8fe)", () => {
  it("ENGINE's VALUE_REQUIRED_AFTER_ACCEPT reads in words of its own: changed to another figure, never emptied, and nothing changed", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const said = w.pressRefused("VALUE_REQUIRED_AFTER_ACCEPT", null);
    expect(said).toBe("This offer is accepted, so a value it counts can be changed to another figure above 0, and never emptied or set to 0: the person's yes needs every part valued. Nothing changed.");
    expect(said).not.toBe(w.pressRefused("A_CODE_NO_ROUTE_ANSWERS", null));
    expect(said).not.toBe(w.pressRefused("VALUE_LOCKED_AT_CONFIRM", null));
  });
  it("an accepted offer with a counted part left unvalued offers its value box and says the yes waits; a valued part, and a confirmed offer, do not", async () => {
    const offerCard = (id: string, b: BoardRead) => {
      room(b, "offers");
      fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
      return document.querySelector(`[data-crowdpool-offer="${id}"]`) as HTMLElement;
    };
    const withPart = (part: Offer["parts"][number], state?: Offer["state"]): BoardRead => {
      const b = fixtureBoard();
      return { ...b, offers: b.offers.map((o) => (o.id === "o6" ? { ...o, state: state ?? o.state, parts: [...o.parts, part] } : o)) };
    };
    // The race ENGINE and the coordinator name: o6 is accepted, and a counted goods part has no agreed value.
    let card = offerCard("o6", withPart(goods(5_000, { id: "o6-goods", unit: "solar panels" })));
    expect(card.querySelector('[data-crowdpool-value-awaits-after-accept="o6-goods"]')!.textContent).toBe("Accepted with no agreed value on this part. The person's yes waits until a steward agrees it.");
    expect((card.querySelector('[data-crowdpool-value-agreement="o6"]') as HTMLDetailsElement).open).toBe(true);
    expect(card.querySelector('[data-crowdpool-part-value-input="o6-role"]')).toBeNull();
    fireEvent.change(card.querySelector('[data-crowdpool-part-value-input="o6-goods"]')!, { target: { value: "4000" } });
    fireEvent.click(card.querySelector('[data-crowdpool-part-value-press="o6-goods"]')!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/offers/o6/parts/o6-goods/agree");
    expect(posts()[0]!.body).toEqual({ valueMinor: EUR(4_000) });
    cleanup();
    // Valued, it has no box: the room offers a box after acceptance only where the yes waits on it.
    card = offerCard("o6", withPart(goods(5_000, { id: "o6-goods", unit: "solar panels", agreedValueMinor: EUR(4_000), agreedBy: "u-steward" })));
    expect(card.querySelector('[data-crowdpool-value-awaits-after-accept="o6-goods"]')).toBeNull();
    expect(card.querySelector('[data-crowdpool-part-value-input="o6-goods"]')).toBeNull();
    cleanup();
    // Past the confirm the values hold (K32), so a confirmed offer offers no box for it either.
    card = offerCard("o6", withPart(goods(5_000, { id: "o6-goods", unit: "solar panels" }), "confirmed"));
    expect(card.querySelector('[data-crowdpool-value-awaits-after-accept="o6-goods"]')).toBeNull();
    expect(card.querySelector('[data-crowdpool-part-value-input="o6-goods"]')).toBeNull();
  });
});

describe("fix wave 5, the coordinator's walk 3 as Sol (W17 to W20)", () => {
  const offersCard = (id: string, b: BoardRead) => {
    room(b, "offers");
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    return document.querySelector(`[data-crowdpool-offer="${id}"]`) as HTMLElement;
  };
  const withFacts = (id: string, over: Partial<BoardRead["facts"][number]>): BoardRead => {
    const b = fixtureBoard();
    return { ...b, facts: b.facts.map((f) => (f.offerId === id ? { ...f, ...over } : f)) };
  };
  const at = (iso: string) => `${iso}T15:00:00.000Z`;

  it("W17: a steward reads the maker by their account's name, whatever the person chose for the public list", () => {
    const self = { ref: "self", name: null, userId: "u-mira" };
    // The maker typed no name for themselves (the public list hides it); the account's name is the steward's.
    expect(stewardPeopleOf({ holders: [self as never], names: { maker: " Mira ", holders: [{ ref: "self", name: null, accountName: "Mira" }] } }).people[0]!.name).toBe("Mira");
    expect(stewardPeopleOf({ holders: [self as never], names: { maker: "Mira" } }).people[0]!.name).toBe("Mira");
    // A name the maker typed for a holder wins; a holder with none reads by their account's name.
    expect(stewardPeopleOf({ holders: [{ ref: "self", name: "Mira R.", userId: "u-mira" } as never], names: { maker: "Mira" } }).people[0]!.name).toBe("Mira R.");
    expect(stewardPeopleOf({ holders: [{ ref: "h2", name: null, userId: "u-tom" } as never], names: { maker: null, holders: [{ ref: "h2", name: null, accountName: "Tomas" }] } }).people[0]!.name).toBe("Tomas");
    // Nothing served: no name, never an invented one.
    expect(stewardPeopleOf({ holders: [self as never] }).people[0]!.name).toBeNull();
    expect(stewardPeopleOf({ holders: [self as never], names: { maker: "  " } }).maker).toBeNull();
    // The contact is the maker's address, once ENGINE serves it.
    expect(stewardPeopleOf({ holders: [], names: { maker: "Mira", makerEmail: " mira@village.test " } }).email).toBe("mira@village.test");
    expect(stewardPeopleOf({ holders: [], names: { maker: "Mira" } }).email).toBeNull();
    // On the room's read, an offer whose holders have no name reads by its maker, so "Shortlist and tell" names them.
    const engine = fixtureEngineBoard();
    const o6 = engine.offers.find((s) => s.offer.id === "o6")!;
    const nameless = { ...engine, offers: engine.offers.map((s) => (s.offer.id === "o6" ? { ...o6, holders: o6.holders.map((h) => ({ ...h, name: null })), names: { maker: "Mira", makerEmail: "mira@village.test" } } : s)) };
    const read = roomReadOf(fixtureCampaignRead(), nameless, { deliveries: null, youId: null, variables: null, cashTokens: null, now: new Date("2026-12-14T12:00:00.000Z") });
    expect(read.facts.find((f) => f.offerId === "o6")!.names).toEqual(["Mira"]);
    expect(read.facts.find((f) => f.offerId === "o6")!.maker).toBe("Mira");
    expect(read.facts.find((f) => f.offerId === "o6")!.makerEmail).toBe("mira@village.test");
    const bare = { ...engine, offers: engine.offers.map((s) => (s.offer.id === "o6" ? { ...o6, holders: o6.holders.map((h) => ({ ...h, name: null })), names: undefined } : s)) };
    expect(roomReadOf(fixtureCampaignRead(), bare, { deliveries: null, youId: null, variables: null, cashTokens: null, now: new Date("2026-12-14T12:00:00.000Z") }).facts.find((f) => f.offerId === "o6")!.names).toEqual([]);
  });

  it("W17: the offer's card names its maker and shows their address once it is served", () => {
    let card = offersCard("o6", withFacts("o6", { names: ["Mira"], maker: "Mira", makerEmail: "mira@village.test" }));
    expect(card.querySelector("p.font-semibold")!.textContent).toBe("Mira");
    expect(card.querySelector("[data-crowdpool-offer-contact]")!.textContent).toBe("Their address: mira@village.test");
    cleanup();
    card = offersCard("o6", withFacts("o6", { makerEmail: null }));
    expect(card.querySelector("[data-crowdpool-offer-contact]")).toBeNull();
  });

  it("W18: a role part is named by its role, and the acknowledgement line names the person", () => {
    const b = fixtureBoard();
    const roleId = b.offers.find((o) => o.id === "o6")!.parts.flatMap((p) => (p.kind === "role" ? [p.roleId] : []))[0]!;
    let card = offersCard("o6", { ...b, roleNames: { [roleId]: "Kitchen lead" } });
    const roleLine = Array.from(card.querySelectorAll("[data-crowdpool-offer-parts] li")).map((li) => li.textContent ?? "").find((x) => x.includes("% for "))!;
    expect(roleLine.startsWith("Kitchen lead at 50% for ")).toBe(true);
    cleanup();
    card = offersCard("o6", b);
    expect(Array.from(card.querySelectorAll("[data-crowdpool-offer-parts] li")).some((li) => (li.textContent ?? "").startsWith("Role at 50% for "))).toBe(true);
    cleanup();
    // The roles' names come from ROLES' list on the room's read.
    const named = roomReadOf(fixtureCampaignRead(), fixtureEngineBoard(), { deliveries: null, youId: null, variables: null, cashTokens: null, now: new Date("2026-12-14T12:00:00.000Z"), roles: fixtureRoleMarks() }).roleNames!;
    expect(named).toEqual(Object.fromEntries(fixtureRoleMarks().map((r) => [r.roleId, r.name])));
    expect(named[roleId]).toBe("Kitchen lead");
    // "Mira acknowledged the co-founder words on ...", never "Who made the offer: acknowledged them on ...".
    card = offersCard("o7", withFacts("o7", { maker: "Mira" }));
    const ack = card.querySelector('[data-crowdpool-ack-person="maker"]')!.textContent!;
    expect(ack.startsWith("Mira acknowledged the co-founder words on ")).toBe(true);
    expect(ack).not.toContain("Who made the offer");
    cleanup();
    card = offersCard("o7", withFacts("o7", { maker: null }));
    expect(card.querySelector('[data-crowdpool-ack-person="maker"]')!.textContent!.startsWith("The person who made the offer acknowledged the co-founder words on ")).toBe(true);
  });

  it("W18: in the room as served, a role part reads by the name ROLES' list gives it", async () => {
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-board]")).toBeTruthy());
    fireEvent.click(document.querySelector('[data-kit-rooms] a[href$="part=offers"]')!);
    await waitFor(() => expect(document.querySelector('[data-crowdpool-queue-filter="all"]')).toBeTruthy());
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    await waitFor(() => {
      const lines = Array.from(document.querySelectorAll('[data-crowdpool-offer="o6"] [data-crowdpool-offer-parts] li')).map((li) => li.textContent ?? "");
      expect(lines.some((x) => x.startsWith("Kitchen lead at 50% for "))).toBe(true);
    });
  });

  it("W19: Save the settings says Saved, and the note stays while the room reads the campaign again", async () => {
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-board]")).toBeTruthy());
    fireEvent.click(document.querySelector('[data-kit-rooms] a[href$="part=settings"]')!);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-save-settings]")).toBeTruthy());
    const boardReads = () => calls.filter((c) => c.method === "GET" && c.url.endsWith("/admin/crowdpool/campaigns/camp/board")).length;
    const before = boardReads();
    // The fresh read takes a moment, as a real network does: the room must stay up while it is in flight.
    const served = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (String(url).endsWith("/admin/crowdpool/campaigns/camp/board")) await new Promise((r) => setTimeout(r, 80));
      return served(url, init);
    });
    fireEvent.click(document.querySelector("[data-crowdpool-save-settings]")!);
    await waitFor(() => expect(boardReads()).toBeGreaterThan(before));
    await new Promise((r) => setTimeout(r, 20));
    // In flight: the settings and the note are still on screen, and the room never fell back to "Reading the offers."
    expect(screen.getByText("Saved. The room reads the campaign again.")).toBeTruthy();
    expect(document.querySelector("[data-crowdpool-board]")).toBeTruthy();
    expect(document.querySelector("[data-crowdpool-save-settings]")).toBeTruthy();
    // Landed: still there.
    await new Promise((r) => setTimeout(r, 120));
    expect(screen.getByText("Saved. The room reads the campaign again.")).toBeTruthy();
    expect(document.querySelector("[data-crowdpool-save-settings]")).toBeTruthy();
  });

  it("W19: accept all's preview counts in the right number, and the Offered tile opens the offers", async () => {
    // One offer shortlisted and nothing else accepted or confirmed: the preview counts one of each.
    const open = fixtureBoardOpen();
    const single = {
      ...open,
      settings: { ...open.settings, acceptFloors: { valueMinor: 0, cashMinor: 0 } },
      offers: open.offers.map((o) => (["accepted", "confirmed", "delivering"].includes(o.state) ? { ...o, state: "declined" as const } : o.id === "o2" ? { ...o, state: "submitted" as const } : o)),
    };
    room(single, "shortlist");
    expect(document.querySelector("[data-crowdpool-if-all-confirm]")!.textContent).toMatch(/^If everyone confirms, the confirmed tally becomes 1 offer and 1 place: /);
    cleanup();
    room(open, "shortlist");
    expect(document.querySelector("[data-crowdpool-if-all-confirm]")!.textContent).toMatch(/^If everyone confirms, the confirmed tally becomes 5 offers and 5 places: /);
    cleanup();
    expect(tallyPart("offered")).toBe("offers");
    expect(tallyPart("shortlisted")).toBe("shortlist");
    expect(tallyPart("confirmed")).toBe("shortlist");
    expect(tallyPart("delivered")).toBe("deliveries");
    room(fixtureBoard(), "shortlist");
    const door = document.querySelector('[data-crowdpool-tally-line="offered"]')!.closest(".kit-tile-door")!;
    expect(door.textContent).toContain("Open the offers");
    fireEvent.click(door);
    await waitFor(() => expect(document.activeElement?.id).toBe("cp-offers-h"));
  });

  it("W20: after accept all, the shortlist says what it did, nothing new is shortlisted, and no empty gap is read out", () => {
    const b = fixtureBoard();
    const fig = boardFigures(b);
    // o6 was accepted on 5 Dec and waits for its person; o7 and o9, accepted in October, confirmed.
    const last = lastAcceptAll(b, fig.confirmByOf)!;
    expect(last.day).toBe("2026-12-05");
    expect(last.offers).toBe(1);
    expect(last.toConfirm).toBe(1);
    const by = fig.confirmByOf.get("o6")!;
    const byDay = dayIn("Europe/Lisbon", new Date(by));
    expect(last.confirmBy).toBe(byDay);
    expect(lastAcceptAll({ ...b, facts: b.facts.map((f) => ({ ...f, acceptedAt: null })) }, fig.confirmByOf)).toBeNull();
    // Confirmed since: nobody is left to confirm.
    const answered = { ...b, offers: b.offers.map((o) => (o.id === "o6" ? { ...o, state: "confirmed" as const } : o)) };
    expect(lastAcceptAll(answered, fig.confirmByOf)!.toConfirm).toBe(0);
    // Two on the same day, one still waiting.
    const two = { ...b, facts: b.facts.map((f) => (f.offerId === "o7" ? { ...f, acceptedAt: at("2026-12-05") } : f)) };
    expect(lastAcceptAll(two, fig.confirmByOf)).toMatchObject({ offers: 2, toConfirm: 1 });

    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    // Nothing is shortlisted now: what accept all did, and why the button is shut, say so plainly.
    const none = { ...b, offers: b.offers.map((o) => (o.state === "shortlisted" ? { ...o, state: "submitted" as const } : o)) };
    room(none, "shortlist");
    const said = document.querySelector('[data-crowdpool-accepted-last="2026-12-05"]')!.textContent;
    expect(said).toBe(`Accepted on ${w.day("2026-12-05")}: 1 offer. 1 person to confirm by ${w.day(byDay)}.`);
    expect(document.querySelector('[data-crowdpool-accept-code="NOTHING_SHORTLISTED"]')!.textContent).toBe("Nothing new is shortlisted since then.");
    const gaps = document.querySelector("[data-crowdpool-accept-gaps]");
    if (gaps) expect(gaps.textContent).not.toMatch(/Still to gather: €0 of value and €0 of cash/);
    for (const head of Array.from(document.querySelectorAll("[data-crowdpool-board-category-count]"))) expect(head.textContent).toMatch(/^\d+ taken of \d+ lots?$/);
    cleanup();
    room({ ...none, offers: none.offers.map((o) => (o.id === "o6" ? { ...o, state: "confirmed" as const } : o)) }, "shortlist");
    expect(document.querySelector("[data-crowdpool-accepted-last]")!.textContent).toBe(`Accepted on ${w.day("2026-12-05")}: 1 offer. Nobody is left to confirm.`);
    cleanup();
    // Before any accept all there is nothing to say, and the shut reason is the plain one.
    const never = { ...none, facts: none.facts.map((f) => ({ ...f, acceptedAt: null })) };
    room(never, "shortlist");
    expect(document.querySelector("[data-crowdpool-accepted-last]")).toBeNull();
    expect(document.querySelector('[data-crowdpool-accept-code="NOTHING_SHORTLISTED"]')!.textContent).toBe("Nothing is shortlisted yet.");
  });

  it("W20: the gap line shows only while there is something still to gather", () => {
    const b = fixtureBoard();
    // Floors far above what is shortlisted: the gaps are read out.
    room({ ...b, settings: { ...b.settings, acceptFloors: { valueMinor: EUR(9_000_000), cashMinor: EUR(9_000_000) } } }, "shortlist");
    expect(document.querySelector("[data-crowdpool-accept-gaps]")!.textContent).toMatch(/^Still to gather: /);
    cleanup();
    // Floors at zero: nothing to gather, so nothing is read out.
    const zero = { ...b, settings: { ...b.settings, acceptFloors: { valueMinor: 0, cashMinor: 0 } }, offers: b.offers.map((o) => (o.state === "shortlisted" ? { ...o, state: "submitted" as const } : o)) };
    room(zero, "shortlist");
    expect(document.querySelector('[data-crowdpool-accept="shut"]')).toBeTruthy();
    expect(document.querySelector("[data-crowdpool-accept-gaps]")).toBeNull();
  });
});

describe("K37 c: cash still needed, and each open place's share, at the confirmed and shortlisted tiers", () => {
  it("stewards read cash still needed at both tiers, from the contract's cashPerOpenPlace, with each category's share a lot", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const b = fixtureBoard();
    const fig = boardFigures(b);
    expect(fig.cashOpen.confirmed.cashStillNeededMinor).not.toBe(fig.cashOpen.shortlisted.cashStillNeededMinor);
    room(b, "shortlist");
    for (const key of ["confirmed", "shortlisted"] as const) {
      const cash = fig.cashOpen[key];
      const open = cash.openPlaces === 1 ? "1 open place" : `${cash.openPlaces} open places`;
      expect(document.querySelector(`[data-crowdpool-cash-needed-sum="${key}"]`)!.textContent).toBe(`${w.tier[key].name}: ${w.wholeUp(cash.cashStillNeededMinor)} still needed, ${open}.`);
      const shares = sharesByCategory(cash.perLot, b.settings.categories);
      expect(shares.length).toBeGreaterThan(0);
      for (const c of shares) {
        const line = document.querySelector(`[data-crowdpool-cash-share="${key}:${c.categoryId}"]`)!.textContent!;
        const count = c.open === 1 ? "1 open lot" : `${c.open} open lots`;
        expect(line).toBe(c.lowMinor === c.highMinor ? `${c.label}: ${w.wholeUp(c.lowMinor)} a lot, ${count}` : `${c.label}: ${w.wholeUp(c.lowMinor)} to ${w.wholeUp(c.highMinor)} a lot, ${count}`);
      }
    }
    expect(document.querySelector("[data-crowdpool-cash-needed]")!.textContent).toContain("never the cash that has arrived");
  });
  it("a lot with its own minimum makes its category read as a range; by places, one share a place", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const perLot = [
      { lotId: "a1", categoryId: "catA", minimumMinor: 100, shareMinor: 1_000_00 },
      { lotId: "a2", categoryId: "catA", minimumMinor: 200, shareMinor: 2_000_00 },
      { lotId: "b1", categoryId: "catB", minimumMinor: 100, shareMinor: 1_000_00 },
    ];
    const cats = [{ id: "catB", label: "B" }, { id: "catA", label: "A" }, { id: "catC", label: "C" }];
    expect(sharesByCategory(perLot, cats)).toEqual([
      { categoryId: "catB", label: "B", open: 1, lowMinor: 1_000_00, highMinor: 1_000_00 },
      { categoryId: "catA", label: "A", open: 2, lowMinor: 1_000_00, highMinor: 2_000_00 },
    ]);
    // In the room: one lot of a category with two open lots asks its own, higher minimum.
    const b = fixtureBoard();
    const fig0 = boardFigures(b);
    const cat = sharesByCategory(fig0.cashOpen.confirmed.perLot, b.settings.categories).find((c) => c.open >= 2)!;
    const lotId = fig0.cashOpen.confirmed.perLot.find((l) => l.categoryId === cat.categoryId)!.lotId;
    const ranged = { ...b, settings: { ...b.settings, lots: b.settings.lots.map((l) => (l.id === lotId ? { ...l, minimumMinor: (fig0.cashOpen.confirmed.perLot.find((x) => x.lotId === lotId)!.minimumMinor || 1) * 3 } : l)) } };
    room(ranged, "shortlist");
    expect(document.querySelector(`[data-crowdpool-cash-share="confirmed:${cat.categoryId}"]`)!.textContent).toMatch(new RegExp(`^${cat.label}: .+ to .+ a lot, \\d+ open lots?$`));
    cleanup();
    // By places: one share a place, the contract's `perSeatMinor`, with forty places to fill.
    const seats = { ...b, settings: { ...b.settings, mode: "seats" as const, targets: { ...b.settings.targets, seats: 40 } } };
    const fig = boardFigures(seats);
    const seat = fig.cashOpen.confirmed.perSeatMinor;
    expect(seat).not.toBeNull();
    expect(seat!).toBeGreaterThan(0);
    room(seats, "shortlist");
    expect(document.querySelector('[data-crowdpool-cash-share="confirmed:seat"]')!.textContent).toBe(`${w.wholeUp(seat!)} a place.`);
    for (const el of Array.from(document.querySelectorAll('[data-crowdpool-cash-share^="confirmed:"]'))) expect(el.getAttribute("data-crowdpool-cash-share")).toBe("confirmed:seat");
  });
});

describe("K39 d and e (fix wave 6): 0 after acceptance is a clear, and a declined delivery reads declined", () => {
  const offerCard = (id: string, b: BoardRead) => {
    room(b, "offers");
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    return document.querySelector(`[data-crowdpool-offer="${id}"]`) as HTMLElement;
  };
  const withPart = (id: string, part: Offer["parts"][number]): BoardRead => {
    const b = fixtureBoard();
    return { ...b, offers: b.offers.map((o) => (o.id === id ? { ...o, parts: [...o.parts, part] } : o)) };
  };
  const typeIn = (card: HTMLElement, partId: string, value: string) =>
    fireEvent.change(card.querySelector(`[data-crowdpool-part-value-input="${partId}"]`)!, { target: { value } });
  const press = (card: HTMLElement, partId: string) => card.querySelector(`[data-crowdpool-part-value-press="${partId}"]`) as HTMLButtonElement;

  it("K39 d: 0 on a counted part of an accepted offer is held back before the press; a figure and a pending add-on take 0", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    expect(w.pressRefused("VALUE_REQUIRED_AFTER_ACCEPT", null)).toContain("never emptied or set to 0");
    // o6 is accepted, and a race left its counted goods part unvalued (K36 b): 0 there is a clear.
    let card = offerCard("o6", withPart("o6", goods(5_000, { id: "o6-goods", unit: "solar panels" })));
    typeIn(card, "o6-goods", "0");
    expect(press(card, "o6-goods").disabled).toBe(true);
    expect(card.querySelector('[data-crowdpool-part-value-zero="o6-goods"]')!.textContent).toBe("Above 0: a part that counts is never valued at 0. If it is worth nothing, the person takes it out of the offer.");
    typeIn(card, "o6-goods", "4000");
    expect(press(card, "o6-goods").disabled).toBe(false);
    expect(card.querySelector('[data-crowdpool-part-value-zero="o6-goods"]')).toBeNull();
    cleanup();
    // A pending add-on counts for nothing yet, so its figure may be 0.
    card = offerCard("o6", withPart("o6", goods(5_000, { id: "o6-addon", unit: "solar panels", addOn: "pending" })));
    typeIn(card, "o6-addon", "0");
    expect(press(card, "o6-addon").disabled).toBe(false);
    expect(card.querySelector('[data-crowdpool-part-value-zero="o6-addon"]')).toBeNull();
  });

  it("K41 a: nothing that counts is worth 0: a core part is never agreed at 0 in any state, and an add-on valued 0 is never accepted", () => {
    // Before acceptance too (K41 widens K39 d): a submitted offer's core part, and a shortlisted one's.
    let card = offerCard("o3", fixtureBoard());
    typeIn(card, "o3-goods", "0");
    expect(press(card, "o3-goods").disabled).toBe(true);
    expect(card.querySelector('[data-crowdpool-part-value-zero="o3-goods"]')!.textContent).toBe("Above 0: a part that counts is never valued at 0. If it is worth nothing, the person takes it out of the offer.");
    typeIn(card, "o3-goods", "100");
    expect(press(card, "o3-goods").disabled).toBe(false);
    cleanup();
    card = offerCard("o1", withPart("o1", goods(5_000, { id: "o1-goods", unit: "solar panels" })));
    typeIn(card, "o1-goods", "0");
    expect(press(card, "o1-goods").disabled).toBe(true);
    cleanup();
    // An add-on valued 0 waits, and Accept stays shut until a figure above 0; Decline stays open.
    card = offerCard("o6", withPart("o6", goods(5_000, { id: "o6-addon", unit: "solar panels", addOn: "pending", agreedValueMinor: 0, agreedBy: "u-steward" })));
    const addOn = card.querySelector('[data-crowdpool-addon="o6-addon"]') as HTMLElement;
    expect((addOn.querySelector('[data-crowdpool-addon-press="accepted"]') as HTMLButtonElement).disabled).toBe(true);
    expect((addOn.querySelector('[data-crowdpool-addon-press="declined"]') as HTMLButtonElement).disabled).toBe(false);
    expect(addOn.querySelector('[data-crowdpool-addon-zero="o6-addon"]')!.textContent).toBe("Its value is 0, so it is not accepted. Agree a figure above 0 first, or decline it.");
    cleanup();
    card = offerCard("o6", withPart("o6", goods(5_000, { id: "o6-addon", unit: "solar panels", addOn: "pending", agreedValueMinor: EUR(4_000), agreedBy: "u-steward" })));
    const valued = card.querySelector('[data-crowdpool-addon="o6-addon"]') as HTMLElement;
    expect((valued.querySelector('[data-crowdpool-addon-press="accepted"]') as HTMLButtonElement).disabled).toBe(false);
    expect(valued.querySelector('[data-crowdpool-addon-zero="o6-addon"]')).toBeNull();
  });

  const withRow = (id: string, over: Partial<DeliveryRow>, you = "u-other"): BoardRead => {
    const b = fixtureBoard();
    return { ...b, you: { id: you }, deliveries: b.deliveries!.map((d) => (d.id === id ? { ...d, ...over } : d)) };
  };
  const d3 = () => document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;

  it("K39 e: a declined delivery reads declined, is never owed, and offers no key and no money-in act", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    room(withRow("d3", { holds: ["declined"], moneyInStatus: "declined" }), "deliveries");
    expect(d3().querySelector('[data-crowdpool-hold="declined"]')!.textContent).toBe("Money in declined it, so nothing issues for it");
    expect(d3().textContent).not.toContain(w.holdOf("no-such-hold"));
    const units = d3().querySelector("[data-crowdpool-delivery-tokens]")!.textContent!;
    expect(units).toBe(`30,000 village equity: arrived ${w.day("2026-11-15")}, then declined in money in`);
    expect(units).not.toContain("owed");
    expect(d3().querySelector("[data-crowdpool-delivery-chip]")!.textContent).toBe("Declined in money in");
    expect(d3().querySelector("[data-crowdpool-delivery-money-in-status]")!.textContent).toBe("Money in: declined, and nothing issued.");
    cleanup();
    room(withRow("d3", { holds: ["declined"], moneyInStatus: null, receivedOn: null }), "deliveries");
    expect(d3().querySelector("[data-crowdpool-delivery-tokens]")!.textContent).toBe("30,000 village equity: declined in money in");
    cleanup();
    // The control: the same row, not declined, offers the second key and money in's acts.
    room(withRow("d3", {}), "deliveries");
    expect(d3().querySelector('[data-crowdpool-delivery-open="second-key"]')).toBeTruthy();
    expect(d3().querySelector('[data-crowdpool-money-in="mi-3"]')).toBeTruthy();
    cleanup();
    for (const over of [{ holds: ["declined"], moneyInStatus: "declined" }, { holds: ["awaiting-money-in"], moneyInStatus: "declined" }, { holds: ["declined"], moneyInStatus: null }] as Array<Partial<DeliveryRow>>) {
      for (const you of ["u-other", "u-you"]) {
        room(withRow("d3", over, you), "deliveries");
        expect(d3().querySelector('[data-crowdpool-delivery-open="second-key"]')).toBeNull();
        expect(d3().querySelector("[data-crowdpool-second-key-refused]")).toBeNull();
        expect(d3().querySelector('[data-crowdpool-money-in="mi-3"]')).toBeNull();
        cleanup();
      }
    }
  });

  it("K39 e: declined is FLOW's hold or money in's own state, and a reversed row stays reversed", () => {
    expect(isDeclined({ holds: [], moneyInStatus: null })).toBe(false);
    expect(isDeclined({ holds: ["declined"], moneyInStatus: null })).toBe(true);
    expect(isDeclined({ holds: [], moneyInStatus: "declined" })).toBe(true);
    expect(isDeclined({ holds: ["refused"], moneyInStatus: "disowned" })).toBe(false);
    room(withRow("d3", { holds: ["reversed"], moneyInStatus: "reversed" }), "deliveries");
    expect(d3().querySelector("[data-crowdpool-delivery-chip]")!.textContent).toBe("Reversed in money in");
  });
});

describe("walk 3 (W29): whole dollars in the room's figures, still-needed rounded up, the data exact", () => {
  // A confirmed offer whose cash carries cents, as a role's computed value does: every tally and the cash still needed
  // then carry cents in the data.
  const withCents = (): BoardRead => {
    const b = fixtureBoard();
    return { ...b, offers: b.offers.map((o) => (o.id === "o7" ? { ...o, parts: o.parts.map((p) => (p.kind === "cash" ? { ...p, amountMinor: p.amountMinor + 31 } : p)) } : o)) };
  };
  it("a summary figure is whole, rounded down; a figure still needed is whole and rounded up", () => {
    expect(wholeMinor(20_779_131, "USD")).toBe(20_779_100);
    // MEMBER's rule: down, never to the nearest, so a figure never shows more than counts.
    expect(wholeMinor(20_779_150, "USD")).toBe(20_779_100);
    expect(wholeMinor(20_779_199, "USD")).toBe(20_779_100);
    expect(wholeMinor(-150, "USD")).toBe(-200);
    expect(wholeUpMinor(-150, "USD")).toBe(-100);
    expect(wholeMinor(20_779_100, "USD")).toBe(20_779_100);
    expect(wholeUpMinor(6_183_498, "USD")).toBe(6_183_500);
    expect(wholeUpMinor(6_183_401, "USD")).toBe(6_183_500);
    expect(wholeUpMinor(6_183_400, "USD")).toBe(6_183_400);
    expect(wholeUpMinor(0, "USD")).toBe(0);
    // A currency with no minor unit is already whole.
    expect(wholeMinor(1_234, "JPY")).toBe(1_234);
    expect(wholeUpMinor(1_234, "JPY")).toBe(1_234);
  });
  it("the tallies, the meters and the member page's mirror read whole; the cash still needed and each share read whole, rounded up", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const b = withCents();
    const fig = boardFigures(b);
    // The data keeps its cents: the confirmed tally and the cash still needed are not whole.
    expect(fig.tally.confirmed.cashMinor % 100).not.toBe(0);
    expect(fig.cashOpen.confirmed.cashStillNeededMinor % 100).not.toBe(0);
    room(b, "shortlist");
    const tile = document.querySelector('[data-crowdpool-tally-value="confirmed"]')!.textContent!;
    expect(tile).toBe(w.money(wholeMinor(fig.tally.confirmed.valueMinor, "EUR")));
    expect(tile).not.toMatch(/[.,]\d{2}$/);
    expect(document.querySelector('[data-crowdpool-tally-line="confirmed"]')!.textContent).toContain(`${w.money(wholeMinor(fig.tally.confirmed.cashMinor, "EUR"))} of it cash`);
    const needed = fig.cashOpen.confirmed.cashStillNeededMinor;
    const sum = document.querySelector('[data-crowdpool-cash-needed-sum="confirmed"]')!.textContent!;
    expect(sum).toContain(`${w.money(wholeUpMinor(needed, "EUR"))} still needed`);
    expect(wholeUpMinor(needed, "EUR")).toBeGreaterThan(needed);
    expect(sum).not.toMatch(/\d[.,]\d{2} still needed/);
    for (const c of sharesByCategory(fig.cashOpen.confirmed.perLot, b.settings.categories)) {
      const line = document.querySelector(`[data-crowdpool-cash-share="confirmed:${c.categoryId}"]`)!.textContent!;
      expect(line.startsWith(`${c.label}: ${w.money(wholeUpMinor(c.lowMinor, "EUR"))}`)).toBe(true);
    }
    for (const el of Array.from(document.querySelectorAll("[data-crowdpool-member-tier]"))) expect(el.textContent).not.toMatch(/\d[.,]\d{2}\b/);
  });
  it("accept all's preview reads whole, and what it still has to gather reads whole, rounded up", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const b = withCents();
    // Floors a few cents above what is shortlisted: the gap has cents, and reads as the next whole euro.
    const fig0 = boardFigures(b);
    const high = { ...b, settings: { ...b.settings, acceptFloors: { valueMinor: fig0.tally.shortlisted.valueMinor + 9_000_050, cashMinor: fig0.tally.shortlisted.cashMinor + 9_000_050 } } };
    room(high, "shortlist");
    const gaps = document.querySelector("[data-crowdpool-accept-gaps]")!.textContent!;
    expect(gaps).toBe(`Still to gather: ${w.money(9_000_100)} of value and ${w.money(9_000_100)} of cash.`);
    const why = document.querySelector('[data-crowdpool-accept-code="CASH_FLOOR_NOT_MET"]')!.textContent!;
    expect(why).toContain(`${w.money(9_000_100)} short of the cash floor`);
    // The floor itself is asked, so it reads rounded up (MEMBER's rule).
    expect(why).toContain(`cash floor of ${w.money(wholeUpMinor(fig0.tally.shortlisted.cashMinor + 9_000_050, "EUR"))}.`);
    cleanup();
    const open = { ...b, settings: { ...b.settings, acceptFloors: { valueMinor: 0, cashMinor: 0 } } };
    const fig = boardFigures(open);
    room(open, "shortlist");
    expect(document.querySelector("[data-crowdpool-if-all-confirm]")!.textContent).toContain(`: ${w.money(wholeMinor(fig.accept.ifAllConfirm.valueMinor, "EUR"))}, of it cash ${w.money(wholeMinor(fig.accept.ifAllConfirm.cashMinor, "EUR"))}.`);
  });
});

describe("K39 e widened (FLOW 6fbae63f): a delivery the person disowned reads disowned", () => {
  const withRow = (id: string, over: Partial<DeliveryRow>, you = "u-other"): BoardRead => {
    const b = fixtureBoard();
    return { ...b, you: { id: you }, deliveries: b.deliveries!.map((d) => (d.id === id ? { ...d, ...over } : d)) };
  };
  const d3 = () => document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;

  it("a disowned delivery says the person said it is not theirs, is never owed, and offers no key and no money-in act", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    room(withRow("d3", { holds: ["disowned"], moneyInStatus: "disowned" }), "deliveries");
    expect(d3().querySelector('[data-crowdpool-hold="disowned"]')!.textContent).toBe("The person said it is not theirs, so nothing issues for it");
    expect(d3().textContent).not.toContain(w.holdOf("no-such-hold"));
    const units = d3().querySelector("[data-crowdpool-delivery-tokens]")!.textContent!;
    expect(units).toBe(`30,000 village equity: arrived ${w.day("2026-11-15")}, then disowned by the person`);
    expect(units).not.toContain("owed");
    expect(d3().querySelector("[data-crowdpool-delivery-chip]")!.textContent).toBe("Disowned by the person");
    expect(d3().querySelector("[data-crowdpool-delivery-money-in-status]")!.textContent).toBe("Money in: disowned: the person said it is not theirs, and nothing issued.");
    cleanup();
    room(withRow("d3", { holds: ["disowned"], moneyInStatus: null, receivedOn: null }), "deliveries");
    expect(d3().querySelector("[data-crowdpool-delivery-tokens]")!.textContent).toBe("30,000 village equity: disowned by the person");
    cleanup();
    for (const over of [{ holds: ["disowned"], moneyInStatus: "disowned" }, { holds: ["awaiting-money-in"], moneyInStatus: "disowned" }, { holds: ["disowned"], moneyInStatus: null }] as Array<Partial<DeliveryRow>>) {
      for (const you of ["u-other", "u-you"]) {
        room(withRow("d3", over, you), "deliveries");
        expect(d3().querySelector('[data-crowdpool-delivery-open="second-key"]')).toBeNull();
        expect(d3().querySelector("[data-crowdpool-second-key-refused]")).toBeNull();
        expect(d3().querySelector('[data-crowdpool-money-in="mi-3"]')).toBeNull();
        cleanup();
      }
    }
  });

  it("disowned is FLOW's hold or money in's own state; declined and reversed keep their own words", () => {
    expect(isDisowned({ holds: [], moneyInStatus: null })).toBe(false);
    expect(isDisowned({ holds: ["disowned"], moneyInStatus: null })).toBe(true);
    expect(isDisowned({ holds: [], moneyInStatus: "disowned" })).toBe(true);
    expect(isDisowned({ holds: ["declined"], moneyInStatus: "declined" })).toBe(false);
    room(withRow("d3", { holds: ["declined"], moneyInStatus: "declined" }), "deliveries");
    expect(d3().querySelector("[data-crowdpool-delivery-chip]")!.textContent).toBe("Declined in money in");
    cleanup();
    room(withRow("d3", { holds: ["reversed"], moneyInStatus: "reversed" }), "deliveries");
    expect(d3().querySelector("[data-crowdpool-delivery-chip]")!.textContent).toBe("Reversed in money in");
  });
});

describe("walk 4 (W29), MEMBER's rule: what is asked rounds up, what counts rounds down", () => {
  it("an offer 40 cents short of its minimum reads €0.40 short, 1.40 short reads €2 short, against the minimum rounded up; its value reads rounded down", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const b = fixtureBoard();
    const fig0 = boardFigures(b);
    // A lot offer whose minimum is its category's: lift that minimum to 40 cents above what the offer brings.
    const offer = b.offers.find((o) => o.place.kind === "lot" && o.state === "submitted" && !(o.place.kind === "lot" && o.place.assignedLotId))!;
    const categoryId = (offer.place as { categoryId: string }).categoryId;
    const value = fig0.checks.get(offer.id)!.valueMinor;
    const shortBy = (gap: number) => ({ ...b, settings: { ...b.settings, categories: b.settings.categories.map((c) => (c.id === categoryId ? { ...c, minimumMinor: value + gap } : c)) } });
    const cardOf = (board: BoardRead) => {
      room(board, "offers");
      fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
      return document.querySelector(`[data-crowdpool-offer="${offer.id}"]`) as HTMLElement;
    };
    // 1.40 short: still needed rounds up from one whole unit, so it reads €2, never €1.
    expect(boardFigures(shortBy(140)).checks.get(offer.id)!.gapMinor).toBe(140);
    let card = cardOf(shortBy(140));
    expect(card.textContent).toContain("€2 short.");
    expect(card.textContent).toContain(`against a minimum of ${w.money(wholeUpMinor(value + 140, "EUR"))}.`);
    cleanup();
    // 40 cents short (K44 b): above 0 and under one unit, exact, never €0 and never €1.
    const short = shortBy(40);
    expect(boardFigures(short).checks.get(offer.id)!.gapMinor).toBe(40);
    card = cardOf(short);
    expect(card.textContent).toContain("€0.40 short.");
    expect(card.textContent).not.toContain("€0 short");
    cleanup();
    // On the Lots part the category's own line reads its minimum rounded up too.
    room(short, "lots");
    const head = document.querySelector(`[data-crowdpool-category="${categoryId}"] .flex span`)!.textContent!;
    expect(head.startsWith(`Minimum ${w.money(wholeUpMinor(value + 40, "EUR"))} · `)).toBe(true);
  });
  it("the floor meters read what is shortlisted rounded down against the floor rounded up", () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const b = fixtureBoard();
    const floors = { valueMinor: 50_000_099, cashMinor: 9_000_001 };
    const fig = boardFigures({ ...b, settings: { ...b.settings, acceptFloors: floors } });
    room({ ...b, settings: { ...b.settings, acceptFloors: floors } }, "shortlist");
    expect(document.querySelector('[data-crowdpool-meter="value"]')!.textContent).toBe(`${w.money(fig.tally.shortlisted.valueMinor)} of ${w.money(50_000_100)}`);
    expect(document.querySelector('[data-crowdpool-meter="cash"]')!.textContent).toBe(`${w.money(fig.tally.shortlisted.cashMinor)} of ${w.money(9_000_100)}`);
  });
});

describe("K41 c: a declined or disowned delivery waits for its money again, and is recorded again", () => {
  const withRow = (id: string, over: Partial<DeliveryRow>, you = "u-other"): BoardRead => {
    const b = fixtureBoard();
    return { ...b, you: { id: you }, deliveries: b.deliveries!.map((d) => (d.id === id ? { ...d, ...over } : d)) };
  };
  const d3 = () => document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
  const again = () => d3().querySelector('[data-crowdpool-delivery-open="record-again"]') as HTMLButtonElement | null;

  it("a declined, disowned or reversed delivery offers Record the money again; an ordinary one, and one on the steward's own offer, do not", () => {
    for (const ended of ["declined", "disowned", "reversed"]) {
      room(withRow("d3", { holds: [ended], moneyInStatus: ended }), "deliveries");
      expect(again()!.textContent).toBe("Record the money again");
      expect(d3().querySelector("[data-crowdpool-delivery-waits-again]")!.textContent).toBe("Money in ended this record, so the delivery waits for its money again. Record it again when the money is in; the ended record stays in its history.");
      cleanup();
    }
    // K44 c: issued, then reversed, it waits for its money again too.
    room(withRow("d3", { holds: ["reversed"], moneyInStatus: "reversed", issued: true, issuedAt: "2026-11-20T15:00:00.000Z" }), "deliveries");
    expect(again()!.textContent).toBe("Record the money again");
    cleanup();
    room(withRow("d3", {}), "deliveries");
    expect(again()).toBeNull();
    expect(d3().querySelector("[data-crowdpool-delivery-waits-again]")).toBeNull();
    cleanup();
    const holder = fixtureBoard().facts.find((f) => f.offerId === "o7")!.userIds[0]!;
    room(withRow("d3", { holds: ["declined"], moneyInStatus: "declined" }, holder), "deliveries");
    expect(again()).toBeNull();
  });

  it("Record the money again presses the first key with the day the money arrived and how (K58), on FLOW's own route", async () => {
    const b = withRow("d3", { holds: ["declined"], moneyInStatus: "declined" });
    room(b, "deliveries");
    fireEvent.click(again()!);
    expect(d3().querySelector('[data-crowdpool-delivery-arrived="d3"]')).toBeTruthy();
    fireEvent.change(d3().querySelector("[data-crowdpool-delivery-channel]")!, { target: { value: "bank" } });
    fireEvent.click(d3().querySelector("[data-kit-slip-press]")!);
    fireEvent.click(d3().querySelector("[data-kit-slip-confirm] button")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/deliveries/d3/confirm");
    expect(posts()[0]!.body).toEqual({ receivedOn: b.today, channel: "bank" });
  });

  it("the records it had before stay in view, each with how it ended and who recorded it", () => {
    room(withRow("d3", { earlierMoneyIn: [{ id: "mi-old", status: "declined", recordedBy: "u-you" }, { id: "mi-older", status: "disowned", recordedBy: "u-second" }, { id: "mi-x", status: "declined", recordedBy: null }, { id: "mi-rev", status: "reversed", recordedBy: null }] }, "u-you"), "deliveries");
    expect(d3().querySelector('[data-crowdpool-delivery-earlier="mi-rev"]')!.textContent).toBe("Earlier money in: reversed.");
    expect(d3().querySelector('[data-crowdpool-delivery-earlier="mi-old"]')!.textContent).toBe("Earlier money in: declined, and nothing issued. Recorded by you.");
    expect(d3().querySelector('[data-crowdpool-delivery-earlier="mi-older"]')!.textContent).toBe("Earlier money in: disowned: the person said it is not theirs, and nothing issued. Recorded by another steward.");
    expect(d3().querySelector('[data-crowdpool-delivery-earlier="mi-x"]')!.textContent).toBe("Earlier money in: declined, and nothing issued.");
    cleanup();
    for (const none of [undefined, null, []] as Array<DeliveryRow["earlierMoneyIn"]>) {
      room(withRow("d3", { earlierMoneyIn: none }), "deliveries");
      expect(d3().querySelector("[data-crowdpool-delivery-earlier-list]")).toBeNull();
      cleanup();
    }
  });
});

describe("K41 a: ENGINE's two codes read in words of their own", () => {
  it("VALUE_ZERO_CORE_PART and VALUE_ZERO_ADD_ON say why, and an add-on refused at 0 reads so in its own answer", async () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const fallback = w.pressRefused("A_CODE_NO_ROUTE_ANSWERS", null);
    expect(w.pressRefused("VALUE_ZERO_CORE_PART", null)).toBe("A part that counts is never valued at 0, so nothing changed. If it is worth nothing, the person takes it out of the offer.");
    expect(w.pressRefused("VALUE_ZERO_ADD_ON", null)).toBe("The add-on was not accepted: its value is 0. An add-on worth nothing is declined, never accepted.");
    for (const code of ["VALUE_ZERO_CORE_PART", "VALUE_ZERO_ADD_ON"]) expect(w.pressRefused(code, null)).not.toBe(fallback);
    // A race: the room read the add-on at a figure, ENGINE found it at 0 under the lock and refused the Accept.
    answering((u, m) => m === "POST" && u.endsWith("/parts/o6-addon/agree"), 409, { error: "VALUE_ZERO_ADD_ON", offer: "o6", parts: ["o6-addon"] });
    const b = fixtureBoard();
    const withAddOn = { ...b, offers: b.offers.map((o) => (o.id === "o6" ? { ...o, parts: [...o.parts, goods(5_000, { id: "o6-addon", unit: "solar panels", addOn: "pending" as const, agreedValueMinor: EUR(4_000), agreedBy: "u-steward" })] } : o)) };
    room(withAddOn, "offers");
    fireEvent.click(document.querySelector('[data-crowdpool-queue-filter="all"]')!);
    const addOn = document.querySelector('[data-crowdpool-addon="o6-addon"]') as HTMLElement;
    fireEvent.click(addOn.querySelector('[data-crowdpool-addon-press="accepted"]')!);
    await waitFor(() => expect(addOn.querySelector('[role="alert"]')).toBeTruthy());
    expect(addOn.querySelector('[role="alert"]')!.textContent).toBe("The add-on was not accepted: its value is 0. An add-on worth nothing is declined, never accepted.");
  });
});

describe("K42: Decline is the second key's no, offered beside it to exactly whoever may give it", () => {
  const withYou = (id: string, cashPay: boolean | null | undefined): BoardRead => ({ ...fixtureBoard(), you: { id, cashPay } });
  const d3 = () => document.querySelector('[data-crowdpool-delivery="d3"]') as HTMLElement;
  const key = () => d3().querySelector('[data-crowdpool-delivery-open="second-key"]');
  const no = () => d3().querySelector('[data-crowdpool-delivery-open="decline"]');

  it("a cash.pay holder who neither recorded it nor is named on the offer gets both; anyone else gets neither", () => {
    for (const cashPay of [true, null, undefined]) {
      room(withYou("u-other", cashPay), "deliveries");
      expect(key()).toBeTruthy();
      expect(no()!.textContent).toBe("Decline the money");
      expect(d3().querySelector("[data-crowdpool-second-key-cash-pay]")).toBeNull();
      cleanup();
    }
    // No cash.pay: neither, and the line says who holds them.
    room(withYou("u-other", false), "deliveries");
    expect(key()).toBeNull();
    expect(no()).toBeNull();
    expect(d3().querySelector("[data-crowdpool-second-key-cash-pay]")!.textContent).toBe("The second key, and declining the money, are for whoever holds the power to pay out cash.");
    cleanup();
    // The recorder (d3 is recorded by u-you), even holding cash.pay: neither.
    room(withYou("u-you", true), "deliveries");
    expect(key()).toBeNull();
    expect(no()).toBeNull();
    expect(d3().querySelector("[data-crowdpool-second-key-refused]")).toBeTruthy();
    cleanup();
    // Someone the offer names (the person it pays), even holding cash.pay: neither.
    const holder = fixtureBoard().facts.find((f) => f.offerId === "o7")!.userIds[0]!;
    room(withYou(holder, true), "deliveries");
    expect(key()).toBeNull();
    expect(no()).toBeNull();
  });

  it("Decline opens its own reason box beside the key, and presses ECON's decline with that reason", async () => {
    room(withYou("u-other", true), "deliveries");
    expect(d3().querySelector('[data-crowdpool-money-in-decline-box="mi-3"]')).toBeNull();
    fireEvent.click(no()!);
    const press = d3().querySelector('[data-crowdpool-money-in-decline="mi-3"]') as HTMLButtonElement;
    expect(press.disabled).toBe(true);
    fireEvent.change(d3().querySelector('[data-crowdpool-money-in-decline-reason="mi-3"]')!, { target: { value: "It never came" } });
    fireEvent.click(press);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/money-in/mi-3/decline");
    expect(posts()[0]!.body).toEqual({ reason: "It never came" });
    // The record's own acts no longer carry a decline.
    expect(d3().querySelector('[data-crowdpool-money-in="mi-3"] [data-crowdpool-money-in-decline]')).toBeNull();
  });

  it("the room reads the viewer's cash.pay from their own keys", async () => {
    const read = (held: ReadonlySet<string> | null) => roomReadOf(fixtureCampaignRead(), fixtureEngineBoard(), { deliveries: null, youId: "u-other", variables: null, cashTokens: null, now: new Date("2026-12-14T12:00:00.000Z"), held }).you;
    expect(read(new Set(["crowdpool.manage", "cash.pay"]))).toEqual({ id: "u-other", cashPay: true, admin: false });
    expect(read(new Set(["crowdpool.manage"]))).toEqual({ id: "u-other", cashPay: false, admin: false });
    expect(read(null)).toEqual({ id: "u-other", cashPay: null, admin: null });
    // In the room as served: a steward without cash.pay reading a delivery someone else recorded sees neither press.
    caps.held = new Set(["crowdpool.manage"]);
    answering((u, m) => m === "GET" && u.endsWith("/campaigns/camp/deliveries"), 200, { deliveries: fixtureDeliveries().map((d) => (d.id === "d3" ? { ...d, recordedBy: "u-steward" } : d)) });
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-board]")).toBeTruthy());
    fireEvent.click(document.querySelector('[data-kit-rooms] a[href$="part=deliveries"]')!);
    await waitFor(() => expect(document.querySelector('[data-crowdpool-delivery="d3"] [data-crowdpool-second-key-cash-pay]')).toBeTruthy());
    expect(document.querySelector('[data-crowdpool-delivery="d3"] [data-crowdpool-delivery-open="decline"]')).toBeNull();
  });
});

describe("K43: the second key's door, for a cash.pay holder who is not a crowdpool steward", () => {
  const wait = (over: Record<string, unknown> = {}) => ({
    deliveryId: "d31",
    moneyInId: "mi-31",
    campaignId: "camp",
    campaignTitle: "Co-found the village",
    person: "Mira",
    kind: "cash",
    amountMinor: 5_000_000,
    currency: "USD",
    receivedOn: "2026-12-12",
    recordedByName: "Sol",
    unit: null,
    ...over,
  });
  const refuseRoom = () => answering((u, m) => m === "GET" && u.endsWith("/admin/crowdpool/campaigns"), 403, { error: "forbidden" });
  const door = () => document.querySelector("[data-crowdpool-second-key-door]") as HTMLElement | null;
  const READ_BY = "Read by whoever holds the power to run the crowdpool.";

  it("Tess (cash.pay, no crowdpool.manage) sees only what waits for her second key, each with its two presses", async () => {
    refuseRoom();
    answering((u, m) => m === "GET" && u.endsWith("/admin/crowdpool/second-key-waits"), 200, { waiting: [wait(), wait({ deliveryId: "d32", moneyInId: "mi-32", kind: "materials", unit: "tractor", person: null, recordedByName: null, receivedOn: null })] });
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(door()).toBeTruthy());
    expect(door()!.querySelector("h3")!.textContent).toBe("Waiting for your second key");
    const d31 = door()!.querySelector('[data-crowdpool-second-key-wait="d31"]') as HTMLElement;
    expect(d31.querySelector("p.font-semibold")!.textContent).toBe("Mira: Cash, $50,000");
    expect(d31.querySelector("[data-crowdpool-second-key-facts]")!.textContent).toContain("recorded by Sol, for Co-found the village.");
    // No fingerprint: the person's own confirmation stays theirs (FLOW, ECON).
    expect(d31.textContent).not.toContain("fp-");
    const d32 = door()!.querySelector('[data-crowdpool-second-key-wait="d32"]') as HTMLElement;
    expect(d32.querySelector("p.font-semibold")!.textContent).toBe("A person with no name on record: Materials (tractor), $50,000");
    expect(d32.querySelector("[data-crowdpool-second-key-facts]")!.textContent).toBe("Recorded by a steward, for Co-found the village.");
    // Nothing else of the room: no board, no part links, no "read by" line.
    expect(document.querySelector("[data-crowdpool-board]")).toBeNull();
    expect(document.querySelector("[data-kit-rooms]")).toBeNull();
    expect(document.body.textContent).not.toContain(READ_BY);
    // Give the second key: FLOW's route, then the list is read again.
    const reads = () => calls.filter((c) => c.method === "GET" && c.url.endsWith("/admin/crowdpool/second-key-waits")).length;
    const before = reads();
    fireEvent.click(d31.querySelector('[data-crowdpool-second-key-give="d31"]')!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/deliveries/d31/second-key");
    await waitFor(() => expect(reads()).toBeGreaterThan(before));
    // Decline the money: ECON's decline with a reason.
    fireEvent.click(d32.querySelector('[data-crowdpool-second-key-decline="d32"]')!);
    fireEvent.change(d32.querySelector('[data-crowdpool-money-in-decline-reason="mi-32"]')!, { target: { value: "It never came" } });
    fireEvent.click(d32.querySelector('[data-crowdpool-money-in-decline="mi-32"]')!);
    await waitFor(() => expect(posts().length).toBe(2));
    expect(posts()[1]!.url).toContain("/api/admin/crowdpool/money-in/mi-32/decline");
    expect(posts()[1]!.body).toEqual({ reason: "It never came" });
  });

  it("with nothing waiting, the door says so", async () => {
    refuseRoom();
    answering((u, m) => m === "GET" && u.endsWith("/admin/crowdpool/second-key-waits"), 200, { waiting: [] });
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-second-key-none]")).toBeTruthy());
    expect(document.querySelector("[data-crowdpool-second-key-none]")!.textContent).toBe("Nothing waits for your second key.");
  });

  it("Sol (a crowdpool steward) still sees the full room, and the door is never asked", async () => {
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-board]")).toBeTruthy());
    expect(door()).toBeNull();
    expect(calls.some((c) => c.url.endsWith("/admin/crowdpool/second-key-waits"))).toBe(false);
  });

  it("someone with neither power reads the room's own read-by line", async () => {
    refuseRoom();
    answering((u, m) => m === "GET" && u.endsWith("/admin/crowdpool/second-key-waits"), 403, { error: "forbidden" });
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(screen.getByText(READ_BY)).toBeTruthy());
    expect(door()).toBeNull();
    expect(document.querySelector("[data-crowdpool-board]")).toBeNull();
  });
});

describe("K44 b: a figure above 0 and under one whole unit shows its cents", () => {
  it("40 cents reads $0.40, never $0; one unit and more read whole as before; what is still needed rounds up from one unit", () => {
    expect(roomMoney(40, "USD", "en")).toBe("$0.40");
    expect(roomMoney(1, "USD", "en")).toBe("$0.01");
    expect(roomMoney(99, "USD", "en")).toBe("$0.99");
    expect(roomMoney(100, "USD", "en")).toBe("$1");
    expect(roomMoney(140, "USD", "en")).toBe("$1");
    expect(roomMoney(0, "USD", "en")).toBe("$0");
    // A currency with no minor unit has no figure under one unit.
    expect(roomMoney(1, "JPY", "en")).toBe("¥1");
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    expect(w.money(40)).toBe("€0.40");
    // MEMBER's clause: exact whichever way W29 would round it, so 40 cents still needed is €0.40, never €1.
    expect(w.wholeUp(40)).toBe("€0.40");
    expect(w.wholeUp(140)).toBe("€2");
    expect(w.wholeUp(0)).toBe("€0");
  });
  it("a delivery worth 40 cents reads its cents on the room's page", () => {
    const b = fixtureBoard();
    room({ ...b, deliveries: b.deliveries!.map((d) => (d.id === "d3" ? { ...d, valueMinor: 40 } : d)) }, "deliveries");
    expect(document.querySelector('[data-crowdpool-delivery="d3"]')!.textContent).toContain("€0.40");
  });
});

describe("K46: a test campaign is safe on a live village (under R53)", () => {
  const asTest = (b: BoardRead, over: Partial<BoardRead> = {}): BoardRead => ({ ...b, settings: { ...b.settings, test: true } as BoardRead["settings"], ...over });

  it("the diagonal TEST banner shows across a test campaign's room as MEMBER draws it: on top, translucent, taking no press", () => {
    room(asTest(fixtureBoard()), "shortlist");
    const banner = document.querySelector("[data-crowdpool-test-banner]") as HTMLElement;
    expect(banner.getAttribute("aria-hidden")).toBe("true");
    // Fixed and centred over the screen, under the header and any dialog, and a press goes through it.
    for (const c of ["pointer-events-none", "fixed", "inset-0", "z-40", "flex", "items-center", "justify-center", "overflow-hidden", "select-none"]) expect(banner.classList.contains(c)).toBe(true);
    const word = banner.querySelector("span") as HTMLElement;
    expect(word.textContent).toBe("TEST");
    expect(word.classList.contains("text-notice")).toBe(true);
    expect(word.style.transform).toBe("rotate(-30deg)");
    // Faint (the lead, 27 Dec 2026: "a little less obnoxious"): 0.14, the number TestBanner.tsx gives its reasons for.
    expect(word.style.opacity).toBe("0.14");
    expect(word.style.fontWeight).toBe("800");
    expect(word.style.fontSize).toBe("min(30vw, 16rem)");
    // The room's copy and MEMBER's are one banner: the same layer, the same word, the same style, whatever they become.
    expect(banner.className).toBe(TEST_BANNER_LAYER);
    expect(word.className).toBe(TEST_BANNER_WORD);
    expect({ fontWeight: Number(word.style.fontWeight), transform: word.style.transform, opacity: Number(word.style.opacity), whiteSpace: word.style.whiteSpace }).toEqual(TEST_BANNER_STYLE);
    expect(document.querySelector("[data-crowdpool-test-line]")!.textContent).toBe("This is a test campaign.");
    expect(document.querySelector("[data-crowdpool-board]")!.getAttribute("data-crowdpool-test")).toBe("yes");
    // The word's size from its length, as MEMBER's: the Spanish word stays whole once turned.
    expect(testBannerFontSize("TEST")).toBe("min(30vw, 16rem)");
    expect(testBannerFontSize("PRUEBA")).toBe("min(22vw, 16rem)");
    cleanup();
    room(fixtureBoard(), "shortlist");
    expect(document.querySelector("[data-crowdpool-test-banner]")).toBeNull();
    expect(document.querySelector("[data-crowdpool-test-line]")).toBeNull();
  });

  it("the test mark can be set only while the campaign holds no offer, and is saved with the settings", async () => {
    // Offers on record: locked, either way.
    room(fixtureBoard(), "settings");
    let box = document.querySelector('[data-crowdpool-setting="test"]') as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect(box.disabled).toBe(true);
    expect(document.querySelector("[data-crowdpool-test-mark-hint]")!.textContent).toBe("It holds offers, so it cannot become a test campaign. A test is a fresh campaign.");
    cleanup();
    room(asTest(fixtureBoard()), "settings");
    box = document.querySelector('[data-crowdpool-setting="test"]') as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(box.disabled).toBe(true);
    expect(document.querySelector("[data-crowdpool-test-mark-hint]")!.textContent).toBe("It holds offers, so it stays a test campaign.");
    cleanup();
    // Shared on the hub (ENGINE: TEST_NOT_SHARED): a real campaign cannot become a test.
    room({ ...fixtureBoard(), offers: [], facts: [], campaign: { ...fixtureBoard().campaign, shared: true } }, "settings");
    box = document.querySelector('[data-crowdpool-setting="test"]') as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(document.querySelector("[data-crowdpool-test-mark-hint]")!.textContent).toBe("It is shared on the hub, so it cannot become a test campaign.");
    cleanup();
    // No offer yet: it can be set, and the save carries it.
    room({ ...fixtureBoard(), offers: [], facts: [] }, "settings");
    box = document.querySelector('[data-crowdpool-setting="test"]') as HTMLInputElement;
    expect(box.disabled).toBe(false);
    fireEvent.click(box);
    fireEvent.click(document.querySelector("[data-crowdpool-save-settings]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.method).toBe("PUT");
    expect((posts()[0]!.body as { test: boolean }).test).toBe(true);
  });

  it("an admin removes a test campaign, its slug typed to confirm; nobody else, and never a real one", async () => {
    const onRemoved = vi.fn();
    const b = fixtureBoard();
    const admin = asTest(b, { you: { id: "u-you", admin: true } });
    render(<BoardReady token="tok" board={admin} reload={() => {}} firstPart="settings" onRemoved={onRemoved} />);
    const panel = document.querySelector("[data-crowdpool-remove-test]") as HTMLElement;
    expect(panel.querySelector("h4")!.textContent).toBe("Remove this test campaign and everything in it");
    expect(panel.textContent).toContain("every offer, delivery, money-in record, letter waiting, job and lot");
    const press = panel.querySelector("[data-crowdpool-remove-test-press]") as HTMLButtonElement;
    expect(press.disabled).toBe(true);
    fireEvent.change(panel.querySelector("[data-crowdpool-remove-test-confirm]")!, { target: { value: "something else" } });
    expect(press.disabled).toBe(true);
    fireEvent.change(panel.querySelector("[data-crowdpool-remove-test-confirm]")!, { target: { value: b.campaign.slug } });
    expect(press.disabled).toBe(false);
    fireEvent.click(press);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain(`/api/admin/crowdpool/campaigns/${b.campaign.id}/remove-test`);
    expect(posts()[0]!.body).toEqual({ confirm: b.campaign.slug });
    await waitFor(() => expect(onRemoved).toHaveBeenCalledTimes(1));
    cleanup();
    // Not an admin, or not a test campaign: no removal at all.
    room(asTest(b, { you: { id: "u-you", admin: false } }), "settings");
    expect(document.querySelector("[data-crowdpool-remove-test]")).toBeNull();
    cleanup();
    room({ ...b, you: { id: "u-you", admin: true } }, "settings");
    expect(document.querySelector("[data-crowdpool-remove-test]")).toBeNull();
  });

  it("ENGINE's refusals read in words: something reached a ledger, the confirmation, a real campaign, the locked mark, not an admin", async () => {
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const fallback = w.pressRefused("A_CODE_NO_ROUTE_ANSWERS", null);
    for (const code of K46_CODES) expect(w.pressRefused(code, null)).not.toBe(fallback);
    expect(w.pressRefused("TEST_REMOVAL_BUSY", null)).toBe("It was not removed: the village was busy with it just then, so nothing was removed. Press again.");
    expect(w.pressRefused("TEST_REMOVAL_UNWIRED", null)).toBe("It was not removed: part of the village is not ready to remove a test campaign yet, so nothing was removed.");
    expect(w.pressRefused("TEST_NOT_SHARED", null)).toBe("A test campaign is never shared to the hub, and a shared campaign cannot become a test.");
    const b = fixtureBoard();
    // What stood, by the part before ":", each said once; a kind the room has no words for reads "another record".
    expect(w.removalStood(["money_in.issued:r1", "money_in.issued:r2", "crowdpool_lot_leases", "crowdpool_token_carry"])).toBe("What stands: money in that has issued its units, a lot's lease, and a part of a unit left over from an issue.");
    expect(w.removalStood(["money_in.debt_or_write_off:r3", "money_in.ledger_posting:r4", "money_in.lock_stands:r5", "crowdpool_deliveries.issued"])).toBe("What stands: money in that still owes units or had units written off, money in posted to a ledger, units still locked on the strength of that money in, and a delivery that has issued its units.");
    expect(w.removalStood(["a_new_lane.kind:x"])).toBe("What stands: another record.");
    for (const none of [[], ["", "  "], "money_in.issued", null, undefined, [7]]) expect(w.removalStood(none)).toBeNull();
    answering((u, m) => m === "POST" && u.endsWith("/remove-test"), 409, { error: "TEST_REACHED_LEDGER", what: ["money_in.issued:r1", "crowdpool_lot_leases"] });
    render(<BoardReady token="tok" board={asTest(b, { you: { id: "u-you", admin: true } })} reload={() => {}} firstPart="settings" />);
    const panel = document.querySelector("[data-crowdpool-remove-test]") as HTMLElement;
    fireEvent.change(panel.querySelector("[data-crowdpool-remove-test-confirm]")!, { target: { value: b.campaign.slug } });
    fireEvent.click(panel.querySelector("[data-crowdpool-remove-test-press]")!);
    await waitFor(() => expect(panel.querySelector('[role="alert"]')).toBeTruthy());
    expect(panel.querySelector('[role="alert"]')!.textContent).toBe("It was not removed: something from it reached a ledger, so it stays on record. What stands: money in that has issued its units and a lot's lease.");
    cleanup();
    // A race lost names no ledger: its `what` is the race's own code, never listed.
    answering((u, m) => m === "POST" && u.endsWith("/remove-test"), 409, { error: "TEST_REMOVAL_BUSY", what: ["ER_CHECKREAD"] });
    render(<BoardReady token="tok" board={asTest(b, { you: { id: "u-you", admin: true } })} reload={() => {}} firstPart="settings" />);
    const raced = document.querySelector("[data-crowdpool-remove-test]") as HTMLElement;
    fireEvent.change(raced.querySelector("[data-crowdpool-remove-test-confirm]")!, { target: { value: b.campaign.slug } });
    fireEvent.click(raced.querySelector("[data-crowdpool-remove-test-press]")!);
    await waitFor(() => expect(raced.querySelector('[role="alert"]')).toBeTruthy());
    expect(raced.querySelector('[role="alert"]')!.textContent).toBe("It was not removed: the village was busy with it just then, so nothing was removed. Press again.");
    cleanup();
    answering((u, m) => m === "POST" && u.endsWith("/remove-test"), 403, { error: "forbidden" });
    render(<BoardReady token="tok" board={asTest(b, { you: { id: "u-you", admin: true } })} reload={() => {}} firstPart="settings" />);
    const again = document.querySelector("[data-crowdpool-remove-test]") as HTMLElement;
    fireEvent.change(again.querySelector("[data-crowdpool-remove-test-confirm]")!, { target: { value: b.campaign.slug } });
    fireEvent.click(again.querySelector("[data-crowdpool-remove-test-press]")!);
    await waitFor(() => expect(again.querySelector('[role="alert"]')).toBeTruthy());
    expect(again.querySelector('[role="alert"]')!.textContent).toBe("Only an admin removes a test campaign.");
  });

  it("the room reads who may remove from the viewer's own keys, and returns to the list once it is gone", async () => {
    // ENGINE 7f052314: the removal asks `operator.recover`, the admin's repair power.
    const read = (held: ReadonlySet<string> | null) => roomReadOf(fixtureCampaignRead(), fixtureEngineBoard(), { deliveries: null, youId: "u-you", variables: null, cashTokens: null, now: new Date("2026-12-14T12:00:00.000Z"), held }).you.admin;
    expect(read(new Set(["crowdpool.manage", "operator.recover"]))).toBe(true);
    expect(read(new Set(["crowdpool.manage"]))).toBe(false);
    expect(read(null)).toBe(null);
    // In the room as served: a viewer holding operator.recover, a test campaign, the removal, then the list with the note.
    caps.held = new Set(["crowdpool.manage", "operator.recover"]);
    answering((u, m) => m === "GET" && u.endsWith("/admin/crowdpool/campaigns/camp"), 200, (() => {
      const r = fixtureCampaignRead();
      return { ...r, campaign: { ...r.campaign, settings: { ...r.campaign.settings, test: true } } };
    })());
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-test-banner]")).toBeTruthy());
    fireEvent.click(document.querySelector('[data-kit-rooms] a[href$="part=settings"]')!);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-remove-test]")).toBeTruthy());
    const slug = fixtureCampaignRead().campaign.slug;
    fireEvent.change(document.querySelector("[data-crowdpool-remove-test-confirm]")!, { target: { value: slug } });
    fireEvent.click(document.querySelector("[data-crowdpool-remove-test-press]")!);
    await waitFor(() => expect(document.querySelector("[data-crowdpool-test-removed]")).toBeTruthy());
    expect(document.querySelector("[data-crowdpool-test-removed]")!.textContent).toBe("The test campaign and everything in it were removed.");
  });
});
