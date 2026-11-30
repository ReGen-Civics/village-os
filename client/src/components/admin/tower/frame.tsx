/**
 * THE TOWER'S OUTER LAYOUT, and its ONLY import of the kit's page skeleton (RELEASE-1, kit/README.md).
 *
 * The work in two thirds (the rail on its left, then the reading column), the side panel in the right third from 1280
 * wide, one column with a sheet and a thumb dock when narrower. The panel stays empty: the shell mounts the one side
 * panel (Find anything above Scarlet). When it mounts the skeleton itself, this file becomes a pass-through.
 *
 * The work stands on the garden's night ground (`GARDEN`, garden.css), whatever sheet the shell draws around it.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { GARDEN } from "@/components/admin/garden";
import { KitPage } from "@/components/kit/KitPage";
import { Rail } from "./panel";
import "./tower.css";

export function TowerFrame({ rail, dock, children }: { rail?: ReactNode; dock?: ReactNode; children: ReactNode }) {
  const { t } = useLingui();
  return (
    <div className={`${GARDEN} tower-ground`} data-tower-frame="">
      <KitPage
        panel={null}
        panelName={t({ message: "Scarlet and Find anything", context: "the Tower, the shared side panel's name" })}
        barLabel={t({ message: "Ask Scarlet or find anything", context: "the Tower, the shared side panel's bar on a phone" })}
        rail={rail ?? <Rail />}
        dock={dock}
      >
        {children}
      </KitPage>
    </div>
  );
}
