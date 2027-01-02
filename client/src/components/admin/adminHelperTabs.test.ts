/**
 * THE GUIDE'S MAP OF ADMIN NAMES THE BUILDINGS (23 Dec 2026). She answers "where do I find this?" from the pages this file
 * sends, and used to send the old side menu's group titles, which nobody can see any more.
 */
import { describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { ADMIN_TABS } from "@shared/adminTabs";
import { tabsFromGroups } from "./adminHelperTabs";
import { navGroups } from "./adminNavGroups";
import "./dock/buildingNames";
import { GARDEN_PLACES } from "./garden/places";

i18n.load("en", {});
i18n.activate("en");

describe("the pages the guide is told of", () => {
  it("each stands under the name of the building it is in, as the map names it", () => {
    const told = tabsFromGroups(navGroups(true));
    expect(told.length).toBeGreaterThan(40);
    const titles = new Set(navGroups(true).map((g) => g.title));
    for (const page of told) {
      const place = ADMIN_TABS.find((t) => t.key === page.key)!.place as keyof typeof GARDEN_PLACES;
      expect(page.group, page.key).toBe(i18n._(GARDEN_PLACES[place].name));
      expect(titles.has(page.group), page.key).toBe(false);
    }
    expect(told.find((p) => p.key === "players")?.group).toBe("The Hall");
  });
});
