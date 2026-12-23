/**
 * MOVE ON TO ANY LATER STEP, FROM THE BOARD (the steward for people and onboarding, 14 Dec 2026: "can we change it
 * that I can move cards to any step of the process (my role can) whenever I want"; their choice, "Done offline, send
 * letter"). Split from Board.tsx beside OfflineMove.tsx, which keeps the move to the decision that sends nothing.
 *
 *   - `useMoveOn`: the move in hand and its one press, held ten seconds for Undo (adminUndo.ts), then the route
 *     (`/api/governance/applications/:ref/move-on`, shared/moveOn.ts).
 *   - `MoveOnPanel`: the one question before it: what is marked done offline, the shortlist, the email that goes.
 *   - `useMySteps` and `MyStepLine`: what waits on this reader, at the top of each card (shared/myNextStep.ts).
 *
 * The email the move sends cannot be taken back, so there is no "move back" for it on the board. A card moved on by
 * mistake is put right on its page with the people involved.
 */
import "./gate.css";
import { useEffect, useRef, useState } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import { TRACK, type TrackStage } from "@shared/applicantOnboarding";
import { MOVE_ON_TARGETS, type MoveOnTarget } from "@shared/moveOn";
import { MY_ACT_ANCHOR, MY_ACTS, type MyAct } from "@shared/myNextStep";
import { holdUndo } from "@/components/admin/adminUndo";
import { useTrackStageWords } from "@/components/openProposal/trackStageWords";
import { gameFetch } from "@/lib/gameApi";
import { myStepWords } from "@/components/openProposal/myStepWords";
import type { Chip } from "./comingInModel";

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

/** What waits on this reader, by application (`GET /api/governance/applications/next-steps`), read again with the board. */
export type MySteps = ReadonlyMap<string, { acts: MyAct[]; scoreRole: string | null }>;

/** Reads the reader's next steps whenever the board reads again (`stamp` changes). Empty until it answers, or on a refusal. */
export function useMySteps(stamp: unknown): MySteps {
  const [steps, setSteps] = useState<MySteps>(new Map());
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const res = await gameFetch("/api/governance/applications/next-steps", { cache: "no-store" });
        const body = (await res.json().catch(() => null)) as { rows?: unknown } | null;
        if (!live || !res.ok || !Array.isArray(body?.rows)) return;
        setSteps(stepsOf(body!.rows as unknown[]));
      } catch {
        // The line is help, never a blocker: the board stands without it.
      }
    })();
    return () => {
      live = false;
    };
  }, [stamp]);
  return steps;
}

/** The served rows, as a map by application, keeping only acts this page knows. PURE. */
export function stepsOf(rows: readonly unknown[]): MySteps {
  const out = new Map<string, { acts: MyAct[]; scoreRole: string | null }>();
  for (const r of rows as Array<{ ref?: unknown; acts?: unknown; scoreRole?: unknown }>) {
    if (!r || typeof r.ref !== "string" || !Array.isArray(r.acts)) continue;
    const acts = r.acts.filter((a): a is MyAct => (MY_ACTS as readonly unknown[]).includes(a));
    if (acts.length) out.set(r.ref, { acts, scoreRole: typeof r.scoreRole === "string" ? r.scoreRole : null });
  }
  return out;
}

/** "Your next step: ..." at the top of a card, linked to where it is done on the application's page (`base`); nothing when nothing waits on this reader. */
export function MyStepLine({ mine, base }: { mine: { acts: MyAct[]; scoreRole: string | null } | undefined; base: string }) {
  const { t } = useLingui();
  if (!mine || !mine.acts.length) return null;
  const [first, ...rest] = mine.acts;
  const more = rest.length;
  return (
    <p className="gate-card-line gate-your-step" data-gate-your-step={first}>
      <strong>{t({ message: "Your next step:", context: "admin gate board, the top of a card: the act waiting on this reader" })}</strong>{" "}
      <a className="gate-open" href={`${base}#${MY_ACT_ANCHOR[first!]}`} data-gate-your-step-link="">{myStepWords(first!, mine.scoreRole)}</a>
      {more ? ` ${t({ message: `(and ${more} more)`, context: "admin gate board, the top of a card: more acts wait on this reader" })}` : null}
    </p>
  );
}
