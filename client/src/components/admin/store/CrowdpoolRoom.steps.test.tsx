// @vitest-environment jsdom
/**
 * THE CROWDPOOL ROOM, THE PRESSES THAT SEND AND THE LINES THAT NAME. Invented people, lots and figures
 * (CrowdpoolRoom.fixture.ts). What it holds:
 *
 *   - a campaign that has accepted says it takes no new offers, and takes them again in one press
 *   - the opening card says who is told by what the press does: the letter goes when a draft first opens
 *   - each setting still blank as typed is named, with a door to its field
 *   - accept all and offering a freed place each ask once more before anything is sent; people and offers are
 *     counted apart
 *   - a shortlisted offer with no lot is named, with a door that lands on its card
 *   - a steward named on an offer reads who answers it, and is drawn no answer to press
 *   - a test campaign's record at the second key's door carries its mark and no second key
 *   - a count of one reads as one; the room writes a figure in the reader's own conventions
 *   - the module's own card says what it does here, and where its stewards work
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, waitFor } from "@testing-library/react";
import { acceptAll } from "@shared/crowdpool/tally";
import { MODULES_BY_ID } from "@shared/modules";
import { fixtureBoard, fixtureBoardOpen } from "./CrowdpoolRoom.fixture";
import type { BoardRead } from "./CrowdpoolApi";
import { PROBLEM_FIELD, useCrowdpoolWords } from "./CrowdpoolWords";
import { activateLocale } from "@/i18n/i18n";

const modules = vi.hoisted(() => ({ state: { modules: [{ id: "crowdpool", lifecycle: "members" }], loaded: true, failed: false } }));
vi.mock("@/modules/ModuleProvider", async (orig) => {
  const real = await orig<typeof import("@/modules/ModuleProvider")>();
  return { ...real, useModules: () => modules.state };
});
vi.mock("@/lib/myCapabilities", async (orig) => {
  const real = await orig<typeof import("@/lib/myCapabilities")>();
  return { ...real, heldCapabilities: () => Promise.resolve(null) };
});

import CrowdpoolRoom, { BoardReady, type PartKey } from "./CrowdpoolRoom";

let calls: Array<{ url: string; method: string; body: unknown }> = [];
let waits: unknown[] = [];

beforeEach(() => {
  calls = [];
  waits = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const u = String(url);
      const method = init?.method ?? "GET";
      calls.push({ url: u, method, body: init?.body && typeof init.body === "string" ? JSON.parse(init.body) : null });
      const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
      if (method !== "GET") return json({ ok: true });
      if (u.endsWith("/admin/crowdpool/campaigns")) return json({ error: "forbidden" }, 403);
      if (u.endsWith("/admin/crowdpool/second-key-waits")) return json({ waiting: waits });
      if (u.endsWith("/profile")) return json({ id: "u-you" });
      return json({ error: "not_here" }, 404);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  activateLocale("en", {});
});

const room = (b: BoardRead, part: PartKey) => render(<BoardReady token="tok" board={b} reload={() => {}} firstPart={part} />);
const posts = () => calls.filter((c) => c.method !== "GET");
const q = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const withStatus = (b: BoardRead, status: BoardRead["campaign"]["status"]): BoardRead => ({ ...b, campaign: { ...b.campaign, status } });
/** A campaign with every launch step done, so only its status decides what the settings card offers. */
const ready = (status: BoardRead["campaign"]["status"]): BoardRead => {
  const b = fixtureBoard();
  return withStatus({ ...b, settings: { ...b.settings, lots: b.settings.lots.filter((l) => l.confirmed === true) } }, status);
};

describe("a campaign that has accepted, in Settings", () => {
  it("says it takes no new offers, and offers both taking offers again and closing", async () => {
    room(ready("accepting"), "settings");
    const card = q('[data-crowdpool-campaign-status="accepting"]')!;
    expect(card.textContent).toContain("Offers were accepted and wait for each person to confirm. The campaign takes no new offers until you open it again.");
    expect(card.textContent).not.toContain("The campaign takes offers.");
    const again = q("[data-crowdpool-open-press]") as HTMLButtonElement;
    expect(again.textContent).toBe("Take offers again");
    expect(again.disabled).toBe(false);
    expect(q("[data-crowdpool-close-press]")).toBeTruthy();
    fireEvent.click(again);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/campaigns/camp/status");
    expect(posts()[0]!.body).toMatchObject({ to: "open" });
  });
  it("an open campaign keeps its one press, closing", () => {
    room(ready("open"), "settings");
    expect(q('[data-crowdpool-campaign-status="open"]')!.textContent).toContain("The campaign takes offers.");
    expect(q("[data-crowdpool-open-press]")).toBeNull();
    expect(q("[data-crowdpool-close-press]")).toBeTruthy();
  });
});

