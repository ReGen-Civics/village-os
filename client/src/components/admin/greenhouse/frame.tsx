/**
 * THE GREENHOUSE'S OUTER LAYOUT: the shared kit's page skeleton, and nothing of its own (showing\RELEASE-1.md).
 *
 * Every Greenhouse page uses this and nothing else from the skeleton. The work takes two thirds from 1280 wide (the
 * rail on its left, then the reading column) and the side panel the other third, which the shell will fill once (Find
 * anything above Scarlet); until then it is empty here, and the Greenhouse puts no panel, chat or finder of the guide's
 * in it. When the shell mounts KitPage itself, this becomes a pass-through and nothing else in the Greenhouse changes.
 *
 * The work stands on the garden's night surface (`gh-night`, greenhouse.css): the shell still draws Admin's light sheet around the
 * page, so the Greenhouse sets the night on its own work area only.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitPage } from "@/components/kit";
import "./greenhouse.css";

export function GreenhouseFrame({ rail, dock, children }: { rail?: ReactNode; dock?: ReactNode; children: ReactNode }) {
  const { t } = useLingui();
  return (
    <div className="gh-night rounded-2xl bg-background p-4 text-foreground sm:p-6" data-greenhouse-frame="">
      <KitPage
        panel={null}
        panelName={t({ message: "The guide and Find anything", context: "greenhouse frame, the side panel's name" })}
        barLabel={t({ message: "Ask the guide or find anything", context: "greenhouse frame, the bar at a phone's foot" })}
        rail={rail}
        dock={dock}
      >
        {children}
      </KitPage>
    </div>
  );
}
