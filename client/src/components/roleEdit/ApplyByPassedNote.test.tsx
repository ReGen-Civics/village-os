// @vitest-environment jsdom
/**
 * "THE LAST DAY TO APPLY HAS PASSED" (22 Dec 2026): a role still taking proposals after its apply-by day lost its ribbon
 * and said nothing to anybody. Now the people who may edit the card read one line, on the team sheet and on the role's
 * own card, with a press into the editor at that field.
 *
 * Held here: who sees it (any door into the editor, nobody else, and a reader without one sees the very page they saw
 * before); when (a day gone by on a role still open: not on the day, not for a filled or coming-soon role); that it is
 * said once when a card opens under its row; that the act stays; and that the press focuses the date.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupI18n } from "@lingui/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import FoundingTeam, { type FoundingRole } from "@/components/roleCard/FoundingTeam";
import FullRoleCard from "@/components/roleCard/FullRoleCard";
import { applyByParts, applyByPassed } from "@/components/roleCard/frontWords";
import { forgetEditAccess } from "./useEditAccess";

vi.mock("@/lib/natureArt", () => ({ useRoleArt: () => () => null, companionArtUrl: () => null }));
vi.mock("@/lib/gameApi", async (orig) => ({ ...(await orig<typeof import("@/lib/gameApi")>()), authToken: vi.fn(() => "token") }));

const SECTIONS = { idealBackground: [], qualities: [], aiSupport: "", aiCompanion: "", paid: false, payShape: [], payNote: "", payCeiling: null, paySplitNote: "" };
const GONE = "2020-11-30";
const seat = (id: string, over: Record<string, unknown> = {}) => ({ id, name: `Role ${id}`, state: "open", recruiting: true, archetypes: [], aim: "Aim", domain: "Domain", accountabilities: ["One"], card: { track: "contractor", complete: true, missing: [], written: 11, of: 11, gated: false }, ...over });
const role = (id: string, applyBy: string, over: Record<string, unknown> = {}): FoundingRole => ({ seat: seat(id, over), circleName: "Anchor Circle", sections: { ...SECTIONS, applyBy } });
const ROLES = [role("gone", GONE), role("ahead", "2099-01-31"), role("none", ""), role("filled", GONE, { state: "filled", recruiting: false }), role("soon", GONE, { comingSoon: true, state: "forming" })];
const STATE = { id: "gone", name: "Role gone", circleId: "c1", isExample: false, words: { name: "Role gone", aim: "Aim", domain: "Domain", accountabilities: ["a"] }, parameters: {}, parameterKeys: [], pay: null, archetypes: [], sections: { ...SECTIONS, applyBy: GONE } };

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
/** The server's answers for a reader with this door into the editor, or none. */
function serve(door: "power" | "admin" | "card" | null) {
  const asked = vi.fn(async (url: unknown) => {
    const u = String(url);
    if (u.endsWith("/access")) return door ? json({ door }) : json({ error: "not_yours" }, 403);
    if (u.endsWith("/drafts")) return json({ drafts: [] });
    if (u.endsWith("/api/archetypes")) return json([]);
    if (u.includes("/api/org/role-card/")) return json({ sections: { ...SECTIONS, applyBy: GONE }, lastEdited: null });
    if (door && u.includes("/api/org/role-edit/")) return json({ state: STATE, door, lacksToList: [], roles: [], mayReadTerms: true });
    return json({}, 404);
  });
  vi.stubGlobal("fetch", asked);
  return asked;
}
const answered = (asked: ReturnType<typeof serve>) => waitFor(() => expect(asked.mock.calls.some(([u]) => String(u).endsWith("/access"))).toBe(true)).then(() => new Promise((r) => setTimeout(r, 20)));
const notes = (root: ParentNode = document) => Array.from(root.querySelectorAll("[data-apply-by-passed]"));

