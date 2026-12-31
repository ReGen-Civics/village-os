/**
 * STARTING THE GAME: the card on Journey to Launch that opens the village's
 * vote on starting its Game (R74). Moved out of pages/JourneyToLaunch.tsx when
 * the founder-path pass of 2026-11-01 gave it the governance gate and an
 * in-page refusal, and the page crossed the monolith ratchet's 1,000 lines.
 * Nothing about it changed in the move except those two additions.
 */
import { Link } from "wouter";
import { SeedGlint } from "@/components/sacred/living";
import StewardSlatePicker, { type StewardCandidate } from "@/components/governance/StewardSlatePicker";
import { BTN_PRIMARY, LINK } from "@/components/journey/look";
import { useAppWords } from "@/hooks/useAppWords";
import { useTokensWord } from "@/hooks/useTokenNames";
import { Trans, useLingui } from "@lingui/react/macro";
import { launchDoors, type LaunchFacts } from "@shared/launchFacts";

/**
 * THE LAUNCH'S RULE IN THE READER'S LANGUAGE, from the two facts the server's own sentence (`why`) is made of: who votes and
 * how many yeses it takes. The English is `launchRuleSentence` (shared/ballotSubjects.ts) and `FOUNDERS_COUNT_ONCE`, word
 * for word, and StartTheGame.test.tsx holds it there. Null when a fact is missing, so an older server's sentence stands.
 */
function useLaunchRule(vote: LaunchVote | null): string | null {
  const { t } = useLingui();
  if (!vote?.roll || !vote.yesNeeded) return null;
  const count = vote.yesNeeded === 3 ? t({ message: "three", context: "launch vote card, how many must say yes, inside a sentence" }) : String(vote.yesNeeded);
  return vote.roll === "members"
    ? t({ message: `Every member who holds a voice votes on starting the Game, each counted once. It carries the moment ${count} of them have said yes, unless one of them has said no. A no holds it until that member changes their answer. Each person on this roll counts once, whatever weight the village gives its ordinary votes.`, context: "launch vote card, the rule when every member votes" })
    : t({ message: `Only founding members vote on starting the Game. It carries the moment ${count} of them have said yes, unless one of them has said no. A no holds it until that founding member changes their answer. Each person on this roll counts once, whatever weight the village gives its ordinary votes.`, context: "launch vote card, the rule when the founders vote" });
}

/** What `/api/admin/launch` says about the launch vote itself (R74). */
export interface LaunchVote {
  /**
   * Whether the governance module is on for members. The vote is held there,
   * and `POST /api/admin/launch/propose` refuses while it is off, a refusal
   * this card used to learn about only by asking and getting a browser alert.
   * Absent on a server older than the field, which reads as "not known".
   */
  governanceOn?: boolean;
  /** How many founders are on the launch roll today. Null when the roll could not be read. */
  onTheRoll: number | null;
  /** The roll is short of the floor, said as a fact. Null when it is not. */
  tooFew: string | null;
  /**
   * How many founder yeses carry the vote (Rye, 2026-11-27: only founders vote
   * on the launch). Absent on a server older than the field.
   */
  yesNeeded?: number | null;
  /** Who the launch asks: the founders as shipped, or every member who holds a voice. Absent on an older server. */
  roll?: "founders" | "members";
  /**
   * This village is already issuing and never held its launch vote, so the
   * vote it may open is a RATIFYING one: it puts the launch on the record and
   * never restarts issuance (Rye, 2026-11-27). Absent on an older server.
   */
  ratifying?: boolean;
  /** The instant issuance began, which a ratifying vote never moves. */
  issuingSince?: string | null;
  /**
   * Nobody can open this vote today: opening it is a founder's act and no
   * founder can sign in (server/lib/launchRoll.ts, `nobodyCanOpen`). The card
   * says so in place of a way through and draws no button. `waitingOn` names
   * founder accounts that have never signed in, and is empty when nobody holds
   * the role. Absent on an older server, and null when somebody can open it.
   */
  nobodyCanOpen?: { waitingOn: string[]; issuing: boolean } | null;
  unityPct: number | null;
  quorumPct: number | null;
  minElectorate: number | null;
  why: string | null;
  /**
   * The vote open now. `silenced` names who on its frozen roll can no longer answer (an account marked an agent's
   * after it opened), `canStillAnswer` counts the people who can, and `cannotCarry` says the yeses are out of reach.
   * The three are absent on an older server.
   */
  openBallot: { id: string; title: string; closesAt: string; electorateCount: number; voted: number; silenced?: string[]; canStillAnswer?: number; cannotCarry?: boolean } | null;
  /** `held`: the vote carried and was refused at the carry, with the reason the Game did not start. */
  past: Array<{ id: string; status: string; closedAt: string | null; outcomeNote: string | null; held?: string | null }>;
}

