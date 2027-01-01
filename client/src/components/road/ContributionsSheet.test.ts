import { describe, expect, it } from "vitest";
import type { ContributionLine } from "@shared/launchContributions";
import { readSheetRows, writeSheet } from "./ContributionsSheet";

const readSheet = (text: string) => readSheetRows(text).map((r) => r.cells);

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

  it("knows a row by the number a spreadsheet shows beside it, an empty line and a line break inside a cell counted as it counts them", () => {
    const text = '\uFEFFMember,Token,Amount,Reason\r\nana,credits,1,"Dug the well,\nand lined it"\r\n\r\nbo,credits,2,Cooked.\r\n';
    expect(readSheetRows(text)).toEqual([
      { at: 2, cells: { member: "ana", token: "credits", amount: "1", reason: "Dug the well,\nand lined it" } },
      { at: 4, cells: { member: "bo", token: "credits", amount: "2", reason: "Cooked." } },
    ]);
    expect(readSheetRows("")).toEqual([]);
    expect(readSheetRows("member;token\n;\n")).toEqual([]);
  });

  it("saves a sheet with nothing but its column names while nobody is listed, to be filled in", () => {
    expect(writeSheet([])).toBe("member,token,amount,given,kind,reason");
  });

  it("reads a reason that starts like a formula back as it was written, so saving a sheet changes no line", () => {
    const reason = "- dug the well";
    expect(writeSheet([line({ reason })])).toContain("'- dug the well");
    expect(readSheet(writeSheet([line({ reason })]))[0].reason).toBe(reason);
  });

  it("never saves a cell a spreadsheet would run as a formula", () => {
    expect(writeSheet([line({ reason: "=1+1" })])).not.toMatch(/(^|,|")=1\+1/);
  });
});
