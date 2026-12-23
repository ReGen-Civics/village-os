// @vitest-environment jsdom
/**
 * PHASE A, LANE A3: the Roles and Circles page with "Join the founding team"
 * at the top, the full card in the founding register, and the admin view.
 *
 *   - the section draws only while the village turns it on, with the roles it
 *     names in order, and each role appears ONCE on the page;
 *   - the full card holds the founding sections, the village's pay shape with
 *     its at-risk line and footer, never a range, and one act, "Apply for this
 *     role", to /propose-a-role?role=<id>;
 *   - the card is read-only for a reader without the editor's door;
 *   - VERIFY 2.2: a steward the server sends unlisted roles to sees what a
 *     visitor sees, and the rest behind one switch.
 */
import { forgetGlossary } from "@/hooks/useGlossary";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Router } from "wouter";
import type { ReactNode } from "react";

const session = vi.hoisted(() => ({ token: null as string | null, user: null as null | { id: string; role?: string } }));

vi.mock("@/components/Layout", () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock("@/components/SeatClaimCard", () => ({ default: () => null }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: session.user, token: session.token, loading: false }),
  useIsAdmin: () => false,
  useOptionalAuth: () => ({ user: session.user }),
}));
vi.mock("@/lib/gameApi", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  authToken: () => session.token,
}));
// Events on, so the "join a community call" door draws; nothing else (whole-app QA, 25 Nov 2026: the door follows the module).
vi.mock("@/modules/ModuleProvider", () => ({ useModule: () => undefined, useModuleOn: (id: string) => id === "events" }));
vi.mock("@/components/natural/useReducedMotion", () => ({ useReducedMotion: () => true, prefersReducedMotion: () => true }));

import Roles from "./Roles";
import { resetGameConfigForTests } from "@/lib/gameApi";

/** The village's story-page switches, as /api/game/config serves them. */
const brochure = { on: true, hidden: [] as string[] };

class NoopIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
}

const RANGE_NOTE = "Full time, with equity and other bonuses";
const seat = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  circleId: "anchor",
  aim: `Lead all things ${name.toLowerCase()}.`,
  domain: "The whole domain",
  accountabilities: ["Model the viability", "Keep the daily books"],
  authorities: ["Choose the accounting tools"],
  responsibilities: ["A cash view every Monday"],
  bringMe: ["Invoices to approve"],
  notMine: ["Fundraising decisions alone"],
  whyItMatters: "Every home we plan runs on money someone keeps true.",
  signsStretched: "The close slips past day ten.",
  flowsBack: null,
  stepBack: null,
  timeCommitment: "Full time",
  seats: 1,
  holderCount: 0,
  state: "open",
  stateSource: "derived",
  criticality: "normal",
  recruiting: true,
  representsCircle: false,
  howChosen: null,
  howChosenGloss: null,
  termEnds: null,
  archetypes: ["catalyzing", "researching"],
  isExample: false,
  holders: [],
  card: { complete: true, missing: [], written: 11, of: 11, gated: false, track: "contractor", selectionCriteria: ["A", "B", "C"], conversations: [], villageGoals: null, publicPay: { kind: "range", currency: "USD", minMinor: 675000, maxMinor: 900000, per: "month", note: RANGE_NOTE } },
  ...over,
});

const SECTIONS = {
  idealBackground: ["Ideally studied finance", "Real estate development finance"],
  qualities: ["Owns the whole domain"],
  aiSupport: "An AI companion keeps the daily books moving.",
  aiCompanion: "Heron",
  paid: true,
  payShape: [],
  payNote: "",
  payCeiling: { amount: 9000, currency: "USD", per: "month" },
  paySplitNote: "To be decided in the onboarding process.",
};
const VILLAGE_PAY = {
  shape: [
    { label: "cash", pct: 40 },
    { label: "equity", pct: 55 },
    { label: "village credits", pct: 5 },
  ],
  atRisk: "The equity share depends on what the village raises.",
  note: "Indicative only. Equity, land credit, token and credit terms are still being defined and are subject to legal review.",
};

let org: any;
let founding: any;
let roleCard: (id: string) => any;
/** The village's explained words (shared/glossary.ts), or null for a village that wrote none. */
let glossary: Record<string, string> | null = null;
const asked: string[] = [];

beforeEach(() => {
  asked.length = 0;
  glossary = null;
  forgetGlossary();
  window.history.replaceState(null, "", "/roles");
  session.token = null;
  session.user = null;
  vi.stubGlobal("IntersectionObserver", NoopIntersectionObserver);
  org = {
    people: { visible: false, membersOnly: false, signedIn: false },
    circles: [{ id: "anchor", name: "Anchor Circle", purpose: "", status: "active" }],
    roles: [seat("finance", "Lead Finance Steward"), seat("land", "Regenerative Land & Building Lead"), seat("cook", "Village Cook")],
  };
  founding = { on: true, roleIds: ["land", "finance"], sections: { finance: SECTIONS }, showPayRanges: false, villagePay: VILLAGE_PAY };
  brochure.on = true;
  brochure.hidden = [];
  resetGameConfigForTests();
  roleCard = (id: string) => ({ roleId: id, sections: id === "finance" ? SECTIONS : null, lastEdited: { by: "Mara", on: "2026-11-11" }, showPayRanges: false, villagePay: VILLAGE_PAY, mayEdit: false });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: unknown) => {
      const u = String(url);
      asked.push(u);
      const reply = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body });
      if (u === "/api/org") return reply(org);
      if (u === "/api/org/founding-team") return reply(founding);
      if (u.startsWith("/api/org/role-card/")) return reply(roleCard(decodeURIComponent(u.split("/").pop() ?? "")));
      if (u === "/api/season") return reply({ current: null });
      if (u === "/api/content/app-glossary") return glossary ? reply(glossary) : reply({ error: "Section not found" }, 404);
      // A village serving its story pages, unless a test says otherwise (`brochure`).
      if (u === "/api/game/config") return reply({ project: { name: "Willowbrook" }, brochurePages: brochure.on, brochureHidden: brochure.hidden });
      return reply([], 404);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

const renderRoles = () =>
  render(
    <Router>
      <Roles />
    </Router>,
  );

