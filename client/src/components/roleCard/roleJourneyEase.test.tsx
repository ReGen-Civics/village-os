// @vitest-environment jsdom
/**
 * THE ROLE CARD NEVER ENDS IN NOTHING (an applicant on 7 Dec 2026, on a held founding card read on a desk: "I'm unsure
 * where is the apply or next button").
 *
 *   - the last tab carries the way on in Next's place: the application on a desk, the open roles where none is taken
 *   - a card that takes no application says why and shows the open roles, and "No account needed." is never said
 *     under it
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, waitFor, within } from "@testing-library/react";
import { Sprout } from "lucide-react";
import FullRoleCard from "./FullRoleCard";
import RolePieces from "./RolePieces";

const SECTIONS = {
  idealBackground: [],
  qualities: [],
  aiSupport: "",
  aiCompanion: "",
  paid: true,
  payShape: [],
  payNote: "",
  payCeiling: null,
  paySplitNote: "",
  where: "On the land",
  deliverables: [{ title: "Calendar published", start: "2027-01-05", end: "2027-01-31" }],
};
const seat = (over: Record<string, unknown> = {}) => ({
  id: "steward",
  name: "Community Building Steward",
  aim: "More aligned people than homes.",
  state: "open",
  archetypes: [],
  whyItMatters: "Goal: ready for reservations",
  domain: "Gatherings",
  accountabilities: ["Calendar published"],
  card: { commitmentPct: 30, conversations: [], track: "contractor" },
  ...over,
});

let wide = true;
beforeEach(() => {
  wide = true;
  const answer = { sections: SECTIONS, lastEdited: null, showPayRanges: false, villagePay: null, mayEdit: false, shared: { lines: [], rhythm: [], onboarding: ["Say yes", "Your first moon"] } };
  vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).includes("/api/org/role-card/") ? { ok: true, status: 200, json: async () => answer } : { ok: false, status: 404, json: async () => ({}) })));
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: wide && q.includes("min-width"), media: q, addEventListener: () => {}, removeEventListener: () => {} }));
  Element.prototype.scrollIntoView = vi.fn();
  window.history.replaceState(null, "", "/roles");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function card(s: Record<string, unknown>) {
  render(<FullRoleCard seat={s} circleName="Anchor Circle" register="founding" />);
  const el = document.querySelector('[data-full-role-card="steward"]') as HTMLElement;
  await waitFor(() => expect(el.querySelector("[data-piece-tab]")).toBeTruthy());
  return el;
}
const toLastTab = (el: HTMLElement) => {
  const tabs = el.querySelectorAll<HTMLButtonElement>("[data-piece-tab]");
  fireEvent.click(tabs[tabs.length - 1]);
};

describe("RolePieces' finish", () => {
  const pieces = [
    { key: "a", tab: "A", icon: Sprout, title: "A", body: <p>a</p> },
    { key: "b", tab: "B", icon: Sprout, title: "B", body: <p>b</p> },
  ];
  it("stands in Next's place on the last piece only", () => {
    render(<RolePieces pieces={pieces} level={3} finish={<a href="/x">Apply now</a>} />);
    expect(document.querySelector("[data-piece-finish]")).toBeNull();
    fireEvent.click(document.querySelector("[data-piece-next]") as HTMLElement);
    expect(within(document.querySelector("[data-piece-finish]") as HTMLElement).getByRole("link", { name: "Apply now" })).toBeTruthy();
  });
  it("closes every piece's list too, when every piece is open", () => {
    render(<RolePieces pieces={pieces} level={3} initialAll finish={<a href="/x">Apply now</a>} />);
    expect(document.querySelectorAll("[data-piece-finish]")).toHaveLength(1);
  });
  it("leaves the slot empty with no finish, as before", () => {
    render(<RolePieces pieces={pieces} level={3} />);
    fireEvent.click(document.querySelector("[data-piece-next]") as HTMLElement);
    expect(document.querySelector("[data-piece-finish]")).toBeNull();
  });
});

describe("an open card on a desk", () => {
  it("ends its last tab with the application, and says no account is needed under the act", async () => {
    const el = await card(seat());
    toLastTab(el);
    const finish = el.querySelector("[data-piece-finish]") as HTMLElement;
    expect(within(finish).getByRole("link", { name: /Make a proposal for this role/ }).getAttribute("href")).toContain("/propose-a-role?role=steward");
    expect(within(el).getByText("No account needed.")).toBeTruthy();
  });
  it("on a phone leaves the last tab to the bar along the foot", async () => {
    wide = false;
    const el = await card(seat());
    toLastTab(el);
    expect(el.querySelector("[data-piece-finish]")).toBeNull();
  });
});

describe("a held card that takes no more people", () => {
  const held = () => seat({ state: "filled" });
  it("says it is held, shows the open roles, and never says No account needed.", async () => {
    const el = await card(held());
    const note = el.querySelector("[data-closed-role]") as HTMLElement;
    expect(within(note).getByText("Someone holds this role now.")).toBeTruthy();
    expect(within(note).getByRole("link", { name: /See the open roles/ }).getAttribute("href")).toBe("/roles");
    expect(within(el).queryByText("No account needed.")).toBeNull();
    expect(el.querySelector("[data-apply-role]")).toBeNull();
  });
  it("ends its last tab on a desk with the open roles, and on a phone leaves that to the note along the foot", async () => {
    let el = await card(held());
    toLastTab(el);
    expect(within(el.querySelector("[data-piece-finish]") as HTMLElement).getByRole("link", { name: /See the open roles/ })).toBeTruthy();
    cleanup();
    wide = false;
    el = await card(held());
    toLastTab(el);
    expect(el.querySelector("[data-piece-finish]")).toBeNull();
    expect(el.querySelectorAll("[data-open-roles-door]").length).toBeGreaterThan(0);
  });
});

describe("a card still being written, where the village asks for a complete card", () => {
  it("says so by the act, with the open roles", async () => {
    const el = await card(seat({ card: { commitmentPct: 30, conversations: [], track: "contractor", gated: true, complete: false, missing: ["aim"] } }));
    const note = el.querySelector("[data-closed-role]") as HTMLElement;
    expect(within(note).getByText(/Being written/)).toBeTruthy();
    expect(within(el).queryByText("No account needed.")).toBeNull();
  });
});

describe("an example card", () => {
  it("draws no act and no finish", async () => {
    const el = await card(seat({ isExample: true }));
    toLastTab(el);
    expect(el.querySelector("[data-closed-role]")).toBeNull();
    expect(el.querySelector("[data-piece-finish]")).toBeNull();
  });
});
