/**
 * THE SAME APPLICATION SENT AGAIN, role by role (shared/applicationAgain.ts): only the role already waiting is left
 * out, a full proposal is kept beside the conversation it follows, and each role that stays keeps its own terms.
 */
import { describe, expect, it } from "vitest";
import { alreadyWaiting, forRolesOnly } from "./applicationAgain";
import { openBodyOf, roleTermsOf, type OpenProposalBody } from "./openProposals";

const named = (...ids: string[]) => ids.map((roleId) => ({ roleId, note: "" }));

describe("which roles are already waiting", () => {
  it("the same role sent again is, and another role is not", () => {
    expect(alreadyWaiting([{ roles: named("a") }], { roles: named("a") })).toEqual(["a"]);
    expect(alreadyWaiting([{ roles: named("a") }], { roles: named("b") })).toEqual([]);
  });

  it("only the shared role is, when a new application names another as well", () => {
    expect(alreadyWaiting([{ roles: named("a") }], { roles: named("b", "a") })).toEqual(["a"]);
    expect(alreadyWaiting([{ roles: named("a") }, { roles: named("c") }], { roles: named("a", "b", "c") })).toEqual(["a", "c"]);
  });

  it("a conversation waiting does not stand in for the full proposal, and covers only another conversation", () => {
    const talk = { kind: "conversation" as const, roles: named("a") };
    expect(alreadyWaiting([talk], { roles: named("a") })).toEqual([]);
    expect(alreadyWaiting([talk], talk)).toEqual(["a"]);
    expect(alreadyWaiting([{ roles: named("a") }], talk)).toEqual(["a"]);
  });
});

describe("an application kept for the roles not already waiting", () => {
  const ask = (monthly: number) => ({ kind: "amount" as const, monthly });
  const body = openBodyOf({
    roles: [
      { roleId: "a", note: "", commitmentPct: 30, payAsk: ask(300) },
      { roleId: "b", note: "What I bring", commitmentPct: 60, payAsk: ask(600) },
      { roleId: "c", note: "", commitmentPct: 10 },
    ],
    why: "Why me",
    aim: "My aim",
    payAsk: ask(300),
    pieceSuggestions: [
      { roleId: "a", piece: "purpose", kind: "change", text: "For a" },
      { roleId: "b", piece: "purpose", kind: "change", text: "For b" },
    ],
    card: {
      roles: [{ roleId: "a", moves: [], firstMoon: [] }, { roleId: "b", moves: [], firstMoon: [] }],
      serves: [{ goalId: "g", how: "", roleId: "a" }, { goalId: "g", how: "", roleId: "b" }, { goalId: "h", how: "" }],
      hours: "",
      commitmentPct: 30,
      agreed: { loveLetter: false, nda: true },
    },
  });
  const termsOf = (b: OpenProposalBody) => roleTermsOf(openBodyOf(JSON.parse(JSON.stringify(b)))).map((t) => [t.roleId, t.commitmentPct, t.payAsk]);

  it("keeps each role's own terms when the first role is left out", () => {
    const was = termsOf(body);
    expect(was).toHaveLength(3);
    expect(termsOf(forRolesOnly(body, ["a"]))).toEqual(was.slice(1));
    expect(termsOf(forRolesOnly(body, ["a", "c"]))).toEqual([was[1]]);
    expect(termsOf(forRolesOnly(body, ["a", "b"]))).toEqual([was[2]]);
    expect(termsOf(forRolesOnly(body, ["b"]))).toEqual([was[0], was[2]]);
  });

  it("a role left alone carries its terms where a one-role proposal keeps them", () => {
    const one = forRolesOnly(body, ["a", "c"]);
    expect(one.roles).toEqual([{ roleId: "b", note: "What I bring" }]);
    expect(one.card?.commitmentPct).toBe(60);
    expect(one.payAsk).toMatchObject({ monthly: 600 });
    expect(one.why).toBe("Why me");
  });

  it("takes the left-out role off the card and the suggestions, and nothing else", () => {
    const one = forRolesOnly(body, ["a"]);
    expect(one.card?.roles.map((r) => r.roleId)).toEqual(["b"]);
    expect(one.card?.serves.map((s) => s.roleId ?? null)).toEqual(["b", null]);
    expect(one.pieceSuggestions?.every((p) => p.roleId === "b") ?? true).toBe(true);
    expect(forRolesOnly(body, [])).toBe(body);
  });

  it("moves what the person will deliver, and the goals it serves, to the role that stays, as the form files them under the first", () => {
    const items = [{ quest: "Open the garden gate", doneWhen: "It opens" }, { quest: "Write the plan", doneWhen: "It is read" }];
    const sent = openBodyOf({
      ...JSON.parse(JSON.stringify(body)),
      card: { ...body.card, roles: [{ roleId: "a", moves: [], firstMoon: items }], serves: [{ goalId: "g", how: "By hand", roleId: "a" }, { goalId: "h", how: "", roleId: "a" }] },
    });
    const filed = sent.card!.roles[0].firstMoon;
    expect(filed).toHaveLength(2);
    for (const [without, first] of [[["a"], "b"], [["a", "b"], "c"]] as const) {
      const one = forRolesOnly(sent, without);
      expect(one.card!.roles).toEqual([{ roleId: first, moves: [], firstMoon: filed }]);
      expect(one.card!.serves.map((s) => [s.goalId, s.how, s.roleId])).toEqual([["g", "By hand", first], ["h", "", first]]);
    }
    expect(forRolesOnly(sent, ["b"]).card, "the first role stays, and keeps its own").toEqual(sent.card);
  });

  it("without a card, the role left alone still says its commitment", () => {
    const { card: _card, ...bare } = body;
    expect(termsOf(forRolesOnly(bare, ["a", "c"]))[0].slice(0, 2)).toEqual(["b", 60]);
  });
});
