/**
 * A POWER CROSSING OVER, AS A CEREMONY (lane G-C).
 *
 * R54, the founder's ruling: "these villages are meant to be taken over by
 * the electorate to run the game and put the admins out of a full time job."
 * Lane G-B made a power able to move. This is what the village sees when it
 * asks for one, and what it reads five years later about the day it happened.
 *
 * ── EVERY SENTENCE HERE COMES FROM SOMETHING THAT HAPPENED ────────────────
 *
 * There is not one fallback in this file, and that is deliberate rather than
 * tidy. A guarded lookup that invents a value lies quietly forever: a
 * decision a village CARRIED once read "Did not carry" to every member,
 * because a map lookup fell through to a default that looked reasonable. On
 * this surface the equivalent lie is "the village holds this now" shown to a
 * village that does not hold it, which is worse, because a permission a
 * member believes in and does not have is discovered by being refused.
 *
 * So `crossedHere` is read off `capability_holding.moved_by_ballot_id`, the
 * row the crossing actually wrote, and never off the close response. The
 * close response carries `applied` only in the session that closed the
 * ballot; a member opening this page tomorrow would have had nothing to read
 * the crossing off, and a card that assumed would have been right on the day
 * and wrong ever after. Where the server sends null, this says so in words.
 *
 * ── THE ONE MOMENT ────────────────────────────────────────────────────────
 *
 * `docs/modules/natural-interface.md` rations `moment` intensity, and this
 * lane's one addition to that list is a power crossing to the village. It
 * fires here and NOT in `DecisionOutcome`, so exactly one celebration plays:
 * the crossing's own. Two moments side by side on one page is the wallpaper
 * case the ration exists to prevent.
 *
 * ── AND IT IS NEVER A SCORECARD ───────────────────────────────────────────
 *
 * No fraction, no total, no count of powers held, no phase label, no
 * comparison. A village holding one power and a village holding ten read the
 * identical layout here, because this card is about ONE power and the
 * question it was asked. A village two weeks old opening this sees an ask
 * that either landed or did not, which is the whole of what happened.
 */
import { Handshake, KeyRound, Undo2 } from "lucide-react";
import { Celebration } from "@/components/natural";
import type { Ballot } from "./governanceApi";
import { useCatalyst } from "@/lib/gameApi";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import type { I18n } from "@lingui/core";

/**
 * The date a member reads, from the timestamp the server sent.
 *
 * Returns null for anything unparseable, so a bad timestamp costs the reader
 * the date and never the sentence around it.
 */
function dayOf(iso: string | null): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Date(t).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

/**
 * WHO HOLDS A POWER AND HOW IT GOT THERE, as one sentence. `lead` is "holds it" on a crossing (the holder, then the verb)
 * and "since" on a return (the holder, then the way, then the date); each is a whole message so a language can order it.
 */
function heldSentence(say: Pick<I18n, "_">, held: NonNullable<PowerFacts["heldNow"]>, lead: "holds it" | "since"): string {
  const who = held.roleName ?? held.roleId;
  const how = held.byBallot
    ? say._(msg({ message: "by a vote of the village", context: "power transfer card, how the holder came to hold it" }))
    : say._(msg({ message: "handed over from the admin panel", context: "power transfer card, how the holder came to hold it" }));
  const day = dayOf(held.movedAt);
  if (lead === "holds it") {
    return day
      ? say._(msg({ message: `${who} holds it, ${how} on ${day}.`, context: "power transfer card, a crossing: who holds it, how, and since when" }))
      : say._(msg({ message: `${who} holds it, ${how}.`, context: "power transfer card, a crossing: who holds it and how" }));
  }
  return day
    ? say._(msg({ message: `${who}, ${how} since ${day}.`, context: "power transfer card, a return: who holds it, how, and since when" }))
    : say._(msg({ message: `${who}, ${how}.`, context: "power transfer card, a return: who holds it and how" }));
}

/** The facts block the server states, once the null case is behind us. */
type PowerFacts = NonNullable<Ballot["transfer"]>;

