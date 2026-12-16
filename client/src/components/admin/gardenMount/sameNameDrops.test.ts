/**
 * THE ROOMS THE ROW DROPS BY NAME (train 155: "nothing may be cut"). A place's row drops an old room whose name one of
 * the place's own views already carries (the Greenhouse's "Season" beside its Season view). Each room dropped must stay
 * reachable from its place, through the view that carries its name. This lists every one: a new drop fails here until
 * its door is checked and named below.
 */
import { describe, expect, it } from "vitest";
import { i18n } from "@lingui/core";
import { GARDEN_PLACE_KEYS } from "@shared/gardenArt";
import { ADMIN_TABS } from "@shared/adminTabs";
import { navGroups } from "@/components/admin/adminNavGroups";
import { rowsOnGround } from "./groundTabs";
import { viewsOf } from "./placeKit";

/** Each room dropped, and the view whose own door opens its page (held by that view's test). */
const KNOWN: Record<string, string> = {
  // greenhouse/SeasonView.tsx: "Change the seasons" opens ?tab=season, loaded or not (SeasonView.door.test.tsx).
  "greenhouse:season": "greenhouse:seasons",
  // store/CrowdpoolRoom.tsx: "Campaigns on the hub this village reads" opens ?tab=crowdpool-admin in every state, the
  // module off and every read failed (CrowdpoolRoom.test.tsx, "the old Crowdpool page").
  "store:crowdpool-admin": "store:crowdpool",
};

describe("rooms the row drops because a view carries their name", () => {
  it("are exactly the known ones, each reachable through its view's own door", () => {
    if (!i18n.locale) i18n.activate("en");
    const words = (w: unknown) => (typeof w === "string" ? w : i18n._(w as never));
    const dropped: Record<string, string> = {};
    for (const place of GARDEN_PLACE_KEYS) {
      const views = viewsOf(place);
      for (const r of rowsOnGround(ADMIN_TABS, place, navGroups(true))) {
        const v = views.find((x) => words(x.label) === r.label);
        if (v) dropped[`${place}:${r.key}`] = `${place}:${v.key}`;
      }
    }
    expect(dropped).toEqual(KNOWN);
  });
});
