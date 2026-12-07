/**
 * A DECISION IN FLIGHT, as a card.
 *
 * This is the unit the Decisions page is built from, and its whole job is to
 * be a live thing rather than a row in a table. So it carries the two bars in
 * miniature, a running clock, and the one fact a member most wants from a list
 * of votes, which is whether they have voted in this one yet.
 *
 * The "you" state is deliberately the loudest thing on the card after the
 * title. A member scanning ten open decisions is asking "which of these is
 * waiting on me", and answering that question is the difference between a
 * governance surface people use and one people admire.
 */
import { Link } from "wouter";
import { ArrowRight, CircleCheck, CircleMinus, CircleX } from "lucide-react";
import type { VoteChoice } from "@shared/governanceEngine";
import { VoteResultMini } from "./VoteResult";
import VoteClock from "./VoteClock";
import type { BallotCard as BallotCardData } from "./governanceApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useDecisionNoun } from "@/components/governance/decisionNounWords";

const MINE: Record<VoteChoice, { label: MessageDescriptor; icon: typeof CircleCheck; tone: string }> = {
  yes: { label: msg({ message: "You voted yes", context: "decision card, your vote's badge" }), icon: CircleCheck, tone: "text-open" },
  abstain: { label: msg({ message: "You abstained", context: "decision card, your vote's badge" }), icon: CircleMinus, tone: "text-muted-foreground" },
  no: { label: msg({ message: "You voted no", context: "decision card, your vote's badge" }), icon: CircleX, tone: "text-destructive" },
};

const CLOSED_WORD: Record<string, MessageDescriptor> = {
  passed: msg({ message: "Carried", context: "decision card, the badge on a closed decision" }),
  failed: msg({ message: "Did not carry", context: "decision card, the badge on a closed decision" }),
  no_quorum: msg({ message: "Too few spoke", context: "decision card, the badge on a closed decision" }),
  no_quorum_rerun: msg({ message: "Asked again", context: "decision card, the badge on a closed decision" }),
  withdrawn: msg({ message: "Withdrawn", context: "decision card, the badge on a closed decision" }),
};

export default function DecisionCard({ ballot }: { ballot: BallotCardData }) {
  const noun = useDecisionNoun();
  const { t } = useLingui();
  const open = ballot.status === "open";
  // A DELEGATED ROW ON A LIVE VOTE HAS NO CHOICE TO SHOW (0175). It was cast,
  // and what it said belongs to the member who decided it until the vote
  // closes. So the card says it was cast and leaves the badge alone, rather
  // than reading a missing choice as "waiting on you", which would be the one
  // wrong sentence: this member has already answered.
  const cast = !!ballot.myVote;
  const mine = ballot.myVote?.choice ? MINE[ballot.myVote.choice] : null;
  const MineIcon = mine?.icon;
  const inRoll = ballot.myWeight !== null;
  const expired = open && Date.parse(ballot.closesAt) <= Date.now();

  return (
    <article className="rounded-xl border border-border bg-card p-4 shadow-sm transition-shadow hover:shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
          {noun(ballot.subjectType)}
        </span>
        {open ? (
          expired ? (
            <span className="rounded-full bg-notice/10 px-2.5 py-0.5 text-xs font-semibold text-notice">
              <Trans context="DecisionCard, span">Waiting to be closed
            </Trans></span>
          ) : (
            <span className="rounded-full bg-open/10 px-2.5 py-0.5 text-xs font-semibold text-open"><Trans context="DecisionCard, span">Voting now</Trans></span>
          )
        ) : (
          <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground">
            {i18n._(CLOSED_WORD[ballot.status] ?? msg({ message: "Closed", context: "decision card, the badge on a closed decision" }))}
          </span>
        )}
      </div>

      <h3 className="mt-2 text-lg font-bold leading-snug text-foreground">
        <Link
          href={`/governance/decisions/${ballot.id}`}
          className="rounded-lg hover:text-notice focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {ballot.title}
        </Link>
      </h3>

      {/* WHETHER THIS ONE BINDS, before the bars and before the vote button.
          A card that showed a real clock, real weights and a real quorum over
          a vote that executes nothing was telling a member they were deciding
          something. The fact comes from the server, which reads it off the
          close route's own subject table, so the card cannot be wrong about
          it. */}
      {!ballot.binding && (
        <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed">
          {open
            ? t({ message: "This one asks what the village thinks. Nothing changes by itself when it closes.", context: "decision card, note on an open advisory vote" })
            : t({ message: "This one asked what the village thinks. Nothing changed by itself.", context: "decision card, note on a closed advisory vote" })}
        </p>
      )}

      {!open && ballot.outcomeNote && (
        <p className="mt-1.5 text-sm italic text-muted-foreground leading-relaxed">{ballot.outcomeNote}</p>
      )}

      <div className="mt-3">
        <VoteResultMini
          tallies={ballot.tallies}
          totalWeight={ballot.totalWeight}
          unityPct={ballot.unityPct}
          quorumPct={ballot.quorumPct}
          method={ballot.method}
          standingObjections={ballot.standingObjections}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <span className="flex items-center gap-3">
          {open && <VoteClock calm closesAt={ballot.closesAt} />}
          {mine && MineIcon ? (
            <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${mine.tone}`}>
              <MineIcon className="w-4 h-4" aria-hidden="true" />
              {i18n._(mine.label)}
            </span>
          ) : cast ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
              <CircleMinus className="w-4 h-4" aria-hidden="true" />
              {ballot.myVote?.sentence ?? t({ message: "Cast", context: "decision card, badge when a delegated vote was cast" })}
            </span>
          ) : open && inRoll && !expired ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-notice">
              <Trans context="DecisionCard, span">Waiting on you
            </Trans></span>
          ) : null}
        </span>

        <Link
          href={`/governance/decisions/${ballot.id}`}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-notice hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {open && inRoll && !cast && !expired ? t({ message: "Vote on this", context: "decision card, link to a decision you have not voted on" }) : t({ message: "Open it", context: "decision card, link to a decision" })}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