describe("the opening card says who is told by what the press does", () => {
  const actOf = () => q("[data-crowdpool-open-press]")!.closest("[data-kit-act]") as HTMLElement;
  it("a draft's first opening sends the letter to the people who asked to hear", () => {
    room(ready("draft"), "settings");
    expect(actOf().getAttribute("data-kit-act")).toBe("sends");
    expect(actOf().textContent).toContain("Everyone who asked to hear when offers open, by email.");
  });
  it("opening a closed campaign again sends nothing, and says so", () => {
    room(ready("closed"), "settings");
    expect(actOf().getAttribute("data-kit-act")).toBe("lets-in");
    expect(actOf().textContent).toContain("Opens the campaign for offers again. Its page takes offers from then on.");
    expect(actOf().textContent).toContain("Nobody is told by this press.");
    expect(actOf().textContent).not.toContain("asked to hear");
  });
  it("taking offers again after accept all sends nothing, and says so", () => {
    room(ready("accepting"), "settings");
    expect(actOf().getAttribute("data-kit-act")).toBe("lets-in");
    expect(actOf().textContent).toContain("Nobody is told by this press.");
    expect(actOf().textContent).not.toContain("asked to hear");
  });
});

describe("the settings still blank as typed are named, each with a door", () => {
  it("nothing blank, no list; a field cleared is named with its sentence and a door that lands on it", async () => {
    room(ready("draft"), "settings");
    expect(q("[data-crowdpool-live-problem-list]")).toBeNull();
    fireEvent.change(document.getElementById(PROBLEM_FIELD.currency) as HTMLInputElement, { target: { value: "" } });
    await waitFor(() => expect(q("[data-crowdpool-live-problems]")).not.toBeNull());
    const count = Number(q("[data-crowdpool-live-problems]")!.getAttribute("data-crowdpool-live-problems"));
    const lines = Array.from(document.querySelectorAll("[data-crowdpool-live-problem]")) as HTMLElement[];
    expect(lines.map((l) => l.dataset.crowdpoolLiveProblem)).toContain("currency");
    expect(lines.length).toBe(count);
    const w = renderHook(() => useCrowdpoolWords("EUR")).result.current;
    const line = q('[data-crowdpool-live-problem="currency"]')!;
    expect(line.querySelector("span")!.textContent).toBe(w.problem.currency.line);
    const door = line.querySelector("button") as HTMLButtonElement;
    expect(door.textContent).toBe(w.problem.currency.door);
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.click(door);
    await waitFor(() => expect(document.activeElement?.id).toBe(PROBLEM_FIELD.currency));
  });
  it("a blank that lives in Lots is named with no door here, since leaving the form would lose what is typed", () => {
    const b = ready("draft");
    room({ ...b, settings: { ...b.settings, lots: [], categories: [] } }, "settings");
    const cash = document.getElementById(PROBLEM_FIELD.cashTarget) as HTMLInputElement;
    fireEvent.change(cash, { target: { value: "123456" } });
    const named = Array.from(document.querySelectorAll("[data-crowdpool-live-problem]")) as HTMLElement[];
    expect(named.map((l) => l.dataset.crowdpoolLiveProblem)).toEqual(expect.arrayContaining(["categories", "lots"]));
    for (const l of named.filter((x) => ["categories", "lots"].includes(x.dataset.crowdpoolLiveProblem!))) expect(l.querySelector("button")).toBeNull();
    expect(cash.value).toBe("123456");
  });
});

