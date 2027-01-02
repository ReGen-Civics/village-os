/**
 * THE POWER-GROUP DOOR THROUGH THE CONNECTOR (the lead, 1 Dec 2026: "Also I want you to have the power to help me
 * create these power groups, you can do these as long as you have direct permission from me and record that I gave
 * you permission to do so."; shared/agentPowerDoor.ts, server/lib/agentMcp.ts).
 *
 *   yes      each opened write waits for the holder's Yes in the app, and writes nothing without it (waiting, No, or a
 *            server that cannot ask), and the Yes names group, power and person in plain words
 *   never    each never-list power is refused WITH the Yes and the permission; so is a group carrying one
 *   agent    an agent account is never made a holder, the agent's own included
 *   record   the audit row carries the quoted permission and the plain sentence; the organisational memory gets the
 *            same, after the route made the write and never before
 *   moved    a group that changed between the two calls is asked again
 *   others   any other agent is refused as before
 */
import { describe, expect, it } from "vitest";
import { fakePersonYes } from "../db/personYesFixture";
import { DEFAULT_AGENT_ADMIN_PATHS } from "../../shared/agentAdmin";
import { FULL_ACCESS_KEPT } from "../../shared/agentFullAccess";
import { CAPABILITY_LABELS } from "../../shared/capabilities";
import { POWER_DOOR_WORDS, type PowerDoorFacts } from "../../shared/agentPowerDoor";
import { handleMcpMessage, type RouteAnswer, type ToolContext } from "./agentMcp";
import { CONFIRM_REASON_SENTENCE, createConfirmSpendBook, mintConfirmToken, verifyConfirmToken } from "./agentTokens";

const SECRET = "test-secret-for-the-power-door"; // module-review-ok: a throwaway confirm-token key; every route here is a stand-in
const info = { name: "Example Village", version: "1.3.0" };
const rpc = (args: Record<string, unknown>) => ({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "admin_request", arguments: args } });
const out = (r: any) => r.result.structuredContent;

const PERMISSION = { approvedBy: "The lead", approvalNote: "Yes, you have my permission: give Garden Keepers the power to tell the village's story." };
const GIVE = { summary: "Give Garden Keepers the power to tell the village's story.", method: "PUT", path: "/api/admin/roles/g-garden/capabilities", body: { capabilities: ["event.manage", "story.tell"], ...PERMISSION } };
const MAKE = { summary: "Make a new power group, Garden Keepers, for the shared gardens.", method: "POST", path: "/api/admin/roles", body: { name: "Garden Keepers", purpose: "Tend the shared gardens and their tools.", ...PERMISSION } };
const WORDS = { summary: "Rename Garden Keepers to Garden Tenders.", method: "PUT", path: "/api/admin/roles/g-garden/words", body: { name: "Garden Tenders", ...PERMISSION } };
const SEAT = { summary: "Make Ana Lopez a holder of Garden Keepers.", method: "POST", path: "/api/admin/roles/g-garden/holders", body: { userId: "u-ana", action: "add", ...PERMISSION } };

const GARDEN: PowerDoorFacts["group"] = { found: true, id: "g-garden", name: "Garden Keepers", capabilities: ["event.manage"], grantsAdmin: false, isExample: false };

