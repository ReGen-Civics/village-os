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
 *   the village's garden dial was last seen on     localStorage `admin.gardenDial` is "1"
 *   this person has not chosen the old admin       localStorage `admin.gardenOldAdmin:<id>` is not "1"
 * On /admin itself the gate never sends anywhere: that is where Admin draws the page.
 *
 * WHY THESE LINES, AND NOTHING FROM THE ADMIN FOLDER. Each of these pages is a route a member can open, so by the size
 * pass's rule (guard-admin-chunks, scripts/admin-on-member.json) everything it reaches, lazily or not, is member code,
 * and the members' side may not grow for the garden. The gate uses only names every page already has (wouter's
 * Redirect, `useAuth`, `hasAdminAccess`) and the browser's own storage, so a member's files are what they were. The
 * garden reaches the page from the admin side instead, which costs members nothing.
 *
 * gardenOutsidePages.test.ts holds every gardened page to this text, so the copies cannot drift.
 *
 * Pure: no I/O, no clock.
 */

/** The address prefix of an outside page inside the garden. */
export const GARDEN_OUTSIDE_ADDRESS = "/admin?tab=outside&page=";

/** The import lines a gardened page adds, aliased so they never meet the page's own names. */
export const GARDEN_GATE_IMPORTS = [
  `import { Redirect as GardenRedirect } from "wouter";`,
  `import { useAuth as useGardenAuth } from "@/contexts/AuthContext";`,
  `import { hasAdminAccess as gardenAdminAccess } from "@/lib/adminAccess";`,
].join("\n");

/** The lines a gardened page ends with: `page` is the name of its own (no longer default-exported) function. */
export function gardenGate(page: string): string {
  return `
/*
 * THE ADMIN GARDEN: a person in the garden is sent to this page's address inside it, where Admin draws it in its place;
 * everybody else gets the page itself, with nothing more fetched. The same lines end every gardened page:
 * shared/gardenOutsideGate.ts says why they are here and what they read.
 */
function gardenKept(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export default function ${page}InGarden() {
  const user = useGardenAuth().user;
  const here = window.location.pathname + window.location.search;
  const inGarden = window.location.pathname !== "/admin" && gardenAdminAccess(user) && gardenKept("admin.gardenDial") === "1" && gardenKept(\`admin.gardenOldAdmin:\${user?.id ?? ""}\`) !== "1";
  if (inGarden) return <GardenRedirect to={\`/admin?tab=outside&page=\${encodeURIComponent(here)}\${window.location.hash}\`} replace />;
  return <${page} />;
}
`;
}
