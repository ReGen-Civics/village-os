/**
 * Usage credits (credits lane, prototype): the doors a token that expires may and may not pass, read off the same
 * registry every surface reads. No database: a fake pool answers the registry's one SELECT, the way
 * spending.test.ts does it.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { registerToken, tokenDef } from "./ledger";
import { expiryPolicyRefusal, mayToggleTransferable, providerPayRefusal, sendRefusal } from "./spending";
import { purchaseProblem, tradingProblem } from "./exchange";

function loadRegistry(rows: Array<Record<string, unknown> & { slug: string }>): Promise<void> {
  const full = rows.map((r) => ({
    slug: r.slug,
    name: r.name ?? r.slug,
    kind: r.kind ?? "credit",
    governance: r.governance ?? "platform",
    transferable: r.transferable ? 1 : 0,
    decimals: 0,
    active: r.active === false ? 0 : 1,
    is_example: 0,
    expiry_policy: r.expiry_policy ?? null,
  }));
  const pool: any = { query: async () => [full, []] };
  return registerToken(pool, { slug: "ignored", name: "ignored", kind: "credit", governance: "platform", transferable: false });
}

describe("a token that expires", () => {
  beforeEach(async () => {
    await loadRegistry([
      { slug: "credits", name: "Village Credits", transferable: true },
      { slug: "usage", name: "Usage Credits", expiry_policy: "month_end_first_holder" },
      { slug: "usage-inactive", name: "Paused Usage", expiry_policy: "month_end_first_holder", active: false },
      { slug: "hearts", name: "Hearts", kind: "recognition" },
    ]);
  });

  it("reads its policy off the registry, and every other token reads none", () => {
    expect(tokenDef("usage")?.expiryPolicy).toBe("month_end_first_holder");
    expect(tokenDef("credits")?.expiryPolicy).toBeNull();
  });

  it("is never sent between members, and sending cannot be opened on it", () => {
    expect(sendRefusal("usage")).toMatch(/stays with the person it was given to/);
    expect(mayToggleTransferable(tokenDef("usage")!)).toMatch(/never sent between members/);
  });

  it("may be paid to a venture, and so may ordinary credits", () => {
    expect(providerPayRefusal("usage")).toBeNull();
    expect(providerPayRefusal("credits")).toBeNull();
  });

  it("still answers every other condition at a venture", () => {
    expect(providerPayRefusal("usage-inactive")).toMatch(/not in circulation/);
    expect(providerPayRefusal("hearts")).toMatch(/recognition/);
    expect(providerPayRefusal("nope")).toMatch(/not a token/);
  });

  it("is never bought or swapped", () => {
    expect(tradingProblem("usage")).toMatch(/never bought or swapped/);
    expect(purchaseProblem("usage")).toMatch(/never bought or swapped/);
    expect(tradingProblem("credits")).toBeNull();
  });

  it("refuses an unknown stored policy loudly", async () => {
    await expect(loadRegistry([{ slug: "odd", expiry_policy: "weekly" }])).rejects.toThrow(/unknown token expiry policy/);
  });

  it("may be set or cleared only while the token has never moved", () => {
    const fresh = { ...tokenDef("credits")!, transferable: false };
    expect(expiryPolicyRefusal(fresh, "month_end_first_holder", false)).toBeNull();
    expect(expiryPolicyRefusal(fresh, "month_end_first_holder", true)).toMatch(/already moved/);
    expect(expiryPolicyRefusal(tokenDef("usage")!, null, true)).toMatch(/already moved/);
    expect(expiryPolicyRefusal(tokenDef("usage")!, null, false)).toBeNull();
    // Asking for what it already is changes nothing and is never refused.
    expect(expiryPolicyRefusal(tokenDef("usage")!, "month_end_first_holder", true)).toBeNull();
  });

  it("needs sending closed first, and only a credit token can expire", () => {
    expect(expiryPolicyRefusal(tokenDef("credits")!, "month_end_first_holder", false)).toMatch(/Close sending/);
    expect(expiryPolicyRefusal(tokenDef("hearts")!, "month_end_first_holder", false)).toMatch(/Only a credit token/);
  });
});