function holder(opts: { full?: boolean; pressed?: "yes" | "no" | "waiting" | "unwired"; group?: PowerDoorFacts["group"]; people?: Record<string, { name: string; isAgent: boolean }> } = {}) {
  const yes = fakePersonYes(opts.pressed === "unwired" ? "yes" : (opts.pressed ?? "yes"), "u-lead");
  const calls: Array<{ method: string; path: string; body?: any }> = [];
  const audits: Array<Record<string, unknown>> = [];
  const memory: Array<Record<string, unknown>> = [];
  const order: string[] = [];
  const spend = createConfirmSpendBook();
  const state = { group: opts.group ?? GARDEN };
  const people = opts.people ?? { "u-ana": { name: "Ana Lopez", isAgent: false }, "u-helper": { name: "Helper Agent", isAgent: true } };
  const ctx: ToolContext = {
    dispatch: async (method, path, body) => {
      calls.push({ method, path, body });
      order.push(`dispatch ${method} ${path}`);
      return { status: 200, body: { ok: true } } as RouteAnswer;
    },
    mintConfirm: (tool, echo) => mintConfirmToken(SECRET, { action: `mcp:${tool}`, userId: "u-lead", echo }),
    verifyConfirm: (tool, token, echo) => {
      const c = verifyConfirmToken(SECRET, token, { action: `mcp:${tool}`, userId: "u-lead", echo });
      if (!c.ok) return { ok: false, reason: c.reason, sentence: CONFIRM_REASON_SENTENCE[c.reason] };
      return spend.spend(String(token)) ? { ok: true } : { ok: false, reason: "spent", sentence: CONFIRM_REASON_SENTENCE.spent };
    },
    holderId: "u-lead",
    adminPaths: async () => DEFAULT_AGENT_ADMIN_PATHS,
    applicantDataOpen: async () => false,
    recordAction: async () => undefined,
    ...(opts.pressed === "unwired" ? {} : { personYes: yes.personYes }),
    leadApproved: { on: async () => false, seat: async () => null, recorded: async () => undefined, settled: async () => undefined },
    fullAccess: {
      on: async () => opts.full !== false,
      recorded: async (a) => {
        order.push("audit");
        audits.push(a);
      },
      powerFacts: async (groupId, userId) => {
        const group = { ...state.group, found: state.group.found && state.group.id === groupId };
        if (userId === null) return { group };
        const p = people[userId];
        return { group, person: { found: !!p, id: userId, name: p?.name ?? userId, isAgent: p?.isAgent ?? false } };
      },
      remember: async (a) => {
        order.push("memory");
        memory.push(a);
      },
    },
  };
  const call = (args: Record<string, unknown>) => handleMcpMessage(rpc(args), { scopes: ["admin"], info, ctx }) as Promise<any>;
  return { ctx, calls, audits, memory, order, yes, state, call };
}

/** Both calls: the ask, then the write with its token. */
async function both(h: ReturnType<typeof holder>, args: Record<string, unknown>) {
  const first = out(await h.call(args));
  const second = first.confirmToken ? out(await h.call({ ...args, confirmToken: first.confirmToken })) : null;
  return { first, second };
}

describe("the door's writes wait for the holder's Yes in the app", () => {
  for (const [name, args] of [["make a group", MAKE], ["rename a group", WORDS], ["give a group a power", GIVE], ["add a holder", SEAT], ["take a holder out", { ...SEAT, body: { ...SEAT.body, action: "remove" } }]] as const) {
    it(`${name}: nothing is written while the Yes waits, after a No, or on a server that cannot ask`, async () => {
      for (const pressed of ["waiting", "no", "unwired"] as const) {
        const h = holder({ pressed });
        const { first, second } = await both(h, args);
        if (pressed === "unwired") expect(first.detail?.code, pressed).toBe("person_yes_not_wired");
        else expect(second.detail?.code, pressed).toBe(pressed === "no" ? "person_said_no" : "person_yes_waiting");
        expect(h.calls, pressed).toEqual([]);
        expect(h.audits, pressed).toEqual([]);
        expect(h.memory, pressed).toEqual([]);
      }
    });
  }

  it("names the group, each power and the person in the Yes the holder reads", async () => {
    const h = holder({ pressed: "waiting" });
    const give = out(await h.call(GIVE));
    expect(give.power).toMatchObject({ group: "Garden Keepers", adds: [CAPABILITY_LABELS["story.tell"]], removes: [] });
    expect(h.yes.detailOf(h.yes.rows[0]!.id)).toMatchObject({ power: give.power });
    // Beside the power, the card shows the one write exactly (8 Dec 2026).
    expect(h.yes.detailOf(h.yes.rows[0]!.id)?.writes).toHaveLength(1);
    expect(h.yes.rows[0]!.asked.platformSays).toContain("Garden Keepers");
    expect(h.yes.rows[0]!.asked.agentSays).toEqual({ by: "The lead", note: PERMISSION.approvalNote });
    const seat = out(await h.call(SEAT));
    expect(seat.power).toMatchObject({ group: "Garden Keepers", person: "Ana Lopez", action: "add" });
  });

  it("writes once the holder pressed Yes, recording the permission first and the memory after", async () => {
    const h = holder({ pressed: "yes" });
    const { second } = await both(h, GIVE);
    expect(second.written).toBe(true);
    expect(h.order).toEqual(["audit", "dispatch PUT /api/admin/roles/g-garden/capabilities", "memory"]);
    // The permission is the record, never the route's input.
    expect(h.calls[0]!.body).toEqual({ capabilities: ["event.manage", "story.tell"] });
    expect(h.audits[0]).toMatchObject({ approvedBy: "The lead", approvalNote: PERMISSION.approvalNote, confirmed: { userId: "u-lead" } });
    expect(String(h.audits[0]!.what)).toContain("Garden Keepers");
    expect(h.memory[0]).toMatchObject({ approvedBy: "The lead", approvalNote: PERMISSION.approvalNote, target: "g-garden", changed: ["capabilities"], summary: GIVE.summary });
    expect(String(h.memory[0]!.what)).toContain(CAPABILITY_LABELS["story.tell"]);
  });

  it("refuses a write with no quoted permission, and asks nothing", async () => {
    const h = holder();
    const r = out(await h.call({ ...GIVE, body: { capabilities: ["event.manage", "story.tell"] } }));
    expect(r.detail.code).toBe("full_access_refused");
    expect(h.yes.rows).toEqual([]);
    expect(h.calls).toEqual([]);
  });
});

