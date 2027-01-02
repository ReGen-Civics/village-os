// @vitest-environment jsdom
/**
 * THE OPENED CARD AGREES WITH ITS ROW (23 Dec 2026).
 *
 * The last day to apply: /roles said it and the role's own page did not, so a reader who came by a shared link never
 * learned the deadline. Held here: the card says it under its act, in the row's own words; never twice when the card
 * opens under its row; not for a day gone by, a coming-soon role, or a card read inside an application.
 *
 * The kind: the row's pill said "Open paid role" and the card it opened said "Open role".
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import FoundingTeam, { type FoundingRole } from "./FoundingTeam";
import FullRoleCard, { type FullRoleCardProps } from "./FullRoleCard";
import { applyByParts } from "./frontWords";

vi.mock("@/lib/natureArt", () => ({ useRoleArt: () => () => null, companionArtUrl: () => null }));

const AHEAD = "2099-01-31";
const SECTIONS = { idealBackground: [], qualities: [], aiSupport: "", aiCompanion: "", paid: false, payShape: [], payNote: "", payCeiling: null, paySplitNote: "" };
const seat = (over: Record<string, unknown> = {}, track = "contractor") => ({ id: "r1", name: "Garden Steward", state: "open", recruiting: true, archetypes: [], aim: "Aim", domain: "Domain", accountabilities: ["One"], card: { track, complete: true, missing: [], written: 11, of: 11, gated: false }, ...over });
let applyBy = AHEAD;

beforeEach(() => {
  applyBy = AHEAD;
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (url: unknown) => {
    const ok = String(url).includes("/api/org/role-card/");
    return new Response(JSON.stringify(ok ? { sections: { ...SECTIONS, applyBy }, lastEdited: null } : {}), { status: ok ? 200 : 404, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const card = (over: Partial<FullRoleCardProps> = {}) => render(<FullRoleCard seat={seat()} register="founding" sections={{ ...SECTIONS, applyBy }} {...over} />);
const days = (root: ParentNode = document) => Array.from(root.querySelectorAll("[data-apply-ribbon], [data-apply-stamp]"));
const settled = () => new Promise((r) => setTimeout(r, 30));

describe("the last day to apply, on the role's own card", () => {
  it.each(["founding", "game"] as const)("stands right under the act, in the row's words (%s)", async (register) => {
    card({ register });
    await settled();
    expect(days()).toHaveLength(1);
    expect(days()[0].textContent).toContain("Make a proposal by 31 January");
    expect(days()[0].textContent).toContain(applyByParts(undefined, AHEAD)?.label);
    const act = document.querySelector('[data-apply-role="r1"]') as HTMLElement;
    expect(act.compareDocumentPosition(days()[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(days()[0].compareDocumentPosition(document.querySelector('[data-start-conversation="r1"]') as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is not there for a day gone by, a coming-soon role, or inside an application", async () => {
    applyBy = "2020-11-30";
    card();
    await settled();
    expect(days()).toHaveLength(0);
    cleanup();
    applyBy = AHEAD;
    card({ seat: seat({ comingSoon: true, state: "forming" }) });
    await settled();
    expect(days()).toHaveLength(0);
    cleanup();
    card({ noAct: true });
    await settled();
    expect(days()).toHaveLength(0);
  });

  it("is not said again when the card opens under its row on /roles", async () => {
    const role: FoundingRole = { seat: seat(), circleName: "Anchor Circle", sections: { ...SECTIONS, applyBy } };
    render(<FoundingTeam roles={[role]} initialOpen="r1" />);
    const opened = await waitFor(() => document.querySelector('[data-full-role-card="r1"]') ?? Promise.reject(new Error("no card yet")));
    await settled();
    expect(days(opened)).toHaveLength(0);
    // The row's own two, one for a wide screen and one for a narrow (control).
    expect(days()).toHaveLength(2);
  });
});

describe("the kind, on the opened card and on its row", () => {
  it.each([
    ["a paid role", "contractor", "Open paid role"],
    ["a volunteer role", "volunteer", "Open role"],
  ])("say the same words: %s", async (_name, track, words) => {
    const role: FoundingRole = { seat: seat({}, track), circleName: "Anchor Circle", sections: { ...SECTIONS, applyBy } };
    render(<FoundingTeam roles={[role]} initialOpen="r1" />);
    const pill = await waitFor(() => document.querySelector('[data-full-role-card="r1"] [data-testid="open-seat"]') ?? Promise.reject(new Error("no card yet")));
    expect(document.querySelector('[data-role-frame="r1"] [data-status-pill]')?.textContent).toBe(words);
    expect(pill.textContent).toBe(words);
  });
});