describe("accept all asks once more before anything is sent", () => {
  it("the first press sends nothing and asks; Not yet steps back; yes sends the preview's own list", async () => {
    const b = fixtureBoardOpen();
    const v = acceptAll(b.offers, b.settings, b.table);
    room(b, "shortlist");
    expect(q("[data-crowdpool-accept-ask]")).toBeNull();
    fireEvent.click(q("[data-crowdpool-accept-press]")!);
    const ask = q("[data-crowdpool-accept-ask]")!;
    expect(ask.textContent).toContain(`Accept ${v.toAccept.length} offers and email ${v.toAccept.length} people now?`);
    expect(ask.textContent).toContain("the campaign takes no new offers until you open it again in Settings.");
    await new Promise((r) => setTimeout(r, 20));
    expect(posts()).toEqual([]);
    fireEvent.click(q("[data-crowdpool-accept-no]")!);
    expect(q("[data-crowdpool-accept-ask]")).toBeNull();
    expect(posts()).toEqual([]);
    fireEvent.click(q("[data-crowdpool-accept-press]")!);
    fireEvent.click(q("[data-crowdpool-accept-yes]")!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain("/api/admin/crowdpool/campaigns/camp/accept-all");
    expect(posts()[0]!.body).toMatchObject({ expect: v.toAccept });
  });
  it("one person with two shortlisted offers is one person to email, and two offers", () => {
    const b = fixtureBoardOpen();
    const v = acceptAll(b.offers, b.settings, b.table);
    expect(v.toAccept.length).toBe(2);
    const same = { ...b, facts: b.facts.map((f) => (v.toAccept.includes(f.offerId) ? { ...f, makerEmail: f.offerId === v.toAccept[0] ? "Mira@Example.org" : " mira@example.org " } : f)) };
    room(same, "shortlist");
    expect(q('[data-crowdpool-accept="open"]')!.textContent).toContain("This emails this 1 person to confirm their place");
    fireEvent.click(q("[data-crowdpool-accept-press]")!);
    expect(q("[data-crowdpool-accept-ask]")!.textContent).toContain("Accept 2 offers and email 1 person now?");
  });
});

describe("a shortlisted offer with no lot is named, with a door to its card", () => {
  const board = (): { b: BoardRead; ids: string[] } => {
    const open = fixtureBoardOpen();
    const offers = open.offers.map((o) => (o.state === "shortlisted" && o.place.kind === "lot" ? { ...o, place: { ...o.place, assignedLotId: null } } : o));
    // The stewards hold the lots here, so a shortlisted offer with none assigned is one accept all waits on.
    const b = { ...open, offers, settings: { ...open.settings, lotAssignment: "steward" as const } };
    const v = acceptAll(b.offers, b.settings, b.table);
    return { b, ids: v.unassigned };
  };
  it("names each offer and lands on its card in the offers part", async () => {
    const { b, ids } = board();
    expect(ids.length).toBeGreaterThan(0);
    room(b, "shortlist");
    const list = q("[data-crowdpool-unassigned]")!;
    expect(list.getAttribute("data-crowdpool-unassigned")).toBe(ids.join(" "));
    expect(list.textContent).toContain("no lot yet. Hold a lot for this offer, or take it off the shortlist from its card.");
    fireEvent.click(q(`[data-crowdpool-unassigned-door="${ids[0]}"]`)!);
    // The queue opens on every offer, so a shortlisted offer's card is on the page to land on.
    await waitFor(() => expect(q(`#cp-offer-${ids[0]}`)).toBeTruthy());
    expect(q('[data-crowdpool-queue-filter="all"]')!.getAttribute("aria-pressed")).toBe("true");
  });
});

describe("offering a freed place asks once more before anything is sent", () => {
  it("the first press asks, naming who is emailed; yes sends it", async () => {
    room(fixtureBoard(), "confirm");
    const first = q("[data-crowdpool-offer-place]");
    // The fixture's first waitlisted offer has a free place: if that changes, this test must find another board.
    expect(first).toBeTruthy();
    const id = first!.getAttribute("data-crowdpool-offer-place")!;
    fireEvent.click(first!);
    const ask = q(`[data-crowdpool-place-ask="${id}"]`)!;
    expect(ask.textContent).toMatch(/^Offer .+ to .+ and email them now\? The (lot|place) is held for them while they decide\./);
    await new Promise((r) => setTimeout(r, 20));
    expect(posts()).toEqual([]);
    fireEvent.click(q("[data-crowdpool-place-no]")!);
    expect(q("[data-crowdpool-place-ask]")).toBeNull();
    fireEvent.click(q("[data-crowdpool-offer-place]")!);
    fireEvent.click(q(`[data-crowdpool-place-yes="${id}"]`)!);
    await waitFor(() => expect(posts().length).toBe(1));
    expect(posts()[0]!.url).toContain(`/offers/${id}/`);
  });
});

describe("a steward named on an offer", () => {
  it("reads who answers it, and is drawn no answer to press", () => {
    const b = fixtureBoard();
    const mine = b.offers.find((o) => o.state === "submitted")!;
    room({ ...b, facts: b.facts.map((f) => (f.offerId === mine.id ? { ...f, userIds: [...(f.userIds ?? []), "u-you"] } : f)) }, "offers");
    const card = q(`[data-crowdpool-offer="${mine.id}"]`)!;
    expect(card.querySelector(`[data-crowdpool-own-offer="${mine.id}"]`)).toBeTruthy();
    expect(card.querySelector("[data-crowdpool-answer-choose]")).toBeNull();
  });
  it("another steward's card keeps its answers", () => {
    const b = fixtureBoard();
    const theirs = b.offers.find((o) => o.state === "submitted")!;
    room(b, "offers");
    const card = q(`[data-crowdpool-offer="${theirs.id}"]`)!;
    expect(card.querySelector("[data-crowdpool-own-offer]")).toBeNull();
    expect(card.querySelector("[data-crowdpool-answer-choose]")).toBeTruthy();
  });
});

describe("a test campaign's record at the second key's door", () => {
  const wait = (over: Record<string, unknown> = {}) => ({ deliveryId: "d31", moneyInId: "mi-31", campaignId: "camp", campaignTitle: "Co-found the village", person: "Mira", kind: "cash", amountMinor: 5_000_000, currency: "USD", receivedOn: "2026-12-12", recordedByName: "Sol", unit: null, ...over });
  it("carries its mark, says nothing is issued, and offers no second key; a real record keeps its key", async () => {
    waits = [wait({ test: true }), wait({ deliveryId: "d32", moneyInId: "mi-32" })];
    render(<CrowdpoolRoom token="tok" />);
    await waitFor(() => expect(q("[data-crowdpool-second-key-door]")).toBeTruthy());
    const test = q('[data-crowdpool-second-key-wait="d31"]')!;
    expect(test.querySelector("[data-crowdpool-second-key-test]")!.textContent).toContain("TEST");
    expect(test.textContent).toContain("This record belongs to a test campaign, so no second key is given and nothing is issued.");
    expect(test.textContent).not.toContain("Give the second key");
    const real = q('[data-crowdpool-second-key-wait="d32"]')!;
    expect(real.querySelector("[data-crowdpool-second-key-test]")).toBeNull();
    expect(real.textContent).toContain("Give the second key");
  });
  it("a press the server refuses for a test campaign reads in words", () => {
    const w = renderHook(() => useCrowdpoolWords("USD")).result.current;
    expect(w.pressRefused("TEST_CAMPAIGN", null)).toBe("This is a test campaign, so nothing is issued, leased or signed off. Nothing changed.");
  });
});

describe("a count of one reads as one", () => {
  const csv = (rows: string) => new File([`lot,category,category_minimum\n${rows}`], "lots.csv", { type: "text/csv" });
  it("one lot in one category", async () => {
    room(fixtureBoard(), "lots");
    fireEvent.change(q("[data-crowdpool-import-file]")!, { target: { files: [csv("E1,Category E,200000\n")] } });
    await waitFor(() => expect(q("[data-crowdpool-dry-count]")).toBeTruthy());
    expect(q("[data-crowdpool-dry-count]")!.textContent).toBe("lots.csv: 1 lot in 1 category.");
    expect(q("[data-crowdpool-dry-run]")!.querySelector("li")!.textContent).toMatch(/, 1 lot$/);
  });
  it("two lots in two categories", async () => {
    room(fixtureBoard(), "lots");
    fireEvent.change(q("[data-crowdpool-import-file]")!, { target: { files: [csv("E1,Category E,200000\nF1,Category F,300000\n")] } });
    await waitFor(() => expect(q("[data-crowdpool-dry-count]")).toBeTruthy());
    expect(q("[data-crowdpool-dry-count]")!.textContent).toBe("lots.csv: 2 lots in 2 categories.");
  });
});

describe("the room writes a figure in the reader's own conventions, as the member pages do", () => {
  it("a Costa Rican Spanish reader reads es-CR figures", () => {
    act(() => activateLocale("es", {}, "es-CR"));
    const w = renderHook(() => useCrowdpoolWords("USD")).result.current;
    expect(w.locale).toBe("es-CR");
    expect(w.money(500_000)).toBe(new Intl.NumberFormat("es-CR", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(5000));
  });
  it("an English reader reads what the room always wrote", () => {
    const w = renderHook(() => useCrowdpoolWords("USD")).result.current;
    expect(w.locale).toBe("en");
    expect(w.money(500_000)).toBe("$5,000");
  });
});

describe("the module's card says what the module does in this village", () => {
  it("offers, a lot or a place, equity on delivery, and the room its stewards work from; the hub's campaign is the read-only case", () => {
    const d = MODULES_BY_ID.crowdpool.description;
    expect(d).toContain("offer what they bring");
    expect(d).toContain("choose a lot or a place");
    expect(d).toContain("the Crowdpool room in the Store");
    expect(d).toContain("A village whose campaign lives on the hub can show that campaign here too, read only.");
  });
});
