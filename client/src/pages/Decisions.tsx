/**
 * DECISIONS: what the village is deciding, right now.
 *
 * The review that commissioned this lane named the trap by name: `/governance`
 * is a beautiful static explainer of how decisions get made, and a governance
 * interface that looks like it makes the engine's rigor read as paperwork. So
 * this page is the opposite of that page. It explains nothing. It shows live
 * ballots with running clocks and filling bars, it says which ones are waiting
 * on YOU, and everything a member needs to know about the machinery is
 * attached to the decision it applies to.
 *
 * The order on the page is the order of a member's attention:
 *
 *   1. Waiting on you       open, in your electorate, unvoted. Usually empty,
 *                           and that emptiness is a good thing to be able to
 *                           see at a glance.
 *   2. Awaiting a human     the period ended and nobody has closed it. This is
 *                           the state the engine deliberately creates, because
 *                           closing is a human act, and a page that did not
 *                           surface it would leave decisions rotting.
 *   3. Being decided        everything else that is open.
 *   4. Decided              the record, most recent first, each one carrying
 *                           the human sentence it closed with.
 *
 * The rail beside it is one descent, from the reader outward: what YOU weigh,
 * then how anyone's weight got where it is, then how much of the village turns
 * out, then how a decision travels. Weights are power, and power a member
 * cannot find is the thing the constitution's new law was written against.
 *
 * The first two of those used to overlap. "Your weight" printed the reader's
 * own weight-change rows and "The weight record" printed the village's trail,
 * which holds those same rows, and the headings were four words apart. The
 * trail is one list now and it marks the reader's rows; see `WeightRecord`.
 */
