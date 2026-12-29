// @vitest-environment jsdom
/**
 * K63: a partner named on an offer that was left reads the last day and what was counted of their own role period, and what
 * was not confirmed as ended, with nothing to press. The maker's own page is CrowdpoolOfferStatus.test.tsx's.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { setupI18n } from "@lingui/core";
import { I18nProvider } from "@lingui/react";
import { cash, EUR, role } from "@shared/crowdpool/__fixtures__/campaign";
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
  left: { lastDay: "2026-11-13", rule: "kept", payments: [], notDone: [{ deliveryId: "b", partId: "r2", kind: "role", dueOn: "2026-11-01", valueMinor: EUR(1_500) }], running: [{ deliveryId: "c", partId: "r2", startOn: "2026-11-01", workedFrom: "2026-11-01", waits: [], dueOn: "2026-12-01", periodMinor: EUR(1_500), daysWorked: 12, daysInPeriod: 30, partMinor: EUR(600), countedMinor: EUR(600), paused: false }] },
};

describe("K63: a partner on an offer that was left", () => {
  it("reads the last day, what was counted of their own period, what was recorded as not done, and no figure or date for years that will not come", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).endsWith("/named") ? { offers: [view] } : { roles: [] }), { status: 200, headers: { "Content-Type": "application/json" } })));
    render(<NamedOffers read={{ campaign: { slug: "test-campaign", timezone: FIXTURE_ZONE, today: "2026-12-12" }, settings, table } as unknown as CampaignRead} />);
    await waitFor(() => expect(document.querySelector("[data-left]")).not.toBeNull());
    const said = document.querySelector("[data-left]")!.textContent!;
    for (const words of ["13 November 2026", "Role: 12 of the 30 days of the period that began on Sunday, 1 November 2026 were worked. That part is counted: €600.", "Role, the period due Sunday, 1 November 2026: recorded as not done.", "What was still to come has ended."]) expect(said, words).toContain(words);
    // Only what was confirmed is listed, and the role's whole worth is not.
    expect(Array.from(document.querySelectorAll<HTMLElement>("[data-named-delivery]")).map((d) => [d.dataset.namedDelivery, d.dataset.deliveryState])).toEqual([["a", "confirmed"]]);
    expect(document.querySelector("[data-named-part]")!.textContent).not.toMatch(/€/);
    expect([document.querySelector("[data-named-state]"), document.querySelectorAll("button").length]).toEqual([null, 0]);
  });

  it("K66.7: no part stands with nothing under it, a payment is told by the day it arrived, and one with no arrival recorded is said once, never as confirmed", async () => {
    const pay = (id: string) => cash(700, { id, holderRef: "h2" });
    const paid = (id: string, over: Record<string, unknown>) => ({ ...delivery(id, "2027-12-28", true), partId: id, kind: "cash" as const, issued: false, ...over });
    const shown: HolderView = {
      ...view,
      parts: [...view.parts, pay("came"), pay("ended"), pay("never")],
      deliveries: [paid("came", { receivedOn: "2026-10-26", issued: true }), paid("ended", { receivedOn: "2026-10-26", holds: ["declined"] }), paid("never", { confirmed: false })],
      left: { ...view.left!, running: [], notDone: [{ deliveryId: "ended", partId: "ended", kind: "cash", dueOn: "2027-12-28", valueMinor: EUR(700) }] },
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).endsWith("/named") ? { offers: [shown] } : { roles: [] }), { status: 200, headers: { "Content-Type": "application/json" } })));
    render(<NamedOffers read={{ campaign: { slug: "test-campaign", timezone: FIXTURE_ZONE, today: "2026-12-12" }, settings, table } as unknown as CampaignRead} />);
    await waitFor(() => expect(document.querySelector("[data-left]")).not.toBeNull());
    expect(Array.from(document.querySelectorAll<HTMLElement>("[data-named-part]")).map((p) => [p.dataset.namedPart, p.textContent])).toEqual([["came", "CashMonday, 26 October 2026 · Delivered and confirmed"]]);
    expect(document.querySelector("[data-left]")!.textContent).toContain("Cash, due Tuesday, 28 December 2027: no arrival recorded.");
    expect(document.body.textContent).not.toContain("not received");
    // Nothing confirmed at all: the note stands alone, with no word of what is not there yet.
    cleanup();
    shown.deliveries = [];
    render(<NamedOffers read={{ campaign: { slug: "test-campaign", timezone: FIXTURE_ZONE, today: "2026-12-12" }, settings, table } as unknown as CampaignRead} />);
    await waitFor(() => expect(document.querySelector("[data-left]")).not.toBeNull());
    expect([document.querySelector("[data-named-part]"), document.querySelector("[data-named-no-parts]")]).toEqual([null, null]);
  });

  it("K66.7: a role is named from the library in the reader's language, as the maker's page names it", async () => {
    const asked: Array<string | null> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      const locale = new Headers(init?.headers).get("X-Village-Locale");
      if (String(url).endsWith("/roles")) asked.push(locale);
      const roles = [{ roleId: (view.parts[0] as { roleId: string }).roleId, name: locale === "es" ? "Cuidado de la huerta" : "Garden lead" }];
      return new Response(JSON.stringify(String(url).endsWith("/named") ? { offers: [view] } : { roles }), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    render(
      <I18nProvider i18n={setupI18n({ locale: "es", messages: { es: {} } })}>
        <NamedOffers read={{ campaign: { slug: "test-campaign", timezone: FIXTURE_ZONE, today: "2026-12-12" }, settings, table } as unknown as CampaignRead} />
      </I18nProvider>,
    );
    await waitFor(() => expect(document.querySelector("[data-named-part]")?.textContent).toContain("Cuidado de la huerta"));
    expect(document.querySelector("[data-left]")!.textContent).toContain("Cuidado de la huerta");
    expect(asked).toEqual(["es"]);
  });
});