describe("Join the founding team", () => {
  it("leads the page with the roles the village names, in its order, and each role appears once", async () => {
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const rows = within(section).getAllByRole("button").filter((b) => b.hasAttribute("data-founding-role"));
    expect(rows.map((b) => b.getAttribute("data-founding-role"))).toEqual(["land", "finance"]);
    // The draft board's competing primary act is gone while the section leads.
    expect(screen.queryByRole("link", { name: /Browse the open roles/ })).toBeNull();
    // Each concept once: the directory leaves the featured roles out.
    fireEvent.click(screen.getByRole("button", { name: "See all roles" }));
    await screen.findByRole("heading", { level: 3, name: "Village Cook" });
    // The founding row names it as its own h3 (a screen reader moves role to role); the directory never repeats it.
    expect(screen.queryAllByRole("heading", { level: 3, name: "Lead Finance Steward" }).filter((h) => !section.contains(h))).toHaveLength(0);
  });

  it("hiring first (Rye, 14 Nov 2026): says the founding roles come first, and puts every other open role right under them as opening next, once", async () => {
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const line = section.querySelector("[data-hiring-first]") as HTMLElement;
    expect(line.textContent).toMatch(/We are filling these roles first\. More roles open after them\./);
    expect(within(line).getByRole("link", { name: "See the roles opening next" }).getAttribute("href")).toBe("#opening-next");
    const next = await screen.findByRole("region", { name: "More roles, opening next" });
    expect(next.id).toBe("opening-next");
    expect(next.textContent).toMatch(/so it may be a while before we reply\. You're welcome to make a proposal now/);
    expect(within(next).getByRole("heading", { level: 3, name: "Village Cook" })).toBeTruthy();
    // Hear first (Rye, 15 Nov 2026): the community calls always; the newsletter only once the village has one.
    const hear = next.querySelector("[data-hear-first]") as HTMLElement;
    expect(within(hear).getByRole("link", { name: "join a community call" }).getAttribute("href")).toBe("/events");
    expect(within(hear).queryByRole("link", { name: "sign up for our newsletter" })).toBeNull();
    expect(within(next).queryByRole("heading", { level: 3, name: "Lead Finance Steward" })).toBeNull();
    // Once on the page: the directory leaves it out.
    fireEvent.click(screen.getByRole("button", { name: "See all roles" }));
    await screen.findByRole("heading", { level: 2, name: "All roles and circles" });
    expect(screen.getAllByRole("heading", { level: 3, name: "Village Cook" })).toHaveLength(1);
  });

  it("names the newsletter beside the calls once the village has one, in a new tab (Rye, 15 Nov 2026)", async () => {
    founding = { ...founding, otherWays: { newsletter: "https://news.example.test/join" } };
    renderRoles();
    const next = await screen.findByRole("region", { name: "More roles, opening next" });
    const hear = next.querySelector("[data-hear-first]") as HTMLElement;
    const a = within(hear).getByRole("link", { name: "sign up for our newsletter" });
    expect([a.getAttribute("href"), a.getAttribute("target")]).toEqual(["https://news.example.test/join", "_blank"]);
    expect(hear.textContent).toMatch(/Hear first about new opportunities: join a community call and sign up for our newsletter\./);
  });

  it("with no other role open, the line stays and points nowhere, and no opening-next section draws (control)", async () => {
    org.roles = org.roles.slice(0, 2);
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    expect(section.querySelector("[data-hiring-first]")?.textContent).toMatch(/We are filling these roles first/);
    expect(within(section).queryByRole("link", { name: "See the roles opening next" })).toBeNull();
    expect(screen.queryByRole("region", { name: "More roles, opening next" })).toBeNull();
  });

  it("keeps the page's outline whole while the founding team leads: no heading skips a level (axe heading-order)", async () => {
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const row = within(section).getAllByRole("button").find((b) => b.getAttribute("data-founding-role") === "land") as HTMLElement;
    if (row.getAttribute("aria-expanded") !== "true") fireEvent.click(row);
    await waitFor(() => expect(section.querySelector("[data-full-role-card]")).toBeTruthy());
    const levels = Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6")).map((h) => Number(h.tagName[1]));
    expect(levels[0]).toBe(1);
    for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1], `heading ${i}: h${levels[i - 1]} then h${levels[i]}`).toBeLessThanOrEqual(1);
  });

  it("draws nothing while the village has it off (control: the directory lists every role, and the board's act returns)", async () => {
    founding = { on: false, roleIds: [], sections: {}, showPayRanges: false, villagePay: VILLAGE_PAY };
    renderRoles();
    await screen.findByRole("link", { name: /Browse the open roles/ });
    expect(screen.queryByRole("region", { name: "Join the founding team" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "See all roles" }));
    expect(await screen.findByRole("heading", { level: 3, name: "Lead Finance Steward" })).toBeTruthy();
  });

  it("opens a full card with the founding sections, the village's pay shape and no range, and one Apply act", async () => {
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    fireEvent.click(within(section).getByRole("button", { name: /^Read the card.*Lead Finance Steward/ }));
    const card = await waitFor(() => {
      const el = section.querySelector('[data-full-role-card="finance"]') as HTMLElement | null;
      if (!el) throw new Error("no card yet");
      return el;
    });
    await waitFor(() => expect(within(card).getByTestId("last-edited").textContent).toBe("Last edited by Mara on 11 November 2026"));
    // Piece by piece (Rye, 14 Nov): every piece is in the page, and one button opens them all.
    fireEvent.click(within(card).getByRole("button", { name: "Show every piece" }));
    expect(within(card).getByTestId("paid-role-line").textContent).toBe("This is a paid role");
    expect(within(card).getByRole("heading", { name: "Ideal background" })).toBeTruthy();
    expect(within(card).getByRole("heading", { name: "Qualities we're looking for" })).toBeTruthy();
    // QA2-09: "Digital Companion" (capitalised) replaces the AI wording.
    expect(within(card).getByRole("heading", { name: "Digital Companion" })).toBeTruthy();
    expect(card.textContent).not.toMatch(/AI support/);
    expect(card.textContent).toContain("Heron");
    // Everything the editor holds: the words under the editor's own headings.
    // The lead, 19 Nov 2026: "What {village} needs from you", Deliverables, Rhythm, and what goes to the circle for consent.
    for (const h of [/^What .+ needs from you$/, "What I look after", "What I can decide on my own", "What you can count on me for", "Rhythm", "Bring me", "Goes to the Anchor Circle", "Holding this role well"]) {
      expect(within(card).getByRole("heading", { name: h })).toBeTruthy();
    }
    expect(within(card).queryByRole("heading", { name: "Why it matters" })).toBeNull();
    const pay = within(card).getByTestId("pay-shape");
    expect(within(pay).getByTestId("pay-ceiling").textContent).toBe("Listed compensation: $9,000 a month for the full role*");
    expect(within(pay).getByTestId("pay-split").textContent).toBe("Default split: 40% cash, 55% Contribution tokens, 5% Credits. To be decided in the onboarding process.");
    expect(within(pay).getByTestId("pay-at-risk").textContent).toBe(VILLAGE_PAY.atRisk);
    // One footnote: the ceiling's own, so the village's note is not drawn again (copy sweep, 15 Nov 2026).
    expect(within(pay).queryByTestId("pay-note")).toBeNull();
    expect(within(pay).getByTestId("pay-footnote")).toBeTruthy();
    // The split is said once: the tiles show it, and its words stay for screen readers.
    expect(within(pay).getByTestId("pay-split").querySelector(".sr-only")?.textContent).toBe("Default split: 40% cash, 55% Contribution tokens, 5% Credits. ");
    // RANGES AND MINIMUMS STAY HIDDEN, even when an older payload still carries one.
    expect(card.textContent).not.toContain("6,750");
    expect(card.textContent).not.toContain("6750");
    expect(card.textContent).not.toContain(RANGE_NOTE);
    expect(within(pay).queryByTestId("pay-band")).toBeNull();
    // The callout shows wherever the piece shows pay, ranges hidden or not.
    // Loaded lazily, off the route's first view (guard-route-first-views).
    expect((await within(pay).findByTestId("value-callout")).textContent).toContain("Value in equals value out.");
    const apply = within(card).getAllByRole("link", { name: /Make a proposal for this role/ });
    expect(apply).toHaveLength(1);
    expect(apply[0].getAttribute("href")).toBe("/propose-a-role?role=finance");
    // Read-only: no editor door for a visitor.
    expect(within(card).queryByRole("button", { name: "Edit this role" })).toBeNull();
  });

  it("CONTROL for the hidden range: a village that shows ranges draws the range on the same card", async () => {
    roleCard = (id: string) => ({ roleId: id, sections: SECTIONS, lastEdited: null, showPayRanges: true, villagePay: VILLAGE_PAY, mayEdit: false });
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    fireEvent.click(within(section).getByRole("button", { name: /^Read the card.*Lead Finance Steward/ }));
    // The band, one line under the listed price, with the price and the cap kept as they are.
    const pay = await within(section).findByTestId("pay-shape");
    await within(pay).findByTestId("pay-band");
    // Said once (the lead, 19 Nov 2026): the pay piece says it, so "What it pays" under How you're chosen does not repeat it.
    expect(within(section).queryByTestId("public-pay")).toBeNull();
    await within(pay).findByTestId("value-callout");
    const lines = Array.from(pay.querySelectorAll("[data-testid]")).map((el) => el.getAttribute("data-testid"));
    // No cap line (lead, 17 Nov 2026): the listed price is the high end the card shows.
    expect(lines).not.toContain("pay-cap-words");
    expect(pay.textContent).not.toContain("Proposals up to");
    expect(within(pay).getByTestId("pay-band").textContent).toBe("Band: $6,750 to $9,000 a month in total comp");
    // The callout sits under the price and the band, with its explainer closed until asked (lead, 17 Nov 2026).
    expect(lines.slice(0, 3)).toEqual(["pay-ceiling", "pay-band", "value-callout"]);
    fireEvent.click(within(pay).getByTestId("value-explainer-open"));
    const explainer = within(pay).getByTestId("value-explainer");
    expect(explainer.textContent).toContain("Your agreement");
    expect(explainer.textContent).toContain("Proposals can go up to 120%");
    // No 120% money amount on the card: 120% of $9,000 is $10,800.
    expect(section.textContent).not.toContain("$10,800");
    expect(within(pay).getByTestId("pay-ceiling").textContent).toBe("Listed compensation: $9,000 a month for the full role*");
  });

  it("opening a role moves focus to its card, where the eye goes (a11y sweep P1-3)", async () => {
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    fireEvent.click(within(section).getByRole("button", { name: /^Read the card.*Lead Finance Steward/ }));
    const slot = section.querySelector("[data-founding-card-slot]") as HTMLElement;
    expect(slot.tabIndex).toBe(-1);
    await waitFor(() => expect(document.activeElement).toBe(slot));
  });

  it("QA P1-01: on a wide screen every card starts closed, and opening one brings its card into view", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("min-width"), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
    const scroll = vi.fn();
    const proto = HTMLElement.prototype as any;
    const before = proto.scrollIntoView;
    proto.scrollIntoView = scroll;
    try {
      renderRoles();
      const section = await screen.findByRole("region", { name: "Join the founding team" });
      const buttons = within(section).getAllByRole("button").filter((b) => b.hasAttribute("data-founding-role"));
      // Nothing opens by itself (the lead, 24 Nov 2026).
      for (const b of buttons) expect(b.getAttribute("aria-expanded")).toBe("false");
      const first = buttons.find((b) => b.getAttribute("data-founding-role") === "land")!;
      const other = buttons.find((b) => b.getAttribute("data-founding-role") !== "land")!;
      const slot = () => section.querySelector("[data-founding-card-slot]") as HTMLElement;
      const proto2 = HTMLElement.prototype as any;
      const rect = proto2.getBoundingClientRect;
      // Below the fold, as measured on desktop: 1944px down a 900px window.
      proto2.getBoundingClientRect = () => ({ top: 1944 }) as DOMRect;
      try {
        fireEvent.click(first);
        await waitFor(() => expect(scroll).toHaveBeenCalled());
        expect(first.getAttribute("aria-expanded")).toBe("true");
        // Already on screen, the page stays where it is.
        scroll.mockClear();
        proto2.getBoundingClientRect = () => ({ top: 10 }) as DOMRect;
        fireEvent.click(other);
        await waitFor(() => expect(document.activeElement).toBe(slot()));
        expect(scroll).not.toHaveBeenCalled();
      } finally {
        proto2.getBoundingClientRect = rect;
      }
    } finally {
      proto.scrollIntoView = before;
    }
  });

  it("a card that writes its own shares shows those in place of the village's", async () => {
    roleCard = (id: string) => ({ roleId: id, sections: { ...SECTIONS, payShape: [{ label: "cash", pct: 70 }, { label: "equity", pct: 30 }], payNote: "This role's own note." }, lastEdited: null, showPayRanges: false, villagePay: VILLAGE_PAY, mayEdit: false });
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    fireEvent.click(within(section).getByRole("button", { name: /^Read the card.*Lead Finance Steward/ }));
    await waitFor(() => expect(within(section).getByTestId("pay-split").textContent).toContain("70% cash, 30% Contribution tokens"));
    expect(within(section).getByTestId("pay-shape").textContent).not.toContain("55%");
    // With a listed price, the card's own note is the footnote's fine print (steelman, 15 Nov 2026).
    expect(within(section).getByTestId("pay-footnote").textContent).toBe("*At 100% commitment. Your first moon starts lower and follows what you deliver. Terms for Contribution tokens and Credits are still being written and are subject to legal review. This role's own note.");
    expect(within(section).queryByTestId("pay-note")).toBeNull();
  });
});

