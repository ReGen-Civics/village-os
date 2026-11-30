/**
 * THE FIRE'S OUTER LAYOUT. Since Release 8 the shell mounts the kit's page skeleton once (gardenMount/AdminGardenShell.tsx:
 * the work in two thirds, ONE side panel with Find anything above Scarlet in the last third, a sheet on a phone), so
 * this file draws no skeleton, no panel and no search: it only stands the Fire's work on the garden's night ground and
 * brings the Fire's own stylesheet. It is the one file of the Fire that would import KitPage, if the shell ever stopped
 * mounting it.
 */
import type { ReactNode } from "react";
import "./fire.css";

export function FireFrame({ children }: { children: ReactNode }) {
  // "garden" is the garden's night scope (garden/Garden.tsx GARDEN), written out as the Store does: importing it from the
  // garden's files can split Garden.tsx into a chunk a member's page loads.
  return (
    <div className="garden fire-ground" data-fire-frame="">
      {children}
    </div>
  );
}
