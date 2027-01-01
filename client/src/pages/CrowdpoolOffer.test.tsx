// @vitest-environment jsdom
/**
 * SAVE TO FINISH LATER (MEMBER-6, research REC-19): an offer in progress saves itself through the role proposals'
 * `useAutosave`, and closing the page halfway and coming back restores every part. Send flushes the last change,
 * submits, sends the name tick when it is ticked, and opens the status page; a refusal from the server comes back in
 * the builder's own sentences.
 *
 * The server here is an in-memory stand-in answering exactly as lane ENGINE's routes do (bodies with `self` and holder
 * names in, `makerView` out, `{ error, codes }` on a refusal).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { checkOffer, type Offer } from "@shared/crowdpool";
import { CAT_A, FIXTURE_ROLES, fixtureEngineCampaign, fixtureEngineOffer, fixtureSettings } from "@/components/crowdpool/api.fixtures";
import { AUTOSAVE } from "@/components/roleProposal/useAutosave";
import { PATIENCE } from "@/components/crowdpool/api";
import { GATE_WORDS_VERSION } from "@/components/crowdpool/words";

const navigate = vi.fn();
vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("wouter", () => ({
  useRoute: () => [true, { slug: "test-campaign" }],
  useLocation: () => ["/crowdpool/test-campaign/offer", navigate],
  Link: ({ children, href, ...rest }: { children: ReactNode; href?: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/modules/ModuleProvider", () => ({ useModule: () => ({ id: "crowdpool", lifecycle: "members" }), useModules: () => ({ loaded: true }) }));
vi.mock("@/lib/gameApi", () => ({ authToken: () => null, useGameConfig: () => null, useSeason: () => ({ today: "2026-12-12", seasons: [{ id: "s-old", name: "Last season", startsOn: "2026-06-01", endsOn: "2026-11-30" }, { id: "s-next", name: "Next season", startsOn: "2027-01-01", endsOn: "2027-03-31" }] }) }));
vi.mock("@/components/roleCard/ValueCallout", () => ({ default: () => null }));

import CrowdpoolOffer from "./CrowdpoolOffer";

/** The stand-in server: one stored body and its state, and what the next submit answers. */
interface Body {
  seatKind: Offer["seatKind"];
  holders: Array<{ ref: string; name: string | null; email?: string | null }>;
  place: Offer["place"];
  parts: Offer["parts"];
}
let stored: { body: Body; state: Offer["state"] } | null = null;
let submitAnswer: { status: number; body: unknown } | null = null;
/** What the next save of a made offer answers, when a test asks for a refusal. */
let saveAnswer: { status: number; body: unknown } | null = null;
let shown: unknown = null;
/**
 * Presses the village takes whose answer never reaches the page ("lost"), or that never reach the village ("down"), by door.
 * "hangs": taken, and never answered. "cut": taken, and the yes arrives with half its words.
 */
const signal: Partial<Record<"create" | "save" | "submit" | "show-name" | "read" | "mine", "lost" | "down" | "broken" | "hangs" | "cut">> = {};
/** How many offers were made. */
let made = 0;
const weak = (door: keyof typeof signal, when: "lost" | "down") => {
  if (signal[door] !== when) return;
  delete signal[door];
  throw new TypeError("Failed to fetch");
};
/** A request nobody answers: it ends when the page stops waiting, as a browser ends it. */
const never = (init?: RequestInit) => new Promise<Response>((_, end) => init?.signal?.addEventListener("abort", () => end(new DOMException("Aborted", "AbortError"))));
/** K16: the people named who have confirmed their address, as the stand-in server holds it. */
const confirmed = new Set<string>();
const calls: string[] = [];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
/** The server's mark of what is stored: it moves with every save. */
const mark = () => `m:${JSON.stringify(stored?.body ?? null)}`;
/** ENGINE's makerView of the stored body, its check run by the contract on the village's settings. */
function view(statusToken?: string) {
  const { settings, table } = fixtureSettings();
  const base = fixtureEngineOffer("draft");
  const b = stored!.body;
  const offer: Offer = { ...base.offer, id: "o-9", state: stored!.state, seatKind: b.seatKind, holders: b.holders.map((h) => ({ ref: h.ref })), place: b.place, parts: b.parts };
  return {
    ...base,
    offer,
    bodyMark: mark(),
    holders: b.holders.map((h) => ({ ref: h.ref, name: h.name, self: h.ref === "self", email: h.email ?? null, verified: h.ref === "self" || confirmed.has(h.ref) })),
    check: checkOffer(offer, settings, table),
    ...(statusToken ? { statusToken } : {}),
  };
}

