/**
 * 6B STEP 7: EVERYTHING THAT NAMES A PLACE says where things live after the regroup.
 *
 * Rye, 29 Nov 2026, answering the regroup's second reading ("yes"): the Fire's plaque says "What needs you, and what
 * was decided". The Gate's says "Everyone proposing to join or work with the village", the newer line the lead
 * accepted on 30 Nov with the merged Gate board plan ("Yes love all your suggestions"). The Hall's ("People, roles and powers") waits for the lead,
 * so it is not held here. A module's work is named in the place that holds it now.
 */
import { describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { GARDEN_PLACES } from "./places";
import { PLACE as FIRE } from "../fire/place";
import { PLACE as GATE } from "../gate/place";
import { MODULE_PLACE } from "../greenhouse/leafDoors";

i18n.loadAndActivate({ locale: "en", messages: {} });
const words = (d: unknown) => (typeof d === "string" ? d : i18n._(d as Parameters<typeof i18n._>[0]));

describe("the places' own words after the regroup", () => {
  it("the Fire's and the Gate's plaques say Rye's lines, on the map and on the place alike", () => {
    expect(words(GARDEN_PLACES.fire.holds)).toBe("What needs you, and what was decided");
    expect(words(FIRE.subtitle)).toBe("What needs you, and what was decided");
    expect(words(GARDEN_PLACES.gate.holds)).toBe("Everyone proposing to join or work with the village");
    expect(words(GATE.subtitle)).toBe("Everyone proposing to join or work with the village");
  });

  it("a module's work is named where it lives now: powers and the canvas in the Hall, door requests at the Gate", () => {
    expect(MODULE_PLACE.governance).toBe("hall");
    expect(MODULE_PLACE.canvas).toBe("hall");
    expect(MODULE_PLACE.rites).toBe("gate");
  });
});
