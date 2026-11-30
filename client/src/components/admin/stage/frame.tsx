/**
 * THE STAGE'S ONE OUTER LAYOUT (RELEASE-1, the contract between a place and the shell).
 *
 * Every Stage page uses this and nothing else from the skeleton. It renders the shared kit's `KitPage` with an empty
 * side panel: the panel (Find anything above Scarlet) is mounted once by the shell, never by a place. When the shell
 * mounts `KitPage` itself, this becomes a pass-through and nothing else in the Stage changes.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitPage } from "@/components/kit/KitPage";

export interface StageFrameProps {
  /** A narrow rail on the work's left. The Stage has none today: its own rail sits beside the preview, inside the work. */
  rail?: ReactNode;
  /** The Stage's one main act on a phone, in the thumb dock (panel.tsx). */
  dock?: ReactNode;
  children: ReactNode;
}

export default function StageFrame({ rail, dock, children }: StageFrameProps) {
  const { t } = useLingui();
  return (
    <KitPage
      panel={null}
      panelName={t({ message: "Scarlet and Find anything", context: "stage, the side panel's name" })}
      barLabel={t({ message: "Ask Scarlet or find anything", context: "stage, the bar at a phone's foot" })}
      rail={rail}
      dock={dock}
    >
      <div className="flex min-w-0 flex-col gap-4" data-stage="">
        {children}
      </div>
    </KitPage>
  );
}