/**
 * ── THREE CEREMONIES, AND A SWITCH WITH NO DEFAULT ─────────────────────────
 *
 * A power crossing to the village, the village voting a power onto a role so
 * that somebody can act at all, and the village handing one back. They share
 * this file because they share every fact: the same registry sentence, the
 * same holding row, the same honesty rule.
 *
 * They do NOT share a card. Each one renders its own, because the sentences
 * that are true about a crossing are false about a grant: a grant moves
 * nothing off the admin panel, and a card that told a village an
 * administrator had stopped passing a gate would be describing a change that
 * did not happen. Last round shipped the smaller version of that mistake, a
 * dial's vocabulary applied to a capability, and every gate was green while
 * it did.
 *
 * The switch has no default branch and no fallback card. A kind this build
 * does not know renders nothing at all, which is the same fail-safe direction
 * as a subject ref it cannot parse: the decision page still shows the
 * document, the roll and the outcome, and this card stays quiet instead of
 * guessing which of three things happened.
 */
export default function TransferCeremony({
  ballot,
  /** True only in the session that just closed it, so the moment stays rare. */
  fresh = false,
}: {
  ballot: Ballot;
  fresh?: boolean;
}) {
  const t = ballot.transfer;
  // A power ballot whose subject this build cannot read. The decision page
  // still renders the document, the roll and the outcome; this card is the
  // one thing that has nothing true to say, so it says nothing.
  if (!t) return null;
  if (t.kind === "transfer") return <CrossingCard ballot={ballot} t={t} fresh={fresh} />;
  if (t.kind === "grant") return <GrantCard ballot={ballot} t={t} />;
  if (t.kind === "return") return <ReturnCard ballot={ballot} t={t} />;
  return null;
}