/** K46: whether the stand-in serves the campaign marked TEST. */
let campaignIsTest = false;
/** K47: a door that answers ENGINE's "gone" (404 `{ error }` only), or none. */
let goneOn: { door: "create" | "save"; code: "CAMPAIGN_GONE" | "OFFER_GONE" } | null = null;
beforeEach(() => {
  AUTOSAVE.delayMs = 0;
  PATIENCE.ms = 20_000;
  campaignIsTest = false;
  goneOn = null;
  stored = null;
  submitAnswer = null;
  saveAnswer = null;
  shown = null;
  made = 0;
  for (const door of Object.keys(signal)) delete signal[door as keyof typeof signal];
  confirmed.clear();
  calls.length = 0;
  navigate.mockReset();
  window.localStorage.clear();
  window.sessionStorage.clear();
  // The builder stands behind the crowdpool's gate (R32): these tests open it with the current words acknowledged.
  window.localStorage.setItem("crowdpool-gate:test-campaign", JSON.stringify({ personRef: "this-browser", at: "2026-12-12T00:00:00Z", textVersion: GATE_WORDS_VERSION }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push(`${method} ${url}`);
      if (url === "/api/crowdpool/village/test-campaign") return json(fixtureEngineCampaign(campaignIsTest ? { settings: { test: true } } : {}));
      if (url === "/api/crowdpool/village/test-campaign/roles") return json({ roles: FIXTURE_ROLES });
      if (url.endsWith("/mine") && signal.mine === "broken") return json({ error: "internal" }, 500);
      if (url.endsWith("/mine")) weak("mine", "down");
      if (url === "/api/crowdpool/offers/o-9" && method === "GET" && signal.read === "broken") return json({ error: "internal" }, 500);
      if (url === "/api/crowdpool/offers/o-9" && method === "GET") weak("read", "down");
      if (url === "/api/crowdpool/village/test-campaign/mine") return json({ offers: stored ? [view()] : [] });
      if (url === "/api/crowdpool/village/test-campaign/offers" && method === "POST") {
        if (goneOn?.door === "create") return json({ error: goneOn.code }, 404);
        weak("create", "down");
        stored = { body: JSON.parse(String(init?.body)), state: "draft" };
        made += 1;
        weak("create", "lost");
        return json(view(), 201);
      }
      if (url === "/api/crowdpool/offers/o-9" && method === "PUT") {
        if (goneOn?.door === "save") return json({ error: goneOn.code }, 404);
        if (saveAnswer) return json(saveAnswer.body, saveAnswer.status);
        weak("save", "down");
        const { basedOn, ...body } = JSON.parse(String(init?.body));
        if (basedOn !== undefined && basedOn !== mark()) return json({ error: "OFFER_CHANGED", field: "basedOn" }, 409);
        stored = { body, state: stored?.state ?? "draft" };
        weak("save", "lost");
        return json(view());
      }
      if (url === "/api/crowdpool/offers/o-9" && method === "GET" && stored) return json(view());
      if (url === "/api/crowdpool/offers/o-9/submit") {
        if (submitAnswer) return json(submitAnswer.body, submitAnswer.status);
        weak("submit", "down");
        if (stored!.state !== "draft") return json({ error: "NOT_A_MOVE", code: "NOT_A_MOVE", state: stored!.state }, 409);
        stored!.state = "submitted";
        weak("submit", "lost");
        const met = signal.submit;
        delete signal.submit;
        if (met === "hangs") return never(init);
        if (met === "cut") return new Response('{"offer":{"id":"o-', { status: 200 });
        return json(view("tok-abcdefghijklmnopqrstuvwxyz"));
      }
      if (url === "/api/crowdpool/offers/o-9/show-name") {
        weak("show-name", "down");
        shown = JSON.parse(String(init?.body));
        return json(view());
      }
      return json({ error: "NO_OFFER" }, 404);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;

/** Walk 3 W12: a new role part starts with no role chosen, so a test adds one and picks the first role, as a person would. */
function addRole(roleId: string = FIXTURE_ROLES[0].roleId) {
  fireEvent.click(q("[data-add-role]") as HTMLElement);
  const picks = Array.from(document.querySelectorAll("[data-role-pick]")) as HTMLSelectElement[];
  fireEvent.change(picks[picks.length - 1] as HTMLSelectElement, { target: { value: roleId } });
}

async function build(years = "4") {
  render(<CrowdpoolOffer />);
  await waitFor(() => expect(q("[data-builder]")).not.toBeNull());
  fireEvent.click(q(`[data-category-option="${CAT_A}"] input`) as HTMLElement);
  fireEvent.click(q('[data-pick-lot="a2"] button') as HTMLElement);
  addRole();
  fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: years } });
  await waitFor(() => expect(q('[data-save-state="saved"]')).not.toBeNull());
}

describe("save to finish later (research REC-19)", () => {
  it("saves as the person builds, in ENGINE's body, and a return restores every part", async () => {
    await build();
    expect(calls).toContain("POST /api/crowdpool/village/test-campaign/offers");
    expect(stored?.body.holders).toEqual([{ ref: "self", name: null }]);
    expect(stored?.body.parts).toHaveLength(1);
    cleanup();

    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-role-block]")).not.toBeNull());
    expect((q(`[data-category-option="${CAT_A}"] input`) as HTMLInputElement).checked).toBe(true);
    expect(Array.from(document.querySelectorAll("[data-ranked-lot]")).map((e) => (e as HTMLElement).dataset.rankedLot)).toEqual(["a2"]);
    expect((q("[data-role-years]") as HTMLSelectElement).value).toBe("4");
    expect(calls.filter((c) => c === "POST /api/crowdpool/village/test-campaign/offers")).toHaveLength(1);
  });

  it("finds the offer from the server when this browser kept no pointer", async () => {
    await build();
    cleanup();
    window.localStorage.removeItem("crowdpool-offer:test-campaign");
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-role-block]")).not.toBeNull());
    expect(calls).toContain("GET /api/crowdpool/village/test-campaign/mine");
    expect(calls.filter((c) => c === "POST /api/crowdpool/village/test-campaign/offers")).toHaveLength(1);
  });
});

