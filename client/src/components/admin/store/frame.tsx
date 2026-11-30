/**
 * THE STORE'S OUTER LAYOUT, and its ONLY import of the kit's page skeleton (RELEASE-1, kit/README.md).
 *
 * The work in two thirds (the rail on its left, then the reading column), the side panel in the right third from 1280
 * wide, one column with a sheet and a thumb dock when narrower. The panel stays empty: the shell mounts the one side
 * panel (Find anything above Scarlet). When it mounts the skeleton itself, this file becomes a pass-through.
 *
 * The work stands on the garden's night ground (the `garden` scope, garden.css), whatever sheet the shell draws around it.
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import { KitPage } from "@/components/kit/KitPage";
import { Rail } from "./panel";
import "./store.css";

/** `rail` left out draws the Store's rail; `null` draws none (the command centre). */
export function StoreFrame({ rail, dock, children }: { rail?: ReactNode | null; dock?: ReactNode; children: ReactNode }) {
  const { t } = useLingui();
  return (
    // "garden" is the garden's night scope (garden/Garden.tsx GARDEN), written out: importing it from the garden's
    // files split Garden.tsx into a chunk of its own that a member's page can load.
    <div className="garden store-ground" data-store-frame="">
      <KitPage
        panel={null}
        panelName={t({ message: "Scarlet and Find anything", context: "the Store, the shared side panel's name" })}
        barLabel={t({ message: "Ask Scarlet or find anything", context: "the Store, the shared side panel's bar on a phone" })}
        rail={rail === undefined ? <Rail /> : rail}
        dock={dock}
      >
        {children}
      </KitPage>
    </div>
  );
}