describe("QA2-16: each concept once on the founding card", () => {
  const open = async () => {
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    fireEvent.click(within(section).getByRole("button", { name: /^Read the card.*Lead Finance Steward/ }));
    return waitFor(() => {
      const el = section.querySelector('[data-full-role-card="finance"]') as HTMLElement | null;
      if (!el) throw new Error("no card yet");
      return el;
    });
  };
  it("says paid once: the circle alone in the eyebrow, then This is a paid role", async () => {
    const card = await open();
    await waitFor(() => expect(within(card).getByTestId("paid-role-line").textContent).toBe("This is a paid role"));
    expect(card.textContent).not.toMatch(/Paid role/);
    expect(card.querySelector("header p")?.textContent).toBe("Anchor Circle");
  });
  it("says the commitment once when the role's terms name a percent", async () => {
    org.roles[0] = seat("finance", "Lead Finance Steward", { timeCommitment: "Full commitment", card: { ...seat("x", "x").card, commitmentPct: 100 } });
    const card = await open();
    await waitFor(() => expect(card.textContent).toContain("100%"));
    expect(card.textContent).not.toContain("Full commitment");
  });
  it("keeps the written commitment on a card whose terms name no percent (control)", async () => {
    org.roles[0] = seat("finance", "Lead Finance Steward", { timeCommitment: "Full commitment" });
    const card = await open();
    await waitFor(() => expect(card.textContent).toContain("Full commitment"));
  });
});