describe("the roles in the reader's language (walk, 24 Dec 2026)", () => {
  it("asks for them again when the language changes, and keeps what is typed and not saved", async () => {
    const asked: Array<string | undefined> = [];
    const served = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
      if (url.endsWith("/roles")) asked.push((init?.headers as Record<string, string>)["X-Village-Locale"]);
      return served(url, init);
    });
    await build();
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "2" } });
    const { i18n } = await import("@lingui/core");
    const was = i18n.locale;
    try {
      act(() => i18n.loadAndActivate({ locale: "es", messages: {} }));
      await waitFor(() => expect(asked).toEqual([undefined, "es"]));
      expect((q("[data-role-years]") as HTMLSelectElement).value).toBe("2");
    } finally {
      act(() => i18n.activate(was));
    }
  });
});

describe("a draft's save says what is true (live QA, 23 Dec 2026)", () => {
  const worth = () => q('[data-part-kind="equipment"] input[inputmode="decimal"]') as HTMLInputElement;
  const storedWorth = () => (stored?.body.parts.find((p) => p.kind === "equipment") as { statedValueMinor: number } | undefined)?.statedValueMinor;
  async function withEquipment() {
    await build();
    fireEvent.click(q('[data-add-part="equipment"]') as HTMLElement);
    fireEvent.change(worth(), { target: { value: "8000" } });
    await waitFor(() => expect(storedWorth()).toBe(800_000));
    await waitFor(() => expect(q('[data-save-state="saved"]')).not.toBeNull());
    calls.length = 0;
  }

  it("a figure that does not read never overwrites the one saved before it, and the line never says Saved", async () => {
    await withEquipment();
    fireEvent.change(worth(), { target: { value: "8000x" } });
    expect(q("[data-save-state]")?.dataset.saveState).toBe("held");
    await new Promise((r) => setTimeout(r, 30)); // longer than the autosave's pause (0 here)
    expect(calls).toEqual([]);
    expect(storedWorth()).toBe(800_000);
    expect(q("[data-save-state]")?.dataset.saveState).toBe("held");
    fireEvent.change(worth(), { target: { value: "9,000" } });
    await waitFor(() => expect(storedWorth()).toBe(900_000));
    await waitFor(() => expect(q('[data-save-state="saved"]')).not.toBeNull());
  });

  it("a part taken off with words in its figure lets the save go on", async () => {
    await withEquipment();
    fireEvent.change(worth(), { target: { value: "lots" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove: Equipment" }));
    await waitFor(() => expect(stored?.body.parts.some((p) => p.kind === "equipment")).toBe(false));
    await waitFor(() => expect(q('[data-save-state="saved"]')).not.toBeNull());
  });

  it("a payment date not finished yet stays on the page, holds Send, and never holds up the save (walk, 24 Dec 2026)", async () => {
    await build("5");
    const cash = () => stored?.body.parts.find((p) => p.kind === "cash") as { amountMinor: number; instalments?: unknown } | undefined;
    fireEvent.click(q('[data-add-part="cash"]') as HTMLElement);
    fireEvent.change(q('[data-part-kind="cash"] input[inputmode="decimal"]') as HTMLInputElement, { target: { value: "5000" } });
    await waitFor(() => expect(cash()?.amountMinor).toBe(500_000));
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByText("Add a payment date"));
    fireEvent.change(q("[data-instalment] input[type=date]") as HTMLInputElement, { target: { value: "2027-06-01" } });
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "4" } });
    await waitFor(() => expect((stored?.body.parts.find((p) => p.kind === "role") as { years: number }).years).toBe(4));
    expect(cash()).not.toHaveProperty("instalments");
    expect(q("[data-instalment]")).not.toBeNull();
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "5" } });
    expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(q('[data-instalment] input[inputmode="decimal"]') as HTMLInputElement, { target: { value: "5000" } });
    await waitFor(() => expect(cash()?.instalments).toEqual([{ dueOn: "2027-06-01", amountMinor: 500_000 }]));
  });

  it("a refused save gives the reason beside Not saved", async () => {
    await withEquipment();
    saveAnswer = { status: 422, body: { error: "OFFER_REFUSED", codes: ["VALUE_ABOVE_CAP"] } };
    fireEvent.change(worth(), { target: { value: "8001" } });
    await waitFor(() => expect(q("[data-save-reason]")?.textContent).toContain("worth more than any single part can be recorded at"));
    saveAnswer = { status: 429, body: { error: "SLOW_DOWN" } };
    fireEvent.change(worth(), { target: { value: "8002" } });
    await waitFor(() => expect(q("[data-save-reason]")?.textContent).toContain("Wait a minute and try again"));
  });
});

