/**
 * THE VOTE WIDGET: a small state machine with one job, which is to make
 * changing your mind feel safe.
 *
 * The engine allows a re-vote until the ballot closes (`castVote` upserts on
 * the primary key), and a permission nobody can see is a permission nobody
 * uses. Hypha carries this as a tooltip on the voted button (harvest section
 * 2: "You can change your vote until the voting period closes"); here it is
 * that tooltip AND a line of standing copy AND the fact that the three
 * choices stay on screen after you pick one, greyed but live. A widget that
 * collapses to "You voted yes" and hides the other two has told the member
 * their vote is final while the engine says it is not.
 *
 * The states, in order of how a member meets them:
 *
 *   OUTSIDE     not on the frozen roll. Says so plainly, and says only what
 *               this card can know: how a roll is set. WHY THIS READER is off
 *               it belongs to "Your weight" in the rail, which reads the gate.
 *   OPEN        three buttons. Consent mode opens a reason box on `no`,
 *               because a no there is an objection and an objection carries
 *               its reasoning.
 *   VOTED       the same three buttons with yours marked, and the change
 *               permission stated rather than implied.
 *   LOCKED      the period ended. Votes are frozen and the ballot is waiting
 *               for a person, which is a different sentence from "closed".
 *   DECIDED     the ballot is closed. The widget stands down entirely.
 *
 * ACCESSIBILITY. The three choices are toggle buttons in a named group, and
 * that is deliberate rather than a radiogroup. A radiogroup promises roving
 * focus, where Tab reaches the group and arrows move inside it, and each of
 * these buttons is a separate ACT that sends a request, so all three stay
 * individually reachable by Tab. `aria-pressed` carries which one is yours.
 * The choice is named in text beside a shape, never by colour alone, and
 * every target clears 44px.
 */
import { useState } from "react";
import { CircleCheck, CircleMinus, CircleX } from "lucide-react";
import type { VoteChoice } from "@shared/governanceEngine";
import InfoTip from "@/components/InfoTip";
import type { Ballot } from "./governanceApi";
import { launchVotePress, type LaunchVotePress } from "@shared/launchVotePress";
import BreathingLoader from "@/components/natural/BreathingLoader";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import GrowingTextField from "@/components/form/GrowingTextField";

const CHOICES: Array<{ id: VoteChoice; label: MessageDescriptor; icon: typeof CircleCheck; meaning: MessageDescriptor }> = [
  { id: "yes", label: msg({ message: "Yes", context: "vote widget, the button for voting yes" }), icon: CircleCheck, meaning: msg({ message: "I am for this", context: "vote widget, what voting yes means" }) },
  { id: "abstain", label: msg({ message: "Abstain", context: "vote widget, the button for abstaining" }), icon: CircleMinus, meaning: msg({ message: "Count me present, without a side", context: "vote widget, what abstaining means" }) },
  { id: "no", label: msg({ message: "No", context: "vote widget, the button for voting no" }), icon: CircleX, meaning: msg({ message: "I am against this", context: "vote widget, what voting no means" }) },
];

/**
 * K49 point 13: on the vote that can stop a crowdpool member notice, yes STOPS a steward's answer to their own offer, so
 * the two buttons say what they do. Every other vote keeps the words above.
 */
const NOTICE_CHOICES: Partial<Record<VoteChoice, { label: MessageDescriptor; meaning: MessageDescriptor }>> = {
  yes: { label: msg({ message: "Stop it", context: "vote widget, yes on the vote that can stop a crowdpool member notice" }), meaning: msg({ message: "Stop the steward's answer to their own offer", context: "vote widget, what yes means on a crowdpool member notice's vote" }) },
  no: { label: msg({ message: "Let it go ahead", context: "vote widget, no on the vote that can stop a crowdpool member notice" }), meaning: msg({ message: "Let it go ahead once the vote closes", context: "vote widget, what no means on a crowdpool member notice's vote" }) },
};
const choicesFor = (subjectType: string) => (subjectType === "crowdpool_notice" ? CHOICES.map((c) => ({ ...c, ...(NOTICE_CHOICES[c.id] ?? {}) })) : CHOICES);

/** The choice as it reads inside a sentence ("Your vote stands as yes"). */
const CHOICE_IN_SENTENCE: Record<VoteChoice, MessageDescriptor> = {
  yes: msg({ message: "yes", context: "vote widget, your choice, said inside a sentence" }),
  abstain: msg({ message: "abstain", context: "vote widget, your choice, said inside a sentence" }),
  no: msg({ message: "no", context: "vote widget, your choice, said inside a sentence" }),
};

