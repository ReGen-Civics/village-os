/**
 * EVERY ENTRY OF THE MENU HAS ITS GLYPH (the lead, 27 Nov 2026: "getting each of the pages their own Menu icon
 * too"). Every link of the menu tree (config/nav.ts, the groups and the account menu) draws one, from the set by
 * its address or from its own `icon`; every folder name has one, and every group a glyph key the set answers.
 */
import { describe, expect, it } from "vitest";
import { ACCOUNT_MENU, NAV, isGroup, type NavLink } from "./nav";
import { ROUTE_ICON_SET } from "./routeIconSet";

const links: NavLink[] = [...NAV.flatMap((e) => (isGroup(e) ? [...e.items] : [e])), ...ACCOUNT_MENU];

describe("the menu's glyphs", () => {
  it("draws one for every link in the menu", () => {
    const bare = links.filter((l) => !ROUTE_ICON_SET[l.href] && !l.icon).map((l) => `${l.label} ${l.href}`);
    expect(bare).toEqual([]);
  });

  it("draws one for every folder", () => {
    const folders = [...new Set(links.map((l) => l.sub).filter((s): s is string => !!s))];
    expect(folders.length).toBeGreaterThan(5);
    expect(folders.filter((f) => !ROUTE_ICON_SET[`folder:${f}`])).toEqual([]);
  });

  it("gives every group a glyph key the set answers", () => {
    const groups = NAV.filter(isGroup);
    expect(groups.length).toBeGreaterThan(0);
    for (const g of groups) {
      expect(g.glyph, g.label).toBeTruthy();
      expect(ROUTE_ICON_SET[`group:${g.glyph}`], g.label).toBeTruthy();
    }
  });

  it("keeps no glyph for a page the menu no longer has (Your First Walk is gone)", () => {
    expect(ROUTE_ICON_SET["/first-walk"]).toBeUndefined();
  });
});
