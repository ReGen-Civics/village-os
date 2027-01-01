/**
 * ONE APPLICANT'S CARD, split from Board.tsx, which is full: the list's full card, the kanban's short one
 * (CompactCard.tsx) and a member's. What each may do is handed in; nothing here decides who may act, and nothing orders,
 * scores or hides a person.
 */
import "./gate.css";
import type { MouseEvent, ReactNode } from "react";
import { Trans, useLingui } from "@lingui/react/macro";
import type { TrackStage } from "@shared/applicantOnboarding";
import type { LatestStep } from "@shared/gateBoard";
import type { GateCardsRead } from "@shared/gateCards";
import type { MoveOnTarget } from "@shared/moveOn";
import type { LetterLost } from "@shared/confirmationLetter";
import { KitFace } from "@/components/kit/KitPieces";
import { useApplicantPhoto } from "@/components/openProposal/ApplicantFaces";
import { useOnboardingWords } from "@/components/openProposal/onboardingWords";
import { mayDropOn, nextStage, voteRolesOf } from "./boardModel";
import CardBanner, { type BannerFacts } from "./CardBanner";
import CardFace, { type CardFaceFacts } from "./CardFace";
import CardTimeline from "./CardTimeline";
import CardVotes from "./CardVotes";
import { openFromBlank, type Door } from "./cardDoor";
import { arrivedOn, whoOnCard, type Chip, type MemberChip } from "./comingInModel";
import CompactCard from "./CompactCard";
import { isNamedByAct } from "./gateActs";
import { LetterLostLine } from "./LetterLost";
import type { MyRow } from "./MoveOn";
import SmallMenu, { closeMenu } from "./SmallMenu";
import WriteLetter from "./WriteLetter";

export const listed = (names: readonly string[]): string => new Intl.ListFormat(undefined, { style: "long", type: "conjunction" }).format(names);

/** The application's own decide panel: its page, at the panel that holds the decision (one press from the story). */
const decideDoor = (door: { href: string }) => ({ href: `${door.href}#op-decide-panel`, onClick: () => undefined });

/** What a card needs for its votes: this reader's served row, whether totals are theirs, and a reread after a vote. */
export interface VotesProps {
  served: GateCardsRead["cards"][string] | undefined;
  totals: boolean;
  onVoted: () => void;
  /** A booking from the calendar was flagged (shared/calendarBooking.ts). */
  calendarFlagged?: boolean;
  /** Their confirmation email was lost, and their address is not confirmed (LetterLost.tsx). */
  letterLost?: LetterLost;
}

/** Where this reader may move one card: the next step's own act, a later step done offline, or back. */
export interface CardMoves {
  onAsk: (c: Chip, to: TrackStage) => void;
  /** The later steps they may move it on to, done offline, with that step's email (MoveOn.tsx). */
  moveOnTo: readonly MoveOnTarget[];
  onMoveOn: (to: MoveOnTarget) => void;
  /** Straight to the decision, done offline, or null; and whether an offline move may be taken back. */
  offlineTo: TrackStage | null;
  mayBack: boolean;
  onOffline: (back: boolean) => void;
}

/** Who moves a card next, as its status line reads it, from the desk's stage and the reader's own next steps. */
export const bannerFactsOf = (chip: Chip, latest: LatestStep | null, mine: MyRow | undefined): BannerFacts => ({
  firstName: chip.firstName, who: chip.who, mine: mine?.waiting[0] ?? null, primary: chip.primary, waits: chip.waits, stage: chip.stage, turn: chip.turn, talk: chip.talk,
  callAt: chip.callAt, opens: chip.opens, withYou: !!mine?.acts.includes("score"), latest, arrived: chip.arrived,
});

/** A card's roles line: every role it names, less the one whose section it stands in (that heading already says it). */
function RolesLine({ roles, inRole }: { roles: readonly string[]; inRole?: string | null }) {
  const others = inRole ? roles.filter((r) => r !== inRole) : roles;
  if (!others.length) return null;
  const names = listed(others);
  return (
    <p className="gate-card-line" data-gate-card-roles="">
      {others.length < roles.length ? <Trans context="admin gate board, a card in one role's section: the other roles the same proposal names">Also proposing for {names}</Trans> : names}
    </p>
  );
}

