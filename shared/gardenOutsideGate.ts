/**
 * THE ONE SHAPE OF AN OUTSIDE PAGE'S GARDEN GATE, as text (the Admin Garden, the outside pages).
 *
 * Each admin page that lives outside /admin (shared/gardenOutsidePages.ts) ends with the same few lines: its own
 * function stays exactly as it was, under its own name, and the module's default export draws it inside its garden
 * place for a person who may open Admin, and draws the page itself for everyone else, with nothing more fetched.
 *
 * WHY IN EACH PAGE'S OWN FILE, AND NOT ONE SHARED WRAPPER. The front door's first view, "/ (story pages off)", is held
 * at 226 KB (scripts/route-first-view.json) and the build before this change already measures 226.0: the main chunk
 * has no byte to spare. Measured, a shared wrapper either sat in the main chunk or became a chunk of its own, and the
 * main chunk then listed it (or a second module per page) beside every page it loads; both went over. Here the gate
 * uses only names the main chunk already hands to pages (React's lazy and Suspense, `useAuth`, `hasAdminAccess`),
 * so the main chunk is the same, and each page's chunk carries the lines.
 *
 * gardenOutsidePages.test.ts holds every gardened page to this text, so the copies cannot drift.
 *
 * Pure: no I/O, no clock.
 */

/** The import lines a gardened page adds, aliased so they never meet the page's own names. */
export const GARDEN_GATE_IMPORTS = [
  `import { lazy as gardenLazy, Suspense as GardenSuspense } from "react";`,
  `import { useAuth as useGardenAuth } from "@/contexts/AuthContext";`,
  `import { hasAdminAccess as gardenAdminAccess } from "@/lib/adminAccess";`,
].join("\n");

/** The lines a gardened page ends with: `page` is the name of its own (no longer default-exported) function. */
export function gardenGate(page: string): string {
  return `
/*
 * THE ADMIN GARDEN: with the village's garden dial on, a person who may open Admin finds this page inside its garden
 * place (shared/gardenOutsidePages.ts); everybody else gets the page itself, with nothing more fetched. The same
 * lines end every gardened page: shared/gardenOutsideGate.ts says why they are here.
 */
const GardenDoor = gardenLazy(() => import("@/components/admin/gardenOutside/OutsideDoor"));

export default function ${page}InGarden() {
  if (!gardenAdminAccess(useGardenAuth().user)) return <${page} />;
  return (
    <GardenSuspense fallback={null}>
      <GardenDoor page={${page}} pageProps={{}} />
    </GardenSuspense>
  );
}
`;
}
