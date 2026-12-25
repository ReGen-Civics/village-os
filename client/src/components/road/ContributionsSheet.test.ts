import { describe, expect, it } from "vitest";
import type { ContributionLine } from "@shared/launchContributions";
import { readSheet, writeSheet } from "./ContributionsPanel";

const line = (over: Partial<ContributionLine>): ContributionLine => ({
  id: "1", userId: "u", name: "Ana", handle: "ana", tokenSlug: "credits", tokenName: "Credits", kind: "other",
  total: 40, given: 5, amount: 35, held: 0, reason: "Built the water line.", enteredBy: "Ren", changedBy: "", revision: 1,
  state: "before", why: null, waitingMoon: 0, waitingMint: 0, mine: false, founder: false, mintCanHelp: false,
  ...over,
});

describe("the sheet of what people gave before", () => {
  it("reads back what it saved, a comma and a quote inside a cell included", () => {
    const rows = readSheet(writeSheet([line({ reason: 'Stone, "dry" wall' })]));
    expect(rows).toEqual([expect.objectContaining({ token: "credits", amount: "40", given: "5", reason: 'Stone, "dry" wall' })]);
  });

  it("reads a sheet separated by semicolons or tabs", () => {
    for (const sep of [";", "\t"]) {
      expect(readSheet(["member", "token", "amount"].join(sep) + "\n" + ["ana", "credits", "1250,50"].join(sep))).toEqual([expect.objectContaining({ member: "ana", amount: "1250,50" })]);
    }
  });

  it("never saves a cell a spreadsheet would run as a formula", () => {
    expect(writeSheet([line({ reason: "=1+1" })])).not.toMatch(/(^|,|")=1\+1/);
  });
});
