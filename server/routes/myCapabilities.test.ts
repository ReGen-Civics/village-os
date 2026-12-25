/**
 * `GET /api/me/capabilities`: the viewer's own keys, as the read side of the one gate answers them.
 *
 * Pinned here: a plain member gets no admin key; the live view (a request marked to read as a plain member)
 * gets a member's set even when its holder is a founder; an unmarked admin may look through every key, as
 * `mayStillSee` lets them; a seated key shows; nobody signed out is answered. No database is needed: the
 * context is the shape `capabilityCtx` builds in server/index.ts.
 */
import { describe, expect, it } from "vitest";
import { ALL_CAPABILITIES, type CapabilityCtx } from "../../shared/capabilities";
import { asPlainMemberHeaders } from "../lib/readAsMember";
import { gardenFor, heldForReading, memberCanOpen, register } from "./myCapabilities";
import { placesFor } from "../../shared/gardenPlacesFor";
import { ADMIN_PLACES } from "../../shared/adminTabs";

const ctx = (over: Partial<CapabilityCtx> = {}): CapabilityCtx => ({
  stageIndex: 0,
  stageIndexOf: () => 0,
  roleCapabilities: [],
  badgeCapabilities: [],
  badgeVoteCapabilities: [],
  badgeDenies: [],
  stageUnlockOverrides: {},
  isAdmin: false,
  isFounder: false,
  villageHeld: [],
  alignedConfidentiality: false,
  ...over,
} as CapabilityCtx);

/** The admin-only keys: what an admin may look through and a plain member, with nothing seated, may not. */
const ADMIN_KEYS = ["cash.pay", "org.seat", "quest.consent", "intake.moderate", "role.pay"] as const;

function ask(user: Record<string, unknown> | null, c: CapabilityCtx, headers: Record<string, string> = {}): Promise<{ status: number; body: any }> {
  let get: ((req: any, res: any) => Promise<unknown>) | undefined;
  register({ get: (p: string, h: any) => { if (p === "/api/me/capabilities") get = h; } } as any, {
    authedUser: (async () => user) as any,
    capabilityCtx: (async () => c) as any,
  });
  return new Promise((resolve) => {
    const res: any = {
      statusCode: 200,
      set() { return this; },
      status(code: number) { this.statusCode = code; return this; },
      json(body: unknown) { resolve({ status: this.statusCode, body }); return this; },
    };
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    void get!({ headers: lower, get: (n: string) => lower[n.toLowerCase()] }, res);
  });
}

describe("GET /api/me/capabilities", () => {
  it("gives a plain member no admin key", async () => {
    const r = await ask({ id: "m1", role: "member" }, ctx());
    expect(r.status).toBe(200);
    for (const key of ADMIN_KEYS) expect(r.body.capabilities).not.toContain(key);
  });

  it("gives the live view a member's set, even when its holder is a founder", async () => {
    const founder = { id: "f1", role: "founder" };
    const asMember = await ask({ id: "m1", role: "member" }, ctx());
    const live = await ask(founder, ctx({ isAdmin: true, isFounder: true }), asPlainMemberHeaders());
    expect(live.body.capabilities).toEqual(asMember.body.capabilities);
    for (const key of ADMIN_KEYS) expect(live.body.capabilities).not.toContain(key);
  });

  it("lets an unmarked admin look through every key, as the list routes do", async () => {
    const r = await ask({ id: "a1", role: "admin" }, ctx({ isAdmin: true }));
    expect(r.body.capabilities).toEqual([...ALL_CAPABILITIES]);
  });

  it("shows a key the member's seat carries, and only their own keys", async () => {
    const r = await ask({ id: "m2", role: "member" }, ctx({ roleCapabilities: ["quest.consent"] }));
    expect(r.body.capabilities).toContain("quest.consent");
    expect(r.body.capabilities).not.toContain("cash.pay");
    expect(Object.keys(r.body)).toEqual(["capabilities"]);
  });

  it("answers nobody signed out", async () => {
    const r = await ask(null, ctx());
    expect(r.status).toBe(401);
  });

  it("is the read side of the gate: a plain member's set never includes what a seat alone would grant", () => {
    expect(heldForReading("member", ctx(), false)).toEqual(heldForReading("founder", ctx({ isAdmin: true, isFounder: true }), true));
  });
});

