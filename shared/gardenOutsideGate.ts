/**
 * THE ONE SHAPE OF AN OUTSIDE PAGE'S GARDEN GATE, as text (the Admin Garden, the outside pages).
 *
 * Each admin page that lives outside /admin (shared/gardenOutsidePages.ts) ends with the same few lines: its own
 * function stays exactly as it was, under its own name, and the module's default export sends a person who is in the
 * garden to the same page's address INSIDE the garden, `/admin?tab=outside&page=<its path and search>#<its hash>`, replacing the history
 * entry so Back still works. Admin draws the page there, inside its place (components/admin/gardenOutside/). Everybody
 * else gets the page itself, with nothing more fetched.
 *
 * "In the garden" here is read from what the browser already holds, the same three facts the garden's own reader
 * keeps (components/admin/gardenMount/useGardenDial.ts; gardenOutsidePages.test.ts holds the keys equal):
 *   the person may open Admin                     `hasAdminAccess(user)`
 *   the village's dial was not last seen off       localStorage `admin.gardenDial` is not "0"
 *   this person has not chosen the old admin       localStorage `admin.gardenOldAdmin:<id>` is not "1"
 * On /admin itself the gate never sends anywhere: that is where Admin draws the page.
 *
 * WHY ONE LINE, AND NOTHING FROM THE ADMIN FOLDER. Each of these pages is a route a member can open, so by the size
 * pass's rule (guard-admin-chunks, scripts/admin-on-member.json) everything it reaches is member code, and the members'
 * side may not grow for the garden. The gate itself lives once in client/src/lib/gardenGate.ts and uses only names
 * every page already has; sixteen copies of it in the pages cost the members' side a block (measured 28 Nov).
 *
 * gardenOutsidePages.test.ts holds every gardened page to this text, so the copies cannot drift.
 *
 * Pure: no I/O, no clock.
 */

/** The address prefix of an outside page inside the garden. */
export const GARDEN_OUTSIDE_ADDRESS = "/admin?tab=outside&page=";

/** The import line a gardened page adds (client/src/lib/gardenGate.ts: outside the admin folder, one copy). */
export const GARDEN_GATE_IMPORTS = `import { gardenGate } from "@/lib/gardenGate";`;

/** The lines a gardened page ends with: `page` is the name of its own (no longer default-exported) function. */
export function gardenGate(page: string): string {
  return `
// THE ADMIN GARDEN: a person in the garden opens this page inside its place; everybody else gets the page itself
// (client/src/lib/gardenGate.ts; shared/gardenOutsideGate.ts says why every gardened page ends this way).
export default gardenGate(${page});
`;
}