describe("send (research REC-24, REC-25; R15)", () => {
  it("submits the saved offer, keeps the private link for the receipt, and opens the status page", async () => {
    // 30% of the role for 5 years reaches the category's minimum, so Send opens.
    await build("5");
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/crowdpool/offer/o-9?sent=1"));
    expect(calls).toContain("POST /api/crowdpool/offers/o-9/submit");
    expect(window.sessionStorage.getItem("crowdpool-status:o-9")).toBe("tok-abcdefghijklmnopqrstuvwxyz");
    expect(shown).toBeNull();
  });

  it("sends the name tick with the name to show, once the offer is sent", async () => {
    await build("5");
    fireEvent.click(q("[data-show-name] input") as HTMLElement);
    fireEvent.change(q("[data-display-name] input") as HTMLInputElement, { target: { value: "Wren" } });
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(shown).toEqual({ show: true, displayName: "Wren" });
  });

  it("a refusal of the offer's rules comes back in the builder's own sentences", async () => {
    submitAnswer = { status: 422, body: { error: "OFFER_REFUSED", codes: ["SETTINGS_INCOMPLETE"] } };
    await build("5");
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(q("[data-server-refusals]")?.textContent).toContain("The village is still setting up this campaign"));
    expect(navigate).not.toHaveBeenCalled();
  });

  it("ENGINE's CASH_AMOUNT_ZERO (K44 a, 077ca67c) says why nothing was sent and what to do", async () => {
    submitAnswer = { status: 422, body: { error: "CASH_AMOUNT_ZERO", parts: ["c1"] } };
    await build("5");
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(q('[data-server-route="CASH_AMOUNT_ZERO"]')?.textContent).toBe("Cash of 0 cannot be sent, so nothing changed. Write an amount above 0, or remove cash."));
    expect(navigate).not.toHaveBeenCalled();
  });

  it("any other answer from the server is a sentence too", async () => {
    submitAnswer = { status: 409, body: { error: "NOT_TAKING_OFFERS" } };
    await build("5");
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(q('[data-server-route="NOT_TAKING_OFFERS"]')?.textContent).toContain("This campaign is not taking offers now."));
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("a role's first season (research REC-06)", () => {
  it("offers the seasons not yet over, and saves the one chosen", async () => {
    await build();
    const select = q("[data-role-season] select") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(["The first season after I confirm", "Next season"]);
    fireEvent.change(select, { target: { value: "s-next" } });
    await waitFor(() => expect((stored?.body.parts[0] as { startSeasonId?: string }).startSeasonId).toBe("s-next"));
  });
});

describe("the builder stands behind the crowdpool's gate (R32)", () => {
  it("asks before the builder opens when the words are not acknowledged", async () => {
    window.localStorage.removeItem("crowdpool-gate:test-campaign");
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-cofounder-gate]")).not.toBeNull());
    expect(q("[data-builder]")).toBeNull();
  });
});

describe("everyone named confirms their address (K16)", () => {
  async function withSam() {
    await build("5");
    fireEvent.click(q('[data-seat-kind="household"] input') as HTMLElement);
    fireEvent.change(screen.getByLabelText("Add a person"), { target: { value: "Sam" } });
    fireEvent.click(screen.getByText("Add"));
    fireEvent.change(q('[data-holder="h2"] [data-holder-email]') as HTMLInputElement, { target: { value: "sam@example.org" } });
    await waitFor(() => expect(stored?.body.holders).toContainEqual({ ref: "h2", name: "Sam", email: "sam@example.org" }));
  }

  it("the person asks again who has confirmed, and sees Sam confirmed once Sam has", async () => {
    await withSam();
    await waitFor(() => expect(q('[data-holder="h2"]')?.dataset.holderState).toBe("waiting"));
    confirmed.add("h2");
    fireEvent.click(q("[data-holders-check]") as HTMLElement);
    await waitFor(() => expect(q('[data-holder="h2"]')?.dataset.holderState).toBe("confirmed"));
    expect(calls).toContain("GET /api/crowdpool/offers/o-9");
    expect(q("[data-holders-check]")).toBeNull();
  });

  it("takes who has confirmed from each save's answer", async () => {
    await withSam();
    confirmed.add("h2");
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "6" } });
    await waitFor(() => expect(q('[data-holder="h2"]')?.dataset.holderState).toBe("confirmed"));
    expect(calls).not.toContain("GET /api/crowdpool/offers/o-9");
  });
});

