/**
 * THE TABLE ADMIN HANDS THE GARDEN IS THE WHOLE TAB TABLE.
 *
 * tabTable.ts reads the table area by area, so that the shared chunk holding
 * it exports nothing new for the garden. These hold that the reading loses no
 * row and adds none, and that the file keeps reading it that way.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_TABS } from "@shared/adminTabs";
import { TAB_TABLE } from "./tabTable";

describe("the tab table Admin hands the garden", () => {
  it("is every row of the table, each one once, and the very same rows", () => {
    expect(TAB_TABLE.length).toBe(ADMIN_TABS.length);
    expect(new Set(TAB_TABLE).size).toBe(TAB_TABLE.length);
    for (const tab of ADMIN_TABS) expect(TAB_TABLE, tab.key).toContain(tab);
  });

  it("reads the table through the areas' lists and never imports the table itself", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "tabTable.ts"), "utf8");
    const imports = source.split(/\r?\n/).filter((l) => /^import\b/.test(l));
    expect(imports).toHaveLength(1);
    expect(imports[0]).toContain("tabsInArea");
    expect(imports[0]).not.toMatch(/\bADMIN_TABS\b|\btabEntry\b/);
    expect(imports[0]).toContain('"@/components/admin/adminAreas"');
  });
});
