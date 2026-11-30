/**
 * THE DOCK'S OLD SAVED VALUES (platform.admin_guide_dock, a choice since #1978: auto | true | false).
 * A village that saved On or Off when the dial was a boolean holds "1" or "0". A saved choice wins, so the server's
 * rule reads them as On and Off, and the variables list the admin form reads says "true" or "false" for them.
 */
import { describe, expect, it } from "vitest";
import type { Pool } from "mysql2/promise";
import { guideDockOn } from "../../shared/adminHelper";
import { parseVariable, VARIABLES_BY_KEY } from "../../shared/gameVariables";
import { legacyChoice } from "../../shared/choiceValue";
import { allVariables, loadVariables, stringVar } from "./variables";

const KEY = "platform.admin_guide_dock";
const poolHolding = (value: string | null) =>
  ({ async query() { return [value === null ? [] : [{ config_key: KEY, value }], []]; } }) as unknown as Pool;
const formValue = () => allVariables().find((v) => v.key === KEY)?.value;

describe("the guide dock rule reads a saved choice, old spellings included", () => {
  it('"1" reads on, with or without the village\'s own key', () => {
    expect(guideDockOn("1", true)).toBe(true);
    expect(guideDockOn("1", false)).toBe(true);
  });
  it('"0" reads off, even with the village\'s own key', () => {
    expect(guideDockOn("0", true)).toBe(false);
    expect(guideDockOn("0", false)).toBe(false);
  });
  it("booleans and TRUE/FALSE strings read as the choice they name", () => {
    expect(guideDockOn(true, false)).toBe(true);
    expect(guideDockOn(false, true)).toBe(false);
    expect(guideDockOn("TRUE", false)).toBe(true);
    expect(guideDockOn("False", true)).toBe(false);
  });
  it('"auto" and a missing value still follow the key rule', () => {
    for (const saved of ["auto", "", undefined, null]) {
      expect(guideDockOn(saved, true)).toBe(true);
      expect(guideDockOn(saved, false)).toBe(false);
    }
  });
});

describe("the dial's own read and the admin form agree with the rule", () => {
  const def = VARIABLES_BY_KEY[KEY];
  it("parseVariable and legacyChoice name the choice", () => {
    expect(parseVariable(def, "1")).toBe("true");
    expect(parseVariable(def, "0")).toBe("false");
    expect(parseVariable(def, "auto")).toBe("auto");
    expect(legacyChoice(def.choices, "0")).toBe("false");
    expect(legacyChoice([{ value: "1" }, { value: "0" }], "1")).toBe("1");
  });
  it('a stored "1" or "0" is listed as On or Off for the form, and read so by the server', async () => {
    await loadVariables(poolHolding("1"));
    expect(formValue()).toBe("true");
    expect(stringVar(KEY)).toBe("true");
    await loadVariables(poolHolding("0"));
    expect(formValue()).toBe("false");
    expect(stringVar(KEY)).toBe("false");
  });
  it("auto and a missing row stay automatic", async () => {
    await loadVariables(poolHolding("auto"));
    expect(formValue()).toBe("auto");
    await loadVariables(poolHolding(null));
    expect(formValue()).toBe("auto");
  });
});
