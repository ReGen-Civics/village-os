/**
 * MOVE ON, DONE OFFLINE, ON THE BOARD (the lead, 11 Dec 2026: "move him to the final step"), and what a refused drag
 * says. Split from Board.tsx, which holds the board itself: the card's Move to menu and a drop on a column both end here.
 *
 *   - `useOfflineMove`: the move in hand, and its one press, which waits ten seconds for Undo (adminUndo.ts) and then
 *     runs the proposal's own route (`/move-offline`, or `/move-offline/undo` to go back). Nothing is sent to the
 *     applicant either way; the route says so and the board's line repeats it.
 *   - `OfflinePanel`: the one question before it.
 *   - `useDropSaid`: the words for a drop the board refuses (boardModel.ts `dropOf`).
 */
import "./gate.css";
import { useEffect, useRef, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { OFFLINE_TARGETS, TRACK, type TrackStage } from "@shared/applicantOnboarding";
import { holdUndo } from "@/components/admin/adminUndo";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";
import { gameFetch } from "@/lib/gameApi";
import type { Drop } from "./boardModel";
import type { Chip } from "./comingInModel";

/** Where an offline move goes: straight to the decision (shared/applicantOnboarding.ts `OFFLINE_TARGETS`). */
export const OFFLINE_TO = OFFLINE_TARGETS[0];
/** The stages an offline move from `stage` marks done: this one and every one before the decision. PURE. */
export const offlineSkipsOf = (stage: TrackStage): TrackStage[] => TRACK.filter((k, i) => k !== "received" && i >= TRACK.indexOf(stage) && i < TRACK.indexOf(OFFLINE_TO));

/** An offline move in hand: to the decision, or back from it, waiting on its one confirm. */
export type Offline = { chip: Chip; back: boolean };

const list = (names: readonly string[]): string => new Intl.ListFormat(undefined, { style: "long", type: "conjunction" }).format(names);

/** The move in hand and its one press (held for Undo, then the route). `setLive` says what became of it; `load` reads the board again. */
export function useOfflineMove({ setLive, load }: { setLive: (said: string) => void; load: () => Promise<void> }) {
  const { t } = useLingui();
  const stageWords = useTrackStageWords();
  const [offline, setOffline] = useState<Offline | null>(null);
  const confirmOffline = (o: Offline) => {
    setOffline(null);
    setLive("");
    const first = o.chip.firstName;
    const toWord = stageWords[OFFLINE_TO];
    holdUndo(
      o.back
        ? t({ message: `Moving ${first} back.`, context: "admin gate board, the undo line while moving an application back from an offline move" })
        : t({ message: `Moving ${first} to ${toWord}, done offline.`, context: "admin gate board, the undo line while an offline move waits" }),
      () => {
        void (async () => {
          let ok = false;
          try {
            const res = await gameFetch(`/api/governance/open-proposals/${encodeURIComponent(o.chip.ref)}/move-offline${o.back ? "/undo" : ""}`, { method: "POST", cache: "no-store", body: JSON.stringify(o.back ? {} : { to: OFFLINE_TO }) });
            ok = res.ok;
          } catch {
            ok = false;
          }
          setLive(
            ok
              ? o.back
                ? t({ message: `${first} is back where they stood. Nothing was sent.`, context: "admin gate board, said after an offline move was undone" })
                : t({ message: `${first} is at ${toWord}. The steps before are marked done offline, and nothing was sent. Accept or decline on their page.`, context: "admin gate board, said after an offline move" })
              : t({ message: `That did not go through, and nothing was sent to ${first}.`, context: "admin gate board, an offline move that failed" }),
          );
          await load();
        })();
      },
      `gate-offline:${o.chip.ref}`,
    );
  };
  return { offline, setOffline, confirmOffline };
}

/** What the board says for a drop it refuses; "" for one it takes. */
export function useDropSaid(): (d: Drop, first: string) => string {
  const { t } = useLingui();
  const stageWords = useTrackStageWords();
  return (d, first) => {
    const decisionWord = stageWords[OFFLINE_TO];
    switch (d) {
      case "no-power":
        return t({ message: "Only the people who accept or decline proposals move cards by dragging. The card's Move to menu shows what you may do.", context: "admin gate board, a drop refused: this reader may not decide" });
      case "no-middle":
        return t({ message: `${first} moves one step at a time, or straight to ${decisionWord} when the steps before were done offline. The steps between start with their own act.`, context: "admin gate board, a drop on a later column that is neither the next step nor the decision" });
      case "no-back":
        return t({ message: "A card moves back only to undo an offline move, onto the column it came from.", context: "admin gate board, a drop on an earlier column refused" });
      case "no-start":
        return t({ message: `Accepting ${first} is its own press on their page, and its letter goes from there.`, context: "admin gate board, a drop on Start refused" });
      default:
        return "";
    }
  };
}

/**
 * THE ONE QUESTION BEFORE AN OFFLINE MOVE (the lead, 11 Dec 2026): which steps it marks done offline, that nothing is
 * sent to the applicant, and that the decision stays its own press with its own letter.
 */
export function OfflinePanel({ offline, stageWords, onConfirm, onKeep }: { offline: Offline; stageWords: Record<TrackStage, string>; onConfirm: () => void; onKeep: () => void }) {
  const { t } = useLingui();
  const first = offline.chip.firstName;
  const to = stageWords[OFFLINE_TO];
  const done = list(offlineSkipsOf(offline.chip.stage).map((k) => stageWords[k]));
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="gate-next" role="group" aria-labelledby="gate-offline-title" data-gate-offline-panel={offline.back ? "back" : "to"}>
      <p className="gate-eyebrow">{t({ message: "Done offline", context: "admin gate board, the offline move's kicker" })}</p>
      <h4 id="gate-offline-title" className="gate-role">
        {offline.back
          ? t({ message: `Move ${first} back?`, context: "admin gate board, the question before undoing an offline move" })
          : t({ message: `Move ${first} to ${to}?`, context: "admin gate board, the question before an offline move" })}
      </h4>
      <p className="gate-lede" data-gate-offline-says="">
        {offline.back
          ? t({ message: "The offline move is undone, and the steps read as they really stand. Nothing is sent to the applicant.", context: "admin gate board, what undoing an offline move does" })
          : t({ message: `Moving to ${to} marks ${done} as done offline. Nothing is sent to the applicant.`, context: "admin gate board, what an offline move does: the steps it marks done, and that nothing is sent" })}
      </p>
      {offline.back ? null : (
        <p className="gate-small" data-gate-offline-decision="">
          {t({ message: `Accepting or declining stays its own press on ${first}'s page, and its letter goes as always.`, context: "admin gate board, an offline move: the decision is still its own press" })}
        </p>
      )}
      <p className="gate-small">
        <button ref={ref} type="button" className="gate-retry gate-go" onClick={onConfirm} data-gate-offline-confirm="">
          {offline.back
            ? t({ message: `Move ${first} back`, context: "admin gate board, confirm undoing an offline move" })
            : t({ message: `Move ${first} to ${to}`, context: "admin gate board, confirm an offline move" })}
        </button>{" "}
        <button type="button" className="gate-retry" onClick={onKeep} data-gate-offline-keep="">
          <Trans context="admin gate board, keep the applicant where they are">Keep {first} here</Trans>
        </button>
      </p>
    </div>
  );
}
