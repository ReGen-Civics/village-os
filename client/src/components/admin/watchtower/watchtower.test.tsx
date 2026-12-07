// @vitest-environment jsdom
/**
 * THE SUN WATCHTOWER HOLDS EVERY TOTAL (the lead, 29 Nov 2026: "The Suntower has all the counts and is the second place
 * that all totals and information like that is found. Give a number."), held on the real View against a stubbed server:
 *   - every vital the garden declares stands here, grouped by building, each a door to the room where you act on it;
 *   - every total comes from the ONE vitals read, never from a building's route read on its own;
 *   - a read that failed says "Not known" with a way to try again, never zero, "quiet" or "nothing";
 *   - a read refused to this person says "Closed to you";
 *   - each tile says how fresh it is;
 *   - Applications says how many wait on you.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { hasView, viewAddress } from "@/components/admin/gardenMount/placeKit";
import { GARDEN_VITALS, VITAL_ROUTES, type VitalAnswers, type VitalId } from "@shared/gardenVitals";
import { View } from "./panel";
import { PLACE } from "./place";
import { byBuilding, daysUntil } from "./vitals";

// The village's module list, as the page reads it (modules/ModuleProvider.tsx): not loaded unless a test says so.
type ModulesNow = { modules: Array<{ id: string; lifecycle: string }>; loaded: boolean; failed: boolean };
let modulesNow: ModulesNow = { modules: [], loaded: false, failed: false };
vi.mock("@/modules/ModuleProvider", async (orig) => ({ ...(await orig<typeof import("@/modules/ModuleProvider")>()), useModules: () => modulesNow }));

type Answer = { status?: number; body: unknown };
const AT = "2026-11-30T14:05:00.000Z";

const HAPPY: VitalAnswers = {
  "fire.needs": { state: "known", fact: { decisions: 2, applications: 4, applicationsYours: 4, blocked: 0, unknown: [], waiting: 6 } },
  "fire.waiting": { state: "known", fact: { count: 0, atLeast: false } },
  "hall.waiting": { state: "known", fact: { count: 2, atLeast: false } },
  "gate.applicants": { state: "known", fact: { count: 7, atLeast: false } },
  "gate.yourMove": { state: "known", fact: { waits: true, count: 3, oldestOn: "2026-11-20" } },
  "gate.waiting": { state: "known", fact: { count: 1, atLeast: false } },
  "store.purse": { state: "known", fact: { moon: true, leftMinor: 38000, plannedMinor: 50000, currency: "USD" } },
  "store.waiting": { state: "known", fact: { count: 1, atLeast: true } },
  "store.owed": { state: "known", fact: { people: 2, lines: 3, amounts: [{ currency: "EUR", minor: 5000 }, { currency: "USD", minor: 62000 }] } },
  "store.invoices": { state: "known", fact: { count: 2, atLeast: false } },
  "store.outstanding": { state: "known", fact: { tokens: [{ token: "seeds", amount: 40 }], issuesAtLaunch: false } },
  "store.flow": { state: "known", fact: { in: [], returned: [], out: [{ currency: "USD", minor: 221000, count: 7 }] } },
  "store.investors": { state: "known", fact: { holders: 5, fromKeys: true, waiting: 3 } },
  "tower.mail": { state: "known", fact: { kind: "live" } },
  "tower.troubles": { state: "known", fact: { count: 2, atLeast: false } },
  "tower.waiting": { state: "known", fact: { count: 0, atLeast: false } },
  "greenhouse.season": { state: "known", fact: { running: true, name: "Dry Season", endsOn: "2099-01-31" } },
  "greenhouse.waiting": { state: "known", fact: { count: 0, atLeast: false } },
  "ceiba.road": { state: "known", fact: { walked: 5, total: 14, blocking: 3, carried: false } },
  "nest.agents": { state: "known", fact: { acts: 2, refused: 1 } },
};

const SPRING: Record<string, Answer> = {
  [VITAL_ROUTES.inbox]: { body: { sections: [], items: [], counts: { waiting: 2, unknown: [], blocked: 0, decisions: 2, applications: 4 }, byPlace: { hall: 2 }, bySource: { suggestion: 2 } } },
  "/health": { body: { status: "ok", database: { ok: true } } },
};

/** The one vitals read answers from `vitals` (only the ids asked), everything else from `others`. */
function server(vitals: Partial<VitalAnswers> | Answer, others: Record<string, Answer> = SPRING, fallback: Answer = { status: 200, body: {} }) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(String(url));
      const [path, query = ""] = String(url).split("?");
      if (path === "/api/admin/garden/vitals") {
        if ("body" in vitals || "status" in vitals) {
          const a = vitals as Answer;
          if (a.status === 0) throw new TypeError("network down");
          return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
        }
        const ids = (new URLSearchParams(query).get("ids") ?? "").split(",");
        const v = Object.fromEntries(Object.entries(vitals).filter(([k]) => ids.includes(k)));
        return new Response(JSON.stringify({ at: AT, vitals: v }), { status: 200 });
      }
      const a = others[path] ?? fallback;
      if (a.status === 0) throw new TypeError("network down");
      return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
    }),
  );
  return calls;
}