describe("the name sent is the one the name rule publishes (v1.2.5)", () => {
  it("sends the cleaned name", async () => {
    await build("5");
    fireEvent.click(q("[data-show-name] input") as HTMLElement);
    fireEvent.change(q("[data-display-name] input") as HTMLInputElement, { target: { value: "  A\u202Ena " } });
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(shown).toEqual({ show: true, displayName: "Ana" });
  });

  it("sends no name the rule refuses", async () => {
    await build("5");
    fireEvent.click(q("[data-show-name] input") as HTMLElement);
    fireEvent.change(q("[data-display-name] input") as HTMLInputElement, { target: { value: "Ana 555-123-456" } });
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(shown).toBeNull();
  });
});

describe("R51: a category chosen on the campaign page", () => {
  const at = (search: string) => window.history.replaceState(null, "", `/crowdpool/test-campaign/offer${search}`);
  afterEach(() => window.history.replaceState(null, "", "/"));
  const chosen = () => (q('[data-category-option="cat-b"] input') as HTMLInputElement | null)?.checked;

  it("opens the builder with it chosen, saves the choice, and takes it off the address", async () => {
    at("?category=cat-b");
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-builder]")).not.toBeNull());
    await waitFor(() => expect(chosen()).toBe(true));
    await waitFor(() => expect(JSON.stringify(stored?.body ?? {})).toContain('"categoryId":"cat-b"'));
    expect(window.location.search).toBe("");
  });

  it("a draft with no lot ranked takes the category at once", async () => {
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-builder]")).not.toBeNull());
    fireEvent.click(q(`[data-category-option="${CAT_A}"] input`) as HTMLElement);
    await waitFor(() => expect(q('[data-save-state="saved"]')).not.toBeNull());
    cleanup();
    at("?category=cat-b");
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(chosen()).toBe(true));
    expect(q("[data-asked-category]")).toBeNull();
  });

  it("asks before it clears lots already ranked, and keeping them changes nothing", async () => {
    await build();
    cleanup();
    const before = JSON.stringify(stored?.body);
    calls.length = 0;
    at("?category=cat-b");
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q('[data-asked-category="cat-b"]')).not.toBeNull());
    expect(chosen()).toBe(false);
    fireEvent.click(q("[data-asked-no]") as HTMLElement);
    expect(q("[data-asked-category]")).toBeNull();
    expect(document.querySelectorAll("[data-ranked-lot]")).toHaveLength(1);
    expect(JSON.stringify(stored?.body)).toBe(before);
    expect(calls.filter((c) => c.startsWith("PUT"))).toHaveLength(0);
  });

  it("moves the offer once the person says yes, as choosing it in the builder would", async () => {
    await build();
    cleanup();
    at("?category=cat-b");
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-asked-yes]")).not.toBeNull());
    fireEvent.click(q("[data-asked-yes]") as HTMLElement);
    await waitFor(() => expect(chosen()).toBe(true));
    await waitFor(() => expect(JSON.stringify(stored?.body ?? {})).toContain('"categoryId":"cat-b"'));
    expect(document.querySelectorAll("[data-ranked-lot]")).toHaveLength(0);
    expect(q("[data-role-block]")).not.toBeNull();
  });

  it("a category the campaign does not list changes nothing, and leaves the address", async () => {
    at("?category=cat-nowhere");
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-builder]")).not.toBeNull());
    await waitFor(() => expect(window.location.search).toBe(""));
    expect(document.querySelectorAll('[data-category-option] input:checked')).toHaveLength(0);
    expect(calls).not.toContain("POST /api/crowdpool/village/test-campaign/offers");
  });

  it("waits behind the co-founder gate: nothing is saved, and the choice stays asked, until the gate is passed", async () => {
    window.localStorage.removeItem("crowdpool-gate:test-campaign");
    at("?category=cat-b");
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-cofounder-gate]")).not.toBeNull());
    expect(q("[data-builder]")).toBeNull();
    expect(calls).not.toContain("POST /api/crowdpool/village/test-campaign/offers");
    expect(window.location.search).toBe("?category=cat-b");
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

describe("K46: the builder of a TEST campaign says so across the centre", () => {
  it("shows the banner over the builder, which still builds and saves", async () => {
    campaignIsTest = true;
    await build();
    expectTestBanner();
    expect(calls).toContain("POST /api/crowdpool/village/test-campaign/offers");
  });
  it("shows nothing for a campaign not marked TEST", async () => {
    await build();
    expect(q("[data-test-banner]")).toBeNull();
  });
});

describe("K53 point 7: a save the village was too busy to take (503 BUSY, ENGINE wt/crowdpool-locks)", () => {
  const yearsStored = () => (stored?.body.parts.find((p) => p.kind === "role") as { years?: number } | undefined)?.years;

  it("says the draft is not saved and offers to try again, keeps the form and the offer, and the next change saves", async () => {
    await build();
    expect(yearsStored()).toBe(4);
    // The next save is answered as ENGINE answers a press whose lock was not granted within 5 s: 503, nothing written.
    let busy = true;
    const server = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url, init) => {
      if (busy && String(url) === "/api/crowdpool/offers/o-9" && init?.method === "PUT") {
        busy = false;
        return json({ error: "BUSY" }, 503);
      }
      return server(url, init);
    });
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "3" } });
    await waitFor(() => expect(q('[data-save-state="failed"]')).not.toBeNull());
    const line = q('[data-save-state="failed"]')!;
    expect(line.textContent).toContain("Not saved.");
    expect(line.textContent).toContain("Try again");
    // Nothing was written, and nothing is forgotten: the form stays, and so does the offer this browser keeps.
    expect(yearsStored()).toBe(4);
    expect(q("[data-builder]")).not.toBeNull();
    expect(q("[data-offer-gone]")).toBeNull();
    expect(window.localStorage.getItem("crowdpool-offer:test-campaign")).toBe("o-9");
    // The next change saves.
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "2" } });
    await waitFor(() => expect(q('[data-save-state="saved"]')).not.toBeNull());
    expect(yearsStored()).toBe(2);
  });
});

