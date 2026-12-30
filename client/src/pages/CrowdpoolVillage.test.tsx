// @vitest-environment jsdom
/**
 * THE CAMPAIGN PAGE (MEMBER-1): the co-founder pop-up, the ask on the first screen with an investor door of the same
 * size, the tallies apart and never summed, totals only from the public floor, an honest bar, the cash line with its
 * worked example, the lot table with each lot's state in words, and every date in the village's zone.
 *
 * The page is driven through a real `fetch` of the payload lane ENGINE sends (built by the contract's `buildShareDoc`
 * in api.fixtures.ts), through api.ts's own adapter, and read off the rendered DOM.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { effectiveTargets, floorOf, publishableDescription } from "@shared/crowdpool";
import { cash, lotOffer, role } from "@shared/crowdpool/__fixtures__/campaign";
import { CAT_A, fixtureEngineCampaign, fixtureEngineOffer, fixtureSettings, type FixtureOver } from "@/components/crowdpool/api.fixtures";
import { toCampaignRead, type CampaignRead, type EngineCampaign, type EngineGate, type EngineOffer } from "@/components/crowdpool/api";
import { DOOR_SIZE } from "@/components/crowdpool/Cofounder";
import { GATE_WORDS_VERSION } from "@/components/crowdpool/words";
import { moneyMinor, moneyNeeded } from "@/components/crowdpool/format";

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

let raw: EngineCampaign;
let payload: CampaignRead;
let mine: EngineOffer[] = [];
/** ENGINE's holder view (REC-17): the offers others made that name the reader; null answers 401 as for a signed-out reader. */
let named: unknown[] | null = [];
/** ECON's answer to the person's "not mine" (K41 d). */
let notMineReply: { status: number; body: unknown } = { status: 200, body: { ok: true, duplicate: false, status: "disowned" } };
const posted: string[] = [];
/** The gate ENGINE answers with (R32); null: no route, so the page keeps its own record. */
let gate: EngineGate | null = null;
const acknowledged: string[] = [];
const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { "Content-Type": "application/json" } });

function serve(r: EngineCampaign) {
  raw = r;
  payload = toCampaignRead(r);
}

beforeEach(() => {
  serve(fixtureEngineCampaign());
  mine = [];
  named = [];
  notMineReply = { status: 200, body: { ok: true, duplicate: false, status: "disowned" } };
  posted.length = 0;
  gate = null;
  acknowledged.length = 0;
  window.sessionStorage.clear();
  // Most tests open the page behind an acknowledgement of the current words; the gate's own tests clear it.
  window.localStorage.setItem("crowdpool-gate:test-campaign", JSON.stringify({ personRef: "this-browser", at: "2026-12-12T00:00:00Z", textVersion: GATE_WORDS_VERSION }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/crowdpool/village/test-campaign/acknowledgement") {
        if (!gate) return new Response(JSON.stringify({ error: "NO_CAMPAIGN" }), { status: 404 });
        if (init?.method === "POST") {
          acknowledged.push(String(init.body));
          return json({ needed: false, version: gate.version });
        }
        return json(gate);
      }
      if (url === "/api/crowdpool/village/test-campaign") return json(raw);
      if (url === "/api/crowdpool/village/test-campaign/mine") return json({ offers: mine });
      if (url === "/api/crowdpool/village/test-campaign/named") return named === null ? new Response(JSON.stringify({ error: "SIGN_IN_FIRST" }), { status: 401 }) : json({ offers: named });
      if (url === "/api/crowdpool/money-in/not-mine" && init?.method === "POST") {
        posted.push(`POST ${url} ${init.body ?? ""}`);
        return new Response(JSON.stringify(notMineReply.body), { status: notMineReply.status, headers: { "Content-Type": "application/json" } });
      }
      if (url.startsWith("/api/crowdpool/deliveries/") && init?.method === "POST") {
        posted.push(`POST ${url} ${init.body ?? ""}`);
        return json({ ok: true });
      }
      return new Response(JSON.stringify({ error: "NO_CAMPAIGN" }), { status: 404 });
    }),
  );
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

