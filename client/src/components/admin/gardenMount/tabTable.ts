/**
 * THE TAB TABLE, AS ADMIN HANDS IT TO THE GARDEN.
 *
 * Read through `tabsInArea`, a reading of shared/adminTabs.ts that Admin's own
 * Home already imports from the chunk that holds the table. Importing
 * `ADMIN_TABS` itself for the garden made that shared chunk export one more
 * name, and it is a chunk every member page downloads: nine bytes changed in
 * it for a garden its visitors never open. Read this way the shared chunk is
 * the same program it was before the mount, export for export.
 *
 * Every tab has exactly one area, so the areas' lists together are the whole
 * table. The compiler holds AREAS complete, and tabTable.test.ts holds the
 * result equal to the table, row for row.
 */
import { tabsInArea, type AdminTabEntry, type AreaId } from "@/components/admin/adminAreas";

const AREAS = { today: true, inbox: true, people: true, village: true, events: true, connections: true } satisfies Record<AreaId, true>;

/** Every admin tab, grouped by area. The garden reads each row's place and never the order. */
export const TAB_TABLE: readonly AdminTabEntry[] = (Object.keys(AREAS) as AreaId[]).flatMap((area) => tabsInArea(area));
