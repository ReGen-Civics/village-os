/**
 * THE MACAW NEST'S OUTER LAYOUT, and its only door to the kit's page skeleton (RELEASE-1, kit/README.md; Release 8).
 *
 * The shell now mounts the skeleton once (`KitPage` in AdminGardenShell): the work in two thirds, the one side panel
 * (Find anything above Scarlet) in the last third, the place's Rail from panel.tsx on the work's left, and below the
 * work on a phone. So this frame is the pass-through the kit's notes promised: the Nest's night ground and its name
 * beside its painting (the kit's KitPlaceName), and no panel, search or skeleton of its own.
 *
 * `useWide` is re-exported from here so the skeleton stays imported in this one file.
 */
import type { ReactNode } from "react";
import { GARDEN } from "@/components/admin/garden";
import { KitPlaceName } from "@/components/kit/KitRooms";
import { useAgentWords } from "./agentWords";
import "./agents.css";

export { useWide } from "@/components/kit/KitPage";

export function NestFrame({ children }: { children: ReactNode }) {
  const w = useAgentWords();
  return (
    <div className={`${GARDEN} agents-ground`} data-nest-frame="">
      <KitPlaceName place="nest" name={w.nestName} line={w.nestLine} level={2} size={44} className="agents-head" />
      {children}
    </div>
  );
}
