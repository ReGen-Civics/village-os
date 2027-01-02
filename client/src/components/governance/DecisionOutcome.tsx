/**
 * A CARRIED DECISION IS VILLAGE LAW, so it is shown as law and not as a receipt.
 *
 * The order on this card is the whole argument. First the human sentence
 * somebody wrote when they closed it, at the size of a heading, because that
 * sentence is what a member will quote in six months. Then who closed it and
 * when, because law has an author. Then the numbers, small, underneath, where
 * numbers belong once they have done their job. Then what actually changed in
 * the world.
 *
 * Hypha closes with numbers only (harvest section 3). Loomio's facilitator
 * publishes an outcome and it becomes the permanent record (sweep item 2).
 * This card is that borrowing, and inverting the usual hierarchy is how the
 * borrowing shows.
 *
 * THE CELEBRATION. `docs/modules/natural-interface.md` rations `moment`
 * intensity to four events and names "a ballot carrying" as one of them, so
 * this is the sanctioned use rather than a lane reaching for confetti. It runs
 * once, on a decision that carried, and it is decorative: the same news is in
 * the live-region message and in every word on the card, so the moment lands
 * for a reader with no animation at all.
 */
import { CheckCircle2, CircleSlash, MinusCircle } from "lucide-react";
import { Trans, useLingui } from "@lingui/react/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { Link } from "wouter";
import { Celebration } from "@/components/natural";
import { pctText, weightText } from "./voteBars";
import type { Ballot, Landing } from "./governanceApi";
import LandingClock from "./LandingClock";
import { waitsNow } from "@shared/hyphaDecisions";

/**
 * WHAT A CLOSED DECISION READS AS.
 *
 * The authority is `ballots.status` as the server declares it, which is the
 * union on `BallotRow` in `server/lib/ballots.ts`: the column is a varchar,
 * so no migration constrains it and the server's own type is the only
 * enumeration there is. `ballotStates.test.ts` reads that union out of source
 * and holds this map to it, the way objectionStates.test.ts does for rulings.
 *
 * Typed against the client's own copy of the union rather than `string`, so
 * the compiler catches the half of the drift it can see and the test catches
 * the half it cannot.
 */
const OUTCOME: Record<
  Ballot["status"],
  { word: MessageDescriptor; icon: typeof CheckCircle2; frame: string; chip: string; law: boolean }
> = {
  open: {
    word: msg({ message: "Still open", context: "decision page, the chip on the outcome card" }),
    icon: MinusCircle,
    frame: "border-border bg-muted",
    chip: "bg-muted-foreground text-background",
    law: false,
  },
  passed: {
    word: msg({ message: "Carried", context: "decision page, the chip on the outcome card" }),
    icon: CheckCircle2,
    frame: "border-open bg-open/10",
    chip: "bg-open text-background",
    law: true,
  },
  failed: {
    word: msg({ message: "Did not carry", context: "decision page, the chip on the outcome card" }),
    icon: CircleSlash,
    frame: "border-border bg-muted",
    chip: "bg-muted-foreground text-background",
    law: false,
  },
  no_quorum: {
    word: msg({ message: "Too few spoke", context: "decision page, the chip on the outcome card" }),
    icon: MinusCircle,
    frame: "border-border bg-muted",
    chip: "bg-muted-foreground text-background",
    law: false,
  },
  // 0334: never an outcome. The question is open again on a linked re-run.
  no_quorum_rerun: {
    word: msg({ message: "Open again, half the quorum", context: "decision page, the chip on the outcome card" }),
    icon: MinusCircle,
    frame: "border-border bg-muted",
    chip: "bg-muted-foreground text-background",
    law: false,
  },
  withdrawn: {
    word: msg({ message: "Withdrawn", context: "decision page, the chip on the outcome card" }),
    icon: CircleSlash,
    frame: "border-border bg-muted",
    chip: "bg-muted-foreground text-background",
    law: false,
  },
};

/**
 * A status nobody has taught this card yet.
 *
 * This used to fall back to `failed`, and that was the whole defect in one
 * word: a decision the village CARRIED under a status this build has not
 * heard of would have been shown to every member as "Did not carry". A
 * fallback that invents an outcome is worse than one that admits it does not
 * know, because nothing on the page tells the reader which they are looking
 * at. `law` stays false so nothing downstream treats an unread status as
 * settled law.
 */
