/**
 * THE GROUNDS AS A HOME, inside the shared kit's work column (PASS-2, 28 Nov 2026): the map fills the work two thirds,
 * and the "Needs you" strip stands under it in the same column. The side panel (Find anything above Scarlet) is the
 * shell's, beside this in KitPage: nothing here draws a panel.
 *
 * With a work column 48rem wide or more, the home is at least as tall as the screen under what stands above it, so the map ends where the side
 * panel ends and the whole home is in view on arrival: its height is `100dvh - var(--kit-panel-top) - 1rem`, the same
 * sum KitPage gives its panel. The shell sets `--kit-panel-top` on an ancestor once, for both. The map takes whatever
 * the strip leaves (the strip is one row), so the paintings grow with the height. The map never draws a painting
 * smaller than today's (garden.css `--gd-k-floor`): on a short screen it takes the height it needs, and the strip under
 * it moves below the fold (the overseer, 28 Nov 2026).
 *
 * Narrower, it is one column in the page's own flow: the map (the places as rows on a phone), then the strip.
 */
import NeedsStrip, { type NeedsStripProps } from "./NeedsStrip";
import { Grounds, type GroundsProps } from "./Grounds";
import "./garden.css";

export interface GroundsHomeProps {
  /** The map's own props. `fill` is set here. */
  grounds: Omit<GroundsProps, "fill">;
  /** The strip's own props. Left out (a member's garden, where nothing waits on them here): the map takes the whole height. */
  needs?: NeedsStripProps;
  className?: string;
}

export default function GroundsHome({ grounds, needs, className = "" }: GroundsHomeProps) {
  return (
    <div className="gd-home-box">
      <div className={`gd-home ${className}`.trim()} data-garden-grounds-home="">
        <Grounds {...grounds} fill />
        {needs ? <NeedsStrip {...needs} /> : null}
      </div>
    </div>
  );
}
