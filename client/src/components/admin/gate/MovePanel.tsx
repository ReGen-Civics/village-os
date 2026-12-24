/**
 * THE ONE QUESTION BEFORE A MOVE THAT IS THE PATH'S OWN ACT, split from Board.tsx, which is full: what the press does and
 * who is told, then the press, or why the board cannot make it.
 *
 * AN INVITATION SAYS IT IS ONE (23 Dec 2026). Dragging a new applicant to the next column asked "Move Ana to References and
 * proposal?", then invited them and left the card where it was, so the drag looked broken. It asks what it does now, offers
 * who talks with them first and a note as the application's own page does, and says where the card stays. A role that names
 * no conversations goes to the circle on the same press, and the panel says that. The first reply and the references ask
 * leave the card where it stands too, and are asked by name (gateActs.ts `isNamedByAct`).
 */
import "./gate.css";
import { useEffect, useRef, useState } from "react";
import { Trans } from "@lingui/react/macro";
import type { TrackStage } from "@shared/applicantOnboarding";
import { APPLICANT_NOTE_MAX } from "@shared/applicantWords";
import { makeFirst, movableRoles } from "@shared/conversationOrder";
import type { MailReadiness } from "@shared/letterAnswer";
import GrowingTextField from "@/components/form/GrowingTextField";
import { KitTells } from "@/components/kit/KitAct";
import { useOnboardingWords } from "@/components/openProposal/onboardingWords";
import type { Door } from "./cardDoor";
import type { Chip } from "./comingInModel";
import { inviteIs, isNamedByAct, toldFor, type ActFacts, type GateAct } from "./gateActs";

/** A move in hand: being checked, waiting on its one confirm, sending, or not a press from the board (and why). */
export type Move =
  | { chip: Chip; to: TrackStage; phase: "checking" }
  | { chip: Chip; to: TrackStage; phase: "confirm"; act: GateAct; facts: ActFacts; mail: MailReadiness }
  | { chip: Chip; to: TrackStage; phase: "sending"; act: GateAct; facts: ActFacts; mail: MailReadiness }
  | { chip: Chip; to: TrackStage; phase: "not-here"; why: "not-yours" | "not-a-press" | "failed"; who: string; next: string };

/** What rides with an invitation: who talks with them first, when it is not the role card's order, and a note they read. */
export interface InviteSays {
  order: string[] | null;
  note: string;
}

