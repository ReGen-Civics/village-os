/**
 * MOVE ON TO ANY LATER STEP, FROM THE BOARD (the steward for people and onboarding, 14 Dec 2026: "can we change it
 * that I can move cards to any step of the process (my role can) whenever I want"; their choice, "Done offline, send
 * letter"). Split from Board.tsx beside OfflineMove.tsx, which keeps the move to the decision that sends nothing.
 *
 *   - `useMoveOn`: the move in hand and its one press, held ten seconds for Undo (adminUndo.ts), then the route
 *     (`/api/governance/applications/:ref/move-on`, shared/moveOn.ts).
 *   - `MoveOnPanel`: the one question before it: what is marked done offline, the shortlist, the email that goes.
 *   - `stepsOf` and `MyStepLine`: what is due from this reader now, at the top of each card (shared/myNextStep.ts).
 *
 * The email the move sends cannot be taken back, so there is no "move back" for it on the board. A card moved on by
 * mistake is put right on its page with the people involved.
 */
import "./gate.css";
import { useEffect, useRef, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { TALK_TURNS, TRACK, WAITS_ON, type TalkTurn, type TrackStage, type WaitsOn } from "@shared/applicantOnboarding";
import { MOVE_ON_TARGETS, type MoveOnTarget } from "@shared/moveOn";
import { MY_ACTS, WAITING_ACT_ANCHOR, WAITING_ACTS, type MyAct, type WaitingAct } from "@shared/myNextStep";
import { holdUndo } from "@/components/admin/adminUndo";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";
import { gameFetch } from "@/lib/gameApi";
import type { Chip } from "./comingInModel";
import { waitingWords } from "./waitingWords";

export type MoveOn = { chip: Chip; to: MoveOnTarget };

/** The later steps a card may be moved on to with this move, for whoever may decide. PURE. */
export const moveOnTargetsOf = (stage: TrackStage, mayDecide: boolean): MoveOnTarget[] => (mayDecide ? MOVE_ON_TARGETS.filter((k) => TRACK.indexOf(k) > TRACK.indexOf(stage)) : []);

/** The move in hand and its one press. `setLive` says what became of it; `load` reads the board again. */
export function useMoveOn({ setLive, load }: { setLive: (said: string) => void; load: () => Promise<void> }) {
  const { t } = useLingui();
  const stageWords = useTrackStageWords();
  const [moveOn, setMoveOn] = useState<MoveOn | null>(null);
  const confirmMoveOn = (m: MoveOn) => {
    setMoveOn(null);
    setLive("");
    const first = m.chip.firstName;
    const toWord = stageWords[m.to];
    holdUndo(
      t({ message: `Moving ${first} to ${toWord}, and sending that step's email.`, context: "admin gate board, the undo line while a move on to a later step waits" }),
      () => {
        void (async () => {
          let said = "";
          try {
            const res = await gameFetch(`/api/governance/applications/${encodeURIComponent(m.chip.ref)}/move-on`, { method: "POST", cache: "no-store", body: JSON.stringify({ to: m.to }) });
            const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
            said = res.ok
              ? t({ message: `${first} is at ${toWord}. The steps before are marked done offline, and that step's email went to them.`, context: "admin gate board, said after a move on to a later step" })
              : typeof body?.message === "string" && body.message
                ? body.message
                : t({ message: `That did not go through, and nothing was sent to ${first}.`, context: "admin gate board, a move on that failed" });
          } catch {
            said = t({ message: `That did not go through, and nothing was sent to ${first}.`, context: "admin gate board, a move on that failed" });
          }
          setLive(said);
          await load();
        })();
      },
      `gate-move-on:${m.chip.ref}`,
    );
  };
  return { moveOn, setMoveOn, confirmMoveOn };
}

/** THE ONE QUESTION BEFORE A MOVE ON: what it marks done offline, the shortlist, and the email that goes and cannot be taken back. */
export function MoveOnPanel({ moveOn, stageWords, onConfirm, onKeep }: { moveOn: MoveOn; stageWords: Record<TrackStage, string>; onConfirm: () => void; onKeep: () => void }) {
  const { t } = useLingui();
  const first = moveOn.chip.firstName;
  const to = stageWords[moveOn.to];
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="gate-next" role="group" aria-labelledby="gate-move-on-title" data-gate-move-on-panel={moveOn.to}>
      <p className="gate-eyebrow">{t({ message: "Done offline, email goes", context: "admin gate board, the move on's kicker" })}</p>
      <h4 id="gate-move-on-title" className="gate-role">{t({ message: `Move ${first} to ${to}?`, context: "admin gate board, the question before a move on to a later step" })}</h4>
      <p className="gate-lede" data-gate-move-on-says="">
        {t({ message: "Every conversation before it is marked done offline, with no scorecard. Notes already written stay. If they are not shortlisted yet, they are shortlisted.", context: "admin gate board, what a move on does to the steps before" })}
      </p>
      <p className="gate-lede" data-gate-move-on-email="">
        {moveOn.to === "references"
          ? t({ message: `The references are asked for, and ${first} gets the References and proposal email with the booking link for the next conversation.`, context: "admin gate board, a move on to References and proposal: the email that goes" })
          : t({ message: `The final conversation opens, and ${first} gets its email with the booking link.`, context: "admin gate board, a move on to Final conversation: the email that goes" })}
      </p>
      <p className="gate-small">{t({ message: "The email cannot be taken back once it goes. You have ten seconds to undo before it does.", context: "admin gate board, a move on: the email is final" })}</p>
      <p className="gate-small">
        <button ref={ref} type="button" className="gate-retry gate-go" onClick={onConfirm} data-gate-move-on-confirm="">
          {t({ message: `Move ${first} and send the email`, context: "admin gate board, confirm a move on to a later step" })}
        </button>{" "}
        <button type="button" className="gate-retry" onClick={onKeep} data-gate-move-on-keep="">
          <Trans context="admin gate board, keep the applicant where they are">Keep {first} here</Trans>
        </button>
      </p>
    </div>
  );
}