/** A power crossing to the village: the one ceremony that carries a moment. */
function CrossingCard({ ballot, t, fresh }: { ballot: Ballot; t: PowerFacts; fresh: boolean }) {
  const { i18n } = useLingui();
  // Before the early return below: a hook cannot sit behind a condition.
  const catalyst = useCatalyst();
  const open = ballot.status === "open";
  const crossed = t.crossedHere !== null;
  const crossedOn = dayOf(t.crossedHere?.movedAt ?? null);
  // A crossing names a role. A record that does not is one this card cannot
  // read, and it says nothing instead of naming something it made up.
  if (t.toRoleId === null) return null;
  const toWhom = t.toRoleName ?? t.toRoleId;
  const since = crossedOn ?? i18n._(msg({ message: "the day this vote closed", context: "power transfer card, a power crossing to the village: stands in for the date when the record has none" }));

  return (
    <section
      className={`relative overflow-hidden rounded-xl border-2 p-5 ${
        crossed ? "border-open bg-open/10" : "border-border bg-muted"
      }`}
    >
      {/* The daybreak sits in the corner and the words keep out of its way.
          At 390 a 160-wide drawing pinned to the right edge lands across the
          power's name, and a celebration that makes the sentence underneath it
          harder to read has spent the moment on nothing. */}
      {fresh && crossed && (
        <div className="pointer-events-none absolute right-0 top-0 opacity-70">
          <Celebration
            kind="dawn"
            intensity="moment"
            size={120}
            message={i18n._(msg({ message: `A power crossed to the village. ${toWhom} looks after it now.`, context: "power transfer card, a power crossing to the village, read aloud when it crossed" }))}
          />
        </div>
      )}

      <div className="relative">
        {/* The chip and the power's name are the two lines the drawing would
            sit across, so they keep clear of it and nothing below is indented
            by a decoration. */}
        <div className={fresh && crossed ? "pr-28 sm:pr-32" : ""}>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            <Handshake className="w-3.5 h-3.5" aria-hidden="true" />
            {crossed ? i18n._(msg({ message: "It crossed over", context: "power transfer card, a power crossing to the village, the chip, after the vote" })) : i18n._(msg({ message: "The village asks to hold this", context: "power transfer card, a power crossing to the village, the chip, before the vote" }))}
          </span>

          {/* THE POWER. The title and the sentence both come from the registry
              the gate itself reads, so what a member is told a holder could do
              is what a holder can actually do. */}
          <h2 className="mt-3 font-display text-xl font-bold leading-snug text-foreground">
            {t.title ?? t.capability}
          </h2>
        </div>
        {t.consequence ? (
          <p className="mt-1 text-sm text-foreground leading-relaxed">
            <Trans context="TransferCeremony, p">Whoever holds this can {t.consequence}.
          </Trans></p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
            <Trans context="TransferCeremony, p">This build has no sentence for what {t.capability} opens. The vote and the record below are unaffected.
          </Trans></p>
        )}
        {t.surface && <p className="mt-1 text-sm text-muted-foreground leading-relaxed"><Trans context="TransferCeremony, p">Where it is used: {t.surface}.</Trans></p>}

        <dl className="mt-4 space-y-3 border-t border-border pt-3 text-sm">
          {/* WHO HAS IT TODAY. Null means nobody has taken it on, and the
              scaffolding is carrying it. That is a plain fact about a young
              village and about an old one, and it reads the same for both. */}
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {crossed ? i18n._(msg({ message: "Before this vote", context: "power transfer card, a power crossing to the village, label, who held it before" })) : i18n._(msg({ message: "Who looks after it today", context: "power transfer card, a power crossing to the village, label, who holds it now" }))}
            </dt>
            <dd className="mt-0.5 text-foreground leading-relaxed">
              {t.heldNow && !crossed ? (
                <>{heldSentence(i18n, t.heldNow, "holds it")}</>
              ) : (
                <><Trans context="power transfer card, a power crossing to the village, who holds it today, when nobody has taken it on">The admin panel is carrying it.</Trans></>
              )}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {crossed ? i18n._(msg({ message: "Who looks after it now", context: "power transfer card, a power crossing to the village, label, who holds it after" })) : i18n._(msg({ message: "Who the village is asked to give it to", context: "power transfer card, a power crossing to the village, label, who it would go to" }))}
            </dt>
            <dd className="mt-0.5 text-foreground leading-relaxed">
              {toWhom}
              {t.toRoleName === null && (
                <span className="text-muted-foreground">
                  <Trans context="TransferCeremony, span">{" "}
                  (this role has been retired since the vote opened, so nobody is seated to act on it)
                </Trans></span>
              )}
            </dd>
          </div>

          {/* WHAT CHANGES, said before the vote and kept afterwards. A member
              who voted is owed the same words on the day and on the
              anniversary, because those words are what they voted for. */}
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {crossed ? i18n._(msg({ message: "What changed that day", context: "power transfer card, a power crossing to the village, label, what changed" })) : i18n._(msg({ message: "What changes on the day it crosses", context: "power transfer card, a power crossing to the village, label, what would change" }))}
            </dt>
            <dd className="mt-0.5 text-foreground leading-relaxed">
              <Trans context="TransferCeremony, dd">{catalyst.aNameCap} who is not seated in {toWhom} stops passing this gate by being {catalyst.aName}. They
              can still act on it, and every time they do, the village is told and the act goes on the village's own
              record. Handing it back is the same kind of act, in the open.
            </Trans></dd>
          </div>
        </dl>

        {/* THE CROSSING ITSELF: a date, an author, a sentence, and a row. The
            four things the harm metric asks for, each read from something
            that was written down. */}
        {crossed && (
          <p className="mt-4 rounded-lg border border-open/40 bg-card/60 px-4 py-3 text-sm text-foreground leading-relaxed">
            {ballot.closedBy
              ? <Trans context="TransferCeremony, the crossing sentence when the record names who closed the vote">{toWhom} has looked after this since {since}, by a vote of the whole village, closed by {ballot.closedBy}.</Trans>
              : <Trans context="TransferCeremony, the crossing sentence when the record does not name who closed the vote">{toWhom} has looked after this since {since}, by a vote of the whole village.</Trans>}
            {ballot.outcomeNote ? <>{" "}<Trans context="TransferCeremony, the village's own note on a vote's outcome">The village's words on it: {ballot.outcomeNote}</Trans></> : null}
          </p>
        )}

        {/* IT CARRIED AND THE POWER DID NOT MOVE. The one state a ceremony
            must never paper over: a village that decided something and did
            not get it is owed the reason, not a blank card. `held` is not
            reachable from this component, so the shape of the record is what
            says it: a carried ballot with no crossing row against its id. */}
        {!open && !crossed && ballot.status === "passed" && (
          <p className="mt-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground leading-relaxed">
            <Trans context="TransferCeremony, p">The village said yes, and this power has not moved. Nothing is lost: the ask stands on the record with
            every word and every vote, and it can be taken up again.
            {t.roleCarriesIt
              ? ""
              : ` ${toWhom} does not carry this power at the moment, so nobody in it could act the day it crossed. That is the usual reason, and giving the role the power is what clears it.`}</Trans>
          </p>
        )}

        {/* A HANDOVER THE PLATFORM WOULD REFUSE, said on the page rather than
            discovered at the close. The route refuses this at open, so it can
            only be reached by a key that stopped being movable while a vote
            was running. */}
        {!t.movable && (
          <p className="mt-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground leading-relaxed">
            <Trans context="TransferCeremony, p">This platform does not move {t.capability}. A vote here records what the village wants, and the power
            stays where it is until the platform can carry it across.
          </Trans></p>
        )}
      </div>
    </section>
  );
}

/**
 * ── THE RUNWAY, AS A CARD ──────────────────────────────────────────────────
 *
 * The village voting a power onto a role. It is the smaller act of the three
 * and the card says so by what it leaves out: no crossing, no administrator
 * stepping back, no record of the village holding anything. A grant changes
 * exactly one thing, which is that somebody can now do something.
 *
 * ── WHAT IT READS, AND WHAT IT REFUSES TO INFER ────────────────────────────
 *
 * A grant leaves no pointer back to the ballot that made it. A role's
 * capability list is a list of keys and not a history, so there is no
 * equivalent of `crossedHere` to read, and "the vote passed, so it must have
 * landed" is exactly the inference that would make this card lie the day an
 * executor was held. What the server can state is `roleCarriesIt`, read now,
 * and this card says only what that one fact supports.
 *
 * NO CELEBRATION, DELIBERATELY. `docs/modules/natural-interface.md` rations
 * moment intensity and the crossing already claimed the one this surface
 * spends. A village arming a role is at the start of something, and confetti
 * at the start of a journey is how a page starts nagging.
 */
function GrantCard({ ballot, t }: { ballot: Ballot; t: PowerFacts }) {
  const { i18n } = useLingui();
  const catalyst = useCatalyst();
  const open = ballot.status === "open";
  const carried = ballot.status === "passed";
  // A grant names a role, and a record without one is unreadable here.
  if (t.toRoleId === null) return null;
  const toWhom = t.toRoleName ?? t.toRoleId;
  const closedBy = ballot.closedBy;
  const carriesLine = closedBy
    ? i18n._(msg({ message: `${toWhom} carries this today, by a vote of the whole village, closed by ${closedBy}.`, context: "power transfer card, a power granted to a role, after the vote, who carries it and who closed it" }))
    : i18n._(msg({ message: `${toWhom} carries this today, by a vote of the whole village.`, context: "power transfer card, a power granted to a role, after the vote, who carries it" }));

  return (
    <section className="relative overflow-hidden rounded-xl border-2 border-border bg-muted p-5">
      <div className="relative">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
          <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
          {open ? i18n._(msg({ message: "The village is asked", context: "power transfer card, a power granted to a role, the chip, before the vote" })) : i18n._(msg({ message: "A power for a role", context: "power transfer card, a power granted to a role, the chip, after the vote" }))}
        </span>

        <h2 className="mt-3 font-display text-xl font-bold leading-snug text-foreground">
          {t.title ?? t.capability}
        </h2>

        {t.consequence ? (
          <p className="mt-1 text-sm text-foreground leading-relaxed">
            <Trans context="TransferCeremony, p">Whoever carries this can {t.consequence}.
          </Trans></p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
            <Trans context="TransferCeremony, p">This build has no sentence for what {t.capability} opens. The vote and the record below are unaffected.
          </Trans></p>
        )}
        {t.surface && <p className="mt-1 text-sm text-muted-foreground leading-relaxed"><Trans context="TransferCeremony, p">Where it is used: {t.surface}.</Trans></p>}

        <dl className="mt-4 space-y-3 border-t border-border pt-3 text-sm">
          <div>
            {/* The tense follows the vote. A carried grant reading "who the
                village is asked to give it to" over a row that already says
                "what changed" is the page describing two different moments in
                one card, which a screenshot caught and no gate could. */}
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {carried ? i18n._(msg({ message: "Who carries it now", context: "power transfer card, a power granted to a role, label, who carries it after" })) : i18n._(msg({ message: "Who the village is asked to give it to", context: "power transfer card, a power granted to a role, label, who it would go to" }))}
            </dt>
            <dd className="mt-0.5 text-foreground leading-relaxed">
              {toWhom}
              {t.toRoleName === null && (
                <span className="text-muted-foreground">
                  <Trans context="TransferCeremony, span">{" "}
                  (this role has been retired since the vote opened, so nobody is seated to act on it)
                </Trans></span>
              )}
            </dd>
          </div>

          {/* WHAT A GRANT DOES AND WHAT IT DOES NOT DO. The second half is the
              one that keeps this card honest beside the crossing card: a
              village reading these two on consecutive days must be able to
              tell what each one changed. */}
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {carried ? i18n._(msg({ message: "What changed", context: "power transfer card, a power granted to a role, label, what changed" })) : i18n._(msg({ message: "What changes if this carries", context: "power transfer card, a power granted to a role, label, what would change" }))}
            </dt>
            <dd className="mt-0.5 text-foreground leading-relaxed">
              <Trans context="TransferCeremony, dd">Anybody seated in {toWhom} can do this. The admin panel keeps it too, so {catalyst.aName} can still do
              it and nothing about that changes here.
            </Trans></dd>
          </div>

          {/* WHERE THIS SITS IN THE JOURNEY, stated as the mechanism and never
              as a next step the village owes anybody. A grant that stands on
              its own forever is a whole answer. */}
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Trans context="TransferCeremony, dt">Why this comes first</Trans></dt>
            <dd className="mt-0.5 text-foreground leading-relaxed">
              <Trans context="TransferCeremony, dd">A role has to carry a power before the village can vote to hold it, because a holder that cannot act is
              not a holder. The village can go on to ask to hold this one, and it can leave it here. Both are whole
              answers.
            </Trans></dd>
          </div>
        </dl>

        {/* THE FACT, READ NOW. `roleCarriesIt` is the only durable evidence a
            grant leaves, so a carried vote reads its answer off that and never
            off the vote's own outcome. */}
        {carried && t.roleCarriesIt && (
          <p className="mt-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground leading-relaxed">
            {carriesLine}
            {ballot.outcomeNote ? ` ${i18n._(msg({ message: `The village's words on it: ${ballot.outcomeNote}`, context: "power transfer card, a power granted to a role, after the vote, the closing sentence" }))}` : ""}
          </p>
        )}

        {/* IT CARRIED AND THE POWER IS NOT ON THE ROLE. The state a card must
            never paper over, and the honest reading of the same one fact. */}
        {carried && !t.roleCarriesIt && (
          <p className="mt-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground leading-relaxed">
            <Trans context="TransferCeremony, p">The village said yes, and {toWhom} does not carry this today. Nothing is lost: the ask stands on the
            record with every word and every vote, and it can be taken up again.
          </Trans></p>
        )}
      </div>
    </section>
  );
}

/**
 * ── HANDING A POWER BACK, AS A CARD ────────────────────────────────────────
 *
 * R55: the handover is a journey, and a journey with no way back is a trap.
 * This is the way back, and the whole design of this card is its register.
 *
 * IT IS AN ORDINARY ACT AND THE WORDS SAY SO. Nothing here frames a return as
 * failing, as a village being behind, or as something to try again when it is
 * more ready. A village handing a power back is being honest about its
 * capacity, and the record should read the same way in five years as it did
 * on the day. There is no celebration and no commiseration: both would be the
 * page having an opinion about a decision the village made.
 *
 * IT READS THE HOLDING TABLE AND NEVER THE OUTCOME. `heldNow` is the live row,
 * so a return that carried while an administrator had already handed the power
 * back says the true thing instead of claiming this vote did it.
 */
function ReturnCard({ ballot, t }: { ballot: Ballot; t: PowerFacts }) {
  const { i18n } = useLingui();
  const catalyst = useCatalyst();
  const open = ballot.status === "open";
  const carried = ballot.status === "passed";
  const stillHeld = t.heldNow !== null;
  const closedBy = ballot.closedBy;
  const backLine = closedBy
    ? i18n._(msg({ message: `The admin panel has carried this one since this vote closed, by a decision of the whole village, closed by ${closedBy}.`, context: "power transfer card, a power handed back, after the vote, who carries it and who closed it" }))
    : i18n._(msg({ message: `The admin panel has carried this one since this vote closed, by a decision of the whole village.`, context: "power transfer card, a power handed back, after the vote, who carries it" }));

  return (
    <section className="relative overflow-hidden rounded-xl border-2 border-border bg-muted p-5">
      <div className="relative">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">
          <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          {open ? i18n._(msg({ message: "The village asks to hand this back", context: "power transfer card, a power handed back, the chip, before the vote" })) : i18n._(msg({ message: "A power handed back", context: "power transfer card, a power handed back, the chip, after the vote" }))}
        </span>

        <h2 className="mt-3 font-display text-xl font-bold leading-snug text-foreground">
          {t.title ?? t.capability}
        </h2>

        {t.consequence ? (
          <p className="mt-1 text-sm text-foreground leading-relaxed">
            <Trans context="TransferCeremony, p">Whoever holds this can {t.consequence}.
          </Trans></p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground leading-relaxed">
            <Trans context="TransferCeremony, p">This build has no sentence for what {t.capability} opens. The vote and the record below are unaffected.
          </Trans></p>
        )}
        {t.surface && <p className="mt-1 text-sm text-muted-foreground leading-relaxed"><Trans context="TransferCeremony, p">Where it is used: {t.surface}.</Trans></p>}

        <dl className="mt-4 space-y-3 border-t border-border pt-3 text-sm">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {carried && !stillHeld ? i18n._(msg({ message: "Who looked after it", context: "power transfer card, a power handed back, label, who held it" })) : i18n._(msg({ message: "Who looks after it today", context: "power transfer card, a power handed back, label, who holds it now" }))}
            </dt>
            <dd className="mt-0.5 text-foreground leading-relaxed">
              {t.heldNow ? (
                <>{heldSentence(i18n, t.heldNow, "since")}</>
              ) : (
                <><Trans context="power transfer card, a power handed back, who holds it today, when nobody has taken it on">The admin panel carries this one.</Trans></>
              )}
            </dd>
          </div>

          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {carried ? i18n._(msg({ message: "What changed", context: "power transfer card, a power handed back, label, what changed" })) : i18n._(msg({ message: "What changes if this carries", context: "power transfer card, a power handed back, label, what would change" }))}
            </dt>
            <dd className="mt-0.5 text-foreground leading-relaxed">
              <Trans context="TransferCeremony, dd">The admin panel carries this one again. {catalyst.aNameCap} passes this gate by being {catalyst.aName},
              and the village stops being told each time somebody acts on it. The role keeps the power itself, so the
              same people can still do it. What ends is the village holding it.
            </Trans></dd>
          </div>

          {/* THE SENTENCE THIS CARD EXISTS FOR. A village that can only ever
              acquire is ratcheting, and one that reads "you can ask for it
              again" on the way out is governing. It states the mechanism and
              asks the village for nothing. */}
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"><Trans context="TransferCeremony, dt">And afterwards</Trans></dt>
            <dd className="mt-0.5 text-foreground leading-relaxed">
              <Trans context="TransferCeremony, dd">The village can ask for this one again whenever it wants to, on the same ceremony it used the first
              time. Handing a power back is one of the ordinary things a village does with a power.
            </Trans></dd>
          </div>
        </dl>

        {carried && !stillHeld && (
          <p className="mt-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground leading-relaxed">
            {backLine}
            {ballot.outcomeNote ? ` ${i18n._(msg({ message: `The village's words on it: ${ballot.outcomeNote}`, context: "power transfer card, a power handed back, after the vote, the closing sentence" }))}` : ""}
          </p>
        )}

        {/* IT CARRIED AND THE VILLAGE IS STILL HOLDING IT. Reachable when a
            transfer landed between this vote opening and closing, so the row
            the executor deleted was written again by something else. */}
        {carried && stillHeld && (
          <p className="mt-4 rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground leading-relaxed">
            <Trans context="TransferCeremony, p">The village said yes, and this village is holding this one today. The holding above is the live record,
            and this ask stands on the record beside it with every word and every vote.
          </Trans></p>
        )}
      </div>
    </section>
  );
}
