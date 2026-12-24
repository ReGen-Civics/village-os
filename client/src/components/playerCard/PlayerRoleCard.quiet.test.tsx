// @vitest-environment jsdom
/**
 * ABSENT, NOT EMPTY on the live card (profile overhaul, Direction D, 25 Nov 2026).
 *
 * An unwritten part prints nothing on a live card. The owner reads one line saying how many parts
 * wait, with one door into edit mode, where each gap shows beside its edit control. Anyone else reads
 * nothing at all. A proposal card is different: its empty words say what to fill in, so they stay.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { PlayerRoleIn } from "@shared/playerCard";
import { PlayerRoleCardView } from "./PlayerRoleCard";
import { countUnwritten } from "./cardParts";
import { FirstDaysContext } from "./CardLower";
import { fixturePayload, fixtureRole } from "@/test/playerCardFixture";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), message: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u-reader" } }) }));

afterEach(() => cleanup());

const GROWING_EDGE = "Growing edge";

describe("the live card's unwritten parts", () => {
  it("are absent for the owner, who reads one counted line instead, and edit mode shows each gap", () => {
    const data = fixturePayload(1, "self", { growingEdge: null });
    const n = countUnwritten(data.card);
    expect(n).toBeGreaterThan(0);
    render(<PlayerRoleCardView data={data} />);
    expect(screen.queryByText(GROWING_EDGE)).toBeNull();
    const line = document.querySelector("[data-card-unwritten]");
    expect(line?.textContent).toContain(n === 1 ? "One part of your card is not written yet." : `${n} parts of your card are not written yet.`);
    fireEvent.click(screen.getByRole("button", { name: "Write them" }));
    // Edit mode: the gap is back, beside its edit control, and the counted line has gone.
    expect(screen.getByText(GROWING_EDGE)).toBeTruthy();
    expect(screen.getByRole("button", { name: `Edit: ${GROWING_EDGE}` })).toBeTruthy();
    expect(document.querySelector("[data-card-unwritten]")).toBeNull();
  });

  it("are absent for anyone else, with no counted line", () => {
    render(<PlayerRoleCardView data={fixturePayload(1, "member", { growingEdge: null })} />);
    expect(screen.queryByText(GROWING_EDGE)).toBeNull();
    expect(document.querySelector("[data-card-unwritten]")).toBeNull();
    expect(screen.queryByText("Not written yet")).toBeNull();
  });

  it("stay on a proposal card, where the empty words say what to fill in", () => {
    render(<PlayerRoleCardView data={fixturePayload(1, "member", { mode: "proposal" })} mode="proposal" />);
    expect(screen.getAllByText("Open for now. You'll add these once the role is adopted.").length).toBeGreaterThan(0);
    expect(document.querySelector("[data-card-unwritten]")).toBeNull();
  });
});

/** A role as the village hands it over on somebody's first day: a purpose and what it answers for, and nothing else written. */
const FIRST_DAY: PlayerRoleIn = {
  ...fixtureRole(1),
  domain: null, bringMe: null, notMine: null, runbook: null, worksWith: [], tensions: [], pendingWords: [],
  settings: { v: 1, term: { endsOn: "2026-12-31" } },
};
const LATER_PARTS = ["decide", "bringMe", "working", "worksWith", "notMine", "runbook"] as const;

/** What a box says once its own headings are taken out. */
function under(box: Element): string {
  const copy = box.cloneNode(true) as Element;
  copy.querySelectorAll(".pc-eyebrow, .pc-ccos-lead").forEach((e) => e.remove());
  return (copy.textContent ?? "").trim();
}
const boxes = () => Array.from(document.querySelectorAll("article.pc-rolecard .pc-box, article.pc-rolecard .pc-why"));

