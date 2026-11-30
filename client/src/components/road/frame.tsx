/**
 * THE ROAD'S ONLY IMPORT OF KitPage (the shared kit's rule: a place imports KitPage through its own frame.tsx,
 * client/src/components/kit/README.md). Every page of the road, the road itself and each stone, is laid out by it:
 * from 1280 wide the work takes two thirds and the one side panel the third on the right; narrower, one column, with
 * the side panel as a sheet that rises from the bar at the foot and the stone's one act in the thumb dock above it.
 *
 * The panel stays empty here: the shell mounts the one side panel (Find anything above Scarlet). The trail of
 * fourteen stones rides the rail, from ./panel.tsx.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitPage } from "@/components/kit/KitPage";
import { Dock, Rail, type RoadPanelProps } from "./panel";

export function RoadKitFrame({ children, trail, act }: { children: ReactNode } & RoadPanelProps) {
  const { t } = useLingui();
  return (
    <KitPage
      panel={null}
      panelName={t({ message: "Scarlet and Find anything", context: "road to launch, the side panel's name" })}
      barLabel={t({ message: "Ask Scarlet or find anything", context: "road to launch, the phone bar's words" })}
      rail={<Rail trail={trail} />}
      dock={act ? <Dock act={act} /> : undefined}
    >
      {children}
    </KitPage>
  );
}
