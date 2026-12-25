/**
 * THE GUIDE'S MAP OF ADMIN: the pages a person may open, each under the building it is in, as the map names it. Sent with
 * a question, so she can say where a thing is (server/routes/adminHelper.ts).
 *
 * A file of its own, for the two panels that ask her (dock/GuideDock.tsx, AdminHelperPanel.tsx): the buildings' names are
 * the garden's, and Admin's first file holds nothing of the garden (scripts/check-dist-budget.mjs).
 */
import { i18n } from "@lingui/core";
import type { HelperTab } from "@shared/adminHelper";
import { ADMIN_TABS } from "@shared/adminTabs";
import type { NavGroup } from "./adminNavGroups";
import { whatIsThis } from "./adminWords";
import { GARDEN_PLACES } from "./garden/places";

const PLACE_OF = new Map(ADMIN_TABS.map((row) => [row.key, row.place]));

export function tabsFromGroups(groups: readonly NavGroup[]): HelperTab[] {
  const building = (key: string) => {
    const place = PLACE_OF.get(key);
    return place && place in GARDEN_PLACES ? i18n._(GARDEN_PLACES[place as keyof typeof GARDEN_PLACES].name) : "";
  };
  return groups.flatMap((g) => g.items.map((i) => ({ key: i.key, label: i.label, group: building(i.key) || g.title, help: whatIsThis(i.key).help })));
}
