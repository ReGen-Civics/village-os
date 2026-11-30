// @vitest-environment jsdom
/**
 * THE SUN WATCHTOWER'S TRUTH RULES (QA, non-negotiable), held on the real View against a stubbed server:
 *   - a read that failed says "Not known" with a way to try again, never zero, "quiet" or "nothing";
 *   - a read refused to this person says "Closed to you";
 *   - every tile is a door to its building's own view, and reads the route that building reads;
 *   - Applications says how many wait on you (the lead, 29 Nov 2026: the Watchtower "has all the counts").
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { hasView, viewAddress } from "@/components/admin/gardenMount/placeKit";
import { View } from "./panel";
import { PLACE } from "./place";
import { VITAL_DOOR, VITAL_KEYS, applicationsVital, daysUntil, mailVital, needsVital, type VitalKey } from "./vitals";

type Answer = { status?: number; body: unknown };

const INBOX = { sections: [], items: [], counts: { waiting: 2, unknown: [], blocked: 0, decisions: 2, applications: 4 }, byPlace: { hall: 2 }, bySource: { suggestion: 2 } };
const WAITING = {
  applications: [{ id: "ap1", href: "/role-applications/ap1", seats: ["Cook"], circles: ["Kitchen"], applicant: "Ana", appliedOn: "2026-11-21" }],
  drafts: [],
  openProposals: [
    { id: "op1", href: "/open-proposals/op1", roles: ["Gardener"], circles: [], proposer: "Bo", ask: "adopt", closesOn: null, confirmedOn: "2026-11-20" },
    { id: "op2", href: "/open-proposals/op2", roles: ["Gardener"], circles: [], proposer: "Cy", ask: "adopt", closesOn: null, confirmedOn: "2026-11-22" },
  ],
};

/** Every route the View reads, each answered OK, unless a test says otherwise. */
function happy(): Record<string, Answer> {
  return {
    "/api/admin/review/inbox": { body: INBOX },
    "/api/governance/waiting-on-me": { body: WAITING },
    "/api/budgets": { body: { moon: { id: "m1", startsOn: "2026-11-01", endsOn: "2026-11-28" }, figure: { plannedMinor: 50000, committedMinor: 12000, leftMinor: 38000, currency: "USD" } } },
    "/api/admin/seasons": { body: { seasons: [{ id: "s1", name: "Dry Season", startsOn: "2026-11-01", endsOn: "2099-01-31" }], currentId: "s1" } },
    "/api/admin/road": { body: { walked: 5, total: 14, stones: [], vote: { carried: false } } },
    "/api/admin/comms/settings": { body: { checklist: [], settings: { paused: false }, lifecycle: "members", sender: { line: "Village <hi@example.org>" }, testEmail: null } },
    "/api/admin/agent-actions": {
      body: {
        actions: [
          { id: "a1", tokenId: "t", actorUserId: "ops", scope: "admin", tool: "admin_request", method: "PUT", path: "/x", subjectUserId: null, state: "done", createdAt: "2026-11-20T00:00:00Z", undoneAt: null, undoneByUserId: null },
          { id: "a2", tokenId: "t", actorUserId: "ops", scope: "admin", tool: "admin_request", method: "PUT", path: "/y", subjectUserId: null, state: "refused", createdAt: "2026-11-20T00:00:00Z", undoneAt: null, undoneByUserId: null },
        ],
      },
    },
    "/health": { body: { status: "ok", database: { ok: true } } },
  };
}

function server(answers: Record<string, Answer>, fallback: Answer = { status: 200, body: {} }) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const path = String(url).split("?")[0];
      calls.push(path);
      const a = answers[path] ?? fallback;
      if (a.status === 0) throw new TypeError("network down");
      return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
    }),
  );
  return calls;
}