/**
 * STARTING THE GAME (R74). The card that used to mark a village launched.
 *
 * Five states, so each gets its own words and nothing is inferred from a
 * missing field:
 *
 *   a vote is running     what it is waiting for, and where to go and vote
 *   already issuing       tokens are issued here and no launch vote was held.
 *                         The server refuses to open the vote for this village
 *                         (`POST /api/admin/launch/propose` reads `game-start`),
 *                         so the card says that plainly and offers no button
 *   the roll is short     how many hold a voice, and how many more
 *   ready to ask          the ask, with what carrying it needs
 *   items still open      how many, unchanged from before
 *
 * R55 and R56 govern every sentence here. A village that has not started is
 * YOUNG. There is no countdown, nothing is late, no village is compared to
 * another, and the one cautionary-looking line is a count of people, which is
 * a thing the founder cannot otherwise see.
 */
export default function StartTheGame({
  status,
  vote,
  facts,
  isFounder,
  busy,
  onAsk,
  candidates,
  powerCount,
  slate,
  onToggleSlate,
  refusal,
}: {
  status: any;
  vote: LaunchVote | null;
  /**
   * Where the village stands (`shared/launchFacts.ts`), or null when that read
   * has not arrived. Null reads as "may be asked", which is what this card
   * assumed before the facts existed; the server still answers for itself.
   */
  facts?: LaunchFacts | null;
  isFounder: boolean;
  busy: boolean;
  onAsk: () => void;
  candidates: StewardCandidate[];
  powerCount: number;
  slate: string[];
  onToggleSlate: (id: string) => void;
  /** What the server said when it refused the ask, shown on the card. */
  refusal: string;
}) {
  const { t } = useLingui();
  // The village may name its launch vote (gap G7); blank keeps the platform's name.
  const launchName = useAppWords()("launch", "name") ?? t({ message: "Start the Game", context: "launch vote card, the heading when the village has not named its launch vote" });
  // What this village calls all its tokens together, so the sentence below is in its own words.
  const tokens = useTokensWord();
  const rule = useLaunchRule(vote);
  const running = vote?.openBallot ?? null;
  const shortOfPeople = !!vote?.tooFew;
  const governanceOff = vote?.governanceOn === false;
  // The card reads the fact the button's own door reads (shared/launchFacts.ts).
  const cannotBeAsked = !running && !!facts && !launchDoors(facts).voteCanBeAsked;
  // Issuing with no vote held: from the launch read, or from the facts when that read is the one in hand.
  const alreadyIssuing = !!vote?.ratifying || (!!facts && facts.issuing && !facts.voteCarried && !facts.checklistFrozen);
  const issuingSince = vote?.issuingSince ?? facts?.issuingSince ?? null;
  const issuingDay = issuingSince ? new Date(issuingSince).toLocaleDateString() : "";
  // Nobody can open it today: one plain line, no way through and no button (the composed review of train 149, B1).
  const nobody = !running ? vote?.nobodyCanOpen ?? null : null;
  const voted = running?.voted;
  const electorateCount = running?.electorateCount;
  const closesOn = running ? new Date(running.closesAt).toLocaleDateString() : "";
  const blockingOpen = status.blockingOpen;
  const canAsk = !!status.readyToLaunch && !shortOfPeople && !governanceOff && !running && isFounder && !cannotBeAsked && !nobody;

  return (
    <section
      className={`rounded-xl border bg-card p-5 text-card-foreground shadow-sm ${
        status.readyToLaunch && !shortOfPeople && !(vote?.nobodyCanOpen && !vote?.openBallot) ? "border-notice/60" : "border-border"
      }`}
    >
      <div className="flex items-center gap-3 flex-wrap justify-between">
        <div>
          <p className="font-semibold text-foreground flex items-center gap-2">
            <SeedGlint className="w-4 h-4 text-notice" /> {launchName}
          </p>
          {/* One line, in one element. A village already issuing may hold this vote once (server/lib/launchRatify.ts), and it
              keeps the name (Rye, 2026-11-28: "Let's stay with start the game and have it as the 'birthday of the game'
              going forward"). So it is told what does not restart, and what begins the day the vote carries. */}
          {!running && (alreadyIssuing || governanceOff) && (
            <p data-testid={alreadyIssuing ? "start-already-issuing" : undefined} className="text-xs text-muted-foreground mt-1 max-w-md">
              {alreadyIssuing && (
                <>
                  {nobody ? (
                    issuingDay ? (
                      <Trans context="StartTheGame, a village already issuing that nobody can open the vote for">This village has been issuing {tokens} since {issuingDay}, and that does not restart.</Trans>
                    ) : (
                      <Trans context="StartTheGame, a village already issuing that nobody can open the vote for">This village is already issuing {tokens}, and that does not restart.</Trans>
                    )
                  ) : issuingDay ? (
                    <Trans context="StartTheGame, a village already issuing">This village has been issuing {tokens} since {issuingDay}, and that does not restart. The day this vote carries is the Game's birthday, and Moon 1 is the moon it falls in.</Trans>
                  ) : (
                    <Trans context="StartTheGame, a village already issuing">This village is already issuing {tokens}, and that does not restart. The day this vote carries is the Game's birthday, and Moon 1 is the moon it falls in.</Trans>
                  )}
                  {governanceOff && " "}
                </>
              )}
              {governanceOff && (
              <Trans context="StartTheGame, p">The vote is held in the governance module, and it is off for members.{" "}
              <Link href="/modules/governance" className={LINK}>
                Turn it on for members first
              </Link>
              .
            </Trans>)}</p>
          )}
          {nobody && !cannotBeAsked && <NobodyCanOpenLine nobody={nobody} />}
          {!cannotBeAsked && !nobody && (<>
          {!running && !status.readyToLaunch && shortOfPeople && (
            <p className="text-xs text-muted-foreground mt-1 max-w-md">{vote?.tooFew}</p>
          )}
          <p className="text-xs text-muted-foreground mt-1 max-w-md">
            {running
              ? t({ message: `The village is voting on this now. ${voted} of ${electorateCount} have answered, and it closes on ${closesOn}.`, context: "launch vote card, a vote is open" })
              : !status.readyToLaunch
                ? t({ message: `${blockingOpen} item(s) on the journey still block the vote. The button opens when they read done.`, context: "launch vote card, items still block the vote" })
                : shortOfPeople
                  ? vote?.tooFew
                  : rule ?? vote?.why ?? t({ message: "This opens the village's vote on starting its Game.", context: "launch vote card, what the button does" })}
          </p>
          {running && running.silenced && running.silenced.length > 0 && <SilencedLine running={running} yesNeeded={vote?.yesNeeded ?? null} />}
          {!running && status.readyToLaunch && !shortOfPeople && vote?.onTheRoll != null && (
            <p className="text-xs text-muted-foreground mt-1 max-w-md">
              <Trans context="StartTheGame, p">{vote.onTheRoll} people are on its roll today, and the vote carries without waiting for its window to end.</Trans>
            </p>
          )}
          </>)}
        </div>
        {running ? (
          <Link
            href={`/governance/decisions/${running.id}`}
            className={BTN_PRIMARY}
          >
            <Trans context="StartTheGame, Link">Open the vote
          </Trans></Link>
        ) : cannotBeAsked || nobody ? null : (
          <button
            onClick={onAsk}
            disabled={!canAsk || busy}
            title={isFounder ? undefined : t({ message: "Opening this vote is a founder's act", context: "StartTheGame, title" })}
            className={BTN_PRIMARY}
          >
            <Trans context="StartTheGame, button">Ask the village
          </Trans></button>
        )}
      </div>

      {/* THE SLATE IS PART OF THE PROPOSAL, so it is picked on the same card
          that opens it and never in a step of its own. It is hidden once a
          vote is running, because the slate froze when that vote opened and an
          editable list beside a frozen one would read as a list somebody could
          still change. */}
      {refusal && (
        <p role="alert" className="mt-3 rounded-lg border border-destructive bg-card px-3 py-2 text-sm text-destructive">
          {refusal}
        </p>
      )}
      {!running && isFounder && !cannotBeAsked && !nobody && <StewardSlatePicker candidates={candidates} powerCount={powerCount} chosen={slate} onToggle={onToggleSlate} disabled={busy} />}

      {/*
        * Every time this village has asked before. A vote that closed without
        * starting the Game is part of the journey and belongs on the record,
        * so nobody has to wonder whether the last one happened.
        */}
      {vote && vote.past.length > 0 && (
        <ul className="mt-4 border-t border-border pt-3 space-y-1.5">
          {vote.past.map((p) => (
            <li key={p.id} className="text-xs text-muted-foreground">
              <Link href={`/governance/decisions/${p.id}`} className={LINK}>
                {p.closedAt ? new Date(p.closedAt).toLocaleDateString() : t({ message: "Closed", context: "launch vote card, a past vote with no closing date" })}
              </Link>
              {": "}
              {p.held
                ? t({ message: "carried, and the Game has not started", context: "StartTheGame, a past launch vote refused at the carry" })
                : p.status === "no_quorum"
                ? t({ message: "too few on the roll said yes", context: "StartTheGame, a past launch vote" })
                : p.status === "withdrawn"
                  ? t({ message: "called off", context: "StartTheGame, a past launch vote" })
                  : p.status === "failed"
                    ? t({ message: "did not carry", context: "StartTheGame, a past launch vote" })
                    : p.status}
              {p.held ? `. ${p.held}` : p.outcomeNote ? `. ${p.outcomeNote}` : ""}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * THE LEDGER'S LINE FOR A VILLAGE THAT CANNOT OPEN ITS VOTE: what is true, why,
 * and the one thing that would change it where there is one. Plain and exact,
 * with no image (lanes\VOICE.md, "The Ledger").
 */
/** Who on the open vote's roll can no longer answer, and whether the vote can still carry without them. */
function SilencedLine({ running, yesNeeded }: { running: NonNullable<LaunchVote["openBallot"]>; yesNeeded: number | null }) {
  const { t } = useLingui();
  const names = running.silenced ?? [];
  const who = names.length <= 1 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} ${t({ message: "and", context: "StartTheGame, an open vote's roll: between the last two names" })} ${names[names.length - 1]}`;
  const left = running.canStillAnswer ?? 0;
  const first = names.length === 1
    ? t({ message: `${who} is on this vote's roll and the account is now an agent's, so that answer cannot be given.`, context: "StartTheGame, an open vote's roll holds one account that is now an agent's" })
    : t({ message: `${who} are on this vote's roll and the accounts are now agents', so those answers cannot be given.`, context: "StartTheGame, an open vote's roll holds accounts that are now agents'" });
  const second = running.cannotCarry
    ? yesNeeded != null
      ? t({ message: `${left} can still answer and ${yesNeeded} yeses are needed, so this vote cannot carry. It ends when its window closes, and a founder can open a new one on today's roll.`, context: "StartTheGame, an open vote that cannot carry" })
      : t({ message: "This vote cannot carry. It ends when its window closes, and a founder can open a new one on today's roll.", context: "StartTheGame, an open vote that cannot carry, the number not known" })
    : t({ message: `${left} can still answer, and the vote can still carry.`, context: "StartTheGame, an open vote that can still carry" });
  return (
    <p data-testid="start-silenced" data-cannot-carry={running.cannotCarry ? "yes" : "no"} className="text-xs text-foreground mt-1 max-w-md">
      {first} {second}
    </p>
  );
}

function NobodyCanOpenLine({ nobody }: { nobody: { waitingOn: string[]; issuing: boolean } }) {
  const { t } = useLingui();
  const names = nobody.waitingOn;
  const who = names.length <= 1 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} ${t({ message: "or", context: "StartTheGame, nobody can open the vote: between the last two names" })} ${names[names.length - 1]}`;
  return (
    <p data-testid="start-nobody-can-open" className="text-xs text-foreground mt-1 max-w-md">
      {names.length > 0
        ? t({ message: `Nobody can open this vote until ${who} signs in. Opening it is a founder's act, and no founder has signed in yet. Signing in puts that founder on the roll and lets them open it once the roll has enough people.`, context: "StartTheGame, nobody can open the vote until a founder signs in" })
        : nobody.issuing
          ? t({ message: "Nobody can open this vote today. Opening it is a founder's act, and nobody in this village holds the founder role. Only a founder can give that role, so nobody can be made one now, and changing who the launch asks does not change who may open it.", context: "StartTheGame, nobody can open the vote: no founder, the village is issuing" })
          : t({ message: "Nobody can open this vote today. Opening it is a founder's act, and nobody in this village holds the founder role.", context: "StartTheGame, nobody can open the vote: no founder" })}
    </p>
  );
}