const CHOSEN_STYLE: Record<VoteChoice, string> = {
  yes: "border-open bg-open/10 text-open",
  abstain: "border-muted-foreground bg-muted text-muted-foreground",
  no: "border-destructive bg-destructive/10 text-destructive",
};

export default function VoteWidget({
  ballot,
  onVote,
  busy,
  nomination,
}: {
  ballot: Ballot;
  onVote: (choice: VoteChoice, reason?: string, standsForSteward?: boolean) => Promise<void>;
  busy: boolean;
  /**
   * SET ONLY WHEN THIS VILLAGE'S LAUNCH PROPOSAL NAMED THIS READER for the
   * steward's seat (0220). Undefined on every other ballot and for every other
   * member, and the whole block below then renders nothing.
   *
   * THE ACCEPTANCE IS PART OF THE VOTE AND NOT A BUTTON BESIDE IT, because it
   * has nowhere else to live: `ballot_votes.stands_for_steward` is the one home
   * of a yes, and `ballot_votes.choice` is NOT NULL, so there is no row to carry
   * an acceptance until this member votes. Rye's design puts the slate in the
   * proposal to be voted on, and this is what that means for the person named:
   * you answer the village and you answer the seat in one act.
   *
   * DECLINING IS NOT HERE. It lives in the slate panel, where the village can
   * see it, because a decline has to be sayable by somebody who has not voted
   * and has to be visible to everybody once it is.
   */
  nomination?: { answer: "accepted" | "declined" | "waiting"; powerCount: number };
}) {
  const { t } = useLingui();
  const [reason, setReason] = useState(ballot.myVote?.reason ?? "");
  const [reasonFor, setReasonFor] = useState<VoteChoice | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /**
   * Seeded from what the server recorded, so a reload shows the answer the
   * close will actually read rather than an unticked box beside an accepted
   * seat. A declined nominee sees no box at all, so this starts false for them
   * and nothing can send a yes underneath a no.
   */
  const [accepts, setAccepts] = useState(nomination?.answer === "accepted");

  const consent = ballot.method === "consent";
  const decided = ballot.status !== "open";
  const locked = !decided && Date.parse(ballot.closesAt) <= Date.now();
  const outside = ballot.myWeight === null;
  const mine = ballot.myVote?.choice ?? null;
  const mineWord = mine ? (CHOICE_IN_SENTENCE[mine] ? i18n._(CHOICE_IN_SENTENCE[mine]) : String(mine)) : "";

  // The launch vote alone can act on a press, so it says what is in and what the last answer does (shared/launchVotePress.ts).
  const press = launchVotePress({ subjectType: ballot.subjectType, quorumPct: ballot.quorumPct, electorateCount: ballot.electorateCount, tallies: ballot.tallies, mine });

  if (decided) return null;

  if (outside) {
    return (
      <div className="rounded-xl border border-border bg-muted p-4">
        <p className="text-sm font-semibold text-foreground"><Trans context="VoteWidget, p">You are not on this ballot's roll</Trans></p>
        {/* WHAT THIS CARD KNOWS, AND NOTHING MORE. It used to say the roll
            froze when the vote opened and leave the reader to read that as
            the reason. It is the reason for a member who joined afterwards
            and it is false for a member a warning badge is holding back, who
            would have been left off a roll built at any hour of any day. All
            this card holds is a null weight, so it states the rule and stops.
            "Your weight", in the rail beside it, is where the reader's own
            standing is named. */}
        <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
          <Trans context="VoteWidget, p">A roll is set when a vote opens, from everyone who could vote at that moment, and you were not on this one.
          The roll is below, so you can see exactly who the village is waiting on.
        </Trans></p>
      </div>
    );
  }

  if (locked) {
    return (
      <div className="rounded-xl border border-border bg-muted p-4">
        <p className="text-sm font-semibold text-foreground"><Trans context="VoteWidget, p">The voting period has ended</Trans></p>
        <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
          <Trans context="VoteWidget, p">Votes are locked. Nothing happens on a timer here: this decision is waiting for a person to close it and say
          what the village decided.
        </Trans></p>
        {mine ? (
          <p className="mt-2 text-sm text-muted-foreground"><Trans context="VoteWidget, p">Your vote stands as {mineWord}.</Trans></p>
        ) : ballot.myVote ? (
          <p className="mt-2 text-sm text-muted-foreground">{ballot.myVote.sentence}.</p>
        ) : null}
      </div>
    );
  }

  const submit = async (choice: VoteChoice) => {
    setProblem(null);
    // A no in consent mode IS an objection, so the reasoning comes first.
    if (consent && choice === "no" && !reason.trim()) {
      setReasonFor("no");
      setProblem(t({ message: "A no here is an objection, and an objection carries its reasoning. Say what you see.", context: "vote widget, shown when a no in a consent vote has no reasoning" }));
      return;
    }
    // A yes to the launch may be the last one, and the tally on this page may be old, so it is asked whatever the count says.
    // So is taking back one's own no, which may be all that holds the Game.
    if (press && choice !== "no" && mine !== choice && (choice === "yes" || mine === "no")) {
      const question =
        choice === "yes"
          ? t({ message: "Vote yes on starting the Game? If yours is the last yes it needs, the Game starts right away, and it can't be undone.", context: "the launch vote, asked before a yes is sent" })
          : t({ message: "Take back your no on starting the Game? If every yes it needs is in, the Game starts right away, and it can't be undone.", context: "the launch vote, asked before an abstain replaces a no" });
      if (!window.confirm(question)) return;
    }
    await onVote(choice, reason.trim() || undefined, nomination ? accepts : undefined);
    setReasonFor(null);
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-base font-bold text-foreground">{mine ? t({ message: "Your vote", context: "vote widget, heading when you have voted" }) : t({ message: "Your vote is open", context: "vote widget, heading when you have not voted" })}</h3>
        {ballot.myWeight !== null && (
          <span className="text-xs text-muted-foreground">
            <Trans context="VoteWidget, span"><InfoTip tip="This is the weight frozen for you when this ballot opened. Changing the village's settings now does not change it.">weighs {ballot.myWeight}</InfoTip></Trans>
          </span>
        )}
      </div>

      {/* A VOTE SOMEBODY ELSE DECIDED, WHILE THIS ONE IS STILL RUNNING (0175).
          The row is cast and the choice is not this member's to read yet, so
          none of the three buttons is lit and the state is said in a sentence
          instead. Voting here still works and takes the row back, which is the
          right the whole feature was built around. */}
      {ballot.myVote?.state === "cast_following" && (
        <p className="mt-2 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground">
          <Trans context="VoteWidget, p">{ballot.myVote.sentence}. Vote below whenever you want to decide this one yourself.
        </Trans></p>
      )}

      {ballot.myWeight === 0 && (
        <p className="mt-2 rounded-lg bg-notice/10 px-3 py-2 text-sm text-notice">
          <Trans context="VoteWidget, p">You are on this roll holding no weight, so your vote is recorded and counts for nothing. Ask a steward why,
          and point them at the weight record.
        </Trans></p>
      )}

      {press && <LaunchPressLine press={press} />}

      <div role="group" aria-label={t({ message: "Your vote", context: "VoteWidget, aria-label" })} className="mt-3 grid gap-2 sm:grid-cols-3">
        {choicesFor(ballot.subjectType).map((c) => {
          const Icon = c.icon;
          const chosen = mine === c.id;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={chosen}
              disabled={busy}
              onClick={() => submit(c.id)}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-lg border-2 px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 ${
                chosen ? CHOSEN_STYLE[c.id] : "border-border bg-card text-muted-foreground hover:border-border hover:bg-muted"
              }`}
            >
              {busy && chosen ? (
                <BreathingLoader decorative size={16} />
              ) : (
                <Icon className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{i18n._(c.label)}</span>
              {chosen && <span className="sr-only"><Trans context="VoteWidget, span">, your current vote</Trans></span>}
            </button>
          );
        })}
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        {choicesFor(ballot.subjectType).map((c) => `${i18n._(c.label)}: ${i18n._(c.meaning)}`).join(" · ")}
      </p>

      {/* WHAT ACCEPTING COSTS, SAID WHERE SOMEBODY ACCEPTS. Not on a help
          page, not in a tooltip: the number of powers is the whole weight of
          the decision and it belongs against the control. `powerCount` comes
          from the server, off HANDOVER_SET, so it cannot go stale when a new
          transferable power joins the set. */}
      {nomination && nomination.answer !== "declined" && (
        <div className="mt-3 rounded-lg border border-notice/30 bg-notice/10 p-3">
          <label className="flex min-h-[44px] items-start gap-3 text-sm text-foreground">
            <input
              type="checkbox"
              checked={accepts}
              disabled={busy}
              onChange={(e) => setAccepts(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-border text-notice focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <span>
              <Trans context="VoteWidget, span"><strong className="font-semibold text-foreground">I accept the steward role.</strong> This proposal names
              you for it. Carrying it for this first season means holding all {nomination.powerCount} of the powers this
              village has to give, and being able to stop a decision the village has already carried inside the window
              before it lands.
            </Trans></span>
          </label>
          <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
            {accepts
              ? t({ message: "Your answer is stored with your vote, so cast or re-cast your vote to record it. You can uncheck this and vote again, or decline below, until this vote closes.", context: "vote widget, help under the steward acceptance box when it is ticked" })
              : t({ message: "Leave it unchecked and you are not seated. You can say no out loud instead, below, and the village sees that.", context: "vote widget, help under the steward acceptance box when it is not ticked" })}
          </p>
        </div>
      )}

      {nomination?.answer === "declined" && (
        <p className="mt-3 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-muted-foreground leading-relaxed">
          <Trans context="VoteWidget, p">You declined the steward role, so nothing here can seat you. Change your mind below and the acceptance comes
          back to this vote.
        </Trans></p>
      )}

      {(consent || reasonFor === "no" || (mine === "no" && reason)) && (
        <div className="mt-3">
          <label htmlFor="vote-reason" className="block text-sm font-medium text-foreground">
            {consent ? t({ message: "Your objection, if you have one", context: "vote widget, label of the reasoning box in a consent vote" }) : t({ message: "Say why, if you want to", context: "vote widget, label of the reasoning box in other votes" })}
          </label>
          <GrowingTextField
            id="vote-reason"
            rows={3}
            value={reason}
            maxLength={2000}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t({ message: "What consequence or risk do you see that the village should avoid?", context: "VoteWidget, placeholder" })}
            className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      )}

      {problem && (
        <p role="alert" className="mt-2 text-sm font-medium text-destructive">
          {problem}
        </p>
      )}

      <p className="mt-3 border-t border-border pt-3 text-sm text-muted-foreground leading-relaxed">
        {press ? (
          mine ? (
            <Trans context="vote widget, the launch vote, the note under the buttons once you have voted">
              You voted <strong className="text-foreground">{mineWord}</strong>. You can change it until the Game starts or the voting period closes.
            </Trans>
          ) : (
            <Trans context="vote widget, the launch vote, the note under the buttons before you have voted">You can change your vote until the Game starts or the voting period closes.</Trans>
          )
        ) : mine ? (
          <Trans context="vote widget, the note under the buttons once you have voted">
            You voted <strong className="text-foreground">{mineWord}</strong>. You can change it as many times as you like
            until the voting period closes. Pick another and it simply replaces this one.
          </Trans>
        ) : (
          <Trans context="vote widget, the note under the buttons before you have voted">Nothing is final here. You can change your vote as often as you like until the voting period closes.</Trans>
        )}
      </p>
    </div>
  );
}

/** On the launch vote, above the buttons: how many yeses are in, and which answer starts the Game. */
function LaunchPressLine({ press }: { press: LaunchVotePress }) {
  const { yes, needed, next } = press;
  return (
    <p data-launch-press={next} className="mt-3 rounded-lg border-2 border-notice/60 bg-muted px-3 py-2 text-sm leading-relaxed text-foreground">
      {next === "yes" ? (
        <Trans context="vote widget, the launch vote, before a press: this reader's yes would be the last one needed">Yeses so far: {yes} of the {needed} needed. A yes from you starts the Game right away, and that can't be taken back or done twice.</Trans>
      ) : next === "lift" ? (
        <Trans context="vote widget, the launch vote, before a press: only this reader's own no holds it">Yeses so far: {yes} of the {needed} needed. Your no is holding the vote: if you change it to yes or abstain, the Game starts right away, and that can't be taken back or done twice.</Trans>
      ) : next === "held" ? (
        <Trans context="vote widget, the launch vote, before a press: somebody else's no holds it">Yeses so far: {yes} of the {needed} needed. A no is holding the vote: once {needed} have said yes and no one says no, the Game starts right away, and that can't be taken back or done twice.</Trans>
      ) : (
        <Trans context="vote widget, the launch vote, before a press: more yeses are needed first">Yeses so far: {yes} of the {needed} needed. The last one starts the Game right away, and that can't be taken back or done twice.</Trans>
      )}
    </p>
  );
}