describe("renaming a group", () => {
  it("writes once the holder pressed Yes, naming the old and new name, with the permission in the audit and the memory", async () => {
    const h = holder({ pressed: "waiting" });
    const first = out(await h.call(WORDS));
    expect(first.power.sentence).toBe("Renames the power group Garden Keepers to Garden Tenders. Its powers and holders stay as they are.");
    expect(h.yes.detailOf(h.yes.rows[0]!.id)).toMatchObject({ power: first.power });
    // Beside the power, the card shows the one write exactly (8 Dec 2026).
    expect(h.yes.detailOf(h.yes.rows[0]!.id)?.writes).toHaveLength(1);
    h.yes.press(h.yes.rows[0]!.id, true);
    const second = out(await h.call({ ...WORDS, confirmToken: first.confirmToken }));
    expect(second.written).toBe(true);
    expect(h.order).toEqual(["audit", "dispatch PUT /api/admin/roles/g-garden/words", "memory"]);
    expect(h.calls[0]!.body).toEqual({ name: "Garden Tenders" });
    expect(h.memory[0]).toMatchObject({ target: "g-garden", changed: ["words"], approvedBy: "The lead", approvalNote: PERMISSION.approvalNote });
  });

  it("refuses words carrying powers, a never-list name, or a group carrying a never-list power, with the Yes", async () => {
    for (const [body, group] of [[{ name: "Garden Tenders", capabilities: ["event.manage"] }, GARDEN], [{ name: "Treasury Keepers" }, GARDEN], [{ name: "Garden Tenders" }, { ...GARDEN, capabilities: ["steward.veto"] }]] as const) {
      const h = holder({ pressed: "yes", group });
      const r = out(await h.call({ ...WORDS, body: { ...body, ...PERMISSION } }));
      expect(r.detail?.code, JSON.stringify(body)).toMatch(/power_door_refused|full_access_refused/);
      expect(h.yes.rows).toEqual([]);
      expect(h.calls).toEqual([]);
    }
  });

  it("is asked again when the group was renamed between the two calls", async () => {
    const h = holder({ pressed: "yes" });
    const first = out(await h.call(WORDS));
    h.state.group = { ...GARDEN, name: "Garden Crew" };
    const second = out(await h.call({ ...WORDS, confirmToken: first.confirmToken }));
    expect(second.written).toBeUndefined();
    expect(h.calls).toEqual([]);
  });
});

describe("making a group", () => {
  it("writes once the holder pressed Yes, born empty, named on the card, with the permission in the audit and the memory", async () => {
    const h = holder({ pressed: "waiting" });
    const first = out(await h.call(MAKE));
    expect(first.power).toMatchObject({ group: "Garden Keepers", adds: [] });
    expect(first.power.sentence).toContain("with no powers and nobody in it");
    expect(h.yes.detailOf(h.yes.rows[0]!.id)).toMatchObject({ power: first.power });
    // Beside the power, the card shows the one write exactly (8 Dec 2026).
    expect(h.yes.detailOf(h.yes.rows[0]!.id)?.writes).toHaveLength(1);
    h.yes.press(h.yes.rows[0]!.id, true);
    const second = out(await h.call({ ...MAKE, confirmToken: first.confirmToken }));
    expect(second.written).toBe(true);
    expect(h.order).toEqual(["audit", "dispatch POST /api/admin/roles", "memory"]);
    expect(h.calls[0]!.body).toEqual({ name: "Garden Keepers", purpose: "Tend the shared gardens and their tools." });
    expect(h.memory[0]).toMatchObject({ target: "Garden Keepers", changed: ["group"], approvedBy: "The lead", approvalNote: PERMISSION.approvalNote });
  });

  it("refuses a new group carrying powers, holders or the admin panel, or named for a never-list power, with the Yes", async () => {
    for (const body of [{ name: "Garden Keepers", purpose: "Tend the shared gardens.", holders: ["u-ana"] }, { name: "Garden Keepers", purpose: "Tend the shared gardens.", grantsAdmin: true }, { name: "Veto Keepers", purpose: "Hold the steward's veto." }]) {
      const h = holder({ pressed: "yes" });
      const r = out(await h.call({ ...MAKE, body: { ...body, ...PERMISSION } }));
      expect(r.detail?.code, JSON.stringify(body)).toMatch(/power_door_refused|full_access_refused/);
      expect(h.yes.rows).toEqual([]);
      expect(h.calls).toEqual([]);
    }
  });
});