describe("the two pay lines on the card", () => {
  const open = async () => {
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    fireEvent.click(within(section).getByRole("button", { name: /^Read the card.*Lead Finance Steward/ }));
    return section;
  };
  it("ceiling unset: only the split line", async () => {
    roleCard = (id: string) => ({ roleId: id, sections: { ...SECTIONS, payCeiling: null }, lastEdited: null, showPayRanges: false, villagePay: VILLAGE_PAY, mayEdit: false });
    const section = await open();
    await waitFor(() => expect(within(section).getByTestId("pay-split")).toBeTruthy());
    expect(within(section).queryByTestId("pay-ceiling")).toBeNull();
  });
  it("split unset: only the ceiling line, with the footer kept", async () => {
    roleCard = (id: string) => ({ roleId: id, sections: SECTIONS, lastEdited: null, showPayRanges: false, villagePay: { shape: [], atRisk: VILLAGE_PAY.atRisk, note: VILLAGE_PAY.note }, mayEdit: false });
    const section = await open();
    await waitFor(() => expect(within(section).getByTestId("pay-ceiling").textContent).toBe("Listed compensation: $9,000 a month for the full role*"));
    expect(within(section).queryByTestId("pay-split")).toBeNull();
    expect(within(section).getByTestId("pay-at-risk")).toBeTruthy();
  });
  it("lead, 12 Nov: the 60/40/0 split shows its 0% share, the asterisk follows the note, and a long label wraps whole (read in the editable split since 18 Nov)", async () => {
    const long = "village credits for the shared commons"; // 38 of the 40 a label may hold
    const village = { shape: [{ label: "cash", pct: 60 }, { label: "equity", pct: 40 }, { label: long, pct: 0 }], atRisk: VILLAGE_PAY.atRisk, note: "*The total shown is the full band available for this role." };
    roleCard = (id: string) => ({ roleId: id, sections: SECTIONS, lastEdited: null, showPayRanges: false, villagePay: village, mayEdit: false });
    const section = await open();
    await waitFor(() => expect(within(section).getByTestId("pay-ceiling").textContent).toBe("Listed compensation: $9,000 a month for the full role*"));
    // The editable split is the one place the shares read (the lead, 18 Nov 2026): no tiles beside it.
    expect(within(section).queryByTestId("pay-tiles")).toBeNull();
    const rowsNow = () => Array.from(section.querySelectorAll<HTMLElement>("[data-split-share]"));
    await waitFor(() => expect(rowsNow().map((r) => [r.getAttribute("data-split-share"), (r.querySelector("[data-split-pct]") as HTMLInputElement).value])).toEqual([["cash", "60"], ["equity", "40"], [long, "0"]]));
    const rows = rowsNow();
    expect(within(section).getByTestId("pay-split").textContent).toBe(`Default split: 60% cash, 40% Contribution tokens, 0% ${long}. To be decided in the onboarding process.`);
    // Never cut with an ellipsis: the label wraps, so no truncate and no line clamp on it.
    const label = rows[2].querySelector("span") as HTMLElement;
    expect(label.textContent).toBe(long);
    expect(label.className).not.toMatch(/truncate|line-clamp|text-ellipsis/);
    expect(label.className).toContain("break-words");
  });
});

describe("the other ways in, and the words", () => {
  it("offers a member Propose a new role from the start, and names the conflict steps in the village's words", async () => {
    session.user = { id: "u-member", role: "admin" };
    renderRoles();
    const other = await screen.findByRole("region", { name: "Other ways to join" });
    expect(within(other).getByRole("link", { name: /Propose a new role/ }).getAttribute("href")).toBe("/role-proposals/new");
    expect(screen.getByRole("heading", { name: "How we evolve through conflict" })).toBeTruthy();
    expect(screen.queryByText(/When a Tension Is Between People/)).toBeNull();
    session.user = null;
  });

  it("never offers a visitor the member's door for a new role (the five-reviewer QA pass, 25 Nov 2026)", async () => {
    session.user = null;
    renderRoles();
    const other = await screen.findByRole("region", { name: "Other ways to join" });
    expect(within(other).queryByRole("link", { name: /Propose a new role/ })).toBeNull();
  });
});

describe("the other ways in with the story pages off (the five-reviewer QA pass, 25 Nov 2026)", () => {
  it("draws no seeder or gifts tile that would 404, and keeps the rest", async () => {
    brochure.on = false;
    renderRoles();
    await screen.findByRole("region", { name: "Join the founding team" });
    const other = screen.getByRole("region", { name: "Other ways to join" });
    expect(within(other).queryByRole("link", { name: /Become a Founding Seeder/ })).toBeNull();
    expect(within(other).queryByRole("link", { name: /Offer your gifts/ })).toBeNull();
    expect(within(other).getByRole("link", { name: /Take a quest/ })).toBeTruthy();
  });

  it("drops only the tile whose own page is switched off", async () => {
    brochure.hidden = ["/work-with-us"];
    renderRoles();
    await screen.findByRole("region", { name: "Join the founding team" });
    const other = screen.getByRole("region", { name: "Other ways to join" });
    expect(within(other).getByRole("link", { name: /Become a Founding Seeder/ }).getAttribute("href")).toBe("/resident");
    expect(within(other).queryByRole("link", { name: /Offer your gifts/ })).toBeNull();
  });

  it("keeps a seeder tile the village pointed at an address of its own", async () => {
    brochure.on = false;
    founding = { ...founding, otherWays: { seeder: { title: "Join the Friends", line: "Come close first.", href: "https://friends.example.test" }, gifts: { title: "Give a day", line: "Saturdays.", href: "/work-with-us" } } };
    renderRoles();
    await screen.findByRole("region", { name: "Join the founding team" });
    const other = screen.getByRole("region", { name: "Other ways to join" });
    expect(within(other).getByRole("link", { name: /Join the Friends/ }).getAttribute("href")).toBe("https://friends.example.test");
  });
});

describe("QA2-07: Founding Seeders and volunteering are named among the other ways in", () => {
  it("offers the resident path and the gifts tile in the platform's words, to the way to stay close and the work-with-us door", async () => {
    renderRoles();
    await screen.findByRole("region", { name: "Join the founding team" });
    const other = screen.getByRole("region", { name: "Other ways to join" });
    expect(within(other).getByRole("link", { name: /Become a Founding Seeder/ }).getAttribute("href")).toBe("/resident");
    expect(within(other).getByText("Live here one day? Start on the resident path.")).toBeTruthy();
    expect(within(other).getByRole("link", { name: /Offer your gifts/ }).getAttribute("href")).toBe("/work-with-us");
    expect(within(other).getByText("Volunteer or work-trade: tell us what you would like to give.")).toBeTruthy();
  });
  it("shows the village's own words and link when it wrote them", async () => {
    founding = { ...founding, otherWays: { seeder: { title: "Join the Friends", line: "Come close first.", href: "/friends" }, gifts: { title: "Give a day", line: "Saturdays in the garden.", href: "/work-with-us" } } };
    renderRoles();
    await screen.findByRole("region", { name: "Join the founding team" });
    const other = screen.getByRole("region", { name: "Other ways to join" });
    expect(within(other).getByRole("link", { name: /Join the Friends/ }).getAttribute("href")).toBe("/friends");
    expect(within(other).getByText("Saturdays in the garden.")).toBeTruthy();
    expect(within(other).queryByText(/Become a Founding Seeder/)).toBeNull();
  });
});

