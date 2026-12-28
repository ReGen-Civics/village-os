// @vitest-environment jsdom
/**
 * K63: a partner named on an offer that was left reads the last day and what was counted of their own role period, and what
 * was not confirmed as ended, with nothing to press. The maker's own page is CrowdpoolOfferStatus.test.tsx's.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { EUR, role } from "@shared/crowdpool/__fixtures__/campaign";
import { FIXTURE_ZONE, fixtureSettings } from "./api.fixtures";
import type { CampaignRead, HolderView } from "./api";

import NamedOffers from "./NamedOffers";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const { settings, table } = fixtureSettings();
const delivery = (id: string, dueOn: string, confirmed: boolean) => ({ id, partId: "r2", kind: "role" as const, dueOn, valueMinor: EUR(1_500), saidDelivered: false, confirmed, paused: false, tokenUnits: null, holds: [], issued: confirmed, held: false });
const view: HolderView = {
  offer: { id: "offer-9", state: "withdrawn", seatKind: "household" },
  campaign: { id: "camp-1", slug: "test-campaign", title: "Test" },
  namedBy: "Wren",
  holders: [{ ref: "h2", name: "Partner", verified: true }],
  parts: [role({ id: "r2", holderRef: "h2" })],
  deliveries: [delivery("a", "2026-10-01", true), delivery("b", "2026-11-01", false)],
  left: { lastDay: "2026-11-13", rule: "kept", notDone: [], running: [{ deliveryId: "c", partId: "r2", startOn: "2026-11-01", dueOn: "2026-12-01", periodMinor: EUR(1_500), daysWorked: 12, daysInPeriod: 30, partMinor: EUR(600), countedMinor: EUR(600), paused: false }] },
};

describe("K63: a partner on an offer that was left", () => {
  it("reads the last day, what was counted of their own period, and what ended", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).endsWith("/named") ? { offers: [view] } : { roles: [] }), { status: 200, headers: { "Content-Type": "application/json" } })));
    render(<NamedOffers read={{ campaign: { slug: "test-campaign", timezone: FIXTURE_ZONE, today: "2026-12-12" }, settings, table } as unknown as CampaignRead} />);
    await waitFor(() => expect(document.querySelector("[data-left]")).not.toBeNull());
    expect(document.querySelector("[data-left]")!.textContent).toContain("13 November 2026");
    expect(document.querySelector("[data-left]")!.textContent).toContain("You worked 12 of the 30 days");
    expect(Array.from(document.querySelectorAll<HTMLElement>("[data-named-delivery]")).map((d) => d.dataset.deliveryState)).toEqual(["confirmed", "ended"]);
    expect(document.querySelectorAll("button")).toHaveLength(0);
  });
});
