/**
 * THE SUN WATCHTOWER'S OUTER LAYOUT. The shell mounts the kit's page skeleton once, with the one side panel (Find
 * anything above Scarlet), so this frame is the pass-through the kit's README names: the garden's night ground under
 * the Watchtower's work and its own look (watchtower.css), and no panel, search or skeleton of its own.
 */
import type { ReactNode } from "react";
import "./watchtower.css";

export function WatchtowerFrame({ children }: { children: ReactNode }) {
  return (
    // "garden" is the garden's night scope (garden/Garden.tsx GARDEN), written out as the Spring does: importing it
    // from the garden's files split Garden.tsx into a chunk a member's page can load.
    <div className="garden watchtower-ground" data-watchtower-frame="">
      {children}
    </div>
  );
}