/** MOVE TO, a small menu: three dots in the head of the kanban's card, its name in the full card's row. An act that leaves the card where it stands is named by the act, never by the next column. */
function MoveMenu({ chip, stageWords, moves, dots }: { chip: Chip; stageWords: Record<TrackStage, string>; moves: CardMoves; dots: boolean }) {
  const { t } = useLingui();
  const OW = useOnboardingWords();
  const first = chip.firstName;
  const next = nextStage(chip.stage);
  const movable = next !== null && mayDropOn(chip, next);
  if (!movable && !moves.offlineTo && !moves.mayBack && !moves.moveOnTo.length) return null;
  const offline = (to: TrackStage): string => t({ message: `${stageWords[to]}, done offline`, context: "admin gate board, the move menu: straight to a later step because the steps before were done offline" });
  const nextWords = (to: TrackStage): string =>
    isNamedByAct(chip.primary)
      ? OW.primary[chip.primary]
      : chip.primary !== "review"
      ? stageWords[to]
      : chip.talks === 0 && !chip.conversation
        ? t({ message: "Send it to the circle", context: "admin gate board, the move menu: our review's yes to a role that names no conversations" })
        : t({ message: "Invite to the conversations", context: "admin gate board, the move menu: our review's yes" });
  const press = (act: () => void) => (e: MouseEvent<HTMLButtonElement>) => { closeMenu(e.currentTarget); act(); };
  return (
    <SmallMenu name="move" mark={dots ? undefined : t({ message: "Move to", context: "admin gate board, the card's move menu, short" })} label={t({ message: `Move ${first} to another step`, context: "admin gate board, the card's move menu" })}>
      {movable ? <button type="button" data-gate-move-to={next} onClick={press(() => moves.onAsk(chip, next!))}>{nextWords(next!)}</button> : null}
      {moves.moveOnTo.map((to) => <button key={to} type="button" data-gate-move-on={to} onClick={press(() => moves.onMoveOn(to))}>{offline(to)}</button>)}
      {moves.offlineTo ? <button type="button" data-gate-move-offline={moves.offlineTo} onClick={press(() => moves.onOffline(false))}>{offline(moves.offlineTo)}</button> : null}
      {moves.mayBack ? <button type="button" data-gate-move-back="" onClick={press(() => moves.onOffline(true))}>{t({ message: "Back, undo the offline move", context: "admin gate board, the move menu: undo an offline move" })}</button> : null}
    </SmallMenu>
  );
}

/** A card's head: their face, the name, and the card's one door, its primary act, where the eye lands (cardDoor.ts). */
function CardHead({ name, door, first, photo = null }: { name: string; door: Door; first: string; photo?: { photo: string | null; headers: Record<string, string> } | null }) {
  const { t } = useLingui();
  // Their own photo, when they gave one (the lead, 8 Dec 2026), in place of the initials; read through the desk's door.
  const src = useApplicantPhoto(photo?.photo ?? null, photo?.headers ?? {});
  return (
    <div className="gate-card-head">
      {/* Their initials, the kit's face: a card is a person (admin phone pass, 7 Dec 2026). Read once, by the name beside it. */}
      {src ? <img src={src} alt="" width={36} height={36} className="gate-face-mark gate-face-photo" data-gate-photo="" /> : <KitFace name={name} size={36} className="gate-face-mark" />}
      <p className="gate-card-name">{name}</p>
      <a className="gate-open gate-door" {...door} data-gate-door="" aria-label={t({ message: `Open ${first}'s proposal`, context: "admin gate board, a card's door" })}><Trans context="admin gate board, a card's door, short">Open</Trans></a>
    </div>
  );
}

export interface CardProps {
  chip: Chip;
  stageWords: Record<TrackStage, string>;
  door: Door;
  /** The door to the act due from this reader here, or null. */
  act: Door | null;
  votes: VotesProps;
  face: CardFaceFacts | null;
  moves: CardMoves;
  /** The latest step, for the status line, and the moment it is read against. */
  latest: LatestStep | null;
  nowMs: number;
  /** What this reader does next here, and what of it is due now (shared/myNextStep.ts). */
  mine?: MyRow;
  /** Their voice (CardVoice.tsx) and the neutral AI note (CardNote.tsx, inside the comments), where they are for this reader. */
  voice?: ReactNode;
  note?: ReactNode;
  /** The role section it stands in, and the big picture inside an opened role (CardPortrait.tsx). */
  inRole?: string | null;
  portrait?: ReactNode;
  /**
   * The kanban's short card, and whether this reader may drag it (boardModel.ts `draggableCard`). The drag is told to the
   * board either way: the name is a link, and a link drags by itself, so a drop somebody may not make is answered with why.
   */
  compact?: boolean;
  drag?: { may: boolean; onStart: () => void; onEnd: () => void } | null;
}

