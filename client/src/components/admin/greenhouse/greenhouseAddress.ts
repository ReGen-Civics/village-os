/**
 * WHAT `?tab=modules` DRAWS, in one place Admin and the tests both read.
 *
 * Whether the address leaves Admin is the mount's own decision (Admin.tsx, with `modulesTabWaitsForGarden` in
 * gardenMount/useGardenDial.ts). This file says only what Admin draws when it stays: for a person in the garden, the
 * Greenhouse in place, so the Greenhouse door never leaves the garden (design GREENHOUSE.md, D1). Sera's old door
 * (`&module=saberra`) opens her leaf there, so its "Back to admin" no longer loops (D7, in the garden); the old shell
 * keeps today's one line for it.
 *
 * Tiny on purpose: Admin imports it statically, so it rides Admin's own chunk and never the Greenhouse's.
 */

/** Whether `?tab=modules` draws the Greenhouse: always, in the garden. */
export function modulesTabIsGreenhouse(inGarden: boolean, _search: string): boolean {
  return inGarden;
}