const UNKNOWN_OUTCOME = {
  word: msg({ message: "Closed", context: "decision page, the chip on the outcome card" }),
  icon: MinusCircle,
  frame: "border-border bg-muted",
  chip: "bg-muted-foreground text-background",
  law: false,
};

export const DECISION_OUTCOME_COPY = OUTCOME;

/**
 * WHAT THE CHIP SAYS once the landing is known.
 *
 * Rye, 2026-09-08: a decision "should never pass until the veto window expires",
 * and vetoed proposals must "clearly show that they didn't pass". Rye,
 * 2026-09-14: "a member can see a countdown timer until it passes". So a
 * decision that carried and is still counting down is not yet law: it reads
 * "Carried, not yet in effect", takes no celebration, and shows the countdown.
 * One a steward stopped reads as stopped even on a build where the ballot row
 * still says passed. `ballots.status` itself is never reinterpreted here; the
 * landing is what moves the word, exactly as 0172 separates the two questions.
 */
export function outcomeFor(status: Ballot["status"], landing?: Landing | null, nowMs: number = Date.now()) {
  const base = OUTCOME[status] ?? UNKNOWN_OUTCOME;
  if (status !== "passed" || !landing) return base;
  if (landing.landingStatus === "vetoed" || landing.vetoedAt) {
    return { ...OUTCOME.failed, word: msg({ message: "Stopped by a steward", context: "decision page, the chip on the outcome card" }) };
  }
  // Its landing failed: carried, and not law until it actually takes effect.
  if (landing.notYetInEffect) {
    return { ...base, word: msg({ message: "Carried, not yet in effect", context: "decision page, the chip on the outcome card, before it takes effect" }), law: false };
  }
  if (landing.landingStatus === "pending" && landing.landsAt && Date.parse(landing.landsAt) > nowMs) {
    return { ...base, word: msg({ message: "Carried, not yet in effect", context: "decision page, the chip on the outcome card, before it takes effect" }), law: false };
  }
  return base;
}

