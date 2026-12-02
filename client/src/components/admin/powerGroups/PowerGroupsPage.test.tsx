// @vitest-environment jsdom
/**
 * The lead's case, end to end on the Power groups page (1 Dec 2026): give a newly seated steward the power to run
 * the village's email and the power over the forms people send. Every change asks one plain question first, sends
 * nothing until the yes, and goes through the existing routes; the steward's veto is listed with its reason.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "u-lead" } }) }));
vi.mock("@/lib/gameApi", async (original) => ({
  ...(await original<typeof import("@/lib/gameApi")>()),
  useGameConfig: () => ({ stages: [{ id: "guest", name: "Guest" }, { id: "member", name: "Member" }] }),
}));

import GameRolesTab from "../GameRolesTab";

type Call = { url: string; method: string; body: any };
let calls: Call[] = [];
let roles: any[] = [];

const COMMS = { id: "comms-and-joining", name: "Comms and joining", description: "The village's email and its forms.", capabilities: [], holders: [{ userId: "u-mara", name: "Mara" }] };
const TREASURY = { id: "treasury", name: "Treasury", description: "Keeps the money.", capabilities: ["cash.pay"], holders: [] };
const STEWARD = { id: "steward", name: "Steward", description: "The village's seat.", capabilities: ["steward.veto"], holders: [{ userId: "u-mara", name: "Mara" }] };
const PLAYERS = [
  { id: "u-mara", name: "Mara Fenn", stageComputed: "member", belowFloor: [] },
  { id: "u-tomas", name: "Tomas Lee", stageComputed: "guest", belowFloor: [] },
];

beforeEach(() => {
  calls = [];
  roles = [COMMS, TREASURY, STEWARD].map((r) => ({ ...r }));
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      const body = init.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ url, method, body });
      const json = (status: number, b: any) => new Response(JSON.stringify(b), { status });
      if (url === "/api/roles") return json(200, roles);
      if (url === "/api/admin/players") return json(200, PLAYERS);
      if (url === "/api/admin/capabilities/holding") return json(200, { powers: [], roles: [] });
      if (url === "/api/me/capabilities") return json(200, { capabilities: ["comms.manage", "intake.moderate", "cash.pay", "power.assign"] });
      if (url === "/api/admin/members/u-mara/capabilities") {
        return json(200, { capabilities: [{ capability: "steward.veto", held: true, source: "role" }, { capability: "forum.post", held: true, source: "stage (member)" }] });
      }
      if (url === "/api/admin/roles" && method === "POST") {
        const role = { id: "keepers", name: body.name, description: body.purpose, capabilities: [], holders: [] };
        roles = [...roles, role];
        return json(201, { role });
      }
      if (/\/api\/admin\/roles\/[^/]+\/(capabilities|holders|words)$/.test(url)) return json(200, { success: true });
      return json(404, {});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const writes = () => calls.filter((c) => c.method !== "GET");

describe("the lead's case: two powers to one steward", () => {
  it("finds both powers by the words he would type, asks once in plain words, and sends nothing until the yes", async () => {
    const user = userEvent.setup();
    const { container } = render(<GameRolesTab password="tok" />);
    await screen.findAllByText("Comms and joining");
    const picker = container.querySelector("[data-pg-picker]") as HTMLElement;
    const search = within(picker).getByRole("searchbox");
    await user.type(search, "email");
    await user.click(container.querySelector('[data-pg-choice="comms.manage"] input') as HTMLElement);
    await user.clear(search);
    await user.type(search, "forms");
    await user.click(container.querySelector('[data-pg-choice="intake.moderate"] input') as HTMLElement);
    // The email power, ticked under another search, is still in sight beside the review button.
    expect(container.querySelector("[data-pg-chosen]")?.textContent).toContain("run the village's email");
    expect(writes()).toEqual([]);

    await user.click(container.querySelector("[data-pg-review]") as HTMLElement);
    const ask = await screen.findByRole("dialog");
    expect(ask.textContent).toContain(
      "Give Comms and joining the power to run the village's email and work the village's queues and act on what gets reported? One person holds it: Mara Fenn.",
    );
    expect(ask.textContent).toContain('No other group carries "Run the village\'s email: its automations, their words, and letters" yet, so this is its first home.');
    expect(ask.textContent).toContain("It goes on the record.");
    expect(writes()).toEqual([]);

    await user.click(within(ask).getByRole("button", { name: "Yes, do it" }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({
      url: "/api/admin/roles/comms-and-joining/capabilities",
      method: "PUT",
      body: { capabilities: ["comms.manage", "intake.moderate"], grantedEscalations: ["comms.manage", "intake.moderate"] },
    });
  });

  it("control: Not yet sends nothing, and Escape is Not yet", async () => {
    const user = userEvent.setup();
    const { container } = render(<GameRolesTab password="tok" />);
    await screen.findAllByText("Comms and joining");
    await user.click(container.querySelector('[data-pg-choice="comms.manage"] input') as HTMLElement);
    await user.click(container.querySelector("[data-pg-review]") as HTMLElement);
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Not yet" }));
    await user.click(container.querySelector("[data-pg-review]") as HTMLElement);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes()).toEqual([]);
  });

  it("lists the steward's veto under what can't go on a group, with why, and never hides it", async () => {
    const { container } = render(<GameRolesTab password="tok" />);
    await screen.findAllByText("Comms and joining");
    const veto = container.querySelector('[data-pg-closed-choice="steward.veto"]') as HTMLElement;
    expect(veto).toBeTruthy();
    expect(veto.textContent).toContain("Only the Steward role holds this.");
    // A power this person does not hold is listed too, with its own reason.
    const notMine = container.querySelector('[data-pg-closed-choice="token.mint"]') as HTMLElement;
    expect(notMine.getAttribute("data-pg-why")).toBe("not-yours");
    expect(container.querySelector('[data-pg-choice="steward.veto"]')).toBeNull();
  });
});

describe("making and naming a group", () => {
  it("makes a group with a name and a purpose through the new route, and opens it", async () => {
    const user = userEvent.setup();
    const { container } = render(<GameRolesTab password="tok" />);
    await screen.findAllByText("Comms and joining");
    await user.click(container.querySelector("[data-pg-new]") as HTMLElement);
    const form = container.querySelector("[data-pg-make]") as HTMLElement;
    await user.type(within(form).getByLabelText("Name"), "Keepers");
    await user.type(within(form).getByLabelText("What it is for"), "Keeps the library and its loans.");
    await user.click(container.querySelector("[data-pg-make-yes]") as HTMLElement);
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({ url: "/api/admin/roles", method: "POST", body: { name: "Keepers", purpose: "Keeps the library and its loans." } });
    await waitFor(() => expect(container.querySelector('[data-pg-about="keepers"]')).toBeTruthy());
  });

  it("control: the Steward seat offers no rename and no power to take away", async () => {
    const user = userEvent.setup();
    const { container } = render(<GameRolesTab password="tok" />);
    await screen.findAllByText("Comms and joining");
    await user.click(container.querySelector('[data-pg-group="steward"]') as HTMLElement);
    const about = container.querySelector('[data-pg-about="steward"]') as HTMLElement;
    expect(within(about).queryByRole("button", { name: "Rename or reword" })).toBeNull();
    expect(about.textContent).toContain("This is the village's Steward role.");
    expect(container.querySelector("[data-pg-picker]")).toBeNull();
  });
});

describe("a name in the search opens that person", () => {
  it("shows what they can do now and from where, and gives them a power on a new group: make, seat, then powers", async () => {
    const user = userEvent.setup();
    const { container } = render(<GameRolesTab password="tok" />);
    await screen.findAllByText("Comms and joining");
    await user.type(container.querySelector("[data-pg-search]") as HTMLElement, "Mara");
    await user.click(container.querySelector('[data-pg-person-hit="u-mara"]') as HTMLElement);
    const can = await waitFor(() => {
      const el = container.querySelector("[data-pg-person-can]") as HTMLElement;
      expect(el.textContent).toContain("Stop a carried decision");
      return el;
    });
    expect(can.textContent).toContain("from Comms and joining, Steward".replace("Comms and joining, ", ""));
    expect(can.textContent).toContain("from their stage");

    await user.click(container.querySelector("[data-pg-give-person]") as HTMLElement);
    const person = container.querySelector("[data-pg-person]") as HTMLElement;
    await user.click(person.querySelector('[data-pg-choice="comms.manage"] input') as HTMLElement);
    await user.click(within(person).getByLabelText("A new group"));
    await user.type(within(person).getByLabelText("The new group's name"), "Keepers");
    await user.type(within(person).getByLabelText("What it is for"), "Runs the village's email for now.");
    await user.click(person.querySelector("[data-pg-review-person]") as HTMLElement);
    const ask = await screen.findByRole("dialog");
    expect(ask.textContent).toContain("Give Keepers the power to run the village's email? One person holds it: Mara Fenn.");
    expect(ask.textContent).toContain("Keepers is made first, and Mara Fenn is put in it.");
    expect(writes()).toEqual([]);
    await user.click(within(ask).getByRole("button", { name: "Yes, do it" }));
    await waitFor(() => expect(writes()).toHaveLength(3));
    expect(writes().map((c) => `${c.method} ${c.url}`)).toEqual([
      "POST /api/admin/roles",
      "POST /api/admin/roles/keepers/holders",
      "PUT /api/admin/roles/keepers/capabilities",
    ]);
    expect(writes()[1].body).toEqual({ userId: "u-mara", action: "add" });
  });
});
