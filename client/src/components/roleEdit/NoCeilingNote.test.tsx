// @vitest-environment jsdom
/**
 * "NO PAY CEILING SET YET" (the lead, 1 Dec 2026): an admin-only line on an open paid role's card, with a press into
 * the card editor's "Total compensation up to" field.
 *
 * Held here: the line stands on a paid role the admin-only list names and on no other role; a reader whose answer
 * carries no list (anyone but an admin: the server never sends it to them) sees it nowhere; the read keeps the list
 * only when it is sent; and the press opens the editor with the ceiling's amount focused and the line repeated there,
 * which the ordinary "Edit this role" door never shows.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import FoundingTeam, { type FoundingRole } from "@/components/roleCard/FoundingTeam";
import { readFoundingTeam } from "@/components/roleCard/roleCardApi";
import NoCeilingNote from "./NoCeilingNote";
import EditRoleButton from "./EditRoleButton";
import { forgetEditAccess } from "./useEditAccess";

vi.mock("@/lib/natureArt", () => ({ useRoleArt: () => () => null }));
// Signed in, so the editor's doors ask who may edit (useEditAccess).
vi.mock("@/lib/gameApi", async (orig) => ({ ...(await orig<typeof import("@/lib/gameApi")>()), authToken: vi.fn(() => "token") }));

const SECTIONS = { idealBackground: [], qualities: [], aiSupport: "", aiCompanion: "", paid: false, payShape: [], payNote: "", payCeiling: null, paySplitNote: "" };
const ROLES: FoundingRole[] = [
  { seat: { id: "a", name: "Role A", state: "open", archetypes: [], card: { track: "contractor" } }, circleName: "Anchor Circle", sections: { ...SECTIONS } },
  { seat: { id: "b", name: "Role B", state: "open", archetypes: [], card: { track: "contractor" } }, circleName: "Anchor Circle", sections: { ...SECTIONS } },
  { seat: { id: "c", name: "Role C", state: "open", archetypes: [], card: { track: "volunteer" } }, circleName: "Anchor Circle", sections: { ...SECTIONS } },
];
const PAY = { shape: [{ label: "Cash", pct: 100 }], atRisk: "", note: "" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  forgetEditAccess();
  vi.unstubAllGlobals();
});

describe("No pay ceiling set yet, on the team sheet", () => {
  beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => json({}, 404))));

  it("stands on a paid role the admin's list names, and on no other role", () => {
    const { container } = render(<FoundingTeam roles={ROLES} villagePay={PAY} noCeiling={["a", "c"]} />);
    const frame = (id: string) => container.querySelector(`[data-role-frame="${id}"]`) as HTMLElement;
    expect(frame("a").querySelector('[data-no-ceiling="a"]')?.textContent).toContain("No pay ceiling set yet");
    expect(frame("a").querySelector('[data-set-ceiling="a"]')?.textContent).toContain("Total compensation up to");
    // Not named: nothing. A volunteer role has no pay to cap, named or not.
    expect(frame("b").querySelector("[data-no-ceiling]")).toBeNull();
    expect(frame("c").querySelector("[data-no-ceiling]")).toBeNull();
  });

  it("a non-admin, whose answer never carries the list, sees the line nowhere", () => {
    const { container } = render(<FoundingTeam roles={ROLES} villagePay={PAY} />);
    expect(container.querySelector("[data-role-frame]")).toBeTruthy();
    expect(container.querySelector("[data-no-ceiling], [data-set-ceiling]")).toBeNull();
    expect(container.textContent).not.toContain("No pay ceiling set yet");
  });
});

describe("the founding team read", () => {
  const body = { on: true, roleIds: ["a", "b"], names: { a: "Role A", b: "Role B" }, sections: {}, team: [], fill: {} };

  it("keeps no list when the server sends none, as it does for everyone but an admin", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json(body)));
    const read = await readFoundingTeam();
    expect(read.on).toBe(true);
    expect("noCeiling" in read).toBe(false);
  });

  it("keeps the admin's list, only the featured roles' ids", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ ...body, noCeiling: ["b", "elsewhere", 7] })));
    expect((await readFoundingTeam()).noCeiling).toEqual(["b"]);
  });
});

describe("the press into the card editor", () => {
  const STATE = {
    id: "r1",
    name: "Reader",
    circleId: "c1",
    isExample: false,
    words: { name: "Reader", aim: "Aim", domain: "Domain", accountabilities: ["a", "b", "c"] },
    parameters: {},
    parameterKeys: [],
    pay: null,
    archetypes: [],
    sections: { ...SECTIONS },
  };
  beforeEach(() =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/access")) return json({ door: "admin" });
        if (url.endsWith("/drafts")) return json({ drafts: [] });
        if (url.endsWith("/api/archetypes")) return json([]);
        return json({ state: STATE, door: "admin", lacksToList: [], roles: [], mayReadTerms: true });
      }),
    ),
  );

  it("opens nothing until pressed, then the editor with the ceiling's amount focused and the line said there", async () => {
    render(<NoCeilingNote roleId="r1" />);
    expect(screen.queryByLabelText("Ceiling amount")).toBeNull();
    fireEvent.click(document.querySelector('[data-set-ceiling="r1"]') as HTMLElement);
    const amount = await screen.findByLabelText("Ceiling amount");
    await waitFor(() => expect(document.activeElement).toBe(amount));
    expect(document.querySelector("[data-no-ceiling-editor]")?.textContent).toBe("No pay ceiling set yet");
  });

  it("the ordinary Edit this role door neither says it nor moves the focus there", async () => {
    render(<EditRoleButton roleId="r1" />);
    fireEvent.click(await screen.findByText("Edit this role"));
    const amount = await screen.findByLabelText("Ceiling amount");
    expect(document.activeElement).not.toBe(amount);
    expect(document.querySelector("[data-no-ceiling-editor]")).toBeNull();
  });
});
