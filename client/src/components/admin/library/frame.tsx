/**
 * THE LIBRARY'S OUTER LAYOUT (RELEASE-1, Releases 1 and 8).
 *
 * On this base the shell mounts the kit's page skeleton itself (gardenMount/AdminGardenShell.tsx, garden-layout
 * ea5e1a1a): the work in two thirds, the one side panel (Find anything above the guide) in the last third, and this
 * place's `Rail` from panel.tsx in the kit's rail. So this frame is the pass-through the release note foresaw: it draws
 * no skeleton, no panel and no search of its own, only the Library's look (library.css) on the garden's night ground.
 */
import type { ReactNode } from "react";
import "./library.css";

export function LibraryFrame({ children }: { children: ReactNode }) {
  return (
    <div className="library-ground" data-library-frame="">
      {children}
    </div>
  );
}
