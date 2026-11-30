/**
 * THE HALL'S PAGE FRAME: its ONLY import of the kit's page skeleton (showing/RELEASE-1.md). The side panel stays
 * empty: the shell mounts the one side panel, and then this file becomes a pass-through.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitPage } from "@/components/kit/KitPage";

export function HallFrame({ rail, children }: { rail?: ReactNode; children: ReactNode }) {
  const { t } = useLingui();
  return (
    <KitPage
      panel={null}
      panelName={t({ message: "Scarlet and Find anything", context: "admin garden, the side panel's name" })}
      barLabel={t({ message: "Ask Scarlet or find anything", context: "admin garden, the phone's bar" })}
      rail={rail}
    >
      {children}
    </KitPage>
  );
}