describe("K47: the campaign or the offer removed while a press waited (ENGINE 6957d758)", () => {
  const pointer = () => window.localStorage.getItem("crowdpool-offer:test-campaign");

  it("a save answered OFFER_GONE: says nothing was saved, shows no form, forgets the offer and leads back to the campaign", async () => {
    await build();
    expect(pointer()).toBe("o-9");
    goneOn = { door: "save", code: "OFFER_GONE" };
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "3" } });
    await waitFor(() => expect(q('[data-offer-gone="OFFER_GONE"]')).not.toBeNull());
    expect(q("[data-offer-gone]")?.getAttribute("role")).toBe("alert");
    expect(q("[data-offer-gone]")?.textContent).toContain("This offer is no longer here, so nothing was saved. Go back to the campaign to make a new one.");
    expect(q("[data-offer-gone-next]")?.getAttribute("href")).toBe("/crowdpool/test-campaign");
    expect(q("[data-builder]")).toBeNull();
    expect(pointer()).toBeNull();
    // Leaving the page sends nothing: the words of an offer that is gone never make another one.
    calls.length = 0;
    cleanup();
    await new Promise((r) => setTimeout(r, 30));
    expect(calls).toEqual([]);
  });

  it("Send answered CAMPAIGN_GONE: says so, shows no form, and leads to the campaigns", async () => {
    submitAnswer = { status: 404, body: { error: "CAMPAIGN_GONE" } };
    await build("5");
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(q('[data-offer-gone="CAMPAIGN_GONE"]')).not.toBeNull());
    expect(q("[data-offer-gone]")?.textContent).toContain("This campaign is no longer here, so nothing was saved. Go back to the campaigns to see what is open.");
    expect(q("[data-offer-gone-next]")?.getAttribute("href")).toBe("/crowdpool");
    expect(q("[data-builder]")).toBeNull();
    expect(q("[data-server-route]")).toBeNull();
    expect(navigate).not.toHaveBeenCalled();
    expect(pointer()).toBeNull();
  });

  it("making the offer answered CAMPAIGN_GONE: no offer is kept, and the form goes", async () => {
    goneOn = { door: "create", code: "CAMPAIGN_GONE" };
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-builder]")).not.toBeNull());
    fireEvent.click(q(`[data-category-option="${CAT_A}"] input`) as HTMLElement);
    await waitFor(() => expect(q('[data-offer-gone="CAMPAIGN_GONE"]')).not.toBeNull());
    expect(q("[data-builder]")).toBeNull();
    expect(pointer()).toBeNull();
    expect(stored).toBeNull();
  });
});