/** What this reader does next on one application, and the part of it that is due now (shared/myNextStep.ts). */
export interface MyRow {
  acts: MyAct[];
  waiting: WaitingAct[];
  waits: WaitsOn;
  turn: TalkTurn | null;
  scoreRole: string | null;
}
/** The same, by application (`GET /api/governance/applications/next-steps`), read with the board. */
export type MySteps = ReadonlyMap<string, MyRow>;

const oneOf = <T extends string>(all: readonly T[], v: unknown): T | null => ((all as readonly unknown[]).includes(v) ? (v as T) : null);

/** One served row, or a walkthrough, which names the same things; keeping only what this page knows, or null when it says nothing. PURE. */
export function myRowOf(r: unknown): MyRow | null {
  const o = (r ?? {}) as { acts?: unknown; waiting?: unknown; waits?: unknown; turn?: unknown; scoreRole?: unknown };
  const list = <T extends string>(all: readonly T[], v: unknown): T[] => (Array.isArray(v) ? v.filter((a): a is T => oneOf(all, a) !== null) : []);
  const row: MyRow = {
    acts: list(MY_ACTS, o.acts),
    waiting: list(WAITING_ACTS, o.waiting),
    waits: oneOf(WAITS_ON, o.waits) ?? "team",
    turn: oneOf(TALK_TURNS, o.turn),
    scoreRole: typeof o.scoreRole === "string" ? o.scoreRole : null,
  };
  return row.acts.length || row.waiting.length ? row : null;
}

/** The served rows, as a map by application. PURE. */
export function stepsOf(rows: readonly unknown[]): MySteps {
  const out = new Map<string, MyRow>();
  for (const r of rows) {
    const row = myRowOf(r);
    const ref = (r as { ref?: unknown } | null)?.ref;
    if (row && typeof ref === "string") out.set(ref, row);
  }
  return out;
}

/** "Your next step: ..." at the top of a card, linked to where it is done on the application's page (`base`); nothing when nothing is due from this reader now. */
export function MyStepLine({ mine, base }: { mine: MyRow | null | undefined; base: string }) {
  const { t } = useLingui();
  if (!mine || !mine.waiting.length) return null;
  const [first, ...rest] = mine.waiting;
  const more = rest.length;
  return (
    <p className="gate-card-line gate-your-step" data-gate-your-step={first}>
      <strong>{t({ message: "Your next step:", context: "admin gate board, the top of a card: the act waiting on this reader" })}</strong>{" "}
      <a className="gate-open" href={`${base}#${WAITING_ACT_ANCHOR[first!]}`} data-gate-your-step-link="">{waitingWords(first!, mine.scoreRole)}</a>
      {more ? ` ${t({ message: `(and ${more} more)`, context: "admin gate board, the top of a card: more acts wait on this reader" })}` : null}
    </p>
  );
}
