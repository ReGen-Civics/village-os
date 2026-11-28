/**
 * The page's answer to "where is this dial changed" is the registry's (`dialHome`, shared/adminActs/derived.ts), for
 * every dial, so Game Mechanics' search and Ctrl K never send one dial to two places.
 */
import { describe, expect, it } from "vitest";
import { dialHomeOf, proposesInstead } from "./dialDoors";
import { dialHome } from "@shared/adminActs/derived";
import { VARIABLES } from "@shared/gameVariables";
import { MODULES, modulesOwning } from "@shared/modules";

const modules = MODULES.map((m) => ({ id: m.id, name: m.name, core: !!m.core }));

describe("dialHomeOf", () => {
  it("names the same place as the registry for every dial", () => {
    const differ = VARIABLES.filter((v) => (dialHomeOf(v.key, modulesOwning(v.key), modules)?.href ?? undefined) !== dialHome(v.key)).map((v) => v.key);
    expect(differ).toEqual([]);
  });

  it("reads propose instead only from the flag the dial write sets", () => {
    expect(proposesInstead({ error: "x", proposeInstead: true })).toBe(true);
    expect(proposesInstead({ error: "Raise it as a proposal." })).toBe(false);
    expect(proposesInstead(null)).toBe(false);
  });
});