const tile = (k: VitalId) => document.querySelector(`[data-vital="${k}"]`) as HTMLElement;
const drawn = async () => waitFor(() => expect(document.querySelectorAll('[data-vital][data-state="loading"]')).toHaveLength(0));
const show = () => render(<View view="vitals" params={{}} token="tok" onOpenTab={() => {}} onOpenView={() => {}} />);
const ALL = GARDEN_VITALS.map((v) => v.id);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  modulesNow = { modules: [], loaded: false, failed: false };
});

describe("the Sun Watchtower's page", () => {
  it("declares one view, Vitals, which its door opens", () => {
    expect(PLACE.views?.map((v) => v.key)).toEqual(["vitals"]);
    expect(PLACE.first).toBe("vitals");
    expect(hasView("watchtower", "vitals")).toBe(true);
  });

  it("draws every vital the garden declares, grouped by building, each a door to the room where you act on it", async () => {
    server(HAPPY);
    show();
    await drawn();
    for (const v of GARDEN_VITALS) {
      const door = within(tile(v.id)).getByRole("link");
      expect(hasView(v.door.place, v.door.view), v.id).toBe(true);
      expect(door.getAttribute("href"), v.id).toBe(viewAddress(v.door.place, v.door.view, v.door.params));
    }
    // One group per building, in the garden's order, each holding its own vitals.
    const groups = Array.from(document.querySelectorAll("[data-kit-tiles]")).map((g) => g.getAttribute("data-kit-tiles"));
    expect(groups).toEqual(byBuilding(ALL).map((g) => `wt-building-${g.place}`));
    for (const g of byBuilding(ALL)) {
      const group = document.querySelector(`[data-kit-tiles="wt-building-${g.place}"]`)!;
      expect(Array.from(group.querySelectorAll("[data-vital]")).map((t) => t.getAttribute("data-vital"))).toEqual(g.ids);
    }
  });

  it("reads every total from the one vitals read, and no building's own route", async () => {
    const calls = server(HAPPY);
    show();
    await drawn();
    const vitalsCalls = calls.filter((c) => c.startsWith("/api/admin/garden/vitals"));
    expect(vitalsCalls).toHaveLength(1);
    // The Watchtower is the second home of the applicant total: it asks for every vital, applicants among them.
    const asked = new URLSearchParams(vitalsCalls[0].split("?")[1]).get("ids")!.split(",");
    expect(asked.sort()).toEqual(ALL.filter((id) => id !== "spring.health").sort());
    for (const r of ["waiting", "budgets", "seasons", "road", "comms", "agentActs", "desk", "memberApplications"] as const) {
      expect(calls.some((c) => c.startsWith(VITAL_ROUTES[r].split("?")[0])), r).toBe(false);
    }
  });

  it("opens the building in place when a tile is pressed", async () => {
    server(HAPPY);
    show();
    await drawn();
    const heard = vi.fn();
    window.addEventListener("popstate", heard);
    fireEvent.click(within(tile("ceiba.road")).getByRole("link"));
    window.removeEventListener("popstate", heard);
    expect(window.location.search).toBe("?place=ceiba&view=road");
    expect(heard).toHaveBeenCalled();
  });

  it("says each vital's value, and how fresh it is", async () => {
    server(HAPPY);
    show();
    await drawn();
    expect(tile("fire.needs").textContent).toContain("2 decisions waiting on you.");
    expect(tile("hall.waiting").textContent).toContain("2 decisions wait here");
    expect(tile("fire.waiting").textContent).toContain("Nothing waits here");
    expect(tile("store.waiting").textContent).toContain("At least 1 decision waits here");
    expect(tile("gate.applicants").textContent).toContain("7 applying");
    expect(tile("store.purse").textContent).toContain("$380.00 left");
    expect(tile("store.purse").textContent).toContain("$500.00 planned");
    expect(tile("store.purse").querySelector("[data-kit-meter]")?.getAttribute("data-kit-meter")).toBe("76");
    // The Store's command-centre vitals, rolled up here from the same read: currencies never added.
    expect(tile("store.owed").textContent).toContain("and 1 more");
    expect(tile("store.owed").textContent).toContain("2 people are owed cash.");
    expect(tile("store.invoices").textContent).toContain("2");
    expect(tile("store.flow").textContent).toContain("out");
    expect(tile("store.investors").textContent).toContain("5 hold a key");
    // New interest is counted here too (the lead, 30 Nov 2026), from the same read.
    expect(tile("store.investors").textContent).toContain("3 investors wait for an answer.");
    expect(tile("greenhouse.season").textContent).toContain("Dry Season");
    expect(tile("ceiba.road").textContent).toContain("5 of 14 stones walked");
    expect(tile("ceiba.road").textContent).toContain("3 things still hold the vote back.");
    expect(tile("tower.mail").textContent).toContain("Live");
    expect(tile("tower.troubles").textContent).toContain("2 wait on you");
    expect(tile("spring.health").textContent).toMatch(/\d+ things? needs? a look\.|well/i);
    expect(tile("nest.agents").textContent).toContain("2 acts in the record");
    expect(tile("nest.agents").textContent).toContain("1 refused.");
    // How fresh, said once under the lede (admin phone pass, 7 Dec 2026), and on no tile read at that same time.
    expect(document.querySelector("[data-vitals-read-at]")?.textContent).toMatch(/^Read at /);
    for (const id of ALL) expect(tile(id).querySelector("[data-vital-fresh]"), id).toBeNull();
  });

  it("a tile read again at another time says its own time; the rest keep the page's one line", async () => {
    const answers: Partial<VitalAnswers> = { ...HAPPY, "ceiba.road": { state: "unknown" } };
    let at = AT;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const [path, query = ""] = String(url).split("?");
        if (path === "/api/admin/garden/vitals") {
          const ids = (new URLSearchParams(query).get("ids") ?? "").split(",");
          return new Response(JSON.stringify({ at, vitals: Object.fromEntries(Object.entries(answers).filter(([k]) => ids.includes(k))) }), { status: 200 });
        }
        const a = SPRING[path] ?? { status: 200, body: {} };
        return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
      }),
    );
    show();
    await drawn();
    answers["ceiba.road"] = { state: "known", fact: { walked: 6, total: 14, blocking: null, carried: false } };
    at = "2026-11-30T16:40:00.000Z";
    fireEvent.click(within(tile("ceiba.road")).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(tile("ceiba.road").textContent).toContain("6 of 14 stones walked"));
    expect(tile("ceiba.road").querySelector("[data-vital-fresh]")?.textContent).toMatch(/^Read at /);
    expect(tile("ceiba.road").querySelector("[data-vital-fresh]")?.textContent).not.toBe(document.querySelector("[data-vitals-read-at]")?.textContent);
    // The control: a tile read with the rest says no time of its own.
    expect(tile("store.purse").querySelector("[data-vital-fresh]")).toBeNull();
  });

  it("says Off in this village, with no Try again, for a vital whose module the village switched off (the admin phone pass)", async () => {
    modulesNow = { modules: [{ id: "messages", lifecycle: "members" }], loaded: true, failed: false };
    server({ ...HAPPY, "store.invoices": { state: "unknown" }, "store.outstanding": { state: "unknown" }, "ceiba.road": { state: "unknown" } });
    show();
    await drawn();
    for (const id of ["store.invoices", "store.outstanding"] as const) {
      expect(tile(id).textContent, id).toContain("Off in this village");
      expect(tile(id).textContent, id).not.toContain("Not known");
      expect(within(tile(id)).queryByRole("button", { name: "Try again" }), id).toBeNull();
      expect(tile(id).textContent, id).not.toContain("module_disabled");
    }
    // The control: a vital of no module that failed still says Not known, with Try again.
    expect(tile("ceiba.road").textContent).toContain("Not known");
    expect(within(tile("ceiba.road")).getByRole("button", { name: "Try again" })).toBeTruthy();
    cleanup();
    // And with Moon review on, a failed read of it is a failed read.
    modulesNow = { modules: [{ id: "moon-review", lifecycle: "members" }], loaded: true, failed: false };
    server({ ...HAPPY, "store.invoices": { state: "unknown" } });
    show();
    await drawn();
    expect(tile("store.invoices").textContent).toContain("Not known");
    expect(within(tile("store.invoices")).getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("says how many applications wait on you and when the oldest arrived (the lead: \"Give a number.\")", async () => {
    server(HAPPY);
    show();
    await drawn();
    const text = tile("gate.yourMove").textContent ?? "";
    expect(text).toContain("3 wait on you");
    expect(text).toContain("The oldest waiting arrived Nov 20, 2026.");
    expect(tile("fire.needs").textContent).toMatch(/\b4\b/);
  });

  it("says Not known, with Try again, for every vital when the one read failed, and never zero, quiet or nothing", async () => {
    server({ status: 500, body: { error: "boom" } }, { "/health": { status: 0, body: null } }, { status: 500, body: {} });
    show();
    await drawn();
    for (const id of ALL) {
      const t = tile(id);
      expect(t.getAttribute("data-state"), id).toBe("unknown");
      expect(t.textContent, id).toContain("Not known");
      expect(within(t).getByRole("button", { name: "Try again" }), id).toBeTruthy();
      expect(t.textContent, id).not.toMatch(/\b0\b|quiet|Nothing waits|None refused/i);
    }
  });

  it("says Not known for a vital the server did not answer, and reads that one again on its Try again, and only that one", async () => {
    const answers: Partial<VitalAnswers> = { ...HAPPY, "ceiba.road": { state: "unknown" } };
    const calls = server(answers);
    show();
    await drawn();
    expect(tile("ceiba.road").textContent).toContain("Not known");
    answers["ceiba.road"] = { state: "known", fact: { walked: 6, total: 14, blocking: null, carried: false } };
    const before = calls.length;
    fireEvent.click(within(tile("ceiba.road")).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(tile("ceiba.road").textContent).toContain("6 of 14 stones walked"));
    const after = calls.slice(before);
    expect(after).toEqual([`/api/admin/garden/vitals?ids=${encodeURIComponent("ceiba.road")}`]);
  });

  it("says Closed to you for a vital whose room is closed to this person, and when the read itself is refused", async () => {
    server({ ...HAPPY, "store.purse": { state: "refused" } });
    show();
    await drawn();
    expect(tile("store.purse").getAttribute("data-state")).toBe("refused");
    expect(tile("store.purse").textContent).toContain("Closed to you");
    expect(tile("store.purse").textContent).not.toContain("$");
    expect(within(tile("store.purse")).queryByRole("button", { name: "Try again" })).toBeNull();
    cleanup();

    server({ status: 401, body: { error: "auth_required" } }, { "/health": { status: 403, body: {} } }, { status: 403, body: {} });
    show();
    await drawn();
    for (const id of ALL) {
      const t = tile(id);
      expect(t.getAttribute("data-state"), id).toBe("refused");
      expect(t.textContent, id).toContain("Closed to you");
      // A refusal is still a door: the building says who may open it.
      const door = GARDEN_VITALS.find((v) => v.id === id)!.door;
      expect(within(t).getByRole("link").getAttribute("href"), id).toBe(viewAddress(door.place, door.view, door.params));
    }
  });

  it("counts a season's days left with its last day", () => {
    expect(daysUntil("2026-11-30", "2026-11-29")).toBe(2);
    expect(daysUntil("2026-11-29", "2026-11-29")).toBe(1);
    expect(daysUntil("2026-11-01", "2026-11-29")).toBe(0);
    expect(daysUntil("soon", "2026-11-29")).toBeNull();
  });
});