beforeEach(() => {
  forgetEditAccess();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the day in words, once it has gone by", () => {
  const i18n = setupI18n({ locale: "en", messages: { en: {} } });
  it("reads the day after, never on the day itself, and for no day that does not read", () => {
    expect(applyByPassed(i18n, "2026-11-30", "2026-12-01")).toBe("30 November");
    // On the day the ribbon still stands, so exactly one of the two speaks.
    expect(applyByPassed(i18n, "2026-11-30", "2026-11-30")).toBeNull();
    expect(applyByParts(i18n, "2026-11-30", "2026-11-30")?.plain).toBe("Make a proposal by 30 November");
    for (const bad of ["", null, undefined, "soon", "2026-1-1"]) expect(applyByPassed(i18n, bad, "2026-12-01")).toBeNull();
    expect(applyByPassed(setupI18n({ locale: "es", messages: { es: {} } }), "2026-11-30", "2026-12-01")).toBe("30 de noviembre");
  });
});

describe("on the team sheet", () => {
  it.each(["power", "admin", "card"] as const)("tells a reader with the %s door, on the one role still open after its day", async (door) => {
    serve(door);
    const { container } = render(<FoundingTeam roles={ROLES} />);
    await waitFor(() => expect(notes()).toHaveLength(1));
    const frame = container.querySelector('[data-role-frame="gone"]') as HTMLElement;
    expect(notes(frame)[0].textContent).toBe("The last day to apply has passed: 30 NovemberChange it in the card editor: Apply by");
    expect(frame.querySelector("[data-status-pill]")?.textContent).toBe("Open paid role");
  });

  it("shows a visitor or a member exactly what they saw before", async () => {
    const asked = serve(null);
    const { container } = render(<FoundingTeam roles={ROLES} />);
    await answered(asked);
    expect(notes()).toHaveLength(0);
    expect(container.textContent).not.toMatch(/has passed|card editor/);
  });

  it("is said once when the card opens under its row", async () => {
    serve("admin");
    render(<FoundingTeam roles={ROLES} initialOpen="gone" />);
    await waitFor(() => expect(document.querySelector('[data-full-role-card="gone"]')).toBeTruthy());
    await waitFor(() => expect(notes()).toHaveLength(1));
    expect(notes()[0].closest("[data-full-role-card]")).toBeNull();
  });
});

describe("on the role's own card", () => {
  it.each(["founding", "game"] as const)("tells an editor and leaves the act as it is (%s)", async (register) => {
    serve("admin");
    render(<FullRoleCard seat={seat("gone")} register={register} sections={{ ...SECTIONS, applyBy: GONE }} />);
    await waitFor(() => expect(notes()).toHaveLength(1));
    expect(document.querySelector('[data-apply-role="gone"]')).toBeTruthy();
  });

  it("says nothing to a member, nor inside an application", async () => {
    const asked = serve(null);
    render(<FullRoleCard seat={seat("gone")} register="founding" sections={{ ...SECTIONS, applyBy: GONE }} />);
    await answered(asked);
    expect(notes()).toHaveLength(0);
    expect(document.querySelector('[data-apply-role="gone"]')).toBeTruthy();
    cleanup();
    forgetEditAccess();
    const admin = serve("admin");
    render(<FullRoleCard seat={seat("gone")} register="founding" noAct sections={{ ...SECTIONS, applyBy: GONE }} />);
    await answered(admin);
    expect(notes()).toHaveLength(0);
  });

  it("the press opens the card editor with the date in focus", async () => {
    serve("admin");
    render(<FullRoleCard seat={seat("gone")} register="founding" sections={{ ...SECTIONS, applyBy: GONE }} />);
    fireEvent.click(await waitFor(() => document.querySelector('[data-set-apply-by="gone"]') ?? Promise.reject(new Error("no press yet"))));
    const field = await screen.findByLabelText("Apply by (the last day to apply)");
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect((field as HTMLInputElement).value).toBe(GONE);
    expect(document.querySelector("[data-no-ceiling-editor]")).toBeNull();
  });
});