export default function MovePanel({ move, stageWords, onConfirm, onKeep, door, onMoveOn }: {
  move: Move;
  stageWords: Record<TrackStage, string>;
  onConfirm: (says?: InviteSays) => void;
  onKeep: () => void;
  door: (c: { ref: string }) => Door;
  /** The same step, done offline with its email (MoveOn.tsx), offered when the step's act is not this one press. */
  onMoveOn?: () => void;
}) {
  const OW = useOnboardingWords();
  const first = move.chip.firstName;
  const to = stageWords[move.to];
  const [firstRole, setFirstRole] = useState<string | null>(null);
  const [note, setNote] = useState("");
  // The card may stand far down the page: its question comes to the reader, title first, and the choices follow in order.
  const title = useRef<HTMLHeadingElement>(null);
  const asks = move.phase === "confirm";
  useEffect(() => {
    if (!asks) return;
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView?.({ block: "start" });
  }, [asks]);
  if (move.phase === "checking") {
    return <p className="gate-note" role="status" data-gate-move-panel="checking"><Trans context="admin gate board, a move being checked">Checking what moving {first} on would do…</Trans></p>;
  }
  if (move.phase === "not-here") {
    const who = move.who;
    const next = move.next;
    return (
      <div className="gate-next" role="status" data-gate-move-panel={move.why}>
        <p className="gate-lede">
          {move.why === "not-yours" ? (
            <Trans context="admin gate board, a move that is someone else's">Moving {first} on is for {who}. {next}</Trans>
          ) : move.why === "not-a-press" ? (
            <Trans context="admin gate board, a step that is not one press">{first} moves on when this happens: {next}</Trans>
          ) : (
            <Trans context="admin gate board, a move that could not be checked">What moving {first} on would do did not load. Nothing was sent.</Trans>
          )}
        </p>
        <p className="gate-small">
          <a className="gate-open" {...door(move.chip)}><Trans context="admin gate board, open the application from the move panel">Open {first}'s proposal</Trans></a>{" "}
          {onMoveOn && move.why !== "failed" ? <><button type="button" className="gate-retry gate-go" onClick={onMoveOn} data-gate-move-on-offer=""><Trans context="admin gate board, the move panel: move it on anyway, the step before done offline">Move {first} to {to}, done offline</Trans></button>{" "}</> : null}
          <button type="button" className="gate-retry" onClick={onKeep}><Trans context="admin gate board, close the move panel">Close</Trans></button>
        </p>
      </div>
    );
  }
  const { act } = move;
  const sending = move.phase === "sending";
  // With the village's email not connected, nothing here promises a letter (QA P4-3).
  const noMail = move.mail === "not_connected";
  const invite = act.key === "invite" ? inviteIs(move.facts) : null;
  // The conversations in the order the reader chose: whoever they put first, then the role card's own order.
  const talks = move.facts.talks ?? [];
  const at = talks.findIndex((x) => x.roleId === firstRole);
  const order = makeFirst(talks, at);
  const facts = { ...move.facts, talks: move.facts.talks && order };
  const opens = invite === "talks" ? order[0] : undefined;
  const choices = talks.filter((x) => !x.final);
  const role = opens?.role ?? "";
  const here = stageWords.review;
  return (
    <div className="gate-next" role="group" aria-labelledby="gate-move-title" data-gate-move-panel="confirm">
      <h4 id="gate-move-title" ref={title} tabIndex={-1} className="gate-role">
        {invite === "circle" ? (
          <Trans context="admin gate board, the confirm's title for our review's yes to a role that names no conversations">Send {first}'s proposal to the circle?</Trans>
        ) : invite === "talk" ? (
          <Trans context="admin gate board, the confirm's title for inviting somebody who asked only to talk">Invite {first} to talk?</Trans>
        ) : invite ? (
          <Trans context="admin gate board, the confirm's title for our review's yes">Invite {first} to the conversations?</Trans>
        ) : act.key === "shortlist" ? (
          <Trans context="admin gate board, the confirm's title for a shortlist, which moves the applicant on only once the first conversation is written up">Shortlist {first}?</Trans>
        ) : act.key === "first_reply" ? (
          <Trans context="admin gate board, the confirm's title for the first reply, which leaves the card where it stands">Send {first} the first reply?</Trans>
        ) : act.key === "ask_references" ? (
          <Trans context="admin gate board, the confirm's title for asking for references, which leaves the card where it stands">Ask {first} for references?</Trans>
        ) : (
          <Trans context="admin gate board, the confirm's title">Move {first} to {to}?</Trans>
        )}
      </h4>
      {invite === "circle" ? <p className="gate-lede"><Trans context="admin gate board, inviting for a role that names no conversations">This role names no conversations, so your yes takes the proposal straight to the circle.</Trans></p> : null}
      {opens && choices.length > 1 ? (
        <label className="gate-field">
          <span><Trans context="admin gate board, the invitation: which role holds the first conversation">Who talks with {first} first?</Trans></span>
          <select className="gate-input" value={opens.roleId} disabled={sending} onChange={(e) => setFirstRole(e.target.value)} data-gate-invite-order="">
            {choices.map((x) => <option key={x.roleId} value={x.roleId}>{x.role}</option>)}
          </select>
        </label>
      ) : null}
      {opens && !opens.booking ? (
        <p className="gate-card-line gate-card-flag" data-gate-invite-no-link="">
          <Trans context="admin gate board, the invitation: the first conversation has no booking link">{role} has no booking link, so {first} is told that they write with times.</Trans>
        </p>
      ) : null}
      <KitTells does={act.does(facts)} told={toldFor(act, facts, move.mail)} />
      {invite ? (
        <label className="gate-field">
          <span><Trans context="admin gate board, the invitation: the note's label">A note for {first}, if you like. They will read it</Trans></span>
          <GrowingTextField className="gate-input" rows={2} maxLength={APPLICANT_NOTE_MAX} value={note} disabled={sending} onChange={(e) => setNote(e.target.value)} data-gate-invite-note="" />
        </label>
      ) : null}
      {opens ? <p><Trans context="admin gate board, the invitation: where the card stands after it">The card stays in {here} until the first conversation is written up.</Trans></p> : null}
      <p className="gate-small">
        <button type="button" className="gate-retry gate-go" disabled={sending} onClick={() => onConfirm(invite ? { order: at > 0 ? movableRoles(order) : null, note: note.trim() } : undefined)} data-gate-confirm="">
          {invite === "circle" ? (
            <Trans context="admin gate board, the confirm's press for our review's yes to a role that names no conversations">Send it to the circle</Trans>
          ) : invite ? (
            <Trans context="admin gate board, the confirm's press for an invitation">Invite {first}</Trans>
          ) : act.key === "shortlist" ? (
            <Trans context="admin gate board, the confirm's press for a shortlist">Shortlist {first}</Trans>
          ) : noMail && act.key === "first_reply" ? (
            <Trans context="admin gate board, the confirm's press for the first reply when the village cannot send email: it only marks it done">Mark the first reply done</Trans>
          ) : isNamedByAct(act.primary) ? (
            OW.primary[act.primary]
          ) : noMail ? (
            <Trans context="admin gate board, the confirm's press when the village cannot send email">Move {first} on</Trans>
          ) : (
            <Trans context="admin gate board, the confirm's press">Move {first} on and send the letter</Trans>
          )}
        </button>{" "}
        <button type="button" className="gate-retry" disabled={sending} onClick={onKeep} data-gate-keep="">
          <Trans context="admin gate board, keep the applicant where they are">Keep {first} here</Trans>
        </button>
      </p>
    </div>
  );
}
