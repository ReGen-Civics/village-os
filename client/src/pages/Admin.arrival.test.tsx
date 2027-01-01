// @vitest-environment jsdom
/**
 * EVERY ROOM OPENS AT ITS TOP (23 Dec 2026). On a desktop every one of 41 rooms opened already moved: 23 of them by more
 * than 100 px, one by 520, with the room's name and its row of rooms under the header. Scarlet's panel took the keyboard
 * as she was ready and rolled her last line into view, and the Tower's desk asked for the cursor; each moved the page.
 *
 * A DOM with no layout does not scroll, so this file adds the one thing a browser does that matters here: a focus without
 * `preventScroll`, a `scrollIntoView` and a `scrollTo` below the top each MOVE THE PAGE, and are written down with what
 * asked. Then each room is opened by its address, as a person arrives, with Scarlet on and in her panel, and the page
 * must not have moved. A room that needs the cursor may take it with `preventScroll: true`.
 *
 * The same is measured in a real browser by the walk in the pull request that added this.
 *
 * AND NO ROOM TAKES ADMIN DOWN WITH IT (23 Dec 2026): the same rooms, each opened with every one of its reads refused. The
 * header, the way back and Scarlet stay, whatever the room does (gardenMount/gardenRead.tsx).
 */
import { Component, useEffect, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const person = { id: 7, name: "Ana Ruiz", role: "admin" };
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: person, loading: false }),
  useOptionalAuth: () => ({ user: person, loading: false }),
}));
vi.mock("@/components/admin/AdminGate", () => ({
  default: function Gate({ onAuth }: { onAuth: (token: string) => void }) {
    useEffect(() => { onAuth("pw"); }, [onAuth]);
    return null;
  },
}));

import Admin from "./Admin";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { ADMIN_TABS } from "@shared/adminTabs";
import { gardenPlaceOf } from "@shared/gardenMounts";
import { DEFAULT_COMMS_SETTINGS } from "@shared/comms/settings";
import { ROAD_STONE_IDS } from "@shared/roadStones";
import { viewAddress, viewsOf } from "@/components/admin/gardenMount/placeKit";
import { GARDEN_DIAL } from "@/components/admin/gardenMount/useGardenDial";

/**
 * A VILLAGE WITH NOTHING IN IT YET, read by read: what the server answers, for each room that draws straight from its
 * answer. Every other read answers an empty object, which every other room draws as its empty state.
 */
const NOTHING_YET: Array<[path: string, body: unknown]> = [
  ["/admin/governance/weights", { mode: "equal", token: null, capLine: null, members: [], membersWithNoWeight: 0 }],
  ["/admin/governance/weights/history", []],
  ["/admin/investor-summary", { headline: "", intro: "", details: [], disclaimer: "", cta_label: "", cta_url: "" }],
  ["/circles", []],
  ["/roles", []],
  ["/admin/map/contact-log", []],
  ["/admin/map/concierge-log", []],
  ["/admin/failures", { open: [], resolved: [], blindSpots: [], job: { everyMinutes: 60, schedulerEnabled: true, lastRunSecondsAgo: null, lastResult: null } }],
  ["/admin/road", { stones: ROAD_STONE_IDS.map((id, i) => ({ id, n: i + 1, state: i ? "ahead" : "current", blocking: 0, recommended: 0, seedsOpen: 0, items: [], conditions: [] })), walked: 0, total: 14, current: "host", blocking: 0, recommended: 0, rows: { blockingOpen: 0, recommendedOpen: 0, carriedByVote: 0 }, vote: { carried: false, open: false, canOpen: false }, frozen: false }],
  ["/admin/setup-game", { village: "", phase: "before-launch", layers: [], modules: [], seeds: {} }],
  ["/admin/comms/settings", {
    lifecycle: "members", ready: false, checklist: [], settings: { ...DEFAULT_COMMS_SETTINGS }, paths: [], members: [], holders: [], admins: [], testEmail: null, me: { email: "" }, secretsKeySet: true,
    key: { configured: false, source: "none", last4: null, setAt: null, setBy: null },
    webhook: { configured: false, source: "none", url: "", events: [], connectedAt: null, connectedBy: null, byHand: false, lastReportAt: null },
    sender: { line: "", source: "none", name: "", address: "" },
  }],
  ["/admin/comms/overview", {
    lifecycle: "members", paused: false, setup: { ready: false, done: 0, total: 0, open: [] }, numbers: { days: 30, byStatus: {}, byKind: {} },
    upcoming: { days: 7, total: 0, next: [], letters: [] }, journeys: [], failures: [], jobs: [],
  }],
  ["/admin/comms/journeys", { journeys: [] }],
  ["/admin/comms/words", { groups: [], postalAddressSet: false }],
  ["/admin/comms/letters", { letters: [], choices: { paths: [], gatherings: [] }, limit: { perDay: 2, today: 0, minutesSinceLast: null }, ready: false }],
  ["/admin/comms/messages", { messages: [], total: 0, page: 1, pageSize: 50, origins: [], retentionMonths: null }],
  ["/admin/cycles/pending", { pool: { size: 0, token: "", tokenName: "", problem: null }, unreadableCycles: null, due: [] }],
  ["/game/cycle", { id: "lunar-1", cycleNumber: 1, startsAt: "2026-12-20T00:00:00Z", endsAt: "2027-01-18T00:00:00Z", daysRemaining: 26, moonPhaseName: "" }],
  ["/game/cycle/distributions", []],
  ["/admin/resources", {
    rules: [], sources: [], budgets: [], vocab: { approvals: [], paidFrom: [], sourceKinds: [] }, config: { requestCategory: "", measuredVisibleTo: "", labels: {} },
    defaultUnit: "USD", tokens: [], circles: [], seats: [], measured: null,
  }],
  ["/admin/resources/treasuries", { treasuries: {} }],
  ["/admin/nav/usage", { from: "2026-12-01", to: "2026-12-23", today: "2026-12-23", recordedSince: null, totals: [] }],
  ["/needs/coverage", { coverage: [], uncovered: [], seatings: [] }],
  ["/admin/audit", []],
  ["/admin/proposal-compare", { items: [], roles: [], categories: [], readsPay: false }],
  ["/archetypes", []],
  ["/admin/quest-claims/owed", []],
  ["/quests/pay-options", { quest: [], role: [], currency: "USD" }],
  ["/admin/uploads/orphans", {
    scannedAt: "2026-12-23T00:00:00Z", graceDays: 7, complete: true, incompleteReason: null, volume: { files: 0, bytes: 0 }, findings: [], digest: "", scan: { tables: 0, columns: 0, values: 0 },
    tally: { orphan: { files: 0, bytes: 0 }, recent: { files: 0, bytes: 0 }, referenced: { files: 0, bytes: 0 }, unknown: { files: 0, bytes: 0 } },
  }],
];
/** Every read a room asks for is refused, as when the server fails it. The shell's own three still answer. */
let refusing = false;
/**
 * WHO IS FASTER NEVER DECIDES (23 Dec 2026: main was red once, because a room had 40 ms to draw and on a busier machine its
 * answer came inside them). An answer comes at once, or late, and a room is looked at only when it is at rest: every read
 * it asked for is answered, and it asks for no more.
 */
