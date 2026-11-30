/**
 * The places a tab or an act may name are written out in shared/adminTabs.ts, because that file rides a chunk every
 * member downloads and may not import the garden's art table. This holds the written list to the grounds' own list,
 * in its order, then the frame: a place added to the grounds and not here fails by name.
 */
import { describe, expect, it } from "vitest";
import { GARDEN_PLACE_KEYS } from "./gardenArt";
import { ADMIN_PLACES, ADMIN_TABS } from "./adminTabs";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

describe("the places of the garden, as the tabs name them", () => {
  it("are the grounds' places in their order, then the frame: the guide's own place is gone, her acts are in the Nest", () => {
    expect([...ADMIN_PLACES]).toEqual([...GARDEN_PLACE_KEYS, "frame"]);
    expect(ADMIN_PLACES as readonly string[]).not.toContain("guide");
  });

  it("are written out: adminTabs.ts imports nothing, so the art table never reaches the members' side", () => {
    const src = fs.readFileSync(fileURLToPath(new URL("./adminTabs.ts", import.meta.url)), "utf8");
    expect(src).not.toMatch(/^\s*import\s/m);
    expect(src).not.toMatch(/\bfrom\s+["']/);
  });

  it("puts the Village brain in the Library (the overseer, 28 Nov 2026): Scarlet's brief about the village is words", () => {
    expect(ADMIN_TABS.find((t) => t.key === "brain")?.place).toBe("library");
  });
});