describe("the crowdpool's own gate while the server keeps no record (R32)", () => {
  it("asks first, with the R28 line, the words, a tick, and two doors of one size; the tick opens the button", async () => {
    window.localStorage.clear();
    render(<CrowdpoolVillage />);
    const g = await waitFor(() => {
      const el = q("[data-cofounder-gate]");
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(g.dataset.cofounderGate).toBe(GATE_WORDS_VERSION);
    expect(q("[data-ask-panel]")).toBeNull();
    expect(g.querySelector("[data-cofounder-lead]")?.textContent).toContain("each one gives some of their own time through a role");
    expect(g.querySelector("[data-gate-text]")?.textContent).toContain("It is no investment with passive upside");
    const button = g.querySelector("[data-gate-acknowledge]") as HTMLButtonElement;
    const invest = g.querySelector("[data-investor-door]") as HTMLElement;
    for (const cls of DOOR_SIZE.split(" ")) {
      expect(button.className.split(" "), cls).toContain(cls);
      expect(invest.className.split(" "), cls).toContain(cls);
    }
    expect(invest.className).not.toMatch(/destructive/);
    expect(button.disabled).toBe(true);
    fireEvent.click(g.querySelector("[data-gate-tick] input") as HTMLElement);
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await waitFor(() => expect(q("[data-ask-panel]")).not.toBeNull());
    expect(JSON.parse(window.localStorage.getItem("crowdpool-gate:test-campaign") ?? "{}").textVersion).toBe(GATE_WORDS_VERSION);
  });

  it("does not ask again for the same words, and the line stays on the page", async () => {
    await open();
    expect(q("[data-cofounder-gate]")).toBeNull();
    expect(q('[data-cofounder-line="page"]')?.textContent).toContain("If you want to invest, please use the investor route.");
  });

  it("asks again when the platform's words have a new version", async () => {
    window.localStorage.setItem("crowdpool-gate:test-campaign", JSON.stringify({ personRef: "this-browser", at: "2026-12-01T00:00:00Z", textVersion: "platform-older" }));
    render(<CrowdpoolVillage />);
    await waitFor(() => expect(q("[data-cofounder-gate]")).not.toBeNull());
    expect(q("[data-ask-panel]")).toBeNull();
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
    for (const c of raw.categories) {
      expect(q(`[data-ask-category="${c.id}"]`)?.textContent).toContain(moneyMinor(c.minimumMinor, "EUR"));
    }
    expect(q("[data-ask-role]")?.textContent).toContain(`up to ${raw.terms.maxYears}`);
    expect(q("[data-ask-close]")?.textContent).toMatch(/20 March 2027, Lisbon time/);
    expect(q("[data-ask-floors]")?.textContent).toContain("every offer is released");
  });

  it("says \"from\" before a category's minimum when a lot in it asks more, on the ask and on the lot cards (walk 2, W9)", async () => {
    await open();
    // The read's lots carry each lot's minimum from the contract's `lotMinimumMinor` (buildShareDoc).
    const asksMore = (c: (typeof raw.categories)[number]) => raw.lots.some((l) => l.categoryId === c.id && l.minimumMinor > c.minimumMinor);
    expect(raw.categories.filter(asksMore).map((c) => c.id)).toEqual([CAT_A]);
    for (const c of raw.categories) {
      const figure = asksMore(c) ? `from ${moneyMinor(c.minimumMinor, "EUR")}` : moneyMinor(c.minimumMinor, "EUR");
      expect(q(`[data-ask-category="${c.id}"] [data-category-figure]`)?.textContent).toBe(figure);
      expect(q(`[data-lot-category="${c.id}"] [data-category-figure]`)?.textContent).toBe(figure);
    }
  });

  it("R51: by lots, while offers are taken, the ask is \"Choose your lot\" and each category opens the builder with it chosen", async () => {
    await open();
    const ask = q("[data-ask-panel]") as HTMLElement;
    expect(q("#cp-ask-heading")?.textContent).toBe("Choose your lot");
    expect(ask.textContent).not.toContain("The ask");
    expect(ask.textContent).not.toContain("Each lot asks a minimum value.");
    const asksMore = (c: (typeof raw.categories)[number]) => raw.lots.some((l) => l.categoryId === c.id && l.minimumMinor > c.minimumMinor);
    for (const c of raw.categories) {
      const card = q(`[data-ask-category="${c.id}"] [data-choose-category="${c.id}"]`) as HTMLElement;
      expect(card.tagName).toBe("A");
      expect(card.getAttribute("href")).toBe(`/crowdpool/test-campaign/offer?category=${encodeURIComponent(c.id)}`);
      const figure = asksMore(c) ? `from ${moneyNeeded(c.minimumMinor, "EUR")}` : moneyNeeded(c.minimumMinor, "EUR");
      // Its name starts with the words drawn on it, then says what it does (label in name).
      expect(card.getAttribute("aria-label")).toBe(`${c.label} ${figure}: choose this category`);
      // The card's own text, as it is read, is the start of its name: the two lines are apart by a space.
      expect(card.getAttribute("aria-label")!.startsWith(card.textContent!.trim())).toBe(true);
      expect(card.textContent!.trim()).toBe(`${c.label} ${figure}`);
      expect(card.querySelector("[data-category-figure]")?.textContent).toBe(figure);
      // The shared button's focus ring and 44px floor (client/src/index.css, .jw-btn).
      expect(card.className.split(" ")).toContain("jw-btn");
    }
    expect(screen.getByRole("link", { name: `${raw.categories[0].label} from ${moneyNeeded(raw.categories[0].minimumMinor, "EUR")}: choose this category` })).toBe(q(`[data-choose-category="${raw.categories[0].id}"]`));
  });

  it("R51: while offers are not taken the ask keeps its words, and no card is a link", async () => {
    serve({ ...fixtureEngineCampaign(), takesOffers: false });
    await open();
    expect(q("#cp-ask-heading")?.textContent).toBe("Each lot asks a minimum value.");
    expect(q("[data-choose-category]")).toBeNull();
    for (const c of raw.categories) expect(q(`[data-ask-category="${c.id}"]`)?.textContent).toContain(c.label);
  });

  it("reads the close date in the village's own zone, as the campaign read carries it", async () => {
    serve({ ...fixtureEngineCampaign(), timezone: "Pacific/Auckland" });
    await open();
    expect(q("[data-ask-close]")?.textContent).toMatch(/20 March 2027, Auckland time/);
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
  it("shows the public tallies, offered and confirmed by default, apart and never summed; the private two not at all", async () => {
    await open();
    const t = payload.tally;
    expect(Array.from(document.querySelectorAll("[data-tier]")).map((e) => (e as HTMLElement).dataset.tier)).toEqual(["offered", "confirmed"]);
    expect(t.shortlisted).toBeNull();
    expect(t.delivered).toBeNull();
    expect(q('[data-tier="offered"] [data-tier-value]')?.textContent).toContain(moneyMinor(t.offered!.valueMinor as number, "EUR"));
    expect(q('[data-tier="confirmed"] [data-tier-value]')?.textContent).toContain(moneyMinor(t.confirmed!.valueMinor as number, "EUR"));
    const panel = (q("[data-tally-panel]") as HTMLElement).textContent ?? "";
    expect(panel).not.toContain(moneyMinor((t.offered!.valueMinor ?? 0) + (t.confirmed!.valueMinor ?? 0), "EUR"));
  });

  it("shows the shortlisted and delivered tallies when the village makes them public", async () => {
    serve(fixtureEngineCampaign({ settings: { publicTallies: { offered: true, shortlisted: true, confirmed: true, delivered: true } } }));
    await open();
    expect(Array.from(document.querySelectorAll("[data-tier]")).map((e) => (e as HTMLElement).dataset.tier)).toEqual(["offered", "shortlisted", "confirmed", "delivered"]);
  });

  it("below the public floor shows the count and no totals", async () => {
    const one = [lotOffer([role({ id: "r", years: 5, commitmentPct: 100 }), cash(10_000, { id: "c" })], CAT_A, "a1", { id: "only", state: "confirmed" })];
    serve(fixtureEngineCampaign({ offers: one }));
    await open();
    expect(q('[data-tier="confirmed"] [data-tier-offers]')?.textContent).toBe("1 offer");
    expect(payload.tally.confirmed!.valueMinor).toBeNull();
    expect(q('[data-tier="confirmed"] [data-tier-value]')).toBeNull();
    expect(q('[data-tier="confirmed"] [data-tier-below-floor]')).not.toBeNull();
  });

  it("draws a linear bar: its width is the tier's value over the value target", async () => {
    await open();
    const bar = q('[data-tier="confirmed"] [data-bar-width]') as HTMLElement;
    expect(effectiveTargets(payload.settings).valueMinor).toBe(raw.targets.valueMinor);
    const expected = ((payload.tally.confirmed!.valueMinor as number) / raw.targets.valueMinor) * 100;
    expect(Number(bar.dataset.barWidth)).toBeCloseTo(expected, 3);
    expect((q("[data-tally-panel]") as HTMLElement).textContent).not.toMatch(/%/);
  });
});

describe("the cash line and the lots (R2, C6; research REC-08, REC-09, REC-10)", () => {
  it("gives each open lot's share, and opens the rule with a worked example from real lots", async () => {
    await open();
    const line = q('[data-cash-line="lots"]') as HTMLElement;
    expect(line.textContent).toContain("Each open lot carries a share of the cash the village still needs");
    expect(line.textContent).toContain("We love and value people whose wealth is in other gifts");
    fireEvent.click(screen.getByText("How this is worked out"));
    const example = q("[data-cash-example]") as HTMLElement;
    const shares = raw.lots.filter((l) => l.cashShareMinor !== null).sort((a, b) => a.minimumMinor - b.minimumMinor);
    // A computed share reads in whole units (walk W2): the fixture's shares carry cents, which the page rounds away.
    expect(example.textContent).toContain(moneyNeeded(shares[0].cashShareMinor as number, "EUR"));
    expect(example.textContent).toContain(moneyNeeded(shares[shares.length - 1].cashShareMinor as number, "EUR"));
    expect(example.textContent).not.toMatch(/[.,]\d{2}\b/);
  });

  it("K37 b: below the public floor, the rule says the shares are worked from the whole cash target until the floor is reached", async () => {
    const below = (settings: FixtureOver["settings"]) => {
      const c = fixtureEngineCampaign({ settings });
      return { ...c, cashPerOpenPlace: { ...c.cashPerOpenPlace, basis: null } };
    };
    serve(below({ publicBasis: "confirmed" }));
    await open();
    fireEvent.click(screen.getByText("How this is worked out"));
    expect(q("[data-cash-below-floor]")?.dataset.cashBelowFloor).toBe(String(floorOf(fixtureSettings().settings)));
    expect(q("[data-cash-below-floor]")?.textContent).toBe("Until 3 offers are confirmed, the shares are worked from the whole cash target, so a share can rise as lots are taken.");
    cleanup();
    serve(below({ publicBasis: "shortlisted", publicFloor: 5 }));
    await open();
    fireEvent.click(screen.getByText("How this is worked out"));
    expect(q("[data-cash-below-floor]")?.textContent).toBe("Until 5 offers are shortlisted, the shares are worked from the whole cash target, so a share can rise as lots are taken.");
    cleanup();
    // A village floor under the platform's reads as the platform's: the contract's floorOf, never the raw setting.
    serve(below({ publicBasis: "confirmed", publicFloor: 1 }));
    await open();
    fireEvent.click(screen.getByText("How this is worked out"));
    expect(q("[data-cash-below-floor]")?.textContent).toContain("Until 3 offers are confirmed");
  });

  it("K37 b: at or above the floor, the rule says nothing of it", async () => {
    const c = fixtureEngineCampaign();
    serve({ ...c, cashPerOpenPlace: { ...c.cashPerOpenPlace, basis: "confirmed" } });
    await open();
    fireEvent.click(screen.getByText("How this is worked out"));
    expect(q("[data-cash-how-panel]")).not.toBeNull();
    expect(q("[data-cash-below-floor]")).toBeNull();
  });

  it("counts each category's lots, open lots and confirmed lots from the server's figures", async () => {
    await open();
    for (const c of raw.categories) {
      const open = raw.lots.filter((l) => l.categoryId === c.id && l.taken === null).length;
      expect(q(`[data-lot-category="${c.id}"] [data-lot-counts]`)?.textContent).toBe(`${c.lots} ${c.lots === 1 ? "lot" : "lots"}: ${open} open, ${c.confirmed} confirmed`);
    }
  });

  it("says each lot's state in words: open, held for someone, confirmed", async () => {
    // A lot held on a private shortlist reads open in public (the contract's ShareLot.taken); here the shortlist is public.
    serve(fixtureEngineCampaign({ settings: { publicTallies: { offered: true, shortlisted: true, confirmed: true, delivered: false } } }));
    await open();
    fireEvent.click(screen.getByText("See each lot"));
    for (const l of raw.lots) {
      const row = q(`[data-lot="${l.id}"]`) as HTMLElement;
      expect(row.dataset.lotState).toBe(l.taken ?? "open");
      expect(row.textContent).toContain(l.taken === "confirmed" ? "Confirmed" : l.taken === "shortlisted" ? "Held for someone" : "Open");
    }
    expect(raw.lots.some((l) => l.taken === "shortlisted")).toBe(true);
    expect(raw.lots.some((l) => l.taken === "confirmed")).toBe(true);
  });
});

describe("the reader's own offer (research REC-19)", () => {
  it("links the offer the reader already has here", async () => {
    mine = [fixtureEngineOffer("submitted")];
    await open();
    await waitFor(() => expect(q("[data-my-offer] a")?.getAttribute("href")).toBe("/crowdpool/offer/offer-1"));
  });
});

describe("the crowdpool's own gate (R32)", () => {
  it("asks for the acknowledgement before the page opens, records it by version, then opens the page", async () => {
    gate = { needed: true, text: null, version: "v2", acknowledgedAt: null };
    render(<CrowdpoolVillage />);
    const g = await waitFor(() => {
      const el = q("[data-cofounder-gate]");
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(q("[data-ask-panel]")).toBeNull();
    expect(g.querySelector("[data-gate-text]")?.textContent).toContain("It is no investment with passive upside");
    expect(g.querySelector("[data-cofounder-lead]")?.textContent).toContain("each one gives some of their own time through a role");
    for (const cls of DOOR_SIZE.split(" ")) {
      expect((g.querySelector("[data-gate-acknowledge]") as HTMLElement).className.split(" ")).toContain(cls);
      expect((g.querySelector("[data-investor-door]") as HTMLElement).className.split(" ")).toContain(cls);
    }
    fireEvent.click(g.querySelector("[data-gate-tick] input") as HTMLElement);
    fireEvent.click(g.querySelector("[data-gate-acknowledge]") as HTMLElement);
    await waitFor(() => expect(q("[data-ask-panel]")).not.toBeNull());
    expect(acknowledged).toEqual(['{"version":"v2"}']);
  });

  it("opens straight away for a person who acknowledged these words", async () => {
    gate = { needed: false, text: "The village's own words.", version: "v2", acknowledgedAt: "2026-12-01T00:00:00Z" };
    await open();
    await waitFor(() => expect(q("[data-ask-panel]")).not.toBeNull());
    expect(q("[data-cofounder-gate]")).toBeNull();
  });

  it("asks again when the words changed, and shows the village's own words", async () => {
    gate = { needed: true, text: "The village's own words.", version: "v3", acknowledgedAt: null };
    render(<CrowdpoolVillage />);
    await waitFor(() => expect(q("[data-cofounder-gate]")?.dataset.cofounderGate).toBe("v3"));
    expect(q("[data-gate-text]")?.textContent).toBe("The village's own words.");
    expect(q("[data-ask-panel]")).toBeNull();
  });
});

describe("the approvals record stays with the stewards (ENGINE 49f5b6f9)", () => {
  it("never shows who recorded the approvals or their note, even when the read carries a real record", async () => {
    const approvals = { recordedBy: "Ana Ruiz-Steward", recordedAt: "2026-11-30T10:00:00Z", approved: true as const, note: "Counsel advised yes on the thirtieth" };
    serve(fixtureEngineCampaign({ settings: { approvals } }));
    await open();
    const text = document.body.textContent ?? "";
    expect(text).not.toContain("Ana Ruiz-Steward");
    expect(text).not.toContain("Counsel advised yes");
  });
});

describe("the offers others made that name the reader (REC-17)", () => {
  const cashPart = { id: "c-sam", kind: "cash" as const, amountMinor: 2_000_000, years: 1, holderRef: "h2" };
  const view = (over: Record<string, unknown> = {}) => ({
    offer: { id: "o-other", state: "confirmed", seatKind: "household" },
    campaign: { id: "camp", slug: "test-campaign", title: "Co-found the village" },
    namedBy: "Wren",
    holders: [{ ref: "h2", name: "Sam", verified: true }],
    parts: [cashPart],
    deliveries: [{ id: "d-sam", partId: "c-sam", kind: "cash", dueOn: "2026-12-01", valueMinor: 2_000_000, saidDelivered: true, confirmed: false, paused: false, tokenUnits: null, holds: [], issued: false, held: false, receivedOn: "2026-12-10", issuedAt: null, moneyIn: { fingerprint: "MI-SAM1", awaitingYes: true } }],
    ...over,
  });

  it("K66.5: while the gate stands, an offer that was confirmed is above it, with its yes; one not confirmed yet and the rest of the campaign stay behind it; past it each is drawn once", async () => {
    const reads = () => (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((c) => String(c[0]).endsWith("/named")).length;
    gate = { needed: true, known: true, text: null, version: "ack-1", acknowledgedAt: null };
    const left = { lastDay: "2026-11-13", rule: "kept", running: [], notDone: [], payments: [] };
    const states = ["confirmed", "delivering", "complete", "submitted", "accepted", "withdrawn"].map((state) => view({ offer: { id: `o-${state}`, state, seatKind: "household" }, parts: [], deliveries: [] }));
    named = [view(), ...states, view({ offer: { id: "o-left", state: "withdrawn", seatKind: "household" }, left, parts: [], deliveries: [] })];
    render(<CrowdpoolVillage />);
    await waitFor(() => expect(q("[data-named-offers]")).not.toBeNull());
    const drawn = () => Array.from(document.querySelectorAll<HTMLElement>("[data-named-offer]")).map((o) => o.dataset.namedOffer);
    expect(drawn()).toEqual(["o-other", "o-confirmed", "o-delivering", "o-complete", "o-left"]);
    const card = q("[data-cofounder-gate]")!;
    expect(q("[data-named-offers]")!.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect([q("[data-ask-panel]"), q("[data-tally-panel]"), q("[data-my-offer]"), q("[data-money-in-yes-button]") !== null]).toEqual([null, null, null, true]);
    fireEvent.click(card.querySelector("[data-gate-tick] input") as HTMLElement);
    fireEvent.click(card.querySelector("[data-gate-acknowledge]") as HTMLElement);
    await waitFor(() => expect(q("[data-ask-panel]")).not.toBeNull());
    await waitFor(() => expect(drawn()).toEqual(["o-other", ...states.map((s) => s.offer.id), "o-left"]));
    expect([document.querySelectorAll("[data-named-offers]").length, reads()]).toEqual([1, 2]);
  });

  it("K66.5: a part's dates fold, so the reader's yes and the gate are never under seven years of them; one due, or waiting for a yes, stays open", async () => {
    gate = { needed: true, known: true, text: null, version: "ack-1", acknowledgedAt: null };
    const row = (id: string, dueOn: string, over: Record<string, unknown> = {}) => ({ ...(view().deliveries as Record<string, unknown>[])[0], id, dueOn, saidDelivered: false, receivedOn: null, moneyIn: null, ...over });
    const today = raw.today!;
    named = [view({ deliveries: [row("due", today), row("next", "2028-01-01"), row("later", "2029-01-01"), row("yes", "2030-01-01", { confirmed: true, moneyIn: { fingerprint: "MI-1", awaitingYes: true } })] })];
    render(<CrowdpoolVillage />);
    await waitFor(() => expect(q("[data-named-fold]")).not.toBeNull());
    const folded = Array.from(document.querySelectorAll<HTMLElement>("[data-named-delivery]")).map((d) => [d.dataset.namedDelivery, d.closest("[data-named-fold]") !== null]);
    expect(folded).toEqual([["due", false], ["yes", false], ["next", true], ["later", true]]);
    expect([(q("[data-named-fold]") as HTMLDetailsElement).open, q("[data-named-fold] summary")!.textContent]).toEqual([false, "Each date and how it stands"]);
  });

  it("K66.5: nothing is asked for above the gate for a reader the server does not know", async () => {
    gate = { needed: true, known: false, text: null, version: "ack-1", acknowledgedAt: null };
    named = [view()];
    render(<CrowdpoolVillage />);
    await waitFor(() => expect(q("[data-cofounder-gate]")).not.toBeNull());
    await new Promise((r) => setTimeout(r, 20));
    expect([q("[data-named-offers]"), (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.some((c) => String(c[0]).endsWith("/named"))]).toEqual([null, false]);
  });

  it("K41 d: beside the partner's yes, says it is not their payment by the same fingerprint, then the row says so", async () => {
    named = [view()];
    await open();
    await waitFor(() => expect(q("[data-money-in-yes] [data-not-mine]")).not.toBeNull());
    const after = view();
    named = [{ ...after, deliveries: [{ ...(after.deliveries as Record<string, unknown>[])[0], holds: ["disowned"], moneyIn: null }] }];
    fireEvent.click(q("[data-not-mine]") as HTMLElement);
    fireEvent.click(q("[data-not-mine-send]") as HTMLElement);
    await waitFor(() => expect(posted).toContain('POST /api/crowdpool/money-in/not-mine {"fingerprint":"MI-SAM1"}'));
    await waitFor(() => expect(q('[data-named-delivery="d-sam"] [data-delivery-disowned]')).not.toBeNull());
    expect(q("[data-money-in-yes]")).toBeNull();
    expect(q("[data-named-not-mine-said]")).toBeNull();
  });

  it("K41 d: a refusal on the partner's view is said in the view, with its next step", async () => {
    notMineReply = { status: 409, body: { error: "wrong_state" } };
    named = [view()];
    await open();
    await waitFor(() => expect(q("[data-not-mine]")).not.toBeNull());
    fireEvent.click(q("[data-not-mine]") as HTMLElement);
    fireEvent.click(q("[data-not-mine-send]") as HTMLElement);
    await waitFor(() => expect(q("[data-named-not-mine-said]")?.textContent).toBe("This payment is already confirmed, so only a steward can decline it now. Reply to the stewards' email to tell them it is not yours."));
  });

  it("shows the reader's own part and lets them say yes to their payment by its fingerprint", async () => {
    named = [view()];
    await open();
    await waitFor(() => expect(q("[data-named-offers]")).not.toBeNull());
    expect(q('[data-named-offer="o-other"]')?.textContent).toContain("Wren named you on their offer.");
    expect(q('[data-named-part="c-sam"]')?.textContent).toContain(moneyMinor(2_000_000, "EUR"));
    expect(q("[data-money-in-yes]")?.textContent).toContain("MI-SAM1");
    // The row reads by where the payment stands, and the record's code sits folded beside the plain sentence.
    expect(q('[data-named-delivery="d-sam"]')?.textContent).toContain("Recorded by the stewards, waiting for your yes");
    expect(q("[data-money-in-yes] [data-money-in-code]")?.textContent).toBe("The record's codeMI-SAM1");
    expect(q("[data-money-in-yes]")?.textContent).toContain("If that is your payment, say so.");
    expect(q("[data-money-in-yes]")?.textContent).not.toContain("Its record reads");
    fireEvent.click(q("[data-money-in-yes-button]") as HTMLElement);
    await waitFor(() => expect(posted).toContain('POST /api/crowdpool/deliveries/d-sam/yes {"fingerprint":"MI-SAM1"}'));
  });

  it("asks a reader who has not confirmed their address to do so, and says so when nothing is under their name", async () => {
    named = [view({ holders: [{ ref: "h2", name: "Sam", verified: false }], parts: [], deliveries: [], namedBy: null })];
    await open();
    await waitFor(() => expect(q("[data-named-offers]")).not.toBeNull());
    expect(q('[data-named-offer="o-other"]')?.textContent).toContain("Someone named you on their offer.");
    expect(q("[data-named-confirm]")).not.toBeNull();
    expect(q("[data-named-no-parts]")).not.toBeNull();
  });

  it("marks a stated value as awaiting a steward's valuation (K19)", async () => {
    named = [view({ parts: [{ id: "g-sam", kind: "equipment", mode: "give", quantity: 1, unit: "tractor", statedValueMinor: 500_000, years: 1, holderRef: "h2" }], deliveries: [] })];
    await open();
    await waitFor(() => expect(q('[data-named-part="g-sam"]')).not.toBeNull());
    expect(q('[data-named-part="g-sam"] [data-named-awaiting]')).not.toBeNull();
  });

  it("shows nothing to a reader named nowhere, or signed out", async () => {
    await open();
    expect(q("[data-named-offers]")).toBeNull();
    cleanup();
    named = null;
    await open();
    expect(q("[data-named-offers]")).toBeNull();
  });
});

describe("each category's own line (K34, contract v1.2.13)", () => {
  const RYE = "Each comes with its condo built. The sooner you reserve, the more say you have in its design.";
  const about = (id: string) => q(`[data-lot-category="${id}"] [data-category-description]`);

  it("shows the village's line under its category from the whole settings, as text, and nothing for one the contract refuses or one with none", async () => {
    const [a, b, c, ...rest] = fixtureSettings().settings.categories;
    const categories = [{ ...a, description: RYE }, { ...b, description: "Write to us at sales@example.org to reserve" }, { ...c, description: "Built <b>first</b>" }, ...rest];
    expect(publishableDescription(categories[1].description)).toBeNull();
    expect(publishableDescription(categories[2].description)).toBe("Built <b>first</b>");
    serve(fixtureEngineCampaign({ settings: { categories } }));
    await open();
    expect(about(a.id)?.textContent).toBe(RYE);
    expect(about(b.id)).toBeNull();
    expect(about(c.id)?.textContent).toBe("Built <b>first</b>");
    expect(q(`[data-lot-category="${c.id}"] b`)).toBeNull();
    for (const r of rest) expect(about(r.id)).toBeNull();
  });
});
/** K46: the banner is there, drawn as the app's own layer, never pressed, hidden from screen readers, with one line read. */
function expectTestBanner(word = "TEST") {
  const layer = document.querySelector("[data-test-banner]") as HTMLElement | null;
  expect(layer).not.toBeNull();
  expect(layer?.getAttribute("aria-hidden")).toBe("true");
  for (const cls of ["pointer-events-none", "fixed", "inset-0", "z-40"]) expect(layer?.className.split(" ")).toContain(cls);
  expect(layer?.textContent).toBe(word);
  expect(document.querySelectorAll("[data-test-campaign-said]")).toHaveLength(1);
  expect(document.querySelector("[data-test-campaign-said]")?.className).toBe("sr-only");
}

describe("K46: a TEST campaign's page says so across the centre", () => {
  it("shows the banner when the settings mark the campaign TEST, and the page's doors still work", async () => {
    serve(fixtureEngineCampaign({ settings: { test: true } }));
    await open();
    expectTestBanner();
    expect(document.querySelector("[data-test-campaign-said]")?.textContent).toBe("This is a test campaign.");
    // The banner takes no press: the category cards and the doors are still links.
    expect(q("[data-choose-category]")?.tagName).toBe("A");
    expect(q("[data-ask-panel] [data-start-offer]")?.getAttribute("href")).toBe("/crowdpool/test-campaign/offer");
  });

  it("shows nothing for a campaign not marked TEST, or marked with anything but true", async () => {
    await open();
    expect(q("[data-test-banner]")).toBeNull();
    expect(q("[data-test-campaign-said]")).toBeNull();
    cleanup();
    serve(fixtureEngineCampaign({ settings: { test: "true" as never } }));
    await open();
    expect(q("[data-test-banner]")).toBeNull();
  });
});
