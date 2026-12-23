/**
 * THE MAP'S OWN TOOLS, ON TOP OF IT, on a phone.
 *
 * Rye, 2026-09-21, looking at the map on a phone: "I don't see a bar with the
 * tools". The bar existed and sat a screen and a half down. Measured at
 * 390x844 on a village shaped like this one: the map ends at 601, the first
 * screen at the tab bar's 779, and the tools row began at 1103, below the key,
 * the examples banner and the search. So a reader who turned on "How we
 * decide" did it with the map scrolled out of sight, and saw nothing change.
 *
 * On a desktop the same chips stand in a bar above the canvas. This is that
 * bar for a phone, in the same place: over the picture it changes, with each
 * chip tall enough for a thumb (40px against the desktop row's 24).
 *
 * It carries only the four toggles that change the picture. The rest of the
 * desktop row (arranging, the list, the two exports) is desktop-only already.
 * Anything passed as children rides under the chips: the "How we decide" key,
 * so a lens turned on here is read here.
 */
import type { ReactNode } from "react";
import { Link2 } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";

export type MapMode = "now" | "vision";

export default function MapToolStrip({
  mode,
  onMode,
  lensOn,
  onLens,
  resourcesModule,
  resourcesOn,
  onResources,
  linesOn,
  onLines,
  children,
}: {
  mode: MapMode;
  onMode: (m: MapMode) => void;
  lensOn: boolean;
  onLens: () => void;
  /** Whether the resources module is on at all; its chip is absent when it is not. */
  resourcesModule: boolean;
  resourcesOn: boolean;
  onResources: () => void;
  linesOn: boolean;
  onLines: () => void;
  children?: ReactNode;
}) {
  const { t } = useLingui();
  const pressed = (on: boolean) => (on ? "bg-teal-deep text-white border-teal-deep" : "bg-card text-muted-foreground border-border");
  const chip = "shrink-0 inline-flex items-center gap-1 min-h-10 px-3.5 text-[13px] rounded-full border";
  return (
    <div className="sm:hidden mb-3" data-map-tool-strip>
      {/* A row that scrolls sideways inside itself when a village has every
          chip on, so the page never does. The chips are drawn 40px tall and
          a finger gets 44 (index.css, "Touch target"): a row that scrolls
          clips, so it keeps 4px above and below them, and the two halves
          round their own ends rather than be cut to shape. */}
      <div role="group" aria-label={t({ message: "What the map shows", context: "MapToolStrip, aria-label" })} className="-mt-1 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 pt-1">
        <div role="group" aria-label={t({ message: "Now or Vision", context: "MapToolStrip, aria-label" })} className="shrink-0 inline-flex rounded-full border border-border">
          {(["now", "vision"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => onMode(m)}
              className={`min-h-10 px-3.5 text-[13px] ${m === "now" ? "rounded-l-full" : "rounded-r-full"} ${mode === m ? "bg-teal-deep text-white" : "bg-card text-muted-foreground"}`}
            >
              {m === "now" ? t({ message: "Now", context: "map tool strip, button for the map as it stands" }) : t({ message: "Vision", context: "map tool strip, button for the map as the village hopes to see it" })}
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={lensOn} onClick={onLens} className={`${chip} ${pressed(lensOn)}`}>
          <Trans context="MapToolStrip, button">How we decide
        </Trans></button>
        {resourcesModule && (
          <button type="button" aria-pressed={resourcesOn} onClick={onResources} className={`${chip} ${pressed(resourcesOn)}`}>
            <Trans context="MapToolStrip, button">Resources
          </Trans></button>
        )}
        <button type="button" aria-pressed={linesOn} onClick={onLines} className={`${chip} ${pressed(linesOn)}`}>
          <Trans context="MapToolStrip, button"><Link2 className="w-3.5 h-3.5" aria-hidden="true" /> Links
        </Trans></button>
      </div>
      {children && <div className="px-4 mt-2">{children}</div>}
    </div>
  );
}