import { gardenGate } from "@/lib/gardenGate";
import { Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from "react";
import ComingSoonPanel from "@/components/ComingSoonPanel";
import ConsentSection from "@/components/consent/ConsentSection";
import { Link, useRoute } from "wouter";
import { PenLine, Scale } from "lucide-react";
import Layout from "@/components/Layout";
import ModuleGate, { SignInDoors } from "@/components/modules/ModuleGate";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { useAuth } from "@/contexts/AuthContext";
import { BreathingLoader } from "@/components/natural";
import InfoTip from "@/components/InfoTip";
import DecisionCard from "@/components/governance/DecisionCard";
import MyStanding from "@/components/governance/MyStanding";
import QuorumField from "@/components/governance/QuorumField";
import WeightRecord from "@/components/governance/WeightRecord";
import { AskForExport } from "@/components/governance/ExportByVote";
import {
  fetchBallots,
  fetchStanding,
  fetchWeightRecord,
  type BallotCard,
  type Standing,
  type WeightRecord as WeightRecordData,
} from "@/components/governance/governanceApi";
import { quorumPctOf } from "@shared/governanceEngine";
import { BTN_NOTICE, BTN_SECONDARY, EYEBROW, H1, LEDE, WORLD } from "@/components/journey/look";
import YourTurn from "@/components/governance/YourTurn";
import { useLingui, Trans } from "@lingui/react/macro";
import { plural } from "@lingui/core/macro";
import { byArrival } from "@/components/governance/deciderOrder";
import GovernanceTabs from "@/components/governance/now/GovernanceTabs";
import ChangeRequestsSection from "@/components/governance/ChangeRequestsSection";
import { authToken } from "@/lib/gameApi";

/**
 * How much of the record one read buys. The route's own default, stated here
 * because this page is the thing that decides when to ask for more of it.
 */
const RECORD_PAGE = 100;

/**
 * CONSENT BETWEEN MEETINGS lives under Decisions (docs/CIRCLE_CONSENT_DESIGN.md): /governance/consent/:id is routed
 * to this page, which loads the consent page from its own chunk. Giving it a lazy page of its own in App.tsx put its
 * import into the first view of every front door, and "/ (story pages off)" sits at its budget.
 */
const ConsentPage = lazy(() => import("./ConsentProposal"));

function DecisionsOrConsent() {
  const [consent] = useRoute("/governance/consent/:id");
  if (consent) {
    return (
      <Suspense fallback={<Layout><div className={WORLD} /></Layout>}>
        <ConsentPage />
      </Suspense>
    );
  }
  return <Decisions />;
}

function Decisions() {
  const { user } = useAuth();
  const modules = useModules();
  const governance = useModule("governance");
  const { t } = useLingui();

  const [ballots, setBallots] = useState<BallotCard[] | null>(null);
  /**
   * HOW FAR INTO THE RECORD THIS PAGE HAS READ.
   *
   * The list route answered a bare hundred rows and said nothing about there
   * being more, so a village four years in opened its own record and found
   * its founding decisions absent, on a page that looked exactly like the
   * page of a village that has held ninety. `more` is the honest version of
   * that fact: a full page came back, so there is at least one more row.
   */
  const [read, setRead] = useState(0);
  const [more, setMore] = useState(false);
  const [readingMore, setReadingMore] = useState(false);
  const [standing, setStanding] = useState<Standing | null>(null);
  // The village-wide trail. Member-readable by design, so it rides the same
  // load as the rest of the rail instead of hiding behind an admin door.
  const [record, setRecord] = useState<WeightRecordData | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Try again reads the list again in place (QA P9-B1): a failed read is said, with a way back, and never a blank list.
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!governance || !user) return;
    let alive = true;
    (async () => {
      const [b, s, w] = await Promise.all([
        fetchBallots({ limit: RECORD_PAGE }),
        fetchStanding(),
        fetchWeightRecord(),
      ]);
      if (!alive) return;
      if (b.ok) {
        setBallots(b.data);
        setRead(b.data.length);
        setMore(b.data.length === RECORD_PAGE);
      } else setProblem(b.error);
      if (s.ok) setStanding(s.data);
      if (w.ok) setRecord(w.data);
    })();
    return () => {
      alive = false;
    };
  }, [governance, user, round]);

  /**
   * The next page of the record, when a member asks for it.
   *
   * Merged by id rather than appended. Offset paging over a list that grows
   * at the head can hand back a row this page already holds, and a village
   * seeing one of its own decisions twice would be the page inventing a vote.
   */
  const readMore = async () => {
    if (readingMore) return;
    setReadingMore(true);
    const next = await fetchBallots({ limit: RECORD_PAGE, offset: read });
    if (next.ok) {
      setBallots((prev) => {
        const byId = new Map((prev ?? []).map((b) => [b.id, b]));
        for (const b of next.data) byId.set(b.id, b);
        return Array.from(byId.values());
      });
      setRead((n) => n + next.data.length);
      setMore(next.data.length === RECORD_PAGE);
    } else setProblem(next.error);
    setReadingMore(false);
  };

  // A link to a section (#changes, the change requests) lands on it once the page has drawn it.
  const drawn = ballots !== null;
  useEffect(() => {
    if (!drawn) return;
    const id = window.location.hash.replace(/^#/, "");
    if (id) document.getElementById(id)?.scrollIntoView?.({ block: "start" });
  }, [drawn]);

  const groups = useMemo(() => {
    const all = ballots ?? [];
    const now = Date.now();
    const open = all.filter((b) => b.status === "open");
    const expired = open.filter((b) => Date.parse(b.closesAt) <= now);
    const running = open.filter((b) => Date.parse(b.closesAt) > now);
    // Open votes read in the order they opened, oldest first (decider calm):
    // the one that has waited longest is read first, and nothing is ordered by
    // a count. The record keeps its own order, by the year it was settled.
    const opened = (b: BallotCard) => b.opensAt;
    return {
      mine: byArrival(running.filter((b) => b.myWeight !== null && !b.myVote), opened),
      awaitingClose: byArrival(expired, opened),
      running: byArrival(running.filter((b) => !(b.myWeight !== null && !b.myVote)), opened),
      decided: all.filter((b) => b.status !== "open"),
    };
  }, [ballots]);

  if (modules.loaded && !governance) return <ModuleGate moduleId="governance" name="Decisions" />;

  return (
    <Layout>
      <div className={WORLD}>
      {/* DECIDER CALM (Phase D, decision 4). The night world and nothing louder:
          the old band hero is gone, the page keeps its words, and the one light
          on it marks a vote that waits on the reader. */}
      <header className="container max-w-6xl px-4 pt-8 sm:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className={EYEBROW}><Trans context="Decisions, p">The village decides</Trans></p>
            <h1 className={`${H1} mt-1`}><Trans context="Decisions, h1">Decisions</Trans></h1>
            <p className={`${LEDE} mt-2`}>
              <Trans context="Decisions, p">Every vote this village is holding, and every one it has held. Votes stay changeable until they close,
              and nothing closes on a timer.
            </Trans></p>
          </div>
          <Link href="/propose" className={BTN_SECONDARY}>
            <Trans context="Decisions, Link"><PenLine className="w-4 h-4" aria-hidden="true" />
            Start a proposal
          </Trans></Link>
        </div>
        <div className="mt-6">
          <GovernanceTabs signedIn={!!authToken()} />
        </div>
      </header>

      <div className="container max-w-6xl px-4 py-8">
        {!user ? (
          <div className="rounded-xl border border-border bg-card p-8 text-center text-card-foreground">
            <h2 className="font-display text-2xl font-bold text-foreground"><Trans context="Decisions, h2">Sign in to see what is being decided</Trans></h2>
            <p className="mx-auto mt-2 max-w-md text-muted-foreground leading-relaxed">
              <Trans context="Decisions, p">Votes here carry names, so the page opens for members.
            </Trans></p>
            {/* This card is deliberate and stays: the hero above it is this
                page's own, and SignInToSee would replace the whole thing with
                a bare column. What was missing is the second door, for the
                visitor with no account to sign in with. */}
            <div className="mt-5">
              <SignInDoors next="/governance/decisions" />
            </div>
          </div>
        ) : ballots === null && problem ? (
          <div role="alert" className="space-y-3 rounded-lg bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive" data-decisions-failed="">
            <p><Trans context="Decisions, the list of votes did not load">The village's decisions didn't load.</Trans></p>
            <button type="button" className="underline underline-offset-4" onClick={() => { setProblem(null); setRound((n) => n + 1); }}><Trans context="Decisions, read the list of votes again">Try again</Trans></button>
          </div>
        ) : ballots === null ? (
          <div className="flex justify-center py-16">
            <BreathingLoader label={t({ message: "Reading the village's decisions", context: "Decisions, label" })} />
          </div>
        ) : (
          <div className="lg:grid lg:grid-cols-[1fr_20rem] lg:gap-8">
            <div className="min-w-0 space-y-10">
              {problem && (
                <p role="alert" className="rounded-lg bg-destructive/10 px-4 py-3 text-sm font-medium text-destructive">
                  {problem}
                </p>
              )}

              {/* Change requests are a kind of decision (the lead, 27 Nov 2026): the list that was /changes. With no vote
                  waiting on the reader they lead the page, so a phone opens on what a member can take part in now. */}
              {groups.mine.length === 0 ? <ChangeRequestsSection /> : null}
              {/* Asked of the anchor circle between meetings (docs/CIRCLE_CONSENT_DESIGN.md). It shows what waits on the reader itself. */}
              <ConsentSection />

              {/* No ballot has ever run here, open or closed (UNFINISHED-AREAS 13): the area is coming, said plainly. */}
              {ballots.length === 0 && (
                <ComingSoonPanel
                  title={t({ message: "The village's decisions", context: "coming soon: the decisions page" })}
                  body={t({ message: "When somebody takes a proposal to a vote, it appears here with a clock on it, and every vote the village settles stays on the record below.", context: "coming soon: the decisions page" })}
                  door={{ href: "/propose", label: t({ message: "Start a proposal", context: "coming soon: the decisions page, the door meanwhile" }) }}
                />
              )}

              <Group
                title={t({ message: "Waiting on you", context: "Decisions, title" })}
                blurb={t({ message: "You are on the roll for these and have not voted yet.", context: "decisions page, blurb under Waiting on you" })}
                ballots={groups.mine}
                emptyNote={ballots.length > 0 ? t({ message: "You have voted in everything that is open to you.", context: "decisions page, nothing waits on this member" }) : null}
                turn={
                  groups.mine[0] ? (
                    <YourTurn to={`/governance/decisions/${groups.mine[0].id}`} label={t({ message: "Open the one that has waited longest", context: "decisions: your turn" })} />
                  ) : null
                }
              />
              {/* A vote waiting on the reader comes first; the change requests follow it. */}
              {groups.mine.length > 0 ? <ChangeRequestsSection /> : null}
              <Group
                title={t({ message: "Waiting to be closed", context: "Decisions, title" })}
                blurb={t({ message: "The voting period ended. Nothing here closes itself: a person has to close it and say what the village decided.", context: "decisions page, blurb under Waiting to be closed" })}
                ballots={groups.awaitingClose}
              />
              <Group title={t({ message: "Being decided", context: "Decisions, title" })} blurb={t({ message: "Open, and still taking votes.", context: "decisions page, blurb under Being decided" })} ballots={groups.running} />
              <Chronicle ballots={groups.decided} />
              {/* One copy of the whole database, by the village's vote (Rye, 2026-11-06). */}
              <AskForExport />

              {/* The rest of the record, when somebody wants it. No count, no
                  total and no sense of a page left unfinished: a village's
                  history is not a task with a remainder (R55). */}
              {more && (
                <div>
                  <button
                    type="button"
                    onClick={() => void readMore()}
                    disabled={readingMore}
                    className="min-h-[44px] rounded-lg border border-border px-5 text-sm font-semibold text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  >
                    {readingMore ? t({ message: "Reading earlier decisions…", context: "decisions page, button while it loads" }) : t({ message: "Show earlier decisions", context: "decisions page, button to load more" })}
                  </button>
                  <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed">
                    <Trans context="Decisions, p">The record goes back as far as the village does.
                  </Trans></p>
                </div>
              )}
            </div>

            <aside className="mt-10 space-y-6 lg:mt-0">
              {standing && <MyStanding standing={standing} />}
              {/* One trail, and it knows which rows are the reader's. `MyStanding`
                  above states what they weigh; this states how anyone's weight got
                  where it is, the reader's rows included and marked. */}
              {record && <WeightRecord record={record} mine={standing?.history ?? []} />}
              <TurnoutCard ballots={ballots} />
              <div className="rounded-xl border border-border bg-card p-4">
                <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
                  <Trans context="Decisions, h3"><Scale className="w-4 h-4 text-notice" aria-hidden="true" />
                  <InfoTip tip="A proposal gathers support first. Once it has enough, someone opens a ballot, which freezes who may vote and how much each vote weighs.">How this works</InfoTip></Trans>
                </h3>
                <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                  <Trans context="Decisions, p">Thresholds and weights freeze the moment a ballot opens, so nothing anyone changes later can rewrite a
                  vote in flight.
                </Trans></p>
                <Link
                  href="/governance"
                  className="mt-3 inline-flex min-h-[44px] items-center text-sm font-semibold text-notice hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trans context="Decisions, Link">Read how the village governs
                </Trans></Link>
              </div>
            </aside>
          </div>
        )}
      </div>
      </div>
    </Layout>
  );
}