describe("GET /api/me/garden: the garden for a member, from their own keys", () => {
  const onRung = (over: Partial<CapabilityCtx> = {}) => ctx({ stageIndex: 3, stageIndexOf: (id: string) => (id === "member" ? 2 : 0), ...over });

  it("a member with no power (no seat, no badge) opens the Fire alone, its door Today (the lead, 30 Nov 2026: \"Anyone should be able to open the fire\")", () => {
    const g = gardenFor("member", onRung(), false, true);
    expect(g.member).toBe(true);
    expect(g.places).toEqual(["fire"]);
    expect(g.doors).toEqual({ fire: "/admin?place=fire&view=today" });
  });

  it("THE WELCOMING ROLE'S PEOPLE see the Gate, its door the Gate's own board, beside the Fire every member opens", () => {
    const g = gardenFor("member", onRung(), false, true, { agent: false, welcoming: true });
    // The Fire opens to every member (30 Nov 2026); the Gate is the welcoming role's own.
    expect(g.places).toEqual(["fire", "gate"]);
    expect(g.doors).toEqual({ fire: "/admin?place=fire&view=today", gate: "/admin?place=gate&view=board" });
  });

  it("ANYONE SEATED IN A ROLE (the lead, 14 Dec 2026): the Gate opens to them only when the seat rule says so, never to an agent", () => {
    // `seated` is the server's one rule (server/lib/gateSeatReaders.ts): the village's dial on, a person in a live seat.
    const g = gardenFor("member", onRung({ roleCapabilities: ["cash.pay"] }), false, true, { agent: false, welcoming: false, seated: true });
    expect(g.places).toContain("gate");
    expect(g.doors.gate).toBe("/admin?place=gate&view=board");
    // CONTROL: the same seat with the rule saying no (the dial off) opens no Gate.
    expect(gardenFor("member", onRung({ roleCapabilities: ["cash.pay"] }), false, true, { agent: false, welcoming: false, seated: false }).places).not.toContain("gate");
    // An agent account never, whatever the rule said.
    expect(gardenFor("member", onRung(), false, true, { agent: true, welcoming: false, seated: true }).places).toEqual([]);
  });

  it("a holder of the Gate's power sees the Gate, and only the places their powers reach", () => {
    const g = gardenFor("member", onRung({ roleCapabilities: ["intake.moderate"] }), false, true);
    expect(g.places).toContain("gate");
    expect(g.doors.gate).toBe("/admin?place=gate&view=board");
    const held = new Set<string>(["intake.moderate"]);
    const reach = placesFor({ isAdmin: false, isFounder: false, passes: (p) => held.has(p) });
    for (const place of g.places) expect(reach.includes(place) || place === "gate", place).toBe(true);
  });

  it("Q12 (Rye, 30 Nov 2026: \"Go with the rest of your suggestions\"): each holder of the placing and people powers sees the Fire, its door Today", () => {
    for (const power of ["org.seat", "power.assign", "operator.accounts", "intake.moderate", "org.decide", "operator.config"]) {
      const g = gardenFor("member", onRung({ roleCapabilities: [power] }), false, true);
      expect(g.places, power).toContain("fire");
      expect(g.doors.fire, power).toBe("/admin?place=fire&view=today");
    }
    // Since the lead's answer of 30 Nov ("Anyone should be able to open the fire"), any member opens it; an agent
    // account holding them never does.
    expect(gardenFor("member", onRung({ roleCapabilities: ["cash.pay"] }), false, true).places).toContain("fire");
    expect(gardenFor("member", onRung({ roleCapabilities: ["org.seat", "intake.moderate"] }), false, true, { agent: true, welcoming: false }).places).toEqual([]);
  });

  it("AGENTS NEVER: an agent account seated in a role, or one of the welcoming role's people, gets no garden", () => {
    for (const who of [{ agent: true, welcoming: false }, { agent: true, welcoming: true }]) {
      expect(gardenFor("member", onRung({ roleCapabilities: ["intake.moderate", "cash.pay"] }), false, true, who)).toEqual({ on: true, member: false, places: [], doors: {} });
    }
  });

  it("a seat's key opens its places, each with a door a person without an admin sign-in can open", () => {
    const pay = gardenFor("member", onRung({ roleCapabilities: ["cash.pay"] }), false, true);
    expect(pay.places).toContain("store");
    // The Fire opens to every member through its own view inside /admin (shared/gardenOpensTo.ts); the rest through a page.
    for (const place of pay.places.filter((p) => p !== "fire")) expect(memberCanOpen(pay.doors[place]!), place).toBe(true);
    expect(pay.doors.fire).toBe("/admin?place=fire&view=today");
    expect(pay.places.length).toBeLessThan(ADMIN_PLACES.length);
    // Every open place is one the registry opens for these keys: nothing is opened that the keys do not reach.
    const held = new Set<string>(heldForReading("member", onRung({ roleCapabilities: ["cash.pay"] }), false));
    const reach = placesFor({ isAdmin: false, isFounder: false, passes: (p) => held.has(p) });
    for (const place of pay.places.filter((p) => p !== "fire")) expect(reach).toContain(place);
  });

  it("an admin's places are the registry's, with Admin's own tabs as doors; the live view reads as a plain member", () => {
    expect(gardenFor("admin", onRung({ isAdmin: true }), false, true).places).toEqual(placesFor({ isAdmin: true, isFounder: false, passes: () => true }));
    // Read as a plain member, a founder with no seat opens the Fire alone, as every member does (30 Nov 2026).
    expect(gardenFor("founder", onRung({ isAdmin: true, isFounder: true }), true, true).places).toEqual(["fire"]);
  });

  it("below the member rung says only that, and the switch is the village's", () => {
    expect(gardenFor("member", ctx({ stageIndex: 1, stageIndexOf: (id: string) => (id === "member" ? 2 : 0) }), false, true)).toEqual({ on: true, member: false, places: [], doors: {} });
    expect(gardenFor("member", onRung(), false, false).on).toBe(false);
  });

  it("a page a non-admin can open is one outside /admin or one of the three /admin pages they open today", () => {
    expect(memberCanOpen("/governance/treasury#desks")).toBe(true);
    expect(memberCanOpen("/admin/review?kind=claim")).toBe(true);
    expect(memberCanOpen("/admin")).toBe(false);
    expect(memberCanOpen("/admin/mint")).toBe(false);
    expect(memberCanOpen("/administer")).toBe(true);
  });
});
