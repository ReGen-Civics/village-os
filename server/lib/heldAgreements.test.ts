/** One proposal is about one agreement (server/lib/heldAgreements.ts). The pay of two is never laid over each other. */
import { describe, expect, it } from "vitest";
import { emptyBody, type ProposalBody } from "../../shared/roleProposals";
import type { SeatSettings } from "../../shared/seatSettings";
import type { StoredApplication } from "../repos/seatApplications";
import { heldAgreements, nextAgreement, onOneAgreement, sameTerms, type HeldAgreement } from "./heldAgreements";

const pay = (amountMinor: number): SeatSettings => ({ v: 1, pay: { kind: "fixed", currency: "XTS", amountMinor, per: "moon" } }) as SeatSettings;
const KITCHEN = pay(800_00);
const GATE: SeatSettings = { v: 1, clocks: { commitmentPct: 50 } };
const as = (s: SeatSettings) => s;
const app = (id: string, settings: unknown, day: number, over: Partial<StoredApplication> = {}) =>
  ({ id, status: "adopted", settings, decidedAt: new Date(Date.UTC(2027, 7, day)), createdAt: new Date(Date.UTC(2027, 7, 1)), ...over }) as unknown as StoredApplication;
const none = new Set<string>();

describe("what somebody holds, by agreement", () => {
  it("keeps the newest agreement first, with its own roles and terms, and roles seated without one last", () => {
    const live = [
      { orgRoleId: "bell" },
      { orgRoleId: "kitchen", applicationId: "sa-old" },
      { orgRoleId: "gate", applicationId: "sa-new" },
      { orgRoleId: "path", applicationId: "sa-new" },
      { orgRoleId: "seat", applicationId: "sa-gone" },
    ];
    const held = heldAgreements(live, [app("sa-old", KITCHEN, 3), app("sa-new", GATE, 20), app("sa-gone", KITCHEN, 25, { status: "withdrawn" } as never)]);
    expect(held).toEqual([
      { applicationId: "sa-new", roleIds: ["gate", "path"], settings: GATE },
      { applicationId: "sa-old", roleIds: ["kitchen"], settings: KITCHEN },
      { applicationId: null, roleIds: ["bell", "seat"], settings: { v: 1 } },
    ]);
  });

  it("reads terms it cannot make out as none, and never as somebody else's", () => {
    const [h] = heldAgreements([{ orgRoleId: "kitchen", applicationId: "sa-1" }], [app("sa-1", { v: 9 }, 3)]);
    expect(h!.settings).toBeNull();
    expect(sameTerms({ v: 1 }, h!, as)).toBe(false);
  });

  it("goes on to the next agreement once a role is asked for", () => {
    const held: HeldAgreement[] = [
      { applicationId: "sa-new", roleIds: ["gate"], settings: GATE },
      { applicationId: "sa-old", roleIds: ["kitchen", "path"], settings: KITCHEN },
    ];
    expect(nextAgreement(held, none)).toMatchObject({ applicationId: "sa-new" });
    expect(nextAgreement(held, new Set(["gate"]))).toEqual({ applicationId: "sa-old", roleIds: ["kitchen", "path"], settings: KITCHEN });
    expect(nextAgreement(held, new Set(["gate", "path"]))?.roleIds).toEqual(["kitchen"]);
    expect(nextAgreement(held, new Set(["gate", "path", "kitchen"]))).toBeNull();
  });
});

describe("a draft from before a proposal kept to one agreement", () => {
  const held: HeldAgreement[] = [
    { applicationId: "sa-new", roleIds: ["gate"], settings: GATE },
    { applicationId: "sa-old", roleIds: ["kitchen"], settings: KITCHEN },
  ];
  const draft = (roles: Array<string | [string, Record<string, string>]>, settings: SeatSettings, over: Partial<ProposalBody> = {}): ProposalBody => ({
    ...emptyBody(),
    roles: roles.map((r) => (typeof r === "string" ? { roleId: r, words: {}, reviewOn: null } : { roleId: r[0], words: r[1], reviewOn: null })),
    settings,
    season: { ...emptyBody().season, aim: "Every meal from our own land." },
    ...over,
  });
  const after = (b: ProposalBody, asked: ReadonlySet<string> = none) => {
    const out = onOneAgreement(b, held, asked, as);
    expect(out.season).toEqual(b.season);
    return { roles: out.roles.map((r) => r.roleId), settings: out.settings };
  };

  it("goes back to the newest agreement, with that one's terms", () => {
    expect(after(draft(["kitchen", "gate"], GATE))).toEqual({ roles: ["gate"], settings: GATE });
  });

  it("gives a role its own terms back where another role's were left on it", () => {
    // The gate was asked for elsewhere and taken off: the kitchen stood there at the gate's terms, unpaid.
    expect(after(draft(["kitchen"], GATE), new Set(["gate"]))).toEqual({ roles: ["kitchen"], settings: KITCHEN });
    expect(after(draft(["kitchen", "gate"], GATE), new Set(["gate"]))).toEqual({ roles: ["kitchen"], settings: KITCHEN });
  });

  it("keeps the role whose words they have changed, so nothing they typed is lost", () => {
    const aim = { aim: "Nobody leaves hungry." };
    expect(after(draft([["kitchen", aim], "gate"], GATE))).toEqual({ roles: ["kitchen"], settings: KITCHEN });
    // Words changed on both: they are writing one proposal for the two, and it stays theirs.
    expect(after(draft([["kitchen", aim], ["gate", aim]], GATE))).toEqual({ roles: ["kitchen", "gate"], settings: GATE });
  });

  it.each([
    ["the role's own terms", draft(["kitchen"], KITCHEN)],
    ["terms written by hand", draft(["kitchen", "gate"], pay(650_00))],
    ["a role they do not hold", draft(["kitchen", "gate", "orchard"], GATE)],
    ["a new role", draft(["kitchen", "gate"], GATE, { newRoles: [{ id: "role-1", circleId: "c", seats: 1, words: { name: "Seed saver" }, reviewOn: null }] })],
    ["no role yet", draft([], { v: 1 })],
  ])("CONTROL: leaves %s alone", (_what, b) => {
    expect(onOneAgreement(b, held, none, as)).toBe(b);
  });
});