function Group({
  title,
  blurb,
  ballots,
  emptyNote,
  turn,
}: {
  title: string;
  blurb: string;
  ballots: BallotCard[];
  emptyNote?: string | null;
  /** The one lit door on the page, for the group that waits on the reader. */
  turn?: ReactNode;
}) {
  if (ballots.length === 0 && !emptyNote) return null;
  return (
    <section>
      <h2 className="font-display text-xl font-bold text-foreground">{title}</h2>
      <p className="mt-0.5 text-sm text-muted-foreground leading-relaxed">{blurb}</p>
      {turn && <div className="mt-3">{turn}</div>}
      {ballots.length === 0 ? (
        <p className="mt-3 rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground">{emptyNote}</p>
      ) : (
        <div className="mt-3 space-y-3">
          {ballots.map((b) => (
            <DecisionCard key={b.id} ballot={b} />
          ))}
        </div>
      )}
    </section>
  );
}

/**
 * THE RECORD AS A CHRONICLE, NOT A TABLE.
 *
 * A flat list newest-first is the right shape for a queue and the wrong one
 * for a history: it says what happened last and nothing at all about when a
 * village was busy, when it was quiet, and what it went through in between.
 * Grouped by the year each decision was settled, the same rows tell a village
 * its own story, and a village reading its founding year is reading the part
 * a flat list buries.
 *
 * TIME IS THE ONLY GROUPING ALLOWED HERE (R55). Not by outcome, which sorts a
 * village's decisions into wins and losses. Not by how many, which turns a
 * quiet year into a shortfall. There is no count on a year, no busiest year,
 * no comparison between years and no cadence anybody is behind on. A year
 * with one decision and a year with forty get the same heading in the same
 * size, and the year is a fact about when, never a score.
 */
