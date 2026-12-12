// @vitest-environment jsdom
/**
 * THE CAMPAIGN PAGE (MEMBER-1): the co-founder pop-up, the ask on the first screen with an investor door of the same
 * size, the tallies apart and never summed, totals only from the public floor, an honest bar, the cash line with its
 * worked example, the lot table, and every date in the village's zone.
 *
 * The page is driven through a real `fetch` of the payload shape api.ts reads, built by the contract's functions
 * (api.fixtures.ts), and read off the rendered DOM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { effectiveTargets } from "@shared/crowdpool";
import { cash, lotOffer, role } from "@shared/crowdpool/__fixtures__/campaign";
import { fixtureCampaign, CAT_A } from "@/components/crowdpool/api.fixtures";
import type { CampaignRead } from "@/components/crowdpool/api";
import { DOOR_SIZE } from "@/components/crowdpool/Cofounder";
import { moneyMinor } from "@/components/crowdpool/format";

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("wouter", () => ({
  useRoute: () => [true, { slug: "test-campaign" }],
  Link: ({ children, href, ...rest }: { children: ReactNode; href?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/modules/ModuleProvider", () => ({
  useModule: () => ({ id: "crowdpool", lifecycle: "members" }),
  useModules: () => ({ loaded: true }),
}));
vi.mock("@/lib/gameApi", () => ({ authToken: () => null, useGameConfig: () => null }));

import CrowdpoolVillage from "./CrowdpoolVillage";

let payload: CampaignRead;
beforeEach(() => {
  payload = fixtureCampaign();
  window.sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(payload), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function open() {
  const view = render(<CrowdpoolVillage />);
  await screen.findByRole("heading", { level: 1, name: "Co-found the village", hidden: true });
  return view;
}

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;

describe("the co-founder pop-up (R28, R29 item 8)", () => {
  it("opens when someone opens crowdpooling, says investors go another route, and has two doors of one size", async () => {
    await open();
    const popup = await waitFor(() => {
      const el = q("[data-cofounder-popup]");
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(popup.textContent).toContain("If you want to invest, please use the investor route.");
    expect(popup.textContent).toContain("every co-founder gives some of their own time through a role");
    const go = popup.querySelector("[data-cofounder-continue]") as HTMLElement;
    const invest = popup.querySelector("[data-investor-door]") as HTMLElement;
    for (const cls of DOOR_SIZE.split(" ")) {
      expect(go.className.split(" "), cls).toContain(cls);
      expect(invest.className.split(" "), cls).toContain(cls);
    }
    expect(invest.className).not.toMatch(/destructive/);
  });

  it("closes on the co-founder door and stays closed for the rest of the visit", async () => {
    await open();
    fireEvent.click(await screen.findByText("I'm joining as a co-founder"));
    await waitFor(() => expect(q("[data-cofounder-popup]")).toBeNull());
    cleanup();
    await open();
    expect(q("[data-cofounder-popup]")).toBeNull();
    // The words stay on the page all the same.
    expect(q('[data-cofounder-line="page"]')?.textContent).toContain("If you want to invest, please use the investor route.");
  });
});

describe("the ask (research REC-04, REC-05)", () => {
  it("comes before the tallies, names every category's minimum, the role line, the most years and the close date with its zone", async () => {
    await open();
    const ask = q("[data-ask-panel]") as HTMLElement;
    const tally = q("[data-tally-panel]") as HTMLElement;
    expect(ask.compareDocumentPosition(tally) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The ask comes before the co-founder line and the village's story, so a phone opens on it (screenshots at 390).
    expect(ask.compareDocumentPosition(q('[data-cofounder-line="page"]') as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const c of payload.settings.categories) {
      expect(q(`[data-ask-category="${c.id}"]`)?.textContent).toContain(moneyMinor(c.minimumMinor, "EUR"));
    }
    expect(q("[data-ask-role]")?.textContent).toContain(`up to ${payload.settings.maxYears}`);
    expect(q("[data-ask-close]")?.textContent).toMatch(/20 March 2027, Lisbon time/);
    expect(q("[data-ask-floors]")?.textContent).toContain("every offer is released");
  });

  it("puts the investor door beside the co-founder door at exactly the same size", async () => {
    await open();
    const start = q("[data-ask-panel] [data-start-offer]") as HTMLElement;
    const invest = q("[data-ask-panel] [data-investor-door]") as HTMLElement;
    expect(start.getAttribute("href")).toBe("/crowdpool/test-campaign/offer");
    expect(invest.getAttribute("href")).toBe("/investor");
    for (const cls of DOOR_SIZE.split(" ")) {
      expect(start.className.split(" ")).toContain(cls);
      expect(invest.className.split(" ")).toContain(cls);
    }
  });
});

describe("the tallies (R29 item 7; research REC-39, REC-42)", () => {
  it("shows each tier apart, with its own figures, and never their sum", async () => {
    await open();
    const t = payload.tally;
    expect(q('[data-tier="confirmed"] [data-tier-value]')?.textContent).toContain(moneyMinor(t.confirmed.valueMinor as number, "EUR"));
    const panel = (q("[data-tally-panel]") as HTMLElement).textContent ?? "";
    const summed = (t.shortlisted.valueMinor ?? 0) + (t.confirmed.valueMinor ?? 0) + (t.delivered.valueMinor ?? 0);
    expect(panel).not.toContain(moneyMinor(summed, "EUR"));
    expect(panel).not.toContain(moneyMinor((t.shortlisted.valueMinor ?? 0) + (t.confirmed.valueMinor ?? 0), "EUR"));
  });

  it("below the public floor shows the count and no totals", async () => {
    const one = [lotOffer([role({ id: "r", years: 5, commitmentPct: 100 }), cash(10_000, { id: "c" })], CAT_A, "a1", { id: "only", state: "confirmed" })];
    payload = fixtureCampaign({ offers: one });
    await open();
    expect(q('[data-tier="confirmed"] [data-tier-offers]')?.textContent).toBe("1 offer");
    expect(q('[data-tier="confirmed"] [data-tier-value]')).toBeNull();
    expect(q('[data-tier="confirmed"] [data-tier-below-floor]')).not.toBeNull();
  });

  it("draws a linear bar: its width is the tier's value over the value target", async () => {
    await open();
    const bar = q('[data-tier="confirmed"] [data-bar-width]') as HTMLElement;
    const expected = ((payload.tally.confirmed.valueMinor as number) / effectiveTargets(payload.settings).valueMinor) * 100;
    expect(Number(bar.dataset.barWidth)).toBeCloseTo(expected, 3);
    expect((q("[data-tally-panel]") as HTMLElement).textContent).not.toMatch(/%/);
  });
});

describe("the cash line and the lots (R2, C6; research REC-08, REC-10)", () => {
  it("states the cash still needed and opens the rule with a worked example from real lots", async () => {
    await open();
    const line = q('[data-cash-line="lots"]') as HTMLElement;
    expect(line.textContent).toContain(moneyMinor(payload.cash.cashStillNeededMinor, "EUR"));
    expect(line.textContent).toContain("We love and value people whose wealth is in other gifts");
    fireEvent.click(screen.getByText("How this is worked out"));
    const example = q("[data-cash-example]") as HTMLElement;
    const sorted = [...payload.cash.perLot].sort((a, b) => a.minimumMinor - b.minimumMinor);
    expect(example.textContent).toContain(moneyMinor(sorted[0].shareMinor, "EUR"));
    expect(example.textContent).toContain(moneyMinor(sorted[sorted.length - 1].shareMinor, "EUR"));
  });

  it("counts each category's lots, open lots and confirmed lots from the contract's figures", async () => {
    await open();
    for (const c of payload.settings.categories) {
      const all = payload.settings.lots.filter((l) => l.categoryId === c.id).length;
      const openHere = payload.cash.perLot.filter((l) => l.categoryId === c.id).length;
      const confirmed = payload.tally.confirmed.placesByCategory[c.id] ?? 0;
      expect(q(`[data-lot-category="${c.id}"] [data-lot-counts]`)?.textContent).toBe(`${all} ${all === 1 ? "lot" : "lots"}: ${openHere} open, ${confirmed} confirmed`);
    }
  });

  it("the open lots it names are exactly the contract's open lots", async () => {
    await open();
    fireEvent.click(screen.getByText("See each lot"));
    const openShown = Array.from(document.querySelectorAll('[data-lot-state="open"]')).map((e) => (e as HTMLElement).dataset.lot);
    expect(openShown.sort()).toEqual(payload.cash.perLot.map((l) => l.lotId).sort());
    expect(openShown.length).toBeGreaterThan(0);
  });
});