describe("the never-list holds with the Yes and the permission", () => {
  const NEVER = ["steward.veto", "operator.secrets", "operator.accounts", "power.assign", "cash.pay", "role.pay", "token.mint", "exchange.manage", "quest.consent", "org.seatAgent", "member.erase"];

  for (const cap of NEVER) {
    it(`never gives ${cap}`, async () => {
      const h = holder({ pressed: "yes" });
      const r = out(await h.call({ ...GIVE, body: { capabilities: ["event.manage", cap], ...PERMISSION } }));
      expect(r.ok === undefined && r.detail?.code, cap).toMatch(/power_door_refused|full_access_refused/);
      expect(h.yes.rows, cap).toEqual([]);
      expect(h.calls, cap).toEqual([]);
    });
  }

  it("never touches a group that carries one, or opens the admin panel, to give or to seat", async () => {
    for (const group of [{ ...GARDEN, capabilities: ["event.manage", "steward.veto"] }, { ...GARDEN, capabilities: ["cash.pay"] }, { ...GARDEN, grantsAdmin: true }]) {
      for (const args of [GIVE, SEAT]) {
        const h = holder({ pressed: "yes", group });
        const r = out(await h.call(args));
        expect(r.detail?.code).toBe("power_door_refused");
        expect(r.error).toBe(POWER_DOOR_WORDS.carries("Garden Keepers"));
        expect(r.detail.stillAPersons).toEqual(FULL_ACCESS_KEPT);
        expect(h.calls).toEqual([]);
      }
    }
  });
});

describe("an agent account is never a holder", () => {
  it("refuses to add or take out an agent account, with the Yes and the permission", async () => {
    for (const action of ["add", "remove"]) {
      const h = holder({ pressed: "yes" });
      const r = out(await h.call({ ...SEAT, body: { userId: "u-helper", action, ...PERMISSION } }));
      expect(r.detail?.code, action).toBe("power_door_refused");
      expect(r.error, action).toBe(POWER_DOOR_WORDS.agentHolder);
      expect(h.yes.rows, action).toEqual([]);
      expect(h.calls, action).toEqual([]);
    }
  });

  it("never moves the person it acts for", async () => {
    const h = holder({ pressed: "yes", people: { "u-lead": { name: "The Lead", isAgent: false } } });
    const r = out(await h.call({ ...SEAT, body: { userId: "u-lead", ...PERMISSION } }));
    expect(r.error).toBe(POWER_DOOR_WORDS.self);
    expect(h.calls).toEqual([]);
  });
});

describe("a group that changed between the two calls", () => {
  it("is asked again, and nothing is written", async () => {
    const h = holder({ pressed: "yes" });
    const first = out(await h.call(GIVE));
    h.state.group = { ...GARDEN, capabilities: ["event.manage", "map.edit"] };
    const second = out(await h.call({ ...GIVE, confirmToken: first.confirmToken }));
    expect(second.written).toBeUndefined();
    expect(h.calls).toEqual([]);
  });

  it("refuses when the group cannot be read", async () => {
    const h = holder({ pressed: "yes", group: { ...GARDEN, found: false } });
    const r = out(await h.call(GIVE));
    expect(r.error).toBe(POWER_DOOR_WORDS.noGroup);
    expect(h.calls).toEqual([]);
  });
});

describe("any other agent", () => {
  it("is refused as before, and nothing is asked", async () => {
    for (const args of [MAKE, WORDS, GIVE, SEAT]) {
      const h = holder({ full: false });
      const r = out(await h.call(args));
      expect(["always_a_person", "not_allowed"]).toContain(r.detail?.code);
      expect(h.yes.rows).toEqual([]);
      expect(h.calls).toEqual([]);
    }
  });
});