let late = false;
let unanswered = 0;
async function atRest(address: string) {
  const since = Date.now();
  for (let quiet = 0; quiet < 3; ) {
    if (Date.now() - since > 15_000) throw new Error(`${address}: its reads never came to rest (${unanswered} unanswered)`);
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    quiet = unanswered === 0 ? quiet + 1 : 0;
  }
}
const nothingYet = (url: string): unknown => {
  const path = url.replace(/^https?:\/\/[^/]+/, "").replace(/^\/api/, "").split("?")[0];
  return NOTHING_YET.find(([p]) => p === path)?.[1] ?? {};
};

/** What moved the page since the room was asked for, and what asked. */
const moved: string[] = [];
/** What a room threw while it was drawn: here a room that cannot draw fails by its own name, and the next one still opens. */
const threw: string[] = [];
class Room extends Component<{ children: ReactNode }, { gone: boolean }> {
  state = { gone: false };
  static getDerivedStateFromError() { return { gone: true }; }
  componentDidCatch(e: Error) { threw.push(`could not be drawn: ${e.message}`); }
  render() { return this.state.gone ? null : this.props.children; }
}
/**
 * Every place's part, every room that comes in a file of its own, and Scarlet's, fetched before the first room opens. A
 * browser waits for a file it is already fetching; this runner hands a file asked for twice at once over half read, and a
 * room then draws nothing.
 */
