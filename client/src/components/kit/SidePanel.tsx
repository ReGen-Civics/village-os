/**
 * THE SIDE PANEL'S CONTENTS (PASS-2, 28 Nov 2026): the same in every place, top to bottom,
 *   1. Find anything: one field that searches every admin page, setting, person and act, and the village itself;
 *   2. Scarlet: her greeting for this screen, the conversation, and her composer pinned to the panel's foot.
 *
 * The shell mounts it once, as KitPage's `panel`, so the conversation and its draft survive a move between places.
 * When the village has switched its guide off, `guide` is null: no guide section is drawn, Find takes the panel's
 * full height, and `guideOff` puts one quiet line at the foot saying so (with a link only for a person who may turn
 * her on). With neither, the panel draws no box and no line for her.
 *
 * This is the layout only: the shell hands in its Find anything and its Scarlet, and nothing is fetched here.
 *
 * The root carries data-text-panel, so a text box inside takes the text box standard's half rule even where the
 * panel is drawn outside KitPage (a test page, the grounds).
 */
import type { ReactNode } from "react";
import { useLingui } from "@lingui/react/macro";
import "./kit.css";

export interface SidePanelProps {
  /** Find anything: its field and results (the shell's). */
  find: ReactNode;
  /** Scarlet: her greeting for this screen, the conversation and her composer (the shell's). Null when the village has her off. */
  guide: ReactNode | null;
  /**
   * The village has her off: one quiet line at the panel's foot. A link to turn her on only when `mayTurnOn` and `href`.
   * `reason: "key"` is the automatic off (Rye, 28 Nov 2026: on by default only once the village has offered its own AI
   * key): the line says she waits for the key, and the door is the place the key is added (`href`).
   */
  guideOff?: { mayTurnOn: boolean; href?: string; reason?: "key" };
  /** The name of the Find anything part, read aloud ("Find anything"). */
  findLabel: string;
  /** The name of Scarlet's part, read aloud ("Scarlet"). */
  guideLabel: string;
  className?: string;
}

export function SidePanel({ find, guide, guideOff, findLabel, guideLabel, className = "" }: SidePanelProps) {
  const { t } = useLingui();
  const off = t({ message: "The guide is off for this village.", context: "shared kit, the side panel's foot: the village has the guide off" });
  const link = guideOff?.mayTurnOn && guideOff.href ? guideOff.href : null;
  const forKey = guideOff?.reason === "key";
  const needKey = t({ message: "The guide is off until the village adds its own AI key.", context: "shared kit, the side panel's foot: the guide waits for the village's own AI key" });
  return (
    <div data-kit-side-panel="" data-text-panel="" className={`kit-side ${className}`}>
      <section aria-label={findLabel} data-kit-side-find="" className={guide === null ? "kit-side-find kit-side-find-alone" : "kit-side-find"}>
        {find}
      </section>
      {guide === null ? null : (
        <section aria-label={guideLabel} data-kit-side-guide="" className="kit-side-guide">
          {guide}
        </section>
      )}
      {guideOff ? (
        <p className="kit-quiet kit-side-off" data-kit-side-guide-off="">
          {link ? (
            <>
              {forKey ? needKey : off}{" "}
              <a className="kit-more" href={link}>
                {forKey
                  ? t({ message: "Add the key", context: "shared kit, the side panel's foot: the link to where the AI key is added" })
                  : t({ message: "Turn her on", context: "shared kit, the side panel's foot: the link that turns the guide on" })}
              </a>
            </>
          ) : forKey ? (
            t({ message: "The guide is off until the village adds its own AI key. A founder can add it under Integrations.", context: "shared kit, the side panel's foot: the guide waits for the AI key and this person cannot add it" })
          ) : (
            t({ message: "The guide is off for this village. A founder can turn her on in Settings.", context: "shared kit, the side panel's foot: the village has the guide off and this person cannot turn her on" })
          )}
        </p>
      ) : null}
    </div>
  );
}
