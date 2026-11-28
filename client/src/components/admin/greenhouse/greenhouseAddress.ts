/**
 * WHERE `?tab=modules` LEADS, in one place Admin and the tests both read.
 *
 * The old shell sends the Module Library's tab out to the public library (`/modules`, or a module's own page by
 * `legacyModulesTabTarget`), and keeps Sera's old door (`&module=saberra`) on its one line in Admin. That is today and
 * stays exactly so with the garden off. For a person in the garden the same address opens the Greenhouse in place, so
 * the Greenhouse door on the grounds never leaves the garden (design GREENHOUSE.md, D1).
 *
 * Tiny on purpose: Admin imports it statically, so it rides Admin's own chunk and never the Greenhouse's.
 */

/** The old door Sera's page still links to (ModuleStewardPanel), which today's shell answers on its own line. */
const SERA_DOOR = "saberra";

const moduleIn = (search: string): string | null => {
  try {
    return new URLSearchParams(search).get("module");
  } catch {
    return null;
  }
};

/** Whether Admin sends `?tab=modules` away to the public library: the old shell only, as today. */
export function modulesTabLeavesAdmin(inGarden: boolean, search: string): boolean {
  return !inGarden && moduleIn(search) !== SERA_DOOR;
}

/**
 * Whether `?tab=modules` draws the Greenhouse: always, in the garden. Sera's old door (`&module=saberra`) opens Sera's
 * leaf there, so its "Back to admin" no longer loops (D7, in the garden); the old shell keeps today's line for it.
 */
export function modulesTabIsGreenhouse(inGarden: boolean, _search: string): boolean {
  return inGarden;
}