const parts = import.meta.glob(["../components/admin/*/panel.tsx", "../components/admin/{HomeBase,MenuUseTab,CompareTab,RoleDiscoverTab,ArtLibraryTab}.tsx"]);
beforeAll(async () => {
  for (const load of Object.values(parts)) await load();
  await import("@/components/admin/dock/GuideDock");
}, 180_000);
const who = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} "${el.getAttribute("aria-label") ?? el.getAttribute("name") ?? el.className}"`;
const focus = HTMLElement.prototype.focus;
const into = Element.prototype.scrollIntoView;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  moved.length = 0;
  threw.length = 0;
  refusing = false;
  late = false;
  unanswered = 0;
  HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    focus.call(this, options);
    if (!options?.preventScroll) moved.push(`${who(this)} took the focus`);
  };
  Element.prototype.scrollIntoView = function (this: Element) { moved.push(`${who(this)} was scrolled into view`); };
  vi.stubGlobal("scrollTo", (to: ScrollToOptions | number, y?: number) => {
    const top = typeof to === "object" ? to.top ?? 0 : y ?? 0;
    if (top > 0) moved.push(`the page was scrolled to ${top}`);
  });
  // A desktop: wide and tall, worked with a mouse.
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: /min-width/.test(q) && !/max-/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }));
  window.matchMedia = globalThis.matchMedia;
  vi.stubGlobal("fetch", vi.fn(async (url: unknown) => {
    const u = String(url);
    unanswered += 1;
    try {
      if (late) await new Promise((r) => setTimeout(r, 25));
    } finally {
      unanswered -= 1;
    }
    const shell = u.endsWith("/admin/variables")
      ? { categories: [{ id: "platform", variables: [{ key: GARDEN_DIAL, value: "true", default: "true" }] }] }
      : u.endsWith("/admin/modules")
        ? { modules: [] }
        : u.endsWith("/admin/helper")
          // Scarlet is on, with the village's own key: what moved every page.
          ? { on: true, guide: "Sol", off: null, provider: "anthropic", available: ["anthropic"], names: { anthropic: "Sol" }, dock: true, rules: { wide: true, moneyDials: true } }
          : null;
    const ok = shell !== null || !refusing;
    const body = shell ?? (refusing ? { error: "The server had a problem." } : nothingYet(u));
    return { ok, status: ok ? 200 : 500, headers: new Headers(), json: async () => body, text: async () => JSON.stringify(body) };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  HTMLElement.prototype.focus = focus;
  Element.prototype.scrollIntoView = into;
});

/** Every room of a place, by the address a person opens it at: its own views, and every page of the tab table it holds. */
const roomsOf = (place: (typeof GARDEN_PLACE_KEYS)[number]) => [
  ...viewsOf(place).map((v) => viewAddress(place, v.key)),
  ...ADMIN_TABS.filter((t) => gardenPlaceOf({ tab: t.key }) === place && !t.sameAs).map((t) => `/admin?tab=${t.key}`),
];

async function open(address: string) {
  moved.length = 0;
  threw.length = 0;
  window.history.replaceState({}, "", address);
  render(<Room><Admin /></Room>);
  // The place is drawn, and Scarlet stands in her panel with her box ready: the moment that used to move it.
  await waitFor(() => expect(threw.length > 0 || (document.querySelector("[data-garden-place]") && screen.queryByRole("textbox", { name: "Your question" })), `${address}: the place, and Scarlet's box`).toBeTruthy(), { timeout: 10_000 });
  await atRest(address);
}

describe("every room opens at its top, with Scarlet beside it", () => {
  for (const place of GARDEN_PLACE_KEYS) {
    const rooms = roomsOf(place);
    it(`the ${place}'s ${rooms.length} rooms, answered at once and answered late`, async () => {
      expect(rooms.length).toBeGreaterThan(0);
      const came: Record<string, string[]> = {};
      for (late of [false, true]) {
        for (const address of rooms) {
          await open(address);
          if (threw.length || moved.length) came[`${address}, answered ${late ? "late" : "at once"}`] = [...threw, ...moved];
          cleanup();
        }
      }
      expect(came).toEqual({});
    }, 180_000);
  }

  it("CONTROL: a room that takes the focus the old way is caught, and one that keeps the page still is not", () => {
    const Box = ({ still }: { still: boolean }) => {
      useEffect(() => { document.getElementById("box")?.focus(still ? { preventScroll: true } : undefined); }, [still]);
      return <input id="box" />;
    };
    render(<Box still={false} />);
    expect(moved).toEqual(['input#box "" took the focus']);
    cleanup();
    moved.length = 0;
    render(<Box still />);
    expect(moved).toEqual([]);
    // And React's own `autoFocus`, which is a focus like any other.
    cleanup();
    render(<input autoFocus aria-label="Name" />);
    expect(moved).toEqual(['input "Name" took the focus']);
  });
});

/**
 * THE ROOMS THE CATCH HOLDS TODAY: with its reads refused, each of these draws straight from an answer it did not get. Each
 * ought to say "did not load" by itself. When one does, its line here goes: the list may only grow shorter.
 */
const HELD_TODAY: readonly string[] = [
  // The Greenhouse: the circles on the map.
  "/admin?tab=circles-map",
  // The Library: the summary investors read.
  "/admin?tab=investor-summary",
];

describe("a room whose every read is refused takes nothing down with it", () => {
  for (const place of GARDEN_PLACE_KEYS) {
    const rooms = roomsOf(place);
    it(`the ${place}'s ${rooms.length} rooms`, async () => {
      const lost: Record<string, string[]> = {};
      const held: string[] = [];
      refusing = true;
      late = true;
      for (const address of rooms) {
        await open(address);
        const gone = [...threw];
        if (!document.querySelector("header h1")) gone.push("the header went");
        if (!document.querySelector("[data-garden-back-row]")) gone.push("the way back went");
        if (!screen.queryByRole("textbox", { name: "Your question" })) gone.push("Scarlet went");
        const line = document.querySelector<HTMLElement>("[data-room-caught]");
        if (line) {
          held.push(address);
          if (!line.dataset.roomCaught || !/Try again/.test(line.textContent ?? "")) gone.push("its line names no room, or has no Try again");
        }
        if (gone.length) lost[address] = gone;
        cleanup();
      }
      expect(lost).toEqual({});
      expect(held.sort()).toEqual(HELD_TODAY.filter((a) => rooms.includes(a)).sort());
    }, 120_000);
  }
});
