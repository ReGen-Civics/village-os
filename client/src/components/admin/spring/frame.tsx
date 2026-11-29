/**
 * THE SPRING'S OUTER LAYOUT (RELEASE-1, Release 8). On this base the shell mounts the kit's page skeleton once, with
 * the one side panel (Find anything above Scarlet), and hands it the Spring's Rail and Dock from panel.tsx. So this
 * frame is the pass-through the kit's README names: it draws no skeleton, no panel and no search, only the garden's
 * night ground under the Spring's work and the Spring's own look (spring.css).
 */
import type { ReactNode } from "react";
import "./spring.css";

export function SpringFrame({ children }: { children: ReactNode }) {
  return (
    // "garden" is the garden's night scope (garden/Garden.tsx GARDEN), written out: importing it from the garden's
    // files split Garden.tsx into a chunk a member's page can load (the Store found this).
    <div className="garden spring-ground" data-spring-frame="">
      {children}
    </div>
  );
}
