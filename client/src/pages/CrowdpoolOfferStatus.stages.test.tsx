// @vitest-environment jsdom
/**
 * WHERE MY OFFER STANDS, A RECORDED PAYMENT'S STAGES AND AN OFFER THAT HAS ENDED. What it holds:
 *
 *   - a payment the stewards recorded reads by where it stands: waiting for the person's yes, then for the second
 *     key, then delivered and confirmed once its units have issued
 *   - the yes is asked in a plain sentence; the record's code stays on the page, folded, and still goes with the yes
 *   - an offer that has ended asks for no name and states no withdrawal rule
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { FIXTURE_AGREEMENT, FIXTURE_ZONE, ROLE_A, fixtureEngineCampaign, fixtureEngineOffer } from "@/components/crowdpool/api.fixtures";
import type { EngineOffer } from "@/components/crowdpool/api";
import { villageToday } from "@/components/crowdpool/format";
import { recordedStage } from "@/components/crowdpool/words";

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
vi.mock("@/modules/ModuleProvider", () => ({
  useModule: () => ({ id: "crowdpool", lifecycle: "members" }),
  useModules: () => ({ loaded: true, signInToSee: [] }),
}));
vi.mock("@/components/modules/ModuleGate", () => ({ default: () => <p data-module-gate="">gate</p> }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => null, useGameConfig: () => null }));

import CrowdpoolOfferStatus from "./CrowdpoolOfferStatus";

let offer: EngineOffer;
const posted: string[] = [];
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } });
beforeEach(() => {
  posted.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if ((init?.method ?? "GET") !== "GET") {
        posted.push(`${init?.method} ${url} ${init?.body ?? ""}`);
        return json(offer);
      }
      if (url === "/api/crowdpool/offers/offer-1") return json(offer);
      if (url === "/api/crowdpool/village/test-campaign") return json(fixtureEngineCampaign());
      if (url === "/api/crowdpool/village/test-campaign/agreement") return json(FIXTURE_AGREEMENT);
      if (url === "/api/crowdpool/village/test-campaign/roles") return json({ roles: [{ roleId: ROLE_A, name: "Garden lead", circleId: null, aim: null, band: null, bandHidden: false, commitmentMin: null, comingSoon: false }] });
      return new Response("{}", { status: 404 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
async function open(state: EngineOffer["offer"]["state"], over: Partial<EngineOffer> = {}) {
  offer = fixtureEngineOffer(state, over);
  render(<CrowdpoolOfferStatus />);
  await waitFor(() => expect(q("[data-offer-state]")).not.toBeNull());
}
type Row = NonNullable<EngineOffer["deliveries"]>[number];
/** Cash a steward recorded: first key in, and money in's record waits. */
const recorded = (over: Record<string, unknown> = {}) =>
  ({
    id: "d9", partId: "c1", kind: "cash" as const, dueOn: villageToday(FIXTURE_ZONE), valueMinor: 2_000_000, saidDelivered: true, confirmed: true, paused: false,
    tokenUnits: 20000, holds: ["awaiting-money-in"], issued: false, held: false, receivedOn: "2026-11-02", issuedAt: null, moneyIn: { fingerprint: "MI-7Q2K-0123456789abcdef", awaitingYes: true }, ...over,
  }) as Row;
const line = () => q('[data-delivery="d9"] [data-delivery-line]')!.textContent!;

describe("a recorded payment reads by where it stands", () => {
  it("first: recorded by the stewards, waiting for the person's yes", async () => {
    await open("delivering", { deliveries: [recorded()] });
    expect(line()).toContain("Recorded by the stewards, waiting for your yes");
    expect(line()).not.toContain("Delivered and confirmed");
  });
  it("then: recorded, waiting for the stewards' second key", async () => {
    await open("delivering", { deliveries: [recorded({ moneyIn: null })] });
    expect(line()).toContain("Recorded, waiting for the stewards' second key");
    expect(line()).not.toContain("Delivered and confirmed");
    expect(q("[data-money-in-yes]")).toBeNull();
  });
  it("last: delivered and confirmed, once its units have issued", async () => {
    await open("delivering", { deliveries: [recorded({ moneyIn: null, holds: [], issued: true, issuedAt: "2026-12-12T15:30:00.000Z" })] });
    expect(line()).toContain("Delivered and confirmed");
  });
  it("the stage is read off the row alone", () => {
    const row = { issued: false, held: false, holds: ["awaiting-money-in"], moneyIn: null as { awaitingYes: boolean } | null };
    expect(recordedStage({ ...row, moneyIn: { awaitingYes: true } })).toBe("awaiting-yes");
    expect(recordedStage(row)).toBe("awaiting-second-key");
    expect(recordedStage({ ...row, issued: true, holds: [] })).toBeNull();
    // Held by the village's switch for cash, or a role's season with no record: each keeps its own word.
    expect(recordedStage({ ...row, held: true })).toBeNull();
    expect(recordedStage({ ...row, holds: [] })).toBeNull();
  });
});

describe("the yes is asked in a plain sentence", () => {
  it("the sentence carries no code; the code is folded beside it and still goes with the yes", async () => {
    await open("delivering", { deliveries: [recorded()] });
    const ask = q("[data-money-in-yes]")!;
    const sentence = ask.querySelector("span")!.textContent!;
    expect(sentence).toMatch(/^The stewards recorded .+, arriving Monday, 2 November 2026\. If that is your payment, say so\.$/);
    expect(sentence).not.toContain("MI-7Q2K");
    const code = ask.querySelector("[data-money-in-code]") as HTMLDetailsElement;
    expect(code.tagName).toBe("DETAILS");
    expect(code.open).toBe(false);
    expect(code.querySelector("summary")!.textContent).toBe("The record's code");
    expect(code.textContent).toContain("MI-7Q2K-0123456789abcdef");
    fireEvent.click(q("[data-money-in-yes-button]") as HTMLElement);
    await waitFor(() => expect(posted).toContain('POST /api/crowdpool/deliveries/d9/yes {"fingerprint":"MI-7Q2K-0123456789abcdef"}'));
  });
});

describe("an offer that has ended asks for nothing more", () => {
  for (const state of ["withdrawn", "declined", "lapsed"] as const) {
    it(`${state}: no name field, no name tick, no withdrawal rule`, async () => {
      await open(state);
      expect(q("[data-status-summary]")).not.toBeNull();
      expect(document.getElementById("cp-status-name")).toBeNull();
      expect(q("[data-show-name]")).toBeNull();
      expect(q("[data-withdraw-rule]")).toBeNull();
    });
  }
  it("an offer still alive keeps all three", async () => {
    await open("submitted");
    expect(document.getElementById("cp-status-name")).not.toBeNull();
    expect(q("[data-show-name]")).not.toBeNull();
    expect(q("[data-withdraw-rule]")).not.toBeNull();
  });
});
