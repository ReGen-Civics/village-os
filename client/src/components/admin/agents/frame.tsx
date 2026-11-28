/**
 * THE AGENTS SECTION'S OUTER LAYOUT, and its ONLY import of the kit's page skeleton (RELEASE-1, kit/README.md).
 *
 * The work in two thirds (the rail on its left, then the reading column), the side panel in the right third from 1280
 * wide, one column with a sheet and a thumb dock when narrower. The panel stays empty: the shell mounts the one side
 * panel (Find anything above Scarlet). When it mounts the skeleton itself, this file becomes a pass-through.
 *
 * The rail is handed in by the view (its filters read the view's own address parameters, which the shell's `Rail`
 * props do not carry yet), so nothing here reads data.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { GARDEN } from "@/components/admin/garden";
import { KitPage } from "@/components/kit/KitPage";
import { useAgentWords } from "./agentWords";
import "./agents.css";

export function AgentsFrame({ rail, dock, children }: { rail?: ReactNode; dock?: ReactNode; children: ReactNode }) {
  const { t } = useLingui();
  const w = useAgentWords();
  return (
    <div className={`${GARDEN} agents-ground`} data-agents-frame="">
      <KitPage
        panel={null}
        panelName={t({ message: "Scarlet and Find anything", context: "Agents section, the shared side panel's name" })}
        barLabel={t({ message: "Ask Scarlet or find anything", context: "Agents section, the shared side panel's bar on a phone" })}
        rail={rail}
        dock={dock}
      >
        <header className="agents-head" data-agents-place="">
          <p className="kit-eyebrow">{w.nestName}</p>
          <p className="kit-quiet">{w.nestLine}</p>
        </header>
        {children}
      </KitPage>
    </div>
  );
}
