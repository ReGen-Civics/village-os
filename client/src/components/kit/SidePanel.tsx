/**
 * THE SIDE PANEL'S CONTENTS (PASS-2, 28 Nov 2026): the same in every place, top to bottom,
 *   1. Find anything: one field that searches every admin page, setting, person and act, and the village itself;
 *   2. Scarlet: her greeting for this screen, the conversation, and her composer pinned to the panel's foot.
 *
 * The shell mounts it once, as KitPage's `panel`, so the conversation and its draft survive a move between places.
 * This is the layout only: the shell hands in its Find anything and its Scarlet, and nothing is fetched here.
 *
 * The root carries data-text-panel, so a text box inside takes the text box standard's half rule even where the
 * panel is drawn outside KitPage (a test page, the grounds).
 */
import type { ReactNode } from "react";
import "./kit.css";

export interface SidePanelProps {
  /** Find anything: its field and results (the shell's). */
  find: ReactNode;
  /** Scarlet: her greeting for this screen, the conversation and her composer (the shell's). */
  guide: ReactNode;
  /** The name of the Find anything part, read aloud ("Find anything"). */
  findLabel: string;
  /** The name of Scarlet's part, read aloud ("Scarlet"). */
  guideLabel: string;
  className?: string;
}

export function SidePanel({ find, guide, findLabel, guideLabel, className = "" }: SidePanelProps) {
  return (
    <div data-kit-side-panel="" data-text-panel="" className={`kit-side ${className}`}>
      <section aria-label={findLabel} data-kit-side-find="" className="kit-side-find">
        {find}
      </section>
      <section aria-label={guideLabel} data-kit-side-guide="" className="kit-side-guide">
        {guide}
      </section>
    </div>
  );
}