describe("changing an offer already sent (live QA, 23 Dec 2026)", () => {
  /** An offer above its minimum, sent, and its form opened again from the offer's page. */
  async function openSent() {
    await build("5");
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(navigate).toHaveBeenCalled());
    cleanup();
    navigate.mockReset();
    calls.length = 0;
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-builder]")).not.toBeNull());
  }
  const writes = () => calls.filter((c) => !c.startsWith("GET"));
  /** A change that keeps the offer above its minimum: one more lot ranked. */
  const rankAnother = () => fireEvent.click(q("[data-lot-picker] button:not([disabled])") as HTMLElement);
  const ranked = () => (stored?.body.place as { preferredLotIds: string[] }).preferredLotIds;
  const save = () => q('[data-send="changes"]') as HTMLButtonElement;

  it("says it is sent, and offers nothing to save until something changes", async () => {
    await openSent();
    expect(q("[data-builder-lede]")?.dataset.builderLede).toBe("sent");
    // R42 takes a new place in line for a move to a dearer category: the page says so before it happens (walk, 24 Dec 2026).
    expect(q("[data-builder-lede]")?.textContent).toContain("starts your place in line again");
    expect(save().disabled).toBe(true);
    expect(save().textContent).toBe("No changes to save");
    expect(q("[data-show-name]")).toBeNull();
  });

  it("keeps a change on the page until it is saved, then saves it once and never sends the offer again", async () => {
    await openSent();
    const before = JSON.stringify(stored?.body);
    rankAnother();
    await waitFor(() => expect(q('[data-unsaved="yes"]')).not.toBeNull());
    await new Promise((r) => setTimeout(r, 30)); // longer than the autosave's pause (0 here)
    expect(writes()).toEqual([]);
    expect(JSON.stringify(stored?.body)).toBe(before);
    fireEvent.click(save());
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/crowdpool/offer/o-9?changed=1"));
    expect(writes()).toEqual(["PUT /api/crowdpool/offers/o-9"]);
    expect(ranked()).toHaveLength(2);
  });

  it("a refused save says the server's reason beside the button, and stays on the page", async () => {
    await openSent();
    saveAnswer = { status: 409, body: { error: "NOT_EDITABLE", state: "shortlisted" } };
    rankAnother();
    fireEvent.click(save());
    await waitFor(() => expect(q('[data-server-route="NOT_EDITABLE"]')).not.toBeNull());
    expect(navigate).not.toHaveBeenCalled();
    expect(q('[data-unsaved="yes"]')).not.toBeNull();
  });

  it("a category pressed on the campaign page never moves it without a yes", async () => {
    await openSent();
    cleanup();
    const before = JSON.stringify(stored?.body);
    window.history.replaceState(null, "", "/crowdpool/test-campaign/offer?category=cat-b");
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q('[data-asked-category="cat-b"]')).not.toBeNull());
    fireEvent.click(q("[data-asked-yes]") as HTMLElement);
    await waitFor(() => expect(q('[data-unsaved="yes"]')).not.toBeNull());
    expect(writes()).toEqual([]);
    expect(JSON.stringify(stored?.body)).toBe(before);
    window.history.replaceState(null, "", "/");
  });
});

describe("an older copy left open in another window (live QA, 23 Dec 2026)", () => {
  it("is refused, says so, and opens the newest version", async () => {
    await build("5");
    // Another window saves four years.
    const other = JSON.parse(JSON.stringify(stored!.body)) as Body;
    (other.parts[0] as { years: number }).years = 4;
    stored = { ...stored!, body: other };
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "3" } });
    await waitFor(() => expect(q("[data-offer-older]")).not.toBeNull());
    // It took the form's place, so it takes the reader too: they pressed at the foot of a long page.
    expect(document.activeElement).toBe(q("[data-offer-older]"));
    expect(JSON.stringify(stored?.body)).toContain('"years":4');
    expect(q("[data-builder]")).toBeNull();
    fireEvent.click(q("[data-offer-newest]") as HTMLElement);
    await waitFor(() => expect((q("[data-role-years]") as HTMLSelectElement | null)?.value).toBe("4"));
    expect(q("[data-offer-older]")).toBeNull();
    expect(q('[data-save-state="failed"]')).toBeNull();
    // And the page saves again from there.
    fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value: "2" } });
    await waitFor(() => expect(JSON.stringify(stored?.body)).toContain('"years":2'));
  });
});

