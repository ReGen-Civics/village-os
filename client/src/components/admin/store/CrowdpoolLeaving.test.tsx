// @vitest-environment jsdom
/**
 * K63 in the Crowdpool room: a steward records that a confirmed co-founder is leaving. What the page shows is the server's
 * dry run for the day chosen and the press sends that answer's mark back, so the room never works a figure out; an ended
 * period waits for its answer; and what a leaver had not confirmed asks nothing of anybody.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { LeavingPlan, LeftOffer } from "@shared/crowdpool";
import { FIXTURE_TODAY, fixtureBoard, fixtureDeliveries, fixtureEngineBoard } from "./CrowdpoolRoom.fixture";
import type { BoardRead, DeliveryRow } from "./CrowdpoolApi";

vi.mock("@/modules/ModuleProvider", async (orig) => {
  const real = await orig<typeof import("@/modules/ModuleProvider")>();
  return { ...real, useModules: () => ({ modules: [{ id: "crowdpool", lifecycle: "members" }], loaded: true, failed: false }) };
});

import { BoardReady, type PartKey } from "./CrowdpoolRoom";
import { boardFigures } from "./CrowdpoolFigures";
import { asksFirst } from "./CrowdpoolDelivery";
import { bodyOf, draftOf } from "./CrowdpoolSetup";

const MARK = "a".repeat(32);
const SHOWN = "b".repeat(32);
const EUR = (whole: number) => whole * 100;
const plan = (over: Partial<LeavingPlan> = {}): LeavingPlan => ({
  lastDay: FIXTURE_TODAY, earliest: "2026-11-01", latest: FIXTURE_TODAY, rule: "kept", open: [],
  running: [{ deliveryId: "d9", partId: "o7-role", startOn: "2026-12-01", workedFrom: "2026-12-01", waits: [], dueOn: "2027-01-01", periodMinor: EUR(3_100), daysWorked: 11, daysInPeriod: 31, partMinor: EUR(1_100), countedMinor: EUR(1_100), paused: false }],
  lot: { id: "b2", label: "B2" }, payments: [], seats: [], told: ["self"], ...over,
});
const LEFT: LeftOffer = { lastDay: FIXTURE_TODAY, rule: "kept", running: plan().running, notDone: [{ deliveryId: "d5", partId: "o9-role", kind: "role", dueOn: "2026-12-01", valueMinor: EUR(1_500) }, { deliveryId: "d6", partId: "o9-materials", kind: "materials", dueOn: "2026-10-01", valueMinor: EUR(20_000) }], payments: [] };

let asked: any[] = [];
/** What the server answers a dry run and a press, each in turn; the last one stays. */
let dry: Array<{ status: number; body: unknown }>;
let press: Array<{ status: number; body: unknown }>;
beforeEach(() => {
  asked = [];
  dry = [{ status: 200, body: { dryRun: true, plan: plan(), shown: SHOWN, told: [{ name: "Sade Mensah", email: "sade@example.test" }] } }];
  press = [{ status: 200, body: { ok: true } }];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (String(url).endsWith("/leaving")) {
      const body = JSON.parse(String(init?.body));
      asked.push({ url: String(url), ...body });
      const from = body.dryRun ? dry : press;
      const a = from.length > 1 ? from.shift()! : from[0];
      return json(a.body, a.status);
    }
    if (String(url).endsWith("/admin/crowdpool/offers/o7")) return json({ ...fixtureEngineBoard().offers.find((s) => s.offer.id === "o7"), left: LEFT, log: [] });
    return json({ error: "not_here" }, 404);
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const board = (over: Partial<BoardRead> = {}): BoardRead => {
  const b = fixtureBoard();
  return { ...b, facts: b.facts.map((f) => ({ ...f, mark: MARK })), ...over };
};
const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const reload = vi.fn();
const room = (b: BoardRead, part: PartKey = "confirm") => render(<BoardReady token="tok" board={b} reload={reload} firstPart={part} />);
async function openBox(b = board()) {
  room(b);
  fireEvent.click(q('[data-crowdpool-leaving-open="o7"]')!);
  await waitFor(() => expect(q("[data-crowdpool-leaving-plan]")).not.toBeNull());
}
const reason = (text: string) => fireEvent.change(q("[data-crowdpool-leaving-reason]")!, { target: { value: text } });
const slipPress = () => q("[data-kit-slip-press]") as HTMLButtonElement | null;
/** The slip's press, and its second confirmation. */
async function pressIt() {
  fireEvent.click(slipPress()!);
  await act(async () => void fireEvent.click(q('[data-kit-slip-confirm] [data-tone="danger"]')!));
}

describe("K63: recording that a confirmed co-founder is leaving", () => {
  it("stands on each confirmed or delivering offer in Confirmations, and on no other", () => {
    room(board());
    expect(Array.from(document.querySelectorAll("[data-crowdpool-leaving-open]")).map((b) => b.getAttribute("data-crowdpool-leaving-open"))).toEqual(["o7", "o9"]);
  });

  it("shows the server's dry run for the day, then sends the day, the reason and that answer's marks, and reads the record back", async () => {
    await openBox();
    expect(asked).toEqual([{ url: "/api/admin/crowdpool/offers/o7/leaving", dryRun: true, lastDay: FIXTURE_TODAY, basedOn: MARK }]);
    const said = q("[data-crowdpool-leaving-plan]")!.textContent!;
    for (const words of ["11 of 31 days worked", "€1,100", "B2 comes free", "What was confirmed before stays counted"]) expect(said, words).toContain(words);
    // Nothing to press before a reason.
    expect([slipPress(), q("[data-crowdpool-leaving-needs]")?.textContent]).toEqual([null, "A reason is needed to record that somebody is leaving."]);
    reason("  Moving home.  ");
    expect(q('[data-kit-slip-part="told"]')!.textContent).toContain("Sade Mensah");
    await pressIt();
    await waitFor(() => expect(q('[data-kit-slip-part="record"]')).not.toBeNull());
    expect(asked[1]).toEqual({ url: "/api/admin/crowdpool/offers/o7/leaving", lastDay: FIXTURE_TODAY, reason: "Moving home.", notDone: [], shown: SHOWN, basedOn: MARK });
    expect(q('[data-kit-slip-part="record"]')!.textContent).toContain("Left. Their last day: Dec 12, 2026");

  });

  it("asks again for another day, and says which days may be given when that one may not", async () => {
    await openBox();
    dry = [{ status: 409, body: { error: "LEAVING_DAY_OUT_OF_RANGE", earliest: "2026-11-01", latest: FIXTURE_TODAY } }];
    fireEvent.change(q("[data-crowdpool-leaving-day]")!, { target: { value: "2026-10-01" } });
    await waitFor(() => expect(q('[data-crowdpool-leaving] [role="alert"]')?.textContent).toContain("Choose a day from Nov 1, 2026 to Dec 12, 2026."));
    expect([asked[1].lastDay, q("[data-crowdpool-leaving-plan]")]).toEqual(["2026-10-01", null]);
  });

  it("J1: each ended period waits for its answer before the press opens, and those ticked are named as not done", async () => {
    const open = ["p1", "p2"].map((deliveryId) => ({ deliveryId, partId: deliveryId === "p1" ? "o7-role" : "o7-cash", kind: deliveryId === "p1" ? "role" : "cash", dueOn: "2026-12-01", valueMinor: EUR(3_100), saidDelivered: deliveryId === "p1", paused: false, ended: deliveryId === "p1" ? null : "declined" }));
    dry = [{ status: 200, body: { plan: plan({ open }), shown: SHOWN, told: [{ name: null, email: null }] } }];
    await openBox();
    reason("Left.");
    // K65.2, K66.4: a role period is not done; a payment or a thing has no arrival recorded. K66.1: and why one recorded once is asked about.
    expect(["p1", "p2"].map((id) => q(`[data-crowdpool-leaving-not-done="${id}"]`)!.closest("label")!.textContent)).toEqual([expect.stringMatching(/^Not done: Role, due .*They say it was delivered\.$/), expect.stringMatching(/^No arrival recorded: Cash, due .*Money in declined it, so nothing issues for it\.$/)]);
    expect(q("[data-crowdpool-leaving-open-periods] legend")!.textContent).toBe("Not confirmed: answer each one first");
    fireEvent.click(q('[data-crowdpool-leaving-not-done="p1"]')!);
    expect([slipPress(), q("[data-crowdpool-leaving-needs]")?.textContent]).toEqual([null, "Answer each one above first."]);
    fireEvent.click(q('[data-crowdpool-leaving-not-done="p2"]')!);
    expect(q('[data-kit-slip-part="told"]')!.textContent).toContain("Nobody is told.");
    await pressIt();
    await waitFor(() => expect(asked[1]?.notDone).toEqual(["p1", "p2"]));
  });

  it("says plainly when the campaign counts no unfinished period, and when a paused one counts for nothing", async () => {
    const [p] = plan().running;
    dry = [{ status: 200, body: { plan: plan({ rule: "lost", lot: null, running: [{ ...p, countedMinor: 0 }, { ...p, deliveryId: "d10", paused: true, daysWorked: 0, partMinor: 0, countedMinor: 0 }] }), shown: SHOWN, told: [] } }];
    await openBox();
    expect(q('[data-crowdpool-leaving-running="d9"]')!.textContent).toContain("worth €1,100. This campaign does not count an unfinished period, so none of it counts.");
    expect(q('[data-crowdpool-leaving-running="d10"]')!.textContent).toContain("is paused, so no days in it count. If that is wrong, resume it in Deliveries first.");
    reason("Left.");
    expect(q("[data-kit-slip-none]")!.textContent).toBe("No village equity moves with this press.");
  });

  it("a press on something that moved since says so, shows it again as it stands, and keeps the reason typed", async () => {
    press = [{ status: 409, body: { error: "OFFER_CHANGED", field: "shown" } }];
    await openBox();
    reason("Moving home.");
    dry = [{ status: 200, body: { plan: plan({ lot: null }), shown: "c".repeat(32), told: [] } }];
    await pressIt();
    await waitFor(() => expect(asked).toHaveLength(3));
    expect(asked[2].dryRun).toBe(true);
    expect(q('[data-crowdpool-leaving] [role="alert"]')!.textContent).toContain("This offer changed since this page showed it");
    await waitFor(() => expect(q("[data-crowdpool-leaving-lot]")).toBeNull());
    expect((q("[data-crowdpool-leaving-reason]") as HTMLTextAreaElement).value).toBe("Moving home.");
  });

  const slipOf = async (over: Partial<LeavingPlan>, told: Array<{ name: string | null; email: string | null }> = [{ name: "Sade Mensah", email: "sade@example.test" }], b = board()) => {
    dry = [{ status: 200, body: { plan: plan(over), shown: SHOWN, told } }];
    await openBox(b);
    for (const p of over.open ?? []) fireEvent.click(q(`[data-crowdpool-leaving-not-done="${p.deliveryId}"]`)!);
    reason("Left.");
  };

  it("K65.6: the slip says what really happens to the part: issued now, or owed and why, each apart", async () => {
    const [p] = plan().running;
    await slipOf({});
    expect(q("[data-kit-slip-none]")!.textContent).toBe("€1,100 is confirmed as delivered, and the village equity it earns is issued now, at the village's rate.");
    cleanup();
    await slipOf({ running: [{ ...p, waits: ["rate-unset"] }] });
    expect(q("[data-kit-slip-none]")!.textContent).toBe("€1,100 is confirmed as delivered. Its village equity is not issued now and stays owed. Waits for the village's token rate.");
    cleanup();
    await slipOf({ running: [p, { ...p, deliveryId: "d11", partId: "o7-other", countedMinor: EUR(200), waits: ["no-account"] }] });
    expect(q("[data-kit-slip-none]")!.textContent).toBe("€1,100 is confirmed as delivered, and the village equity it earns is issued now, at the village's rate. €200 is confirmed as delivered. Its village equity is not issued now and stays owed. Waits until the person has an account to receive it.");
    cleanup();
    const b = board();
    await slipOf({}, undefined, { ...b, settings: { ...b.settings, test: true } });
    expect(q("[data-kit-slip-none]")!.textContent).toBe("This is a test campaign, so nothing is issued.");
  });

  it("K65.4, K65.7: the slip says what the letter will say, and lists everybody who gets one", async () => {
    const item = { deliveryId: "p1", partId: "o7-role", kind: "role", dueOn: "2026-12-01", valueMinor: EUR(3_100) };
    await slipOf({});
    const told = () => q('[data-kit-slip-part="told"]')!.textContent!;
    for (const words of ["recorded as not done", "may still need their yes", "Somebody named"]) expect(told(), words).not.toContain(words);
    expect(told()).toContain("1 letter, by email.");
    cleanup();
    await slipOf({ open: [{ ...item, saidDelivered: false, paused: false, ended: null }], payments: [{ ...item, deliveryId: "d3", partId: "o7-cash", kind: "cash" }] }, [{ name: "Sade Mensah", email: "sade@example.test" }, { name: "Pia", email: "pia@example.test" }]);
    for (const words of ["Sade Mensah", "Pia", "2 letters, by email.", "Each one you marked as not done, or with no arrival recorded.", "goes on, and may still need their yes.", "Somebody named on the offer reads about their own part alone, without your reason."]) expect(told(), words).toContain(words);
  });

  it("K65.5, K65.8: the plan says from which day the work counts, and names a role they still hold, with the door to where they are taken off it", async () => {
    const [p] = plan().running;
    await slipOf({ seats: ["o7-role"], running: [{ ...p, workedFrom: "2026-12-08", daysWorked: 4 }] });
    expect(q('[data-crowdpool-leaving-running="d9"]')!.textContent).toContain("The work began on Dec 8, 2026, so the days count from there.");
    const seat = q("[data-crowdpool-leaving-seats]")!;
    expect(seat.textContent).toContain("Still holding their role: Role. This press does not take them off it");
    expect(seat.querySelector("a")!.getAttribute("href")).toBe("/admin?tab=org-chart");
    cleanup();
    await slipOf({});
    expect(q("[data-crowdpool-leaving-seats]")).toBeNull();
    expect(q("[data-crowdpool-leaving-plan]")!.textContent).not.toContain("The work began");
  });

  it("K65.9: once recorded, the step folds to one line, with nothing left to press", async () => {
    const view = room(board());
    fireEvent.click(q('[data-crowdpool-leaving-open="o7"]')!);
    await waitFor(() => expect(q("[data-crowdpool-leaving-plan]")).not.toBeNull());
    const b = board();
    const after: BoardRead = { ...b, offers: b.offers.map((o) => (o.id === "o7" ? { ...o, state: "withdrawn" as const } : o)), facts: b.facts.map((f) => (f.offerId === "o7" ? { ...f, left: LEFT } : f)) };
    view.rerender(<BoardReady token="tok" board={after} reload={reload} firstPart="confirm" />);
    const row = q('[data-crowdpool-confirmed-offer="o7"]')!;
    expect(row.textContent).toBe("Sade Mensah · Left. Their last day: Dec 12, 2026");
    expect([q("[data-crowdpool-leaving]"), row.querySelectorAll("button").length]).toEqual([null, 0]);
  });

  it("K6: a steward named on the offer is told who answers it, and nothing is asked", () => {
    const b = board();
    room({ ...b, you: { id: "u-sade" } });
    fireEvent.click(q('[data-crowdpool-leaving-open="o7"]')!);
    expect(q('[data-crowdpool-own-offer="o7"]')).not.toBeNull();
    expect([q("[data-crowdpool-leaving-day]"), asked]).toEqual([null, []]);
  });
});

describe("K63 J4: what a leaver had not confirmed", () => {
  const left = (): BoardRead => {
    const b = board({ deliveries: fixtureDeliveries() });
    return { ...b, offers: b.offers.map((o) => (o.id === "o9" ? { ...o, state: "withdrawn" as const } : o)), facts: b.facts.map((f) => (f.offerId === "o9" ? { ...f, left: LEFT } : f)) };
  };

  it("reads as ended, in no chase list and in no count of what is behind; what was confirmed stays confirmed", () => {
    const before = boardFigures(board({ deliveries: fixtureDeliveries() }));
    expect([...before.chase.due, ...before.chase.behind].sort()).toEqual(expect.arrayContaining(["d5", "d6"]));
    const fig = boardFigures(left());
    const mine = fig.deliveries!.filter((d) => d.offerId === "o9");
    expect(Object.fromEntries(mine.map((d) => [d.row.id, d.state]))).toEqual({ d4: "confirmed", d5: "ended", d6: "ended", d7: "ended" });
    for (const id of ["d5", "d6", "d7"]) expect([...fig.chase.due, ...fig.chase.behind]).not.toContain(id);
    expect(asksFirst(mine)).toEqual([]);
  });

  it("offers no press on it in Deliveries, says it ended when they left, and says their last day", () => {
    room(left(), "deliveries");
    const card = q('[data-crowdpool-delivery-offer="o9"]')!;
    expect(card.querySelector("[data-crowdpool-delivery-left]")!.textContent).toBe("Left. Their last day: Dec 12, 2026");
    const rest = card.querySelector("[data-crowdpool-deliveries-rest]") as HTMLDetailsElement;
    rest.open = true;
    fireEvent(rest, new Event("toggle"));
    const row = q('[data-crowdpool-delivery="d5"]')!;
    const chip = (id: string) => q(`[data-crowdpool-delivery="${id}"] [data-crowdpool-delivery-chip]`)!.textContent;
    // K65: one the steward answered says so; only what was still to come ended with them.
    expect([chip("d5"), chip("d6"), chip("d7")]).toEqual(["Recorded as not done", "No arrival recorded", "Ended when they left"]);
    expect(row.querySelectorAll("button")).toHaveLength(0);
    expect(row.querySelector("[data-crowdpool-delivery-blocked]")).toBeNull();
  });

  it("K66.7: a payment that arrived is told by the day it arrived, never by a due day that will not come; one whose record ended, and one still standing, keep theirs", () => {
    const line = (over: Partial<DeliveryRow>, gone = true) => {
      const b = gone ? left() : board({ deliveries: fixtureDeliveries() });
      room({ ...b, deliveries: b.deliveries!.map((d) => (d.id === "d6" ? { ...d, dueOn: "2027-10-01", confirmed: true, recordedBy: "st-9", moneyInId: "mi-6", receivedOn: "2026-12-02", holds: ["awaiting-money-in"], ...over } : d)) }, "deliveries");
      document.querySelectorAll<HTMLDetailsElement>("[data-crowdpool-deliveries-rest]").forEach((d) => {
        d.open = true;
        fireEvent(d, new Event("toggle"));
      });
      const said = q('[data-crowdpool-delivery="d6"] p')!.textContent;
      cleanup();
      return said;
    };
    expect(line({})).toMatch(/, arrived Dec 2, 2026$/);
    expect(line({ holds: ["declined"] })).toMatch(/, due Oct 1, 2027$/);
    expect(line({}, false)).toMatch(/, due Oct 1, 2027$/);
  });
});

describe("K63 point 2: what an unfinished role period counts for, in Settings", () => {
  const at = (status: "draft" | "open", partWorked?: "lost"): BoardRead => {
    const b = board();
    return { ...b, campaign: { ...b.campaign, status }, settings: { ...b.settings, ...(partWorked ? { partWorked } : {}) } };
  };
  const choice = (r: "kept" | "lost") => q(`[data-crowdpool-part-worked="${r}"]`) as HTMLInputElement;

  it("is chosen while the campaign is a draft, unset reads kept, and the save sends it", () => {
    room(at("draft"), "settings");
    expect([choice("kept").checked, choice("lost").checked, choice("lost").disabled]).toEqual([true, false, false]);
    fireEvent.click(choice("lost"));
    expect(choice("lost").checked).toBe(true);
    const b = at("draft", "lost");
    expect([bodyOf(draftOf(at("draft")), b).partWorked, bodyOf(draftOf(b), b).partWorked]).toEqual(["kept", "lost"]);
  });

  it("is settled once the campaign opened: shown, and not to be changed", () => {
    room(at("open", "lost"), "settings");
    expect([choice("lost").checked, choice("lost").disabled, choice("kept").disabled]).toEqual([true, true, true]);
    expect(q('[data-crowdpool-setting="partWorked"]')!.textContent).toContain("Settled when the campaign opened.");
  });
});