describe("QA2-02: no second step one under the founding team", () => {
  it("leaves the game behind one quiet door inside Other ways to join, with no Step one (design pass D-04, M3)", async () => {
    renderRoles();
    await screen.findByRole("region", { name: "Join the founding team" });
    const other = screen.getByRole("region", { name: "Other ways to join" });
    expect(within(other).getByRole("heading", { name: "Find your place in the game" })).toBeTruthy();
    expect(within(other).getByRole("link", { name: /Explore the game/ }).getAttribute("href")).toBe("/roles/select");
    // The roots live on /roles/select while the founding team leads.
    expect(document.querySelector("[data-archetype-step]")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Step one/i);
  });
  it("keeps Step one as the page's first step while the founding team is off (control)", async () => {
    founding = { on: false, roleIds: [], sections: {}, showPayRanges: false, villagePay: VILLAGE_PAY };
    renderRoles();
    await screen.findByRole("link", { name: /Browse the open roles/ });
    const roots = document.querySelector("[data-archetype-step]") as HTMLElement;
    expect(roots.getAttribute("data-archetype-step")).toBe("step");
    expect(screen.getByRole("region", { name: "Other ways to join" }).contains(roots)).toBe(false);
    expect(screen.queryByRole("heading", { name: "Find your place in the game" })).toBeNull();
  });
});