function Chronicle({ ballots }: { ballots: BallotCard[] }) {
  const { t } = useLingui();
  const years = useMemo(() => {
    const by = new Map<string, BallotCard[]>();
    for (const b of ballots) {
      /*
       * The day the village settled it. Every route that leaves `open` writes
       * `closed_at`, the withdrawal included, so the fallback is for a row
       * some later state produces rather than for anything shipping today,
       * and it names the year the vote OPENED instead of guessing at one.
       */
      const when = b.closedAt ?? b.closesAt;
      const at = Date.parse(when);
      // i18n-ok: key, the heading's sort key; the heading shows it through a message
      const year = Number.isNaN(at) ? "Undated" : String(new Date(at).getFullYear());
      const list = by.get(year);
      if (list) list.push(b);
      else by.set(year, [b]);
    }
    return Array.from(by.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [ballots]);

  if (ballots.length === 0) return null;

  return (
    <section>
      <h2 className="font-display text-xl font-bold text-foreground"><Trans context="Decisions, h2">What the village has decided</Trans></h2>
      <p className="mt-0.5 text-sm text-muted-foreground leading-relaxed">
        <Trans context="Decisions, p">The record, by the year the village settled each one. Each carries the sentence it closed with.
      </Trans></p>
      {years.map(([year, list]) => (
        <div key={year} className="mt-5">
          <h3 className="border-b border-border pb-1 font-display text-lg font-bold text-foreground">{year === "Undated" ? t({ message: "Undated", context: "decisions page, the heading over decisions with no date" }) : year}</h3>
          <div className="mt-3 space-y-3">
            {list.map((b) => (
              <DecisionCard key={b.id} ballot={b} />
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

/**
 * How much of the village has been showing up, drawn as the field.
 *
 * THIS USED TO BE A MOON, and that was wrong the moment the founder's design
 * landed. The vocabulary a member learns on a decision is that the MOON is
 * agreement and the SILHOUETTES are participation. A moon standing over a
 * turnout figure in the rail beside those decisions teaches the opposite of
 * the page next to it, and the number underneath cannot undo a shape.
 *
 * NO NOTCH HERE. Every closed vote froze its own quorum threshold, so an
 * average of them has no single bar to reach, and drawing one would invent a
 * line no ballot ever carried. `QuorumField` takes a null threshold for
 * exactly this case.
 */
function TurnoutCard({ ballots }: { ballots: BallotCard[] }) {
  const { t } = useLingui();
  /*
   * A VOTE THE VILLAGE CALLED OFF IS NOT A TURNOUT OF ZERO.
   *
   * This counted every ballot that was not open, withdrawals included, and a
   * withdrawn ballot is closed with whatever turnout it had reached at the
   * moment somebody decided it should not have been opened. Usually that is
   * nothing, so each one dropped a zero into the average and made a village
   * look less willing to show up than it is. Under R55 a wrong number here is
   * worse than a wrong sentence: it is a scorecard the village is failing on
   * a technicality nobody chose.
   *
   * `no_quorum` STAYS, and that is the line between the two. Too few people
   * answered is a real turnout, measured on a vote the village was genuinely
   * asked, and leaving it out would flatter the number in the other
   * direction. A withdrawal is the village saying the question should not
   * have been put at all.
   */
  const decided = ballots.filter((b) => b.status !== "open" && b.status !== "withdrawn");
  if (decided.length === 0) return null;
  const average =
    decided.reduce((sum, b) => sum + quorumPctOf(b.tallies, b.totalWeight), 0) / decided.length;
  const votes = t({ message: plural(decided.length, { one: "# closed vote", other: "# closed votes" }), context: "decisions page, the turnout figure, a count of closed votes" });
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h3 className="text-base font-bold text-foreground"><Trans context="Decisions, h3">How much the village turns out</Trans></h3>
      <div className="mt-3">
        <QuorumField
          valuePct={average}
          thresholdPct={null}
          title={t({ message: "Average turnout across closed votes", context: "Decisions, title" })}
          reading={t({ message: `Across ${votes}, this much of the village's weight has spoken`, context: "decisions page, the turnout figure, what it measures" })}
          detail={t({ message: "Each silhouette is a twentieth of the weight on the roll.", context: "decisions page, the turnout figure, how to read it" })}
        />
      </div>
      <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
        <Trans context="Decisions, p">Across {votes}, an average of {Math.round(average)}% of the village's weight has spoken.
      </Trans></p>
    </div>
  );
}

// THE ADMIN GARDEN: a person in the garden opens this page inside its place; everybody else gets the page itself
// (client/src/lib/gardenGate.ts; shared/gardenOutsideGate.ts says why every gardened page ends this way).
export default gardenGate(DecisionsOrConsent);
