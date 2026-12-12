// @vitest-environment jsdom
/**
 * WHERE MY OFFER STANDS (MEMBER-7, MEMBER-8): the receipt, which choice a shortlisted person got, the confirmation
 * deadline from `confirmBy` in the village's zone with the agreement's version, only the acts `canMove` and
 * `canEditCore` open, the one withdrawal rule, and each delivery's state from `deliveryState`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { confirmBy, deliveryState } from "@shared/crowdpool";
import { fixtureOfferRead, ROLE_A } from "@/components/crowdpool/api.fixtures";
import type { OfferRead } from "@/components/crowdpool/api";
import { villageMoment, villageToday } from "@/components/crowdpool/format";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("wouter", () => ({
  useRoute: (p: string) => (p === "/crowdpool/offer/:id" ? [true, { id: "offer-1" }] : [false, null]),
  useLocation: () => ["/crowdpool/offer/offer-1", vi.fn()],
  Link: ({ children, href, ...rest }: { children: ReactNode; href?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/modules/ModuleProvider", () => ({ useModule: () => ({ id: "crowdpool", lifecycle: "members" }), useModules: () => ({ loaded: true }) }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => null, useGameConfig: () => null }));

import CrowdpoolOfferStatus from "./CrowdpoolOfferStatus";

let payload: OfferRead;
const posted: string[] = [];
beforeEach(() => {
  posted.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if ((init?.method ?? "GET") !== "GET") posted.push(`${init?.method} ${url} ${init?.body ?? ""}`);
      const body = url.endsWith("/roles") ? { roles: [{ id: ROLE_A, title: "Garden lead", summary: null, band: null, commitmentMin: null }] } : payload;
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
async function open(state: OfferRead["offer"]["state"], over: Partial<OfferRead> = {}) {
  payload = fixtureOfferRead(state, over);
  render(<CrowdpoolOfferStatus />);
  await waitFor(() => expect(q("[data-offer-state]")).not.toBeNull());
}

describe("the answers (research REC-27, REC-28)", () => {
  it("a shortlisted offer names the lot and which choice it was", async () => {
    await open("shortlisted");
    expect(q("[data-held-lot]")?.textContent).toBe("Held for A2, your second choice.");
  });

  it("a waitlisted offer gives its place in line and the stewards' reason", async () => {
    await open("waitlisted", { reason: "Every lot in this category is held for now." });
    expect(q("[data-waitlist-position]")?.textContent).toContain("number 4");
    expect(q("[data-reason]")?.textContent).toContain("Every lot in this category is held for now.");
  });
});

describe("confirming (R12, Q20; research REC-30)", () => {
  it("shows the deadline from confirmBy in the village's zone, the agreement version, and one button that sends it", async () => {
    await open("accepted");
    const deadline = confirmBy(new Date(payload.acceptedAt as string), payload.settings.confirmWindowDays) as Date;
    expect(q("[data-confirm-by]")?.textContent).toBe(`Please confirm by ${villageMoment(deadline, payload.campaign.timezone)}, Lisbon time.`);
    expect(q("[data-agreement-version]")?.textContent).toContain("version 3");
    fireEvent.click(q("[data-confirm-button]") as HTMLElement);
    await waitFor(() => expect(posted).toContain('POST /api/crowdpool/offers/offer-1/confirm {"agreementVersion":"3"}'));
  });
});

describe("the acts open to the person (research REC-18, REC-26)", () => {
  it("a sent offer can be changed and withdrawn, asked twice before withdrawing", async () => {
    await open("submitted");
    expect(q("[data-edit-offer]")).not.toBeNull();
    fireEvent.click(q("[data-withdraw]") as HTMLElement);
    expect(q("[data-withdraw-ask]")).not.toBeNull();
    fireEvent.click(q("[data-withdraw-yes]") as HTMLElement);
    await waitFor(() => expect(posted.some((p) => p.startsWith("POST /api/crowdpool/offers/offer-1/withdraw"))).toBe(true));
  });

  it("a confirmed offer can no longer be changed or withdrawn alone, and says the one rule", async () => {
    await open("confirmed");
    expect(q("[data-edit-offer]")).toBeNull();
    expect(q("[data-withdraw]")).toBeNull();
    expect(q("[data-withdraw-rule]")?.textContent).toContain("After you confirm, a steward records a withdrawal with you");
  });
});

describe("delivery over years (research REC-34, REC-35)", () => {
  it("reads each delivery's state off deliveryState, and offers 'I've delivered this' only when due or behind", async () => {
    const today = villageToday("Europe/Lisbon");
    const past = new Date(Date.parse(`${today}T00:00:00Z`) - 60 * 86_400_000).toISOString().slice(0, 10);
    const future = new Date(Date.parse(`${today}T00:00:00Z`) + 60 * 86_400_000).toISOString().slice(0, 10);
    const deliveries = [
      { id: "d1", partId: "r1", dueOn: past, saidDelivered: false, confirmed: false, paused: false },
      { id: "d2", partId: "c1", dueOn: future, saidDelivered: false, confirmed: false, paused: false },
      { id: "d3", partId: "c1", dueOn: past, saidDelivered: false, confirmed: true, paused: false },
    ];
    await open("delivering", { deliveries });
    for (const d of deliveries) {
      const want = deliveryState(d, today, payload.settings.behindAfterDays);
      expect(q(`[data-delivery="${d.id}"]`)?.dataset.deliveryState, d.id).toBe(want);
    }
    expect(q('[data-delivery="d1"]')?.dataset.deliveryState).toBe("behind");
    expect(q('[data-delivery="d1"] button')).not.toBeNull();
    expect(q('[data-delivery="d2"] button')).toBeNull();
    expect(q('[data-delivery="d3"] button')).toBeNull();
  });
});
