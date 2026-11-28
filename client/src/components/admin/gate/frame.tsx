/**
 * THE GATE'S ONLY IMPORT OF KitPage (kit/README.md, "A place's three files"). The panel stays empty: the shell mounts the
 * one side panel (Find anything above Scarlet). When the shell mounts KitPage itself this becomes a pass-through and
 * nothing else in the Gate changes. No file of the Gate draws a panel, a chat, Find anything or Scarlet.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitPage } from "@/components/kit/KitPage";

export function GateFrame({ children }: { children: ReactNode }) {
  const { t } = useLingui();
  return (
    <KitPage
      panel={null}
      panelName={t({ message: "Scarlet and Find anything", context: "admin gate, the side panel's name" })}
      barLabel={t({ message: "Ask Scarlet or find anything", context: "admin gate, the phone's bar" })}
    >
      {children}
    </KitPage>
  );
}