describe("a weak signal (24 Dec 2026)", () => {
  const years = (value: string) => fireEvent.change(q("[data-role-years]") as HTMLSelectElement, { target: { value } });
  const failed = () => waitFor(() => expect(q('[data-save-state="failed"]')).not.toBeNull());
  const FAILED = "That did not go through. Try again in a moment.";
  const LOAD_FAILED = "This page didn't load. Check your connection and try again.";

  it("a save that landed and whose answer was lost is this page's own, never another window's", async () => {
    await build("5");
    signal.save = "lost";
    years("3");
    await failed();
    expect(JSON.stringify(stored?.body)).toContain('"years":3');
    years("2");
    await waitFor(() => expect(JSON.stringify(stored?.body)).toContain('"years":2'));
    await waitFor(() => expect(q('[data-save-state="saved"]')).not.toBeNull());
    expect(q("[data-offer-older]")).toBeNull();
  });

  it("another window's change after a lost answer is still refused, never written over", async () => {
    await build("5");
    signal.save = "lost";
    years("3");
    await failed();
    const other = JSON.parse(JSON.stringify(stored!.body)) as Body;
    (other.parts[0] as { years: number }).years = 4;
    stored = { ...stored!, body: other };
    years("2");
    await waitFor(() => expect(q("[data-offer-older]")).not.toBeNull());
    expect(JSON.stringify(stored?.body)).toContain('"years":4');
  });

  it("a first save whose answer was lost never makes a second offer", async () => {
    signal.create = "lost";
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-builder]")).not.toBeNull());
    fireEvent.click(q(`[data-category-option="${CAT_A}"] input`) as HTMLElement);
    await failed();
    expect(made).toBe(1);
    addRole();
    years("4");
    await waitFor(() => expect(JSON.stringify(stored?.body)).toContain('"years":4'));
    expect(made).toBe(1);
  });

  it("while it is not known whether the first save landed, nothing is made", async () => {
    signal.create = "lost";
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-builder]")).not.toBeNull());
    fireEvent.click(q(`[data-category-option="${CAT_A}"] input`) as HTMLElement);
    await failed();
    signal.mine = "broken";
    addRole();
    years("4");
    await waitFor(() => expect(calls.filter((c) => c.endsWith("/mine")).length).toBeGreaterThan(1));
    await failed();
    expect(made).toBe(1);
    delete signal.mine;
    years("3");
    await waitFor(() => expect(JSON.stringify(stored?.body)).toContain('"years":3'));
    expect(made).toBe(1);
  });

  it.each(["down", "broken"] as const)("a saved offer that cannot be read (%s) is never shown as an empty form", async (how) => {
    await build("5");
    cleanup();
    signal.read = how;
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(document.body.textContent).toContain(LOAD_FAILED));
    expect(q("[data-builder]")).toBeNull();
    // The same when this browser kept no pointer and the person's own offers cannot be read.
    cleanup();
    delete signal.read;
    window.localStorage.removeItem("crowdpool-offer:test-campaign");
    signal.mine = how;
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(document.body.textContent).toContain(LOAD_FAILED));
    expect(q("[data-builder]")).toBeNull();
    expect(made).toBe(1);
  });

  it("with no connection at all, Send says so beside the button too", async () => {
    await build("5");
    signal.save = "down";
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(q("[data-send-failed]")?.textContent).toBe(FAILED));
    expect(stored?.state).toBe("draft");
  });

  it("a first save that never reached the village is made by the next one", async () => {
    signal.create = "down";
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-builder]")).not.toBeNull());
    fireEvent.click(q(`[data-category-option="${CAT_A}"] input`) as HTMLElement);
    await failed();
    expect(made).toBe(0);
    addRole();
    await waitFor(() => expect(made).toBe(1));
  });

  it("a Send that never reached the village says so, and the next one goes", async () => {
    await build();
    signal.submit = "down";
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(q("[data-send-failed]")?.textContent).toBe(FAILED));
    expect(navigate).not.toHaveBeenCalled();
    await waitFor(() => expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/crowdpool/offer/o-9?sent=1"));
  });

  it("a Send that landed and whose answer was lost opens the sent offer at the next press", async () => {
    await build();
    signal.submit = "lost";
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(q("[data-send-failed]")).not.toBeNull());
    expect(stored?.state).toBe("submitted");
    await waitFor(() => expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/crowdpool/offer/o-9?sent=1"));
    expect(q("[data-server-route]")).toBeNull();
  });

  it.each(["hangs", "cut"] as const)("a Send taken whose answer %s says so once the page stops waiting, and the next press opens the sent offer", async (how) => {
    await build();
    PATIENCE.ms = 60;
    signal.submit = how;
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(q("[data-send-failed]")?.textContent).toBe(FAILED));
    expect(stored?.state).toBe("submitted");
    PATIENCE.ms = 20_000;
    await waitFor(() => expect((q("[data-send]") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/crowdpool/offer/o-9?sent=1"));
  });

  it("changes to a sent offer that never reached the village say so and stay on the page", async () => {
    await build("5");
    stored!.state = "submitted";
    cleanup();
    render(<CrowdpoolOffer />);
    await waitFor(() => expect(q("[data-role-years]")).not.toBeNull());
    years("3");
    signal.save = "down";
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(q("[data-send-failed]")?.textContent).toBe(FAILED));
    expect((q("[data-role-years]") as HTMLSelectElement).value).toBe("3");
    expect(JSON.stringify(stored?.body)).toContain('"years":5');
    fireEvent.click(q("[data-send]") as HTMLElement);
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/crowdpool/offer/o-9?changed=1"));
    expect(JSON.stringify(stored?.body)).toContain('"years":3');
  });
});