describe("design pass M1: the founding team leads the page", () => {
  it("opens on the founding team as the page's h1, then Other ways to join, with the page's own header below them", async () => {
    renderRoles();
    const h1 = await screen.findByRole("heading", { level: 1, name: "Join the founding team" });
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    // Nothing of the game sits between the founding section and Other ways to join: the roles opening next, then
    // the open ventures (the lead, 20 Nov 2026: the groups in order), then "Don't see your gift in a role?" (the lead,
    // 23 Nov 2026), and nothing else in this village.
    const after = h1.closest("[data-founding-team]")?.nextElementSibling;
    expect(after?.matches("[data-opening-next]")).toBe(true);
    expect(after?.nextElementSibling?.matches("[data-future-ventures]")).toBe(true);
    expect(after?.nextElementSibling?.nextElementSibling?.matches("[data-your-gift]")).toBe(true);
    expect(after?.nextElementSibling?.nextElementSibling?.nextElementSibling?.matches("[data-other-ways]")).toBe(true);
    const other = screen.getByRole("region", { name: "Other ways to join" });
    const header = await screen.findByRole("heading", { level: 2, name: "Roles" });
    expect(other.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  it("keeps the page's own header first while the founding team is off (control)", async () => {
    founding = { on: false, roleIds: [], sections: {}, showPayRanges: false, villagePay: VILLAGE_PAY };
    renderRoles();
    const h1 = await screen.findByRole("heading", { level: 1, name: "Roles" });
    const other = screen.getByRole("region", { name: "Other ways to join" });
    expect(h1.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("the founding card, piece by piece (Rye, 14 Nov 2026; replaces the D-03 offer rail)", () => {
  const open = async () => {
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    fireEvent.click(within(section).getByRole("button", { name: /^Read the card.*Lead Finance Steward/ }));
    return waitFor(() => {
      const el = section.querySelector('[data-full-role-card="finance"]') as HTMLElement | null;
      if (!el) throw new Error("no card yet");
      return el;
    });
  };
  it("keeps the role and its facts in the seat column, and on a phone the tiles after the one-minute summary, which says the commitment and where", async () => {
    org.roles[0] = seat("finance", "Lead Finance Steward", { card: { ...seat("x", "x").card, commitmentPct: 100, whereWorked: "both" } });
    const card = await open();
    const header = card.querySelector("header") as HTMLElement;
    expect(within(header).getByTestId("open-seat").textContent).toBe("Open paid role"); // its row's own words
    // jsdom is narrow, so this is the phone: the tiles follow the one-minute panel (its Apply on the first screen), and
    // leave commitment and where to the panel right above them. The desktop's seat-column tiles: roleCardRedesign.test.tsx.
    const facts = within(card).getByTestId("card-facts");
    expect(header.contains(facts)).toBe(false);
    expect(facts.textContent).toContain("Paid contractor");
    expect(facts.textContent).not.toContain("Commitment");
    expect(card.querySelector('[data-one-minute-fact="commitment"] dd')?.textContent).toBe("Full time");
    expect(card.querySelector('[data-one-minute-fact="where"] dd')?.textContent).toBe("On the land or remote");
    // One act: in the seat column on a desktop, riding the bottom of the screen on a phone (jsdom is narrow).
    expect(within(card).getAllByRole("link", { name: /Make a proposal for this role/ })).toHaveLength(1);
    // Each concept once: the details under "How you're chosen" leave out the track the facts say.
    expect(within(card).getByTestId("role-card-params").textContent).not.toContain("Paid contractor");
  });
  it("opens on the purpose, one piece at a time, and steps through the rest", async () => {
    const card = await open();
    const visible = () => Array.from(card.querySelectorAll<HTMLElement>("[data-piece]")).filter((el) => !el.hidden).map((el) => el.dataset.piece);
    // Five tabs (the lead, 20 Nov 2026): The role opens Purpose and Looks after together.
    const tabs = Array.from(card.querySelectorAll<HTMLElement>("[data-piece-tab]")).map((b) => b.textContent);
    expect(tabs).toEqual(["The role", "Deliverables", "How we co-create", "You and compensation", "The path in"]);
    expect(visible()).toEqual(["purpose", "domain"]);
    fireEvent.click(within(card).getByRole("button", { name: /Next: Deliverables/ }));
    expect(visible()).toEqual(["accountabilities"]);
    fireEvent.click(within(card).getByRole("button", { name: "Back" }));
    expect(visible()).toEqual(["purpose", "domain"]);
    fireEvent.click(within(card).getByRole("button", { name: /You and compensation/ }));
    expect(visible()).toEqual(["who", "rewards"]);
    fireEvent.click(within(card).getByRole("button", { name: "Show every piece" }));
    expect(visible().length).toBeGreaterThan(5);
  });
  it("holds the ceiling, the shares in the editable split and the split line in the rewards piece", async () => {
    const card = await open();
    fireEvent.click(within(card).getByRole("button", { name: /You and compensation/ }));
    const piece = card.querySelector('[data-piece="rewards"]') as HTMLElement;
    await waitFor(() => expect(within(piece).getByTestId("pay-ceiling").textContent).toBe("Listed compensation: $9,000 a month for the full role*"));
    expect(within(piece).getByRole("heading", { name: "How compensation works" })).toBeTruthy();
    // The editable split reads the shares; no tiles beside it (the lead, 18 Nov 2026).
    expect(within(piece).queryByTestId("pay-tiles")).toBeNull();
    await waitFor(() => expect(Array.from(piece.querySelectorAll<HTMLInputElement>("[data-split-pct]")).map((i) => `${i.getAttribute("data-split-pct")}${i.value}%`)).toEqual(["cash40%", "equity55%", "village credits5%"]));
    expect(within(piece).getByTestId("pay-split").textContent).toContain("To be decided in the onboarding process.");
  });
  it("a role that can be shared says the range, that the proposal sets the pay, the pay at 50%, and the footnote (Rye, 14 Nov 2026)", async () => {
    org.roles[0] = seat("finance", "Lead Finance Steward", { card: { ...seat("x", "x").card, commitmentMin: 30, commitmentTarget: 100 } });
    const card = await open();
    fireEvent.click(within(card).getByRole("button", { name: /You and compensation/ }));
    const piece = card.querySelector('[data-piece="rewards"]') as HTMLElement;
    await waitFor(() => expect(within(piece).getByTestId("pay-ceiling").textContent).toBe("Listed compensation: $9,000 a month for the full role*"));
    expect(within(piece).getByTestId("pay-range-words").textContent).toBe("Take on all of it, or part of it: we're open to proposals from 30% to 100%. One person can hold the whole role, or a few people can share it.");
    // The example follows the card's slider (production check, 18 Nov 2026): none at 100%, the price at 50% once slid there.
    expect(within(piece).getByTestId("pay-proposal-words").textContent).not.toContain("suggested compensation is");
    fireEvent.change(await within(piece).findByLabelText("Your commitment"), { target: { value: "50" } });
    await waitFor(() => expect(within(piece).getByTestId("pay-proposal-words").textContent).toContain("At 50%, the suggested compensation is $4,500 a month. You can propose more or less."));
    // No cap line (lead, 17 Nov 2026): the 120% cap is a backend rule, never drawn on the card.
    expect(within(piece).queryByTestId("pay-cap-words")).toBeNull();
    expect(piece.textContent).not.toContain("Proposals up to");
    expect(piece.textContent).not.toContain("120%");
    expect(piece.textContent).not.toContain("$5,400");
    expect(piece.textContent).not.toContain("$10,800");
    // The footnote (Rye, 15 Nov 2026): the first month with no figure, and the equity and credits clause because the
    // village's split pays 55% in equity and 5% in credits; then the village's own note.
    expect(within(piece).getByTestId("pay-footnote").textContent).toBe(`*At 100% commitment. Your first moon starts lower and follows what you deliver. Terms for Contribution tokens and Credits are still being written and are subject to legal review. Indicative only.`);
    // One footnote (production check of 1.3.24): the village note's own equity and credit line is not said twice.
    // One footnote (copy sweep): the village's own note is not drawn beside it.
    expect(within(piece).queryByTestId("pay-note")).toBeNull();
    expect(piece.textContent).not.toContain("full band");
    expect(piece.textContent).not.toContain("value in, value out");
    expect(card.querySelector('[data-one-minute-fact="commitment"]')?.textContent).toContain("Full or part time, from 30%");
  });
  it("a role offered whole says nothing about sharing (control)", async () => {
    const card = await open();
    fireEvent.click(within(card).getByRole("button", { name: /You and compensation/ }));
    const piece = card.querySelector('[data-piece="rewards"]') as HTMLElement;
    await waitFor(() => expect(within(piece).getByTestId("pay-ceiling")).toBeTruthy());
    expect(within(piece).queryByTestId("pay-range-words")).toBeNull();
    expect(within(piece).getByTestId("pay-proposal-words").textContent).not.toContain("At ");
    expect(within(piece).queryByTestId("pay-cap-words")).toBeNull();
    expect(piece.textContent).not.toContain("Proposals up to");
  });
  it("shows only the split when no ceiling is written", async () => {
    roleCard = (id: string) => ({ roleId: id, sections: { ...SECTIONS, payCeiling: null }, lastEdited: null, showPayRanges: false, villagePay: VILLAGE_PAY, mayEdit: false });
    const card = await open();
    await waitFor(() => expect(within(card).getByTestId("pay-split")).toBeTruthy());
    expect(within(card).queryByTestId("pay-ceiling")).toBeNull();
  });
  it("splits a domain written as a list into its parts and a 'Lead: rest' line into a titled tile, word for word", async () => {
    org.roles[0] = seat("finance", "Lead Finance Steward", { domain: "The money: the model; the books; and the close.", accountabilities: ["Payment flows: reconcile the two channels", "Keep the books"] });
    const card = await open();
    const domain = within(card).getByTestId("words-domain");
    expect(Array.from(domain.querySelectorAll("li")).map((li) => li.textContent)).toEqual(["The model", "The books", "The close"]);
    const tiles = within(card).getByTestId("words-accountabilities");
    expect(Array.from(tiles.querySelectorAll("li")).map((li) => li.textContent)).toEqual(["Payment flowsreconcile the two channels", "Keep the books"]);
  });
});

describe("the founding team as positions (Rye, 14 Nov 2026: team sheet by default, formation on request)", () => {
  it("orders the groups Open roles, Open ventures, Upcoming roles, then the roles held now; each coming-soon role with its waitlist, never in opening next (the lead, 19 and 20 Nov 2026)", async () => {
    org.roles.push(seat("ops", "Human Operations Steward", { state: "filled", holderCount: 1, holders: [{ name: "Rye Ashby" }] }));
    org.roles.push(seat("garden", "Garden Steward", { comingSoon: true }));
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const sheet = await within(section).findByTestId("team-sheet");
    const firstOpen = within(sheet).getAllByText(/^Open (paid )?role$/)[0];
    const open = within(section).getByRole("heading", { level: 2, name: /^Open roles/ });
    const ventures = screen.getByRole("heading", { level: 2, name: /^Open ventures/ });
    const soon = await screen.findByRole("heading", { level: 2, name: "Upcoming roles (1)" });
    const held = await screen.findByRole("heading", { level: 2, name: "Holding it now" });
    // Document order: open roles, then the ventures, then coming soon, then held.
    expect(open.compareDocumentPosition(firstOpen) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(firstOpen.compareDocumentPosition(ventures) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ventures.compareDocumentPosition(soon) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(soon.compareDocumentPosition(held) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The coming-soon roles are their own group, outside the founding section.
    expect(section.contains(soon)).toBe(false);
    const card = document.getElementById("role-garden") as HTMLElement;
    expect(card.textContent).toContain("This role is not open yet, and the card may change before it opens.");
    expect(card.querySelector('[data-waitlist-open="garden"]')).toBeTruthy();
    // Said once: not again in "More roles, opening next".
    expect(document.querySelector('[data-opening-next] [data-role-row="garden"]')).toBeNull();
  });

  it("opens on the team sheet: the open roles, then the circle's filled roles as Role (FirstName)", async () => {
    org.roles.push(seat("ops", "Human Operations Steward", { state: "filled", holderCount: 1, holders: [{ name: "Rye Ashby" }] }));
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const sheet = await within(section).findByTestId("team-sheet");
    expect(within(section).getByRole("button", { name: "Team sheet" }).getAttribute("aria-pressed")).toBe("true");
    // Each open role's pill says its kind (the lead, 23 Nov 2026).
    expect(within(sheet).getAllByText(/^Open (paid )?role$/)).toHaveLength(2);
    // The roster (Rye, 17 Nov 2026): one card per person, the first name first and the role as the position.
    await waitFor(() => expect(screen.getByTestId("filled-roles").querySelector('[data-roster-person="p:Rye"]')?.textContent).toContain("Human Operations Steward"));
    // Positions, never players: no rating, score or rank anywhere in the team view.
    expect(section.textContent).not.toMatch(/rating|score|rank/i);
    expect((screen.getByTestId("filled-roles").closest("section") as HTMLElement).textContent).not.toMatch(/rating|score|rank/i);
  });
  it("a filled role still recruiting stays on the roster as held and offers Apply; with its door closed it offers none (the lead, 17 Nov 2026)", async () => {
    org.roles.push(seat("ops", "Human Operations Steward", { state: "filled", holderCount: 1, holders: [{ name: "Rye Ashby" }], recruiting: true }));
    org.roles.push(seat("books", "Bookkeeper", { state: "filled", holderCount: 1, holders: [{ name: "Ana Ruiz" }], recruiting: false }));
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const roster = await screen.findByTestId("filled-roles");
    await waitFor(() => expect(roster.querySelector('[data-roster-person="p:Rye"]')).toBeTruthy());
    const rye = roster.querySelector('[data-roster-person="p:Rye"]') as HTMLElement;
    expect(rye.textContent).toContain("More players welcome");
    expect(within(rye).getByRole("link", { name: /Make a proposal/ }).getAttribute("href")).toBe("/propose-a-role?role=ops");
    // CONTROL: the held role with its door closed shows no Apply and no line.
    const ana = roster.querySelector('[data-roster-person="p:Ana"]') as HTMLElement;
    expect(ana.textContent).toContain("Bookkeeper");
    expect(within(ana).queryByRole("link", { name: /Make a proposal/ })).toBeNull();
    expect(ana.textContent).not.toContain("More players welcome");
    // It stays held: neither role moves to "opening next".
    const next = await screen.findByRole("region", { name: "More roles, opening next" });
    expect(within(next).queryByRole("heading", { level: 3, name: "Human Operations Steward" })).toBeNull();
  });

  it("shows anyone the current team the server sends, unlisted roles included, as Role (FirstName) (Rye, 14 Nov 2026)", async () => {
    founding = { ...founding, team: [{ id: "facilitator", name: "Governance Facilitator", holders: ["Rye"] }] };
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    await waitFor(() => expect(screen.getByTestId("filled-roles").querySelector('[data-roster-person="p:Rye"]')?.textContent).toContain("Governance Facilitator"));
    // The directory never lists it: it is the team, not a role to apply for.
    expect(screen.queryByRole("heading", { level: 3, name: "Governance Facilitator" })).toBeNull();
  });

  it("draws the roles held now as a roster: one card per person, every role listed, alphabetical, in both views (Rye, 17 Nov 2026)", async () => {
    founding = {
      ...founding,
      team: [
        { id: "tech", name: "Technical Operations Steward", holders: ["Rye"] },
        { id: "memory", name: "Living Memory Steward", holders: ["Rick"] },
        { id: "ai", name: "AI Workforce Steward", holders: ["Rick"] },
        { id: "hidden", name: "Strategy Advisor", holders: [] },
      ],
    };
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const roster = await screen.findByTestId("filled-roles");
    await waitFor(() => expect(Array.from(roster.querySelectorAll("[data-roster-person]")).map((c) => c.getAttribute("data-roster-person"))).toEqual(["p:Rick", "p:Rye", "r:hidden"]));
    const rick = roster.querySelector('[data-roster-person="p:Rick"]') as HTMLElement;
    expect(Array.from(rick.querySelectorAll("[data-filled-role]")).map((li) => li.textContent)).toEqual(["Living Memory Steward", "AI Workforce Steward"]);
    expect(rick.textContent).toContain("Positions");
    expect(rick.textContent).toContain("Anchor Circle");
    // The tally still counts roles, and nothing on a card is a number, a score or a rank.
    expect(within(section).getByTestId("lineup-tally").textContent).toContain("4 filled");
    expect(roster.textContent).not.toMatch(/\d|rating|score|rank/i);
    fireEvent.click(within(section).getByRole("button", { name: "Formation" }));
    const formation = await within(section).findByTestId("formation-roster");
    // The formation keeps the roles held now in its ring, so the page draws no second roster below.
    expect(screen.queryByRole("heading", { level: 2, name: "Holding it now" })).toBeNull();
    expect(formation.querySelectorAll("[data-roster-person]")).toHaveLength(3);
    expect(formation.querySelectorAll("[data-filled-role]")).toHaveLength(4);
  });
  it("opens the org chart from the roster: one link into /circles, the held team roles counted with the open ones (Rye, 16 Nov 2026)", async () => {
    founding = { ...founding, team: [{ id: "tech", name: "Technical Operations Steward", holders: ["Rye"] }, { id: "ai", name: "AI Workforce Steward", holders: ["Rick"] }] };
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    // A phone (no wide screen in this test) gets the row: the three open roles from /api/org and the two held from the team.
    const door = await screen.findByRole("link", { name: /See the org chart/ });
    expect(door.getAttribute("href")).toBe("/circles");
    expect(door.textContent).toContain("Anchor Circle: 2 held, 3 open");
    fireEvent.click(within(section).getByRole("button", { name: "Formation" }));
    expect(within(section).getByRole("link", { name: /See the org chart/ }).getAttribute("href")).toBe("/circles");
  });

  it("shows how full each open role is: held and open, and covered past 100% (Rye, 14 Nov 2026)", async () => {
    founding = { ...founding, fill: { finance: { heldPct: 50, targetPct: 100, openPct: 50, covered: false }, land: { heldPct: 120, targetPct: 100, openPct: 0, covered: true } } };
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const sheet = await within(section).findByTestId("team-sheet");
    await waitFor(() => expect(Array.from(sheet.querySelectorAll("[data-fill-meter]")).map((m) => m.textContent)).toEqual(["120% held · covered", "50% held · 50% open"]));
    fireEvent.click(within(section).getByRole("button", { name: "Formation" }));
    expect(within(section).getByTestId("formation").querySelectorAll("[data-fill-meter]")).toHaveLength(2);
  });

  it("a role one named person holds says covered or open, never their share (security sweep L3)", async () => {
    founding = { ...founding, fill: { finance: { coarse: true, targetPct: 100, covered: false }, land: { coarse: true, targetPct: 100, covered: true } } as any };
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const sheet = await within(section).findByTestId("team-sheet");
    await waitFor(() => expect(Array.from(sheet.querySelectorAll("[data-fill-meter]")).map((m) => m.textContent)).toEqual(["Covered", "Held, still open"]));
    expect(sheet.textContent).not.toMatch(/\d+% held/);
  });

  it("names no holder to a reader the village shows no names to (control: the role still shows, filled)", async () => {
    org.roles.push(seat("ops", "Human Operations Steward", { state: "filled", holderCount: 1, holders: [] }));
    renderRoles();
    const filled = await screen.findByTestId("filled-roles");
    expect(filled.textContent).toContain("Human Operations Steward");
    expect(filled.textContent).not.toContain("(");
  });
  it("one circle, domains not sub-circles: each open role shows the domains it holds, in both views (Rye, 14 Nov 2026)", async () => {
    org.roles[0] = seat("finance", "Lead Finance Steward", { domain: "The whole financial picture: the financial model and its change log; tax and entity questions, with legal; and, as the circle grows, a bookkeeper." });
    // A circle grown from a lead in the chart draws nothing here.
    org.circles.push({ id: "events", name: "Events circle", purpose: "", status: "forming", grownFromOrgRoleId: "land" });
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const sheet = await within(section).findByTestId("team-sheet");
    const held = () => Array.from(section.querySelectorAll("[data-domains-held] li")).map((li) => li.textContent);
    expect(held()).toEqual(["The financial model and its change log", "Tax and entity questions, with legal"]);
    expect(sheet.textContent).toContain("Domains they hold");
    fireEvent.click(within(section).getByRole("button", { name: "Formation" }));
    const formation = within(section).getByTestId("formation");
    expect(held()).toEqual(["The financial model and its change log", "Tax and entity questions, with legal"]);
    // Nothing implies hiring or building a circle.
    expect(section.textContent).not.toMatch(/Events circle|circles? (they|it) will grow|circles to grow|Grows/i);
    // Choosing a lead opens its card below, piece by piece.
    fireEvent.click(within(formation).getByRole("button", { name: /Lead Finance Steward/ }));
    await waitFor(() => expect(section.querySelector('[data-full-role-card="finance"]')).toBeTruthy());
  });
  it("says what Formation means as a line under the switch while that view is chosen, and names it on the button (QA round 1, 27 Nov 2026)", async () => {
    glossary = { formation: "Formation draws the founding team as rings around the village." };
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const button = within(section).getByRole("button", { name: "Formation" });
    // On the team sheet the line is not drawn, and the button names nothing.
    expect(section.querySelector("[data-formation-meaning]")).toBeNull();
    expect(button.getAttribute("aria-describedby")).toBeNull();
    // No hover title: it reached nobody on touch.
    expect(button.getAttribute("title")).toBeNull();
    fireEvent.click(button);
    const line = await waitFor(() => {
      const el = section.querySelector("[data-formation-meaning]");
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(line.textContent).toBe("Formation draws the founding team as rings around the village.");
    expect(within(section).getByRole("button", { name: "Formation" })).toHaveAccessibleDescription("Formation draws the founding team as rings around the village.");
  });
  it("draws no Formation line for a village that has written no meaning for it", async () => {
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    fireEvent.click(within(section).getByRole("button", { name: "Formation" }));
    await within(section).findByTestId("formation");
    expect(section.querySelector("[data-formation-meaning]")).toBeNull();
  });
  it("remembers the reader's choice of view on this device, and opens on the team sheet otherwise", async () => {
    renderRoles();
    let section = await screen.findByRole("region", { name: "Join the founding team" });
    fireEvent.click(within(section).getByRole("button", { name: "Formation" }));
    cleanup();
    renderRoles();
    section = await screen.findByRole("region", { name: "Join the founding team" });
    expect(within(section).getByRole("button", { name: "Formation" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("a role whose domain is prose shows no domain chips (control: nothing invented)", async () => {
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    await within(section).findByTestId("team-sheet");
    expect(section.querySelector("[data-domains-held]")).toBeNull();
  });
});

describe("verify 2.2: the admin view", () => {
  it("a steward sees what a visitor sees, and the unlisted roles behind one switch", async () => {
    founding = { on: false, roleIds: [], sections: {}, showPayRanges: false, villagePay: VILLAGE_PAY };
    org.roles = [seat("finance", "Lead Finance Steward"), seat("ai-secretary", "AI Secretary", { listed: false }), seat("old", "Old Role", { listed: false })];
    renderRoles();
    fireEvent.click(await screen.findByRole("button", { name: "See all roles" }));
    await screen.findByRole("heading", { level: 3, name: "Lead Finance Steward" });
    expect(screen.queryByRole("heading", { level: 3, name: "AI Secretary" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: /Show the 2 roles visitors do not see/ }));
    expect(await screen.findByRole("heading", { level: 3, name: "AI Secretary" })).toBeTruthy();
  });

  it("a visitor has no switch, because the server sends no unlisted role (control)", async () => {
    founding = { on: false, roleIds: [], sections: {}, showPayRanges: false, villagePay: VILLAGE_PAY };
    renderRoles();
    fireEvent.click(await screen.findByRole("button", { name: "See all roles" }));
    await screen.findByRole("heading", { level: 3, name: "Lead Finance Steward" });
    expect(screen.queryByRole("checkbox", { name: /roles visitors do not see/ })).toBeNull();
  });
});

describe("a founding team that would not load (performance QA sweep, resilience P2-6)", () => {
  it("says so with a way to ask again, instead of silently dropping the founding team", async () => {
    let tries = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const u = String(url);
        const reply = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body });
        if (u === "/api/org") return reply(org);
        if (u === "/api/org/founding-team") {
          tries += 1;
          return tries === 1 ? reply({ error: "boom" }, 500) : reply(founding);
        }
        if (u === "/api/season") return reply({ current: null });
        return reply([], 404);
      }),
    );
    renderRoles();
    expect(await screen.findByText("We couldn't load the founding team just now.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Join the founding team" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("region", { name: "Join the founding team" })).toBeTruthy();
    expect(screen.queryByText("We couldn't load the founding team just now.")).toBeNull();
    expect(tries).toBe(2);
  });

  it("shows a loading line while the founding team is on its way, and no notice for a team that is simply off (control)", async () => {
    let answer: (v: unknown) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        const u = String(url);
        const reply = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body });
        if (u === "/api/org") return reply(org);
        if (u === "/api/org/founding-team") return new Promise((done) => { answer = () => done(reply({ on: false, roleIds: [] })); });
        if (u === "/api/season") return reply({ current: null });
        return reply([], 404);
      }),
    );
    renderRoles();
    const status = document.querySelector("[data-founding-status]") as HTMLElement;
    await waitFor(() => expect(status.textContent).toContain("Loading roles"));
    await act(async () => answer(null));
    await waitFor(() => expect(status.textContent).toBe(""));
    expect(screen.queryByText("We couldn't load the founding team just now.")).toBeNull();
  });
});

describe("the open counts agree (the five-reviewer QA pass, 25 Nov 2026)", () => {
  it("names both parts of the heading's count in the tally, so the numbers add up", async () => {
    renderRoles();
    const section = await screen.findByRole("region", { name: "Join the founding team" });
    const heading = screen.getByRole("heading", { name: /Open roles/ });
    const total = Number(/\((\d+)\)/.exec(heading.textContent ?? "")?.[1]);
    const tally = within(section).getByTestId("lineup-tally").textContent ?? "";
    const now = Number(/(\d+) open now/.exec(tally)?.[1] ?? 0);
    const later = Number(/(\d+) opening next/.exec(tally)?.[1] ?? 0);
    expect(now).toBe(2);
    expect(later).toBeGreaterThan(0);
    expect(now + later).toBe(total);
  });
});