export default function DecisionOutcome({
  ballot,
  /** What the close actually changed. Empty is normal and says so. */
  applied,
  held,
  refused = null,
  /** True only in the session that just closed it, so the moment is rare. */
  fresh = false,
  /** The countdown, once the page has read it. Absent renders exactly as before. */
  landing = null,
}: {
  ballot: Ballot;
  applied?: string[];
  held?: string | null;
  /** A launch vote that carried and was refused at the carry, by design: why the Game did not start. */
  refused?: string | null;
  fresh?: boolean;
  landing?: Landing | null;
}) {
  const { t } = useLingui();
  const refusedHere = ballot.status === "passed" && !!refused;
  const o = refusedHere ? { ...outcomeFor(ballot.status, landing), word: msg({ message: "Carried, and the Game has not started", context: "decision page, the chip on the outcome card" }), law: false } : outcomeFor(ballot.status, landing);
  // While it waits for Hypha no day is set, so no clock names one. It gets a whole window of its own once Hypha passes it.
  const waitsThere = !!ballot.hyphaRecord && waitsNow(ballot.hyphaRecord);
  const counting = !waitsThere && ballot.status === "passed" && landing?.landingStatus === "pending" && !!landing.landsAt && !o.law;
  const Icon = o.icon;
  const note = ballot.outcomeNote ?? "";
  const closedOn = ballot.closedAt
    ? new Date(ballot.closedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })
    : null;
  const closedBy = ballot.closedBy;
  const closedLine = closedBy
    ? closedOn
      ? t({ message: `Closed by ${closedBy} on ${closedOn}`, context: "decision page, who closed it and on what date" })
      : t({ message: `Closed by ${closedBy}`, context: "decision page, who closed it" })
    : closedOn
      ? t({ message: `Closed on ${closedOn}`, context: "decision page, the date it closed" })
      : t({ message: "Closed", context: "decision page, it closed, with no name or date" });

  return (
    <section className={`relative overflow-hidden rounded-xl border-2 p-5 ${o.frame}`}>
      {fresh && o.law && (
        <div className="pointer-events-none absolute inset-0 flex items-start justify-end opacity-70">
          <Celebration
            kind="dawn"
            intensity="moment"
            size={160}
            message={t({ message: `The village decided. ${note}`, context: "decision page, read aloud when a decision carries" })}
          />
        </div>
      )}

      <div className="relative">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${o.chip}`}>
          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
          {i18n._(o.word)}
        </span>

        {counting && landing?.landsAt && <LandingClock landsAt={landing.landsAt} sentence={landing.countdownSentence} />}

        {ballot.status === "passed" && landing?.notYetInEffect && (
          <p className="mt-3 text-sm font-semibold text-foreground">{landing.notYetInEffect}</p>
        )}

        {refusedHere ? (
          <p className="mt-3 text-sm font-semibold text-foreground" data-testid="decision-launch-held">{refused}</p>
        ) : null}

        {/* The human sentence, at the size the sentence deserves. */}
        {ballot.outcomeNote ? (
          <p className="mt-3 font-display text-xl font-bold leading-snug text-foreground sm:text-2xl">
            {ballot.outcomeNote}
          </p>
        ) : (
          <p className="mt-3 text-lg text-muted-foreground"><Trans context="DecisionOutcome, p">This closed without a sentence on it.</Trans></p>
        )}

        {/* 0334: the two ballots of a quorum re-run point at each other. */}
        {ballot.status === "no_quorum_rerun" && ballot.rerunId && (
          <p className="mt-3 text-sm font-semibold text-foreground">
            <Link href={`/governance/decisions/${ballot.rerunId}`} className="text-notice hover:underline">
              <Trans>Vote on it again here</Trans>
            </Link>
          </p>
        )}
        {ballot.rerunOf && (
          <p className="mt-3 text-sm text-muted-foreground">
            <Trans>
              This asks again after{" "}
              <Link href={`/governance/decisions/${ballot.rerunOf}`} className="text-notice hover:underline">
                a vote too few of us answered
              </Link>
              .
            </Trans>
          </p>
        )}

        <p className="mt-2 text-sm text-muted-foreground">
          {o.law ? t({ message: `${closedLine}, and it stands until the village decides otherwise.`, context: "decision page, the line saying who closed it and when, for a decision that stands" }) : t({ message: `${closedLine}.`, context: "decision page, the line saying who closed it and when" })}
        </p>

        {/* The numbers, once they have done their job. */}
        <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-border pt-3 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground"><Trans context="DecisionOutcome, dt">Yes</Trans></dt>
            <dd className="font-semibold tabular-nums text-foreground">{weightText(ballot.tallies.yesW)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground"><Trans context="DecisionOutcome, dt">No</Trans></dt>
            <dd className="font-semibold tabular-nums text-foreground">{weightText(ballot.tallies.noW)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground"><Trans context="DecisionOutcome, dt">Abstain</Trans></dt>
            <dd className="font-semibold tabular-nums text-foreground">{weightText(ballot.tallies.abstainW)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground"><Trans context="DecisionOutcome, dt">Agreement</Trans></dt>
            <dd className="font-semibold tabular-nums text-foreground">
              {pctText(ballot.unity)} <span className="font-normal text-muted-foreground"><Trans context="DecisionOutcome, span">of {pctText(ballot.unityPct)}</Trans></span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground"><Trans context="DecisionOutcome, dt">Participation</Trans></dt>
            <dd className="font-semibold tabular-nums text-foreground">
              {pctText(ballot.quorum)} <span className="font-normal text-muted-foreground"><Trans context="DecisionOutcome, span">of {pctText(ballot.quorumPct)}</Trans></span>
            </dd>
          </div>
        </dl>

        {/* What changed in the world. */}
        {(applied?.length || held) && (
          <div className="mt-4 border-t border-border pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Trans context="DecisionOutcome, p">What changed</Trans></p>
            {applied && applied.length > 0 && (
              <ul className="mt-1.5 space-y-1">
                {applied.map((key) => (
                  <li key={key} className="text-sm text-foreground">
                    <Trans context="decision page, what changed: a setting now holds the voted value"><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{key}</code> now holds the value the
                    village voted for.</Trans>
                  </li>
                ))}
              </ul>
            )}
            {held && (
              <p className="mt-1.5 text-sm text-foreground">
                <Trans context="DecisionOutcome, p">Nothing has moved yet: {held}. The change is recorded and waiting.
              </Trans></p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