export function Card({ chip, stageWords, door, act, votes, face, moves, latest, nowMs, mine, voice = null, note = null, inRole = null, portrait = null, compact = false, drag = null }: CardProps) {
  const { t } = useLingui();
  const first = chip.firstName;
  const when = arrivedOn(chip.arrived);
  // Said whole on the card, so it wraps on a phone; the short form stays for the story's own line.
  const who = whoOnCard(chip.who) || chip.whoShort;
  // The latest step, when, and who acts next, coloured by who acts; what is due from the reader is a door to where it is done.
  const banner = <CardBanner facts={bannerFactsOf(chip, latest, mine)} nowMs={nowMs} door={act} more={Math.max(0, (mine?.waiting.length ?? 0) - 1)} short={compact} />;
  const menu = <MoveMenu chip={chip} stageWords={stageWords} moves={moves} dots={compact} />;
  const actions = (
    <div className="gate-card-row" role="group" aria-label={t({ message: `What you can do with ${first}'s card`, context: "admin gate board, a card's row of actions" })}>
      <CardVotes cardRef={chip.ref} first={first} tag={stageWords[chip.stage]} served={votes.served} totals={votes.totals} onVoted={votes.onVoted} roles={voteRolesOf(chip, inRole)} note={note} />
      <WriteLetter cardRef={chip.ref} first={first} />
      <CardTimeline cardRef={chip.ref} first={first} waitingOn={who} yours={chip.yours} door={door} decide={decideDoor(door)} />
      {voice}
      {compact ? null : menu}
    </div>
  );
  const flagged = (
    <>
      <LetterLostLine lost={votes.letterLost} />
      {votes.calendarFlagged ? (
        <p className="gate-card-line gate-card-flag" role="note" data-gate-calendar-flag="">
          <Trans context="admin gate board, a card whose booking from the calendar was flagged">A booking from the calendar needs a look. The timeline says why.</Trans>
        </p>
      ) : null}
    </>
  );
  return (
    <li
      className={compact ? "gate-card gate-card-compact" : "gate-card"}
      data-gate-card={chip.ref}
      data-yours={chip.yours ? "" : undefined}
      data-gate-opens=""
      draggable={!!drag?.may}
      onDragStart={(e) => {
        e.dataTransfer?.setData("text/plain", chip.ref);
        drag?.onStart();
      }}
      onDragEnd={drag?.onEnd}
      onClick={openFromBlank}
    >
      {compact ? (
        <CompactCard chip={chip} door={door} face={face} votes={votes} banner={banner} flagged={flagged} actions={actions} menu={menu} />
      ) : (
        <>
          {portrait}
          <CardHead name={chip.name} door={door} first={first} photo={face?.faces ?? null} />
          <RolesLine roles={chip.roles} inRole={inRole} />
          {banner}
          {/* The day it arrived, once the status line has a later step to say. Whose move it is stands there, once. */}
          {chip.arrived && latest && latest.kind !== "confirmed" ? <p className="gate-card-line"><Trans context="admin gate board, a card's arrival">Arrived {when}</Trans></p> : null}
          {/* Where they live, their years, whether they'd live here (the lead, 30 Nov 2026), for the people reviewing only. */}
          <CardFace face={face} />
          {flagged}
          {/* Every act in one row, which wraps to two on a phone; an opened box takes the full width below it (gate.css). */}
          {actions}
        </>
      )}
    </li>
  );
}

/** A member's application: its tag is the words its own path gives its status; it has no column of the board's. */
export function MemberCard({ chip, door, votes, inRole = null, portrait = null }: { chip: MemberChip; door: Door; votes: VotesProps; inRole?: string | null; portrait?: ReactNode }) {
  const { t } = useLingui();
  const first = chip.firstName;
  return (
    <li className="gate-card" data-gate-card={chip.ref} data-gate-opens="" onClick={openFromBlank}>
      {portrait}
      <CardHead name={chip.name} door={door} first={first} />
      <RolesLine roles={chip.roles} inRole={inRole} />
      <div className="gate-card-row" role="group" aria-label={t({ message: `What you can do with ${first}'s card`, context: "admin gate board, a card's row of actions" })}>
        <CardVotes cardRef={chip.ref} first={first} tag={chip.statusWords} served={votes.served} totals={votes.totals} onVoted={votes.onVoted} roles={voteRolesOf(chip, inRole)} />
        <CardTimeline cardRef={chip.ref} first={first} waitingOn={chip.whoShort} yours={chip.yours} door={door} decide={decideDoor(door)} />
      </div>
    </li>
  );
}
