/**
 * THE REST OF THE PICTURE, held on the answers the seeded money village gave (__fixtures__/seededVillageMore.json):
 * a circle budget that runs as a cap, the Water Keeper account, Gus's redemption of 20 Credits, the account's of 10
 * Credits for $10.00, Ivy's departure, and Fay's grant of 500 Credits waiting for a second signer.
 */
import { describe, expect, it } from "vitest";
import seeded from "./__fixtures__/seededVillageMore.json";
import { morePicture, type MoreReads } from "./pictureMore";
import type { Read } from "./picture";

const at = 1_795_900_000_000;
const ok = <T,>(body: T): Read<T> => ({ phase: "ready", body, at });
const reads = (over: Partial<MoreReads> = {}): MoreReads => ({
  resources: ok(seeded.resources),
  treasuries: ok(seeded.treasuries as MoreReads["treasuries"] extends Read<infer T> ? T : never),
  accounts: ok(seeded.accounts),
  owed: ok(seeded.owed as never[]),
  redemptions: ok(seeded.redemptions),
  orgRedemptions: ok(seeded.orgRedemptions),
  exits: ok(seeded.exits),
  economy: ok(seeded.economy),
  grants: ok(seeded.grants),
  ...over,
});
const names = (s: string) => (s === "credits" ? "Village Credits" : s);

describe("the rest of the picture, on the seeded village", () => {
  it("each figure is the read's own, in its own unit", () => {
    const p = morePicture(reads(), names);
    const budget = p.holds[0].figures[0];
    expect(budget).toMatchObject({ label: "Community Life Council", detail: "cap", amounts: [{ kind: "money", minor: seeded.resources.budgets[0].amountMinor, currency: "USD" }] });
    expect(p.holds[1].figures[0]).toMatchObject({ label: "Water Keeper", amounts: [{ kind: "token", token: "credits", amount: 0 }] });
    const [members, accounts, departures] = [p.owes[1], p.owes[2], p.owes[3]];
    expect(members.figures[0]).toMatchObject({ count: 1, amounts: [{ kind: "token", token: "credits", amount: 20 }] });
    expect(accounts.figures[0]).toMatchObject({ count: 1, amounts: [{ kind: "money", minor: 1000, currency: "USD" }] });
    expect(accounts.figures[1].amounts).toEqual([{ kind: "token", token: "credits", name: "Village Credits", amount: 10 }]);
    expect(departures.figures.map((f) => [f.label, f.detail])).toEqual([["Ivy Leaver", "open"]]);
    expect(p.promised[1].figures[0]).toMatchObject({ count: 1, amounts: [{ kind: "token", token: "credits", amount: 500 }] });
  });

  it("a money ask and the credits held against it stay two lines, never added", () => {
    const p = morePicture(reads(), names);
    expect(p.owes[2].figures.map((f) => f.amounts.map((a) => a.kind))).toEqual([["money"], ["token"]]);
  });

  it("counts what there is to pay after the cash-out fee, and the whole worth when a request carries none", () => {
    const asked = seeded.orgRedemptions.waiting[0];
    const waiting = [{ ...asked, netMinor: 980 }, { ...asked, id: "ordm-2", netMinor: asked.grossMinor }, asked];
    const p = morePicture(reads({ orgRedemptions: ok({ ...seeded.orgRedemptions, waiting }) }), names);
    expect(p.owes[2].figures[0]).toMatchObject({ count: 3, amounts: [{ kind: "money", minor: 980 + 1000 + 1000, currency: "USD" }] });
  });

  it("an empty read is nothing waiting; a failed read is unknown, never zero", () => {
    const p = morePicture(reads({ grants: { phase: "failed", status: 500, message: null, at } }), names);
    expect(p.promised[1]).toMatchObject({ source: { state: "unknown" }, figures: [] });
    expect(p.owes[0].figures[0]).toMatchObject({ amounts: [], count: 0 });
  });

  it("a refused read names its power", () => {
    const p = morePicture(reads({ grants: { phase: "failed", status: 403, message: null, at }, accounts: { phase: "failed", status: 403, message: null, at } }), names);
    expect(p.promised[1].source).toMatchObject({ state: "refused", power: "token.mint" });
    expect(p.holds[1].source).toMatchObject({ state: "refused", power: "operator.config" });
  });

  it("a budget that runs as a treasury shows its balance in its token, read from the treasuries", () => {
    const id = seeded.resources.budgets[0].id;
    const p = morePicture(reads({ treasuries: ok({ treasuries: { [id]: { account: "x", balanceMinor: 15000, slug: "credits" } } }) }), names);
    expect(p.holds[0].figures[0]).toMatchObject({ detail: "balance", amounts: [{ kind: "token", token: "credits", amount: 150 }] });
  });
});
