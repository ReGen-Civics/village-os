/**
 * K20 (d), K21: the village's raise of the crowdpool's per-part cap is the game variable
 * `crowdpool.part_value_cap_whole`, read into every campaign as `partValueCapWhole`. Held without a database: the
 * variables cache is loaded from a stand-in pool, and the contract's own `partValueCapMinor` is asked what it makes
 * of each answer.
 */
import { afterEach, describe, expect, it } from "vitest";
import { partValueCapMinor } from "../../shared/crowdpool";
import { settings as seatSettings } from "../../shared/crowdpool/__fixtures__/campaign";
import { ringOf, validateVariable, VARIABLES_BY_KEY } from "../../shared/gameVariables";
import { loadVariables } from "../lib/variables";
import { villagePartCapWhole } from "./crowdpool";

const KEY = "crowdpool.part_value_cap_whole";
const stored = async (value: string | null) =>
  loadVariables({ query: async () => [value === null ? [] : [{ config_key: KEY, value }]] } as any);

afterEach(async () => stored(null));

describe("crowdpool.part_value_cap_whole", () => {
  it("is the village's to govern: ring open, blank by default, never negative", () => {
    const def = VARIABLES_BY_KEY[KEY];
    expect(def).toBeDefined();
    expect(ringOf(def)).toBe("open");
    expect(def.default).toBe("");
    expect(validateVariable(def, "")).toBeNull();
    expect(validateVariable(def, "2500000")).toBeNull();
    expect(validateVariable(def, "-1")).not.toBeNull();
  });

  it("blank and zero raise nothing; a figure is read as it stands", async () => {
    await stored(null);
    expect(villagePartCapWhole()).toBeNull();
    await stored("0");
    expect(villagePartCapWhole()).toBeNull();
    await stored("2500000");
    expect(villagePartCapWhole()).toBe(2_500_000);
  });

  it("raises the contract's cap above the formula, and never lowers it", async () => {
    const s = seatSettings();
    // By seats the formula is ten times the value per seat.
    const formula = partValueCapMinor({ ...s, partValueCapWhole: null });
    expect(formula).toBe(s.valuePerSeatMinor * 10);
    await stored("2500000");
    expect(partValueCapMinor({ ...s, partValueCapWhole: villagePartCapWhole() })).toBe(2_500_000_00);
    await stored("1");
    expect(partValueCapMinor({ ...s, partValueCapWhole: villagePartCapWhole() })).toBe(formula);
  });
});