const tile = (k: VitalKey) => document.querySelector(`[data-vital="${k}"]`) as HTMLElement;
const drawn = async () => waitFor(() => expect(document.querySelectorAll('[data-vital][data-state="loading"]')).toHaveLength(0));
const show = () => render(<View view="vitals" params={{}} token="tok" onOpenTab={() => {}} onOpenView={() => {}} />);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the Sun Watchtower's page", () => {
  it("declares one view, Vitals, which its door opens", () => {
    expect(PLACE.views?.map((v) => v.key)).toEqual(["vitals"]);
    expect(PLACE.first).toBe("vitals");
    expect(hasView("watchtower", "vitals")).toBe(true);
  });

  it("draws the eight vitals, each a door to its building's own view", async () => {
    server(happy());
    show();
    await drawn();
    expect(VITAL_KEYS).toEqual(["needs", "applications", "money", "season", "road", "mail", "health", "agents"]);
    const expected: Record<VitalKey, string> = { needs: "fire", applications: "gate", money: "store", season: "greenhouse", road: "ceiba", mail: "tower", health: "spring", agents: "nest" };
    for (const k of VITAL_KEYS) {
      const door = within(tile(k)).getByRole("link");
      const { place, view } = VITAL_DOOR[k];
      expect(place, k).toBe(expected[k]);
      expect(hasView(place, view), `${k}: ${place} declares ${view}`).toBe(true);
      expect(door.getAttribute("href"), k).toBe(viewAddress(place, view));
    }
  });

  it("opens the building in place when a tile is pressed", async () => {
    server(happy());
    show();
    await drawn();
    const heard = vi.fn();
    window.addEventListener("popstate", heard);
    fireEvent.click(within(tile("road")).getByRole("link"));
    window.removeEventListener("popstate", heard);
    expect(window.location.search).toBe("?place=ceiba&view=road");
    expect(heard).toHaveBeenCalled();
  });

  it("says each vital's value from its building's read", async () => {
    server(happy());
    show();
    await drawn();
    expect(tile("needs").textContent).toContain("2 decisions waiting on you.");
    expect(tile("money").textContent).toContain("$380.00 left");
    expect(tile("money").textContent).toContain("$500.00 planned");
    expect(tile("season").textContent).toContain("Dry Season");
    expect(tile("road").textContent).toContain("5 of 14 stones walked");
    expect(tile("mail").textContent).toContain("Live");
    // The Spring's own verdict, in the Spring's words: its other reads answered with nothing it can read, so they need a look.
    expect(tile("health").textContent).toMatch(/\d+ things need a look\./);
    expect(tile("agents").textContent).toContain("2 acts in the record");
    expect(tile("agents").textContent).toContain("1 refused.");
  });

  it("says how many applications wait on you and when the oldest arrived, and What needs you counts applications (the lead: \"Give a number.\")", async () => {
    server(happy());
    show();
    await drawn();
    const text = tile("applications").textContent ?? "";
    expect(text).toContain("3 wait on you");
    expect(text).toContain("The oldest waiting arrived Nov 20, 2026.");
    // The Fire's own count of applications (4) now stands in What needs you too: the Watchtower holds all the counts.
    expect(tile("needs").textContent).toMatch(/\b4\b/);
  });

  it("says Not known, with Try again, for every read that failed, and never zero, quiet or nothing", async () => {
    const answers: Record<string, Answer> = Object.fromEntries(Object.keys(happy()).map((p) => [p, { status: 500, body: { error: "boom" } }]));
    // The Spring's own first read, /health, unreached: its verdict is not known whatever the others say.
    answers["/health"] = { status: 0, body: null };
    server(answers, { status: 500, body: {} });
    show();
    await drawn();
    for (const k of VITAL_KEYS) {
      const t = tile(k);
      expect(t.getAttribute("data-state"), k).toBe("unknown");
      expect(t.textContent, k).toContain("Not known");
      expect(within(t).getByRole("button", { name: "Try again" }), k).toBeTruthy();
      expect(t.textContent, k).not.toMatch(/\b0\b|quiet|Nothing waits|None refused/i);
    }
  });

  it("reads one vital again on its Try again, and only that one", async () => {
    const answers = happy();
    answers["/api/admin/road"] = { status: 503, body: {} };
    const calls = server(answers);
    show();
    await drawn();
    expect(tile("road").textContent).toContain("Not known");
    const before = calls.filter((c) => c === "/api/admin/road").length;
    const seasonsBefore = calls.filter((c) => c === "/api/admin/seasons").length;
    answers["/api/admin/road"] = { body: { walked: 6, total: 14, stones: [], vote: { carried: false } } };
    fireEvent.click(within(tile("road")).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(tile("road").textContent).toContain("6 of 14 stones walked"));
    expect(calls.filter((c) => c === "/api/admin/road").length).toBe(before + 1);
    expect(calls.filter((c) => c === "/api/admin/seasons").length).toBe(seasonsBefore);
  });

  it("says Closed to you for every read refused to this person", async () => {
    const answers = Object.fromEntries(Object.keys(happy()).map((p) => [p, { status: 403, body: { error: "Admins only" } }]));
    server(answers, { status: 403, body: {} });
    show();
    await drawn();
    for (const k of VITAL_KEYS) {
      const t = tile(k);
      expect(t.getAttribute("data-state"), k).toBe("refused");
      expect(t.textContent, k).toContain("Closed to you");
      expect(within(t).queryByRole("button", { name: "Try again" }), k).toBeNull();
      // A refusal is still a door: the building says who may open it.
      expect(within(t).getByRole("link").getAttribute("href"), k).toBe(viewAddress(VITAL_DOOR[k].place, VITAL_DOOR[k].view));
    }
  });

  it("tells a 401 as closed too, and a 404 from the messages module as mail switched off", () => {
    expect(needsVital({ phase: "answered", status: 401, ok: false, body: null, at: 1 }).state).toBe("refused");
    expect(mailVital({ phase: "answered", status: 404, ok: false, body: { error: "module_disabled", module: "comms" }, at: 1 })).toEqual({ state: "known", fact: { kind: "module-off" } });
    expect(mailVital({ phase: "answered", status: 404, ok: false, body: { error: "Not found" }, at: 1 }).state).toBe("unknown");
  });

  it("reads an answer out of shape as not known, the way its building would not draw it", () => {
    expect(needsVital({ phase: "answered", status: 200, ok: true, body: { counts: { decisions: 0 } }, at: 1 }).state).toBe("unknown");
    expect(applicationsVital({ phase: "answered", status: 200, ok: true, body: {}, at: 1 }).state).toBe("unknown");
    expect(applicationsVital({ phase: "answered", status: 200, ok: true, body: { applications: [], drafts: [] }, at: 1 })).toEqual({ state: "known", fact: { waits: false } });
  });

  it("counts a season's days left with its last day", () => {
    expect(daysUntil("2026-11-30", "2026-11-29")).toBe(2);
    expect(daysUntil("2026-11-29", "2026-11-29")).toBe(1);
    expect(daysUntil("2026-11-01", "2026-11-29")).toBe(0);
    expect(daysUntil("soon", "2026-11-29")).toBeNull();
  });
});
