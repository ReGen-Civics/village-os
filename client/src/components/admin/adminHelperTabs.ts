/**
 * THE GUIDE'S MAP OF ADMIN: the pages a person may open, each under the building it is in, as the map names it. Sent with
 * a question, so she can say where a thing is (server/routes/adminHelper.ts).
 *
 * A file of its own, for the two panels that ask her (dock/GuideDock.tsx, AdminHelperPanel.tsx): the buildings' names are
 * the garden's, and nothing outside the garden's own doors may load them (scripts/check-dist-budget.mjs). So the garden
 * hands them in as it loads (dock/buildingNames.ts), and until it has, a page goes by its group's title.
 */
import type { HelperTab } from "@shared/adminHelper";
import { ADMIN_TABS } from "@shared/adminTabs";
import type { NavGroup } from "./adminNavGroups";
import { whatIsThis } from "./adminWords";

const PLACE_OF = new Map<string, string>(ADMIN_TABS.map((row) => [row.key, row.place]));
let nameOf: (place: string) => string = () => "";

/** The garden says what its buildings are called, in the reader's language at the moment she is asked. */
export function nameBuildings(read: (place: string) => string): void {
  nameOf = read;
}

export function tabsFromGroups(groups: readonly NavGroup[]): HelperTab[] {
  const building = (key: string) => {
    const place = PLACE_OF.get(key);
    return place ? nameOf(place) : "";
  };
  return groups.flatMap((g) => g.items.map((i) => ({ key: i.key, label: i.label, group: building(i.key) || g.title, help: whatIsThis(i.key).help })));
}
