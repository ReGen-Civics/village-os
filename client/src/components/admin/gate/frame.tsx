/**
 * THE GATE'S FRAME, NOW A PASS-THROUGH (Release 8, 29 Nov 2026): the shell mounts the kit's page once, with the work in
 * two thirds and the one side panel (Find anything above Scarlet) in the last third, the same in every place
 * (gardenMount/AdminGardenShell.tsx). The Gate therefore draws no page skeleton, no panel, no search and no chat of its
 * own: a second KitPage here would put the work in two thirds of its two thirds.
 *
 * The file stays, so the Gate's views keep one place that says what surrounds them, and so a rail or a dock that a later
 * step gives the Gate (exported from panel.tsx, handed to the kit by the shell) needs no change to any view.
 */
import type { ReactNode } from "react";

export function GateFrame({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
