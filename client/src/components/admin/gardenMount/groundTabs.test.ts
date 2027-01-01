/**
 * NO TAB IS HOMELESS ON THE GROUNDS.
 *
 * The mount puts every existing admin tab behind one of the ten doors on the
 * grounds, as it is today. These hold the table that says which door: derived
 * from shared/adminTabs.ts, so a tab added there has a door the same day, and
 * this file fails the day one has none or a place leads nowhere.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ADMIN_PLACES, ADMIN_TABS } from "@shared/adminTabs";
import { GARDEN_MOUNTS, LEAVES_ADMIN, gardenPlaceOf } from "@shared/gardenMounts";
import { leftAdminTarget } from "@/components/admin/adminTabAliases";
import { GARDEN_DRAWS_MODULES } from "./useGardenDial";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { navGroups, type NavGroup } from "@/components/admin/adminNavGroups";
import { DOOR_NEVER_OPENS, DOOR_PAGE, REGISTERED_FIRST, GROUND_FIRST, GROUND_LEADS, tabOfDoor, firstOnGround, groundOf, groundOfTab, rowsOnGround, tabsOnGround } from "./groundTabs";
import { i18n } from "@lingui/core";
i18n.load("en", {});
i18n.activate("en"); // navGroups() and the admin helpers say their words through Lingui

const GROUNDS = GARDEN_PLACE_KEYS as readonly string[];

describe("every admin tab has a door on the grounds", () => {
  it("each tab opens in exactly one of the ten places", () => {
    expect(ADMIN_TABS.length).toBeGreaterThan(60);
    for (const tab of ADMIN_TABS) {
      const ground = groundOfTab(ADMIN_TABS, tab.key);
      expect(ground, tab.key).not.toBeNull();
      expect(GROUNDS, tab.key).toContain(ground);
    }
    // Behind the ten doors, taken together, is every tab once: none left out and none behind two.
    const behind = GARDEN_PLACE_KEYS.flatMap((g) => tabsOnGround(ADMIN_TABS, g).map((t) => t.key));
    expect(behind.slice().sort()).toEqual(ADMIN_TABS.filter((t) => !t.sameAs).map((t) => t.key).sort());
    expect(new Set(behind).size).toBe(behind.length);
  });

  it("the guide's acts are listed at the Macaw Nest, where Scarlet lives, and the Village brain at the Library", () => {
    for (const place of ADMIN_PLACES) expect(GROUNDS, place).toContain(groundOf(place));
    // "guide" is no longer a place in the table: its acts are the Macaw Nest's own.
    expect((ADMIN_PLACES as readonly string[]).includes("guide")).toBe(false);
    expect(groundOf("frame")).toBe("fire");
    expect(groundOf("store")).toBe("store");
    // Rye, 28 Nov 2026: the brain's one home is the Library; the Nest shows a door to it.
    expect(groundOfTab(ADMIN_TABS, "brain")).toBe("library");
  });

  it("imports the tab table's types only, so the garden's chunk adds no importer to it", () => {
    // A runtime import here moved the admin tab table into a chunk that loads at boot on every route.
    const source = fs.readFileSync(path.resolve(__dirname, "groundTabs.ts"), "utf8");
    const shell = fs.readFileSync(path.resolve(__dirname, "AdminGardenShell.tsx"), "utf8");
    for (const code of [source, shell]) {
      const imports = code.split(/\r?\n/).filter((l) => /^import\b/.test(l) && /@shared\/adminTabs|adminAreas|launchBanner/.test(l));
      for (const line of imports) expect(line, line).toMatch(/^import type\b/);
    }
  });

  it("a word that is no tab's key has no door", () => {
    expect(groundOfTab(ADMIN_TABS, "constructor")).toBeNull();
    expect(groundOfTab(ADMIN_TABS, "")).toBeNull();
    expect(groundOfTab(ADMIN_TABS, "no-such-tab")).toBeNull();
  });

  it("no place is a dead end: it holds a tab, or it says where it leads", () => {
    for (const ground of GARDEN_PLACE_KEYS) {
      const leads = GROUND_LEADS[ground];
      // The Macaw Nest and the Sun Watchtower hold only views of their own (nest/place.ts, watchtower/place.ts), never an old tab.
      expect(tabsOnGround(ADMIN_TABS, ground).length > 0 || typeof leads === "string" || ground === "nest" || ground === "watchtower", ground).toBe(true);
    }
    // The Ceiba is the road to launch, on its own page until the road is mounted.
    expect(tabsOnGround(ADMIN_TABS, "ceiba")).toEqual([]);
    expect(GROUND_LEADS.ceiba).toBe("/journey-to-launch");
  });
});

describe("what a person sees behind a door is the menu's own rows", () => {
  const menu = (setupComplete: boolean) => navGroups(setupComplete);

  it("every row the menu shows is behind exactly one door, so nothing the rail reaches is lost", () => {
    for (const groups of [menu(false), menu(true)]) {
      const shown = Array.from(new Set(groups.flatMap((g) => g.items.map((i) => i.key))));
      const behind = GARDEN_PLACE_KEYS.flatMap((g) => rowsOnGround(ADMIN_TABS, g, groups).map((i) => i.key));
      expect(behind.slice().sort()).toEqual(shown.slice().sort());
      expect(new Set(behind).size).toBe(behind.length);
    }
  });

  it("a row the menu hides is hidden behind its door too, and a door with nothing to open says so", () => {
    const all = menu(true);
    const withoutLedger: NavGroup[] = all.map((g) => ({ ...g, items: g.items.filter((i) => i.key !== "ledger") }));
    expect(rowsOnGround(ADMIN_TABS, "store", all).map((i) => i.key)).toContain("ledger");
    expect(rowsOnGround(ADMIN_TABS, "store", withoutLedger).map((i) => i.key)).not.toContain("ledger");
    // The Store names its door's page (GROUND_FIRST): what waits there, never the menu's first row.
    expect(firstOnGround(ADMIN_TABS, "store", all)).toBe(DOOR_PAGE.store);
    expect(firstOnGround(ADMIN_TABS, "store", [])).toBeNull();
    expect(firstOnGround(ADMIN_TABS, "ceiba", all)).toBeNull();
  });

  it("keeps the menu's order and the menu's own words", () => {
    const all = menu(true);
    const order = all.flatMap((g) => g.items.map((i) => i.key));
    for (const ground of GARDEN_PLACE_KEYS) {
      const rows = rowsOnGround(ADMIN_TABS, ground, all);
      expect(rows.map((r) => order.indexOf(r.key)), ground).toEqual(rows.map((r) => order.indexOf(r.key)).slice().sort((a, b) => a - b));
      for (const r of rows) expect(all.flatMap((g) => g.items).find((i) => i.key === r.key)?.label, r.key).toBe(r.label);
    }
  });
});

describe("what the garden declares it mounts (shared/gardenMounts.ts) is what the mount opens", () => {
  it("every tab declared in a place opens in that place, and that place is the tab's own", () => {
    let named = 0;
    for (const m of GARDEN_MOUNTS) {
      for (const key of m.tabs) {
        named += 1;
        expect(groundOfTab(ADMIN_TABS, key), key).toBe(m.place);
        expect(ADMIN_TABS.find((t) => t.key === key)?.place, key).toBe(m.place);
        // It really opens inside Admin: no redirect takes its address away.
        expect(leftAdminTarget(key), key).toBeNull();
      }
    }
    expect(named).toBeGreaterThan(60);
  });

  it("names every tab the mount opens in its own place, and leaves out only what does not open there", () => {
    for (const tab of ADMIN_TABS) {
      const declared = gardenPlaceOf({ tab: tab.key });
      const ownGround = (GARDEN_PLACE_KEYS as readonly string[]).includes(tab.place);
      if (tab.sameAs || !ownGround || LEAVES_ADMIN.includes(tab.key)) expect(declared, tab.key).toBeNull();
      else expect(declared, tab.key).toBe(tab.place);
    }
  });

  it("the tabs that leave Admin are the ones Admin sends away", () => {
    // The Module Library's tab opens the library itself (Admin.tsx's redirect), so it is never inside a place.
    // The Greenhouse draws the Module Library in place (GARDEN_DRAWS_MODULES), so no tab leaves the garden.
    expect(LEAVES_ADMIN).toEqual([]);
  });
});

describe("the page a door opens", () => {
  it("a place's named page is a tab of that place, and the door opens it when the person may", () => {
    const all = navGroups(true);
    for (const [ground, key] of Object.entries(DOOR_PAGE)) {
      expect(groundOfTab(ADMIN_TABS, key!), key).toBe(ground);
      expect(firstOnGround(ADMIN_TABS, ground as never, all), ground).toBe(key);
    }
    // Not shown to this person: the door opens the first page they may open instead.
    const without = all.map((g) => ({ ...g, items: g.items.filter((i) => i.key !== DOOR_PAGE.hall) }));
    expect(firstOnGround(ADMIN_TABS, "hall", without)).toBe(rowsOnGround(ADMIN_TABS, "hall", without)[0]?.key ?? null);
  });
});

describe("a door never leaves the garden, and a lit door opens on its waiting work", () => {
  it("the tabs a door never opens are exactly those whose address leaves Admin", () => {
    expect([...DOOR_NEVER_OPENS].sort()).toEqual([...LEAVES_ADMIN].sort());
  });

  it("the Greenhouse's door opens a page inside the garden, whatever the menu shows first", () => {
    const all = navGroups(true);
    // The Greenhouse's own door.ts names the Module Library's tab, which in the garden draws the Greenhouse in place
    // (greenhouse/greenhouseAddress.ts) and never leaves for /modules; without that registration the door never opens it.
    if (REGISTERED_FIRST.greenhouse === "modules") expect(firstOnGround(ADMIN_TABS, "greenhouse", all)).toBe("modules");
    else expect(firstOnGround(ADMIN_TABS, "greenhouse", all)).not.toBe("modules");
    const onlyLibraryFirst = all.map((g) => ({ ...g, items: g.items.filter((i) => i.key !== DOOR_PAGE.greenhouse) }));
    expect(firstOnGround(ADMIN_TABS, "greenhouse", onlyLibraryFirst)).not.toBe("modules");
  });

  it("every place names a page of its own for its door", () => {
    for (const ground of GARDEN_PLACE_KEYS) if (ground !== "ceiba" && ground !== "nest" && ground !== "watchtower") expect(GROUND_FIRST[ground], ground).toBeTruthy();
  });

  it("a waiting decision's page opens when it is a tab of the place the person may open, old keys settled", () => {
    const all = navGroups(true);
    const settle = (k: string) => (k === "forum-moderation" ? "reports" : k);
    // Feedback and reports moved to the Fire (rooms audit, 1 Dec 2026): an old key settles to Reports in the Fire, and no longer opens in the Hall.
    expect(tabOfDoor("/admin?tab=forum-moderation", "fire", ADMIN_TABS, all, settle)).toBe("reports");
    expect(tabOfDoor("/admin?tab=forum-moderation", "hall", ADMIN_TABS, all, settle)).toBeNull();
    // All forms moved to the Fire too (rooms audit, 1 Dec 2026).
    expect(tabOfDoor("/admin?tab=submissions#x", "fire", ADMIN_TABS, all, settle)).toBe("submissions");
    expect(tabOfDoor("/admin?tab=submissions#x", "hall", ADMIN_TABS, all, settle)).toBeNull();
    expect(tabOfDoor("/admin?tab=drafts", "hall", ADMIN_TABS, all, settle)).toBe("drafts");
    // Another place's tab, a page outside Admin, and a tab this person is not shown all open nothing here.
    expect(tabOfDoor("/admin?tab=ledger", "hall", ADMIN_TABS, all, settle)).toBeNull();
    expect(tabOfDoor("/review", "hall", ADMIN_TABS, all, settle)).toBeNull();
    expect(tabOfDoor("/admin?tab=reports", "fire", ADMIN_TABS, [], settle)).toBeNull();
  });
});

describe("a place's builder names its door's page from its own folder (door.ts)", () => {
  it("every registered page is a tab of that place, and wins over the interim one", () => {
    for (const [ground, key] of Object.entries(REGISTERED_FIRST)) {
      expect(GARDEN_PLACE_KEYS as readonly string[], ground).toContain(ground);
      expect(groundOfTab(ADMIN_TABS, key!), `${ground}/door.ts names ${key}`).toBe(ground);
      expect(DOOR_PAGE[ground as never]).toBe(key);
    }
    for (const [ground, key] of Object.entries(DOOR_PAGE)) expect(groundOfTab(ADMIN_TABS, key!), `${ground} opens ${key}`).toBe(ground);
  });
});

describe("the Module Library's address and the garden agree", () => {
  it("the garden draws the Module Library in place exactly when its address no longer leaves Admin", () => {
    expect(GARDEN_DRAWS_MODULES).toBe(!LEAVES_ADMIN.includes("modules"));
  });
});
