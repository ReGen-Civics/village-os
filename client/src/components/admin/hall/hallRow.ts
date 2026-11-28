/**
 * THE HALL'S WAITING LIST AS A ROW OF THE MENU, IN THE GARDEN ONLY (command-centre-rework/design/HALL.md 2.2).
 *
 * The garden's rows and its door read the menu's groups as Admin hands them down (gardenMount/groundTabs.ts), so the
 * Hall's list is added there, beside All forms and only where All forms is shown, so it reaches exactly the people
 * the menu already lets into the Hall's queues. The old rail never draws it: with the garden off, `hall` is an
 * address that lands on /admin/review (hallAddress.ts). It borrows All forms' icon, so no new icon reaches any page.
 *
 * Pure.
 */
import type { NavGroup } from "@/components/admin/adminNavGroups";

export const HALL_TAB = "hall";
/** The tab it sits beside, and borrows its icon from. */
const BESIDE = "submissions";

/** The menu's groups with the Hall's list before All forms, when `inGarden`; unchanged otherwise. */
export function withHallRow(groups: NavGroup[], inGarden: boolean, label = "Waiting on you"): NavGroup[] {
  if (!inGarden) return groups;
  return groups.map((g) => {
    const at = g.items.findIndex((i) => i.key === BESIDE);
    if (at < 0 || g.items.some((i) => i.key === HALL_TAB)) return g;
    const items = [...g.items];
    items.splice(at, 0, { key: HALL_TAB, label, icon: g.items[at].icon });
    return { ...g, items };
  });
}