describe("a role in full on its first day", () => {
  it.each(["self", "member"] as const)("draws no heading over nothing (%s)", (level) => {
    render(<PlayerRoleCardView data={fixturePayload(1, level, { viewerMember: true, roles: [FIRST_DAY] })} />);
    expect(boxes().length).toBeGreaterThan(1);
    for (const box of boxes()) expect(under(box), box.querySelector(".pc-eyebrow")?.textContent ?? "").not.toBe("");
    // What is written is still there.
    expect(document.querySelector('[data-role-section="purpose"]')?.textContent).toContain("finds a clear way in");
    expect(document.querySelector('[data-role-section="countOnMe"]')?.textContent).toContain("The applicant pipeline");
    for (const part of LATER_PARTS) expect(document.querySelector(`[data-role-section="${part}"]`), part).toBeNull();
  });

  it("brings every part back in edit mode, saying it is not written yet beside its own control", () => {
    render(<PlayerRoleCardView data={fixturePayload(1, "self", { roles: [FIRST_DAY] })} />);
    fireEvent.click(screen.getByRole("button", { name: "Write them" }));
    for (const part of LATER_PARTS) expect(document.querySelector(`[data-role-section="${part}"]`), part).not.toBeNull();
    const bring = document.querySelector('[data-role-section="bringMe"]') as HTMLElement;
    expect(bring.textContent).toContain("Not written yet");
    expect(bring.querySelector("button")).not.toBeNull();
  });

  it("keeps a part whose words are waiting for consent, because that is something to read", () => {
    render(<PlayerRoleCardView data={fixturePayload(1, "self", { roles: [{ ...FIRST_DAY, pendingWords: ["bringMe"] }] })} />);
    expect(document.querySelector('[data-role-section="bringMe"]')?.textContent).toContain("Proposed, waiting for consent");
    expect(document.querySelector('[data-role-section="notMine"]')).toBeNull();
  });

  it("draws every part on a proposal, where the empty words say what to fill in", () => {
    render(<PlayerRoleCardView data={fixturePayload(1, "member", { mode: "proposal", roles: [FIRST_DAY] })} mode="proposal" />);
    for (const part of LATER_PARTS) expect(document.querySelector(`[data-role-section="${part}"]`), part).not.toBeNull();
  });
});

/** RT-19: an hour after joining they read "0 of 4 ready" to hand over, and "25 parts of your card are not written yet". */
describe("a holder's own card in their first days", () => {
  const card = (firstDays: boolean, moonTold = false) =>
    render(
      <FirstDaysContext.Provider value={firstDays}>
        <PlayerRoleCardView data={fixturePayload(1, "self", { roles: [FIRST_DAY] })} roles={{ heading: "Your roles", mark: () => null, lead: () => null, moonTold }} />
      </FirstDaysContext.Provider>,
    );
  // The last: "My proposals" stood over nothing for somebody the village seated itself, with no application behind the role.
  const held = { unwritten: "[data-card-unwritten]", handover: "div[data-role-handover]", moons: "#pc-moons-h", proposals: "#pc-apps-h" };

  it("lists nothing still to write or to hand over, and counts no day of its own", () => {
    card(true, true);
    for (const [what, where] of Object.entries(held)) expect(document.querySelector(where), what).toBeNull();
    expect(document.querySelector("[data-moon-pill]")?.textContent).toMatch(/^\w+ Moon$/);
    // The role itself is all there, and their card can still be written.
    expect(document.querySelector('[data-role-section="countOnMe"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Edit my card" })).toBeTruthy();
  });

  /** An hour into a role they read a wall of what was missing for handing it over. It is one quiet line until they press it. */
  it("says how ready the role is to hand over in one folded line, which opens on a press", () => {
    card(true);
    const line = document.querySelector("details[data-role-handover]") as HTMLDetailsElement;
    expect(line.open).toBe(false);
    expect(line.querySelector("summary")!.textContent).toBe("Ready to hand over: 1 of 4");
    expect(line.querySelectorAll("[data-handover-checks] > li")).toHaveLength(4);
    cleanup();
    card(false);
    expect(document.querySelector("details[data-role-handover]")).toBeNull();
    expect(screen.getByText("1 of 4 ready")).toBeTruthy();
  });

  it("keeps the season of moons where no other moon is on the page", () => {
    card(true);
    expect(document.querySelector(held.moons)).not.toBeNull();
  });

  it("is the whole card once those days are over", () => {
    card(false);
    for (const [what, where] of Object.entries(held)) expect(document.querySelector(where), what).not.toBeNull();
    expect(document.querySelector("[data-moon-pill]")?.textContent).toMatch(/Day \d+ of \d+/i);
  });
});

describe("countUnwritten", () => {
  it("counts every empty slot, at any depth, and nothing else", () => {
    expect(countUnwritten({ a: { kind: "empty", words: "x" }, b: [{ kind: "shown", value: 1 }, { kind: "empty", words: "y" }], c: { kind: "unread" } })).toBe(2);
    expect(countUnwritten(null)).toBe(0);
  });
});
