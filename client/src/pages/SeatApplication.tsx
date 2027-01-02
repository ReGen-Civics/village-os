/**
 * `/role-applications/:id`: ONE APPLICATION TO HOLD ROLES, ON TERMS (seat settings PR4).
 * `/seat-applications/:id` is its old spelling and redirects here (App.tsx).
 *
 * Members only. The read behind it answers 401 to a visitor and to a signed-in
 * guest (terms.read opens at the member rung), and this page says so in a
 * sentence rather than as an error.
 *
 * What a member reads, in the order they ask it:
 *
 *   WHICH ROLES, ON WHAT TERMS   the candidate's player card in proposal mode
 *                                (PR 3): one card for up to three roles, its
 *                                live sections reading "Starts once adopted",
 *                                then the Settings drawer OPEN on the terms.
 *                                Should the card fail to load, each role as its
 *                                live card, stacked, as before.
 *   IN THE MEMBER'S WORDS        what will be true at the season's end, and why them
 *   THE CIRCLE'S ANSWER          for a role proposal (role proposals PR D): where
 *                                the circle's consent stands, who was asked and
 *                                answered by role title, and an asked holder's
 *                                Consent or Object (CircleConsent.tsx). Once the
 *                                circle has consented, the holder's adopt button
 *                                reads "Record the adoption".
 *   WHO ADOPTS IT                while it waits, who in this village can adopt
 *                                it, as the server read it from who holds the
 *                                power (E8): the role as "Role (FirstName)", what
 *                                has to happen first when nobody holds it, or the
 *                                village's vote once the village holds it
 *   WHERE IT STANDS              waiting for a seat holder, the village voting
 *                                (with a link to the vote), adopted, held
 *   WHAT YOU CAN DO              the holder's card: "Align for the village" and
 *                                "Put it to the village"; the candidate's withdraw
 *
 * A HOLDER WHO IS THE CANDIDATE never sees an adopt button: their own terms go
 * to the village, and the card says so. The server refuses it too.
 *
 * Money in the terms is a record: the drawer prints "Recorded here. Paid
 * outside the platform." beside every money row.
 */
import { gardenGate } from "@/lib/gardenGate";
import { AboutYouView } from "@/components/openProposal/AboutYouView";
import TermsWeOffer, { HeldByThem, OpenTalksWarning, OverLimitWarning, prefillFromSearch, type ServedOverLimit } from "@/components/openProposal/TermsWeOffer";
import { ABOUT_WORDS } from "@shared/proposalAbout";
import WorkPayBlock from "@/components/WorkPayBlock";
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearch } from "wouter";
import { ArrowLeft, Send, Undo2 } from "lucide-react";
import Layout from "@/components/Layout";
import ModuleGate, { SignInDoors } from "@/components/modules/ModuleGate";
import { PAGE_GATE_LINES } from "@/components/modules/gateCopy";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { useAuth } from "@/contexts/AuthContext";
import { BreathingLoader } from "@/components/natural";
import SeatTradingCard from "@/components/power/SeatTradingCard";
import SeatTermsDrawer from "@/components/power/SeatTermsDrawer";
import PlayerRoleCard from "@/components/playerCard/PlayerRoleCard";
import { loadOrg } from "@/components/governance/pickSources";
import { useWhenWords } from "@/components/openProposal/whenWords";
import {
  fetchApplication,
  withdrawApplication,
  type ServedApplication,
} from "@/components/governance/seatApplicationsApi";
import { useSeason } from "@/lib/gameApi";
import { useVillagePresets } from "@/lib/seatPresetsRead";
import { fromOrgSeat, seasonForSheet } from "@shared/roleSheetInputs";
import { parseSeatSettings } from "@shared/seatSettings";
import { WHOSE_MOVE, applicationHref, seatList, whoseMove, type ApplicationStatus } from "@shared/seatApplications";
import { civilDayWords } from "@shared/seasonPlans";
import { ALIGN_WORDS, intentSentence } from "@shared/alignments";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, CARD_FEATURED, EYEBROW, H1, H2, WORLD } from "@/components/journey/look";
import AlignButton from "@/components/alignment/AlignButton";
import AlignmentCard from "@/components/alignment/AlignmentCard";
import { call as alignCall, type Answer } from "@/components/alignment/alignmentsApi";
import { meetQuestion, useRenewalAsk, useRenewalWords } from "@/lib/renewalWords";
import type { RenewalRisk } from "@shared/renewalPay";

import { ApplicantGeneKeys } from "@/components/geneKeys/ProfileGeneKeys";
import CircleConsent from "@/components/roleProposal/CircleConsent";
import ProposalAdvice from "@/components/roleProposal/ProposalAdvice";
import BeyondTheRoleRead from "@/components/beyond/BeyondTheRoleRead";
import { consentWords } from "@/components/roleProposal/consentWords";
import YourTurn from "@/components/governance/YourTurn";
import ConsentSeal from "@/components/governance/ConsentSeal";
import { Trans, useLingui } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n, type MessageDescriptor } from "@lingui/core";

/*
 * REFERENCES FOR A FIRST LONG-TERM ROLE (the lead, 19 Nov 2026; shared/applicantOnboarding.ts `asksReferences`): the
 * member gives them here, and the people who review the application walk them here. Each loads only on this page and
 * draws nothing when the application asks for none.
 */
const OwnReferences = lazy(() => import("@/components/openProposal/OwnReferences"));
const Walkthrough = lazy(() => import("@/components/openProposal/Walkthrough"));

export const APPLICATION_WORDS = {
  membersOnly: msg({ message: "Members read role proposals.", context: "role application page, heading when a visitor opens a proposal" }),
  membersOnlyLine: msg({ message: "A proposal carries its terms, money included, so it opens at the member rung.", context: "role application page, line under the heading when a visitor opens a proposal" }),
  signIn: msg({ message: "Sign in to read this proposal", context: "role application page, sign-in button for a visitor" }),
  wordsHeading: msg({ message: "In their words", context: "role application page, heading over the member's own words" }),
  deliverables: msg({ message: "Aim and terms", context: "role application page, label over the aim and terms" }),
  goals: msg({ message: "Goals for the first moon", context: "role application page, label over the first moon goals" }),
  doneWhen: (w: string) => msg({ message: `Done when ${w}`, context: "role application page, goal line: when it is done" }),
  moves: (w: string) => msg({ message: `Moves: ${w}`, context: "role application page, goal line: the moves" }),
  serves: (w: string) => msg({ message: `Serves the season goal: ${w}`, context: "role application page, goal line: the season goal it serves" }),
  by: (d: string) => msg({ message: `By ${d}`, context: "role application page, goal line: the date" }),
  why: msg({ message: "Why them", context: "role application page, label over why this member" }),
  wordsRemoved: msg({ message: "These words were removed at the member's request.", context: "role application page, note when the member asked for their words to be removed" }),
  holderHeading: msg({ message: "For the village", context: "role application page, heading of the card for the one who may adopt" }),
  holderLine: msg({ message: "You hold the power to place people in roles. Adopt it for the village, or send it to the village to decide.", context: "role application page, line for the one who may adopt" }),
  /** A role proposal that changes roles never goes to a village vote (role proposals PR B). */
  powerLine: msg({ message: "You hold the power to place people in roles. Adopt it for the village.", context: "role application page, line for the one who may adopt a role proposal that changes roles" }),
  ownTerms: msg({ message: "Your own terms go to the village to adopt.", context: "role application page, line when the reader holds the proposal" }),
  align: msg({ message: "Align for the village", context: "role application page, button to align for the village" }),
  putToVillage: msg({ message: "Put it to the village", context: "role application page, button to put it to a village vote" }),
  withdraw: msg({ message: "Withdraw my proposal", context: "role application page, button to withdraw the proposal" }),
  withdrawAsk: msg({ message: "Withdraw it? Votes already cast are set aside, and the village is told nothing more about it.", context: "role application page, question before withdrawing" }),
  withdrawYes: msg({ message: "Yes, withdraw it", context: "role application page, button to confirm withdrawing" }),
  withdrawNo: msg({ message: "Keep it", context: "role application page, button to keep the proposal" }),
  votingLine: msg({ message: "The village is voting on this proposal.", context: "role application page, line while the village votes" }),
  amends: msg({ message: "These terms amend earlier ones. The earlier terms stay in force until these are.", context: "role application page, line when the terms amend earlier ones" }),
  follows: msg({ message: "These terms follow earlier ones.", context: "role application page, line when somebody carries on after their earlier terms, and amends nothing" }),
  readEarlier: msg({ message: "Read the earlier terms", context: "role application page, link to the earlier terms" }),
  readTheVote: msg({ message: "Read the vote", context: "role application page, link to the vote" }),
  laterLine: msg({ message: "Adopted. The roles are taken up on the first day it names.", context: "role application page, line for an adopted proposal that starts later" }),
  packageTerms: msg({ message: "One set of terms covers every role above.", context: "role application page, line when one set of terms covers several roles" }),
  /** Decider calm: the side that holds the round, and the one door lit when it is the reader's turn. */
  roundLabel: msg({ message: "The circle's answer", context: "role application page, label of the circle's answer side panel" }),
  turnConsent: msg({ message: "Go to the circle's answer", context: "role application page, button to go to the circle's answer" }),
  turnConsentLine: msg({ message: "The circle asked you, and your answer is still open.", context: "role application page, line when the circle asked the reader" }),
  turnAdopt: msg({ message: "Go to the village's card", context: "role application page, button to go to the village's card" }),
  turnAdoptLine: msg({ message: "You hold the power to adopt this for the village.", context: "role application page, line when the reader may adopt" }),
} as const satisfies Record<string, MessageDescriptor | ((w: string) => MessageDescriptor)>;

/**
 * The application's terms in the Settings drawer, open. The card prints pay in
 * words only, so the drawer is where a holder reads the figures they adopt.
 */
function TermsDrawer({ app, namePartner = true }: { app: ServedApplication; namePartner?: boolean }) {
  const villagePresets = useVillagePresets();
  const parsed = parseSeatSettings(app.settings);
  const marks = app.alignment ? { state: app.alignment.state, sealed: app.alignment.sealed, parties: app.alignment.parties } : null;
  const adopted =
    app.status === "adopted" && app.decidedAt
      ? {
          how: app.adoptedVia === "holder" ? ("holder" as const) : ("vote" as const),
          holderName: app.adoptedBy,
          // The day in the village's calendar, as the server read it (red team U6).
          on: app.decidedOn ?? app.decidedAt.slice(0, 10),
          href: app.adoptedVia === "ballot" && app.ballotId ? `/governance/decisions/${app.ballotId}` : null,
        }
      : null;
  /*
   * ONE SET OF TERMS, ONE DRAWER (red team U11). An application for several
   * seats asks for them on one set of terms, so the drawer is drawn once: in
   * the card's tray when there is one seat, under the cards when there are
   * more. Three identical drawers read as three sets of terms.
   */
  return (
    <SeatTermsDrawer
      settings={parsed.ok ? parsed.settings : null}
      unreadable={!parsed.ok}
      villagePresets={villagePresets}
      adopted={adopted}
      alignment={marks}
      defaultOpen
      namePartner={namePartner}
    />
  );
}

/** The card the application asks for, then its terms. */
function ApplicationCard({ app }: { app: ServedApplication }) {
  const { t, i18n } = useLingui();
  return (
    <>
    <ApplicantGeneKeys userId={app.candidate.id} firstName={(app.candidate.name ?? t({ message: "The candidate", context: "role application page, name shown when the candidate has none" })).split(" ")[0]} />
    <PlayerRoleCard
      // Read again when the answer changes: the card of a person just accepted is another card.
      key={app.status}
      applicationId={app.id}
      // Once adopted the card reads as hers: the model fills it from the adopted application (verify item 7).
      mode={app.status === "adopted" ? "adopted" : "proposal"}
      fallback={<SeatCards app={app} />}
      footer={
        <div data-package-terms="" className="sheet-night mt-6 rounded-xl bg-card p-4 text-foreground">
          {app.seats.length > 1 && <p className="mb-3 text-sm text-muted-foreground">{i18n._(APPLICATION_WORDS.packageTerms)}</p>}
          {/* The card above names who fills an open row, so the drawer under it does not name them again (verify B4). */}
          <TermsDrawer app={app} namePartner={false} />
        </div>
      }
    />
    </>
  );
}

function SeatCards({ app }: { app: ServedApplication }) {
  const { i18n } = useLingui(); // the translating runtime of this page, so the terms line redraws when the language changes
  const [org, setOrg] = useState<any | null>(null);
  const season = useSeason();
  useEffect(() => {
    let alive = true;
    void loadOrg().then((o) => {
      if (alive) setOrg(o);
    });
    return () => {
      alive = false;
    };
  }, []);
  const roles: any[] = Array.isArray(org?.roles) ? org.roles : [];
  const drawer = <TermsDrawer app={app} />;
  const single = app.seats.length === 1;
  return (
    <div className="space-y-6">
      <ul className="space-y-6">
        {app.seats.map((seat) => {
          const row = roles.find((r) => String(r?.id ?? "") === seat.id);
          return (
            <li key={seat.id}>
              {row ? (
                // The seat as it stands in the village today, held or open (red team U11): never "Proposed".
                <SeatTradingCard
                  input={fromOrgSeat(row, org?.circles, org?.people, org?.village)}
                  ctx={{ now: new Date(), season: seasonForSheet(season), classNames: null }}
                  faces="stacked"
                  settings={
                    // What the seat pays sits above the terms asked for (Rye, 2026-10-30).
                    row.pay ? (
                      <div className="space-y-2">
                        <WorkPayBlock pay={row.pay} variant="full" />
                        {single ? drawer : null}
                      </div>
                    ) : single ? (
                      drawer
                    ) : undefined
                  }
                />
              ) : (
                <div className="sheet-night rounded-xl bg-card p-4 text-foreground">
                  <p className="font-display text-lg font-bold">{seat.name}</p>
                  {seat.aim && <p className="mt-1 text-sm text-muted-foreground">{seat.aim}</p>}
                  {single && <div className="mt-3">{drawer}</div>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!single && (
        <div data-package-terms="" className="sheet-night rounded-xl bg-card p-4 text-foreground">
          <p className="text-sm text-muted-foreground">{i18n._(APPLICATION_WORDS.packageTerms)}</p>
          <div className="mt-3">{drawer}</div>
        </div>
      )}
    </div>
  );
}

function SeatApplication() {
  const { t } = useLingui();
  const when = useWhenWords();
  const prefill = prefillFromSearch(useSearch()); // the page's own search: inside the garden the bar holds Admin's address
  const params = useParams<{ id: string }>();
  const id = String(params.id ?? "");
  const { user } = useAuth();
  const modules = useModules();
  const governance = useModule("governance");
  const [app, setApp] = useState<ServedApplication | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "members" | "missing" | "error">("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  // Withdraw asks once before it acts (red team U1).
  const [asking, setAsking] = useState(false);
  // Adopting while a setting is still being talked about asks once more (joining lane PR 4).
  const [knowsOpenTalks, setKnowsOpenTalks] = useState(false);
  const [aboveLimit, setAboveLimit] = useState(false);
  const renewal = useRenewalAsk();
  const renewalWords = useRenewalWords();
  /** Raised each time the application has been read: the pieces below that ask the server themselves ask again on it. */
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    const answer = await fetchApplication(id);
    if (answer.ok) {
      setApp(answer.data.application);
      setState("ready");
      setVersion((v) => v + 1);
    } else if (answer.status === 401) setState("members");
    else if (answer.status === 404) setState("missing");
    else {
      setError(answer.error);
      setState("error");
    }
  }, [id]);

  useEffect(() => {
    if (!user) return;
    void load();
  }, [user, load]);

  /**
   * One of the two decisions. For somebody who holds the role now the server answers with a question first (shared/renewalPay.ts): it is
   * asked where the press was, and the press is made again only on "Accept anyway". "Wait" leaves everything as it was.
   */
  const press = async (decision: "adopt" | "put-to-village", body: Record<string, true> = {}): Promise<Answer<any>> => {
    const url = `/api/governance/role-applications/${encodeURIComponent(app?.id ?? "")}/${decision}`;
    const answer = await alignCall<any>(url, "POST", body);
    const risk: RenewalRisk | undefined = answer.ok ? undefined : answer.body?.renewal;
    if (!risk) return answer;
    return (await renewal.ask(risk)) ? alignCall<any>(url, "POST", { ...body, confirmRenewal: true }) : { ok: false, status: 0, error: "", code: null, body: null };
  };

  const act = async (run: () => Promise<{ ok: true; data: any } | { ok: false; status: number; error: string }>, done: string) => {
    setBusy(true);
    setSaid(null);
    const answer = await run();
    if (answer.ok) {
      const message = typeof answer.data?.message === "string" ? answer.data.message : done;
      setSaid({ ok: true, text: message });
      await load();
    } else {
      setSaid(answer.error ? { ok: false, text: answer.error } : null);
      // A refusal is news too: somebody else may have answered it first. No answer at all is not, and the page stays.
      if (answer.status) await load();
    }
    setBusy(false);
  };

  if (modules.loaded && !governance) {
    return <ModuleGate moduleId="governance" name="Seat applications" behind={PAGE_GATE_LINES.propose} />;
  }

  // "Record the adoption", once the circle has consented to a role proposal (role proposals PR D).
  const record = app?.proposal?.consent?.record ?? null;

  /*
   * THE READER'S TURN (decider calm): the one place a light goes on this page.
   * Asked by the circle and not yet answered comes first; then a holder of the
   * power who may adopt. Each is the server's own answer (`you.mayAnswer`,
   * `you.mayAdopt`), read here and never decided here, and the door leads to
   * the round or the holder's card without choosing anything in it.
   */
  const waitsOnHolder = app?.status === "awaiting-holder";
  const askedToConsent = !!(waitsOnHolder && !app?.proposal?.decided && app?.proposal?.consent?.you.mayAnswer);
  const turn: { to: string; label: string; line: string } | null = askedToConsent
    ? { to: "#the-round", label: i18n._(APPLICATION_WORDS.turnConsent), line: i18n._(APPLICATION_WORDS.turnConsentLine) }
    : waitsOnHolder && app?.you?.holdsThePower && app.you.mayAdopt && !app.you.isCandidate
      ? { to: "#sa-holder-card", label: i18n._(APPLICATION_WORDS.turnAdopt), line: i18n._(APPLICATION_WORDS.turnAdoptLine) }
      : null;

  const back = (
    <Link
      href="/governance/decisions"
      className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-notice focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Trans context="SeatApplication, Link"><ArrowLeft className="w-4 h-4" aria-hidden="true" />
      Every decision
    </Trans></Link>
  );

  if (!user || state === "members") {
    return (
      <Layout>
        <div className={WORLD}>
        <div className="container max-w-3xl px-4 py-8">
          {back}
          <div className={`${CARD} mt-6 text-center`}>
            <h1 className={H2}>{i18n._(APPLICATION_WORDS.membersOnly)}</h1>
            <p className="mx-auto mt-2 max-w-md text-muted-foreground leading-relaxed">{i18n._(APPLICATION_WORDS.membersOnlyLine)}</p>
            {!user && (
              <div className="mt-5">
                <SignInDoors next={`/role-applications/${encodeURIComponent(id)}`} />
              </div>
            )}
          </div>
        </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className={WORLD}>
      {/* Decider calm: from lg up, the person's words at reading width on the left
          and the round beside them, so nobody decides without the words in view.
          A phone reads them one after the other, with the turn under the thumb. */}
      <div className={`container max-w-3xl px-4 py-8 lg:max-w-6xl${turn ? " pb-32 lg:pb-8" : ""}`}>
        {back}
        {state === "loading" && (
          <div className="flex justify-center py-16">
            <BreathingLoader label={t({ message: "Reading the proposal", context: "SeatApplication, label" })} />
          </div>
        )}
        {state === "missing" && <p className="mt-6 text-foreground"><Trans context="SeatApplication, p">There is no proposal at this address.</Trans></p>}
        {state === "error" && (
          <p role="alert" className="mt-6 text-destructive">
            {error}
          </p>
        )}
        {state === "ready" && app && (
          <article className="mt-3 space-y-8 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-10 lg:space-y-0">
            <div className="min-w-0 max-w-3xl space-y-8">
            <header>
              <p className={EYEBROW}>{app.statusWords}</p>
              <h1 className={`${H1} mt-1`}>
                {t({ message: `${app.candidate.name ?? t({ message: "A former member", context: "role application page, name shown when the candidate has none" })} proposes to hold ${seatList(app.seats.map((s) => s.name))}`, context: "role application page, heading" })}
              </h1>
              {/* Guide v2: whose move it is, first. */}
              <p className="mt-2 text-foreground" data-whose-move="">
                <span className="font-semibold">{`${WHOSE_MOVE}: `}</span>
                {whoseMove(app.status as ApplicationStatus, app.you)}
              </p>
              {/* And when it is safe, as their row in Tasks says it. */}
              {app.renewal && <p className="mt-2 text-foreground" data-renewal-line="">{renewalWords.line(app.renewal)}</p>}
              <p className="mt-2 text-muted-foreground leading-relaxed">
                {app.term.followsSeason
                  ? t({ message: `Until the season ends on ${civilDayWords(app.term.endsOn)}.`, context: "role application page, how long the terms run" })
                  : t({ message: `Until ${civilDayWords(app.term.endsOn)}.`, context: "role application page, how long the terms run" })}
                {app.startsOn ? (
                  <>{" "}{t({ message: `From ${civilDayWords(app.startsOn)} at the earliest.`, context: "role application page, when the terms start" })}</>
                ) : app.status === "awaiting-holder" || app.status === "voting" ? (
                  <>{" "}{t({ message: "From the day they are accepted.", context: "role application page, when the terms start: no first day was named" })}</>
                ) : null}
              </p>
            </header>

            <ApplicationCard app={app} />

            {/* THE WORDS EVERY PARTY ALIGNS WITH (PR5), as stored, with the parties' chips and, for a party, Align. */}
            {app.alignment && <AlignmentCard alignment={app.alignment} applicationId={app.id} onChanged={() => void load()} />}
            {app.supersedesId && (
              <p className="text-sm text-foreground">
                {/* Version 2 or later replaces terms in force; a first version with earlier terms begins once those are over. */}
                {i18n._((app.alignment?.version ?? 1) > 1 ? APPLICATION_WORDS.amends : APPLICATION_WORDS.follows)}{" "}
                <a href={applicationHref(app.supersedesId)} className="inline-flex min-h-11 items-center font-semibold text-notice underline underline-offset-2">
                  {i18n._(APPLICATION_WORDS.readEarlier)}
                </a>
              </p>
            )}

            <section aria-labelledby="sa-words" className={CARD}>
              <h2 id="sa-words" className={H2}>
                {i18n._(APPLICATION_WORDS.wordsHeading)}
              </h2>
              {app.deliverables || app.note || app.goals?.length ? (
                <dl className="mt-3 space-y-4">
                  {app.deliverables && (
                    <div>
                      <dt className="text-sm font-semibold text-foreground">{i18n._(APPLICATION_WORDS.deliverables)}</dt>
                      <dd className="mt-1 whitespace-pre-wrap text-foreground">{app.deliverables}</dd>
                    </div>
                  )}
                  {!!app.goals?.length && (
                    <div data-application-goals="">
                      <dt className="text-sm font-semibold text-muted-foreground">{i18n._(APPLICATION_WORDS.goals)}</dt>
                      <dd className="mt-1">
                        <ol className="space-y-3">
                          {app.goals.map((g, i) => (
                            <li key={i} className="rounded-lg border border-border bg-card p-3 text-foreground" data-goal={i + 1}>
                              <p className="whitespace-pre-wrap font-medium">{g.title}</p>
                              {g.doneWhen && <p className="mt-1 text-sm text-muted-foreground">{i18n._(APPLICATION_WORDS.doneWhen(g.doneWhen))}</p>}
                              {g.moves && <p className="mt-1 text-sm text-muted-foreground">{i18n._(APPLICATION_WORDS.moves(g.moves))}</p>}
                              {g.serves && <p className="mt-1 text-sm text-muted-foreground">{i18n._(APPLICATION_WORDS.serves(g.serves))}</p>}
                              {g.date && <p className="mt-1 text-sm text-muted-foreground">{i18n._(APPLICATION_WORDS.by(g.date))}</p>}
                            </li>
                          ))}
                        </ol>
                      </dd>
                    </div>
                  )}
                  {app.note && (
                    <div>
                      <dt className="text-sm font-semibold text-foreground">{i18n._(APPLICATION_WORDS.why)}</dt>
                      <dd className="mt-1 whitespace-pre-wrap text-foreground">{app.note}</dd>
                    </div>
                  )}
                </dl>
              ) : (
                <p className="mt-2 text-muted-foreground">{i18n._(APPLICATION_WORDS.wordsRemoved)}</p>
              )}
            </section>

            {app.you && !app.you.isCandidate && app.readsSavedSplit && <HeldByThem applicationRef={app.id} />}
            {app.offer && <TermsWeOffer offer={app.offer} mayEdit={!!app.you?.mayEditTerms} savePath={`/api/governance/role-applications/${encodeURIComponent(app.id)}/terms`} onSaved={() => void load()} decided={waitsOnHolder || app.status === "voting" || !app.decidedOn ? null : { day: when.day(app.decidedOn), accepted: app.status === "adopted" }} prefill={prefill} />}
            <AboutYouView about={app.aboutYou} />
            {/* Beyond the role: the candidate's own words back, read-only (the lead, 1 Dec 2026). Nothing when empty. */}
            {app.you?.isCandidate && <BeyondTheRoleRead answers={app.beyond} mode="own" />}
            {typeof app.referencesGiven === "number" && (
              <p className="text-sm text-muted-foreground" data-references-given="">
                {ABOUT_WORDS.given(app.referencesGiven)}
              </p>
            )}

            </div>

            {/* This column is taller than a laptop's screen, and it stays put while the page scrolls. So it scrolls inside
                itself (as the proposal wizard's rail does), or its lower half, with the card that accepts, is out of sight
                until the page's very end, and "Go to the village's card" leads to nothing. The 4px keep a focus ring whole. */}
            <aside className="-mx-1 space-y-6 overflow-x-clip p-1 lg:sticky lg:top-24 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto" aria-label={i18n._(APPLICATION_WORDS.roundLabel)} data-the-round-side="">
            {turn && <YourTurn shape="sticky" to={turn.to} label={turn.label} line={turn.line} />}

            {/* Beyond the role, folded, BEFORE the consent: read before answering, never answered on (circle consent
                lane, 1 Dec 2026). The server gives it only to the people who decide, the welcoming role and the people
                asked. Nothing at all when nothing was written. */}
            {!app.you?.isCandidate && <BeyondTheRoleRead answers={app.beyond} mode="reviewer" />}

            {/* A role proposal: where the circle's consent stands, and an asked holder's Consent or Object (PR D). */}
            {app.proposal?.consent && (
              <div id="the-round" className="scroll-mt-24 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <CircleConsent
                applicationId={app.id}
                consent={app.proposal.consent}
                decided={app.proposal.decided}
                waiting={app.status === "awaiting-holder"}
                onAnswered={() => void load()}
                seal={ConsentSeal}
              />
              </div>
            )}

            {/* Advice on a role proposal, from the roles the village names to advise: never counted toward consent. */}
            {app.proposal && (
              <ProposalAdvice
                applicationId={app.id}
                advice={app.proposal.advice}
                mayAdvise={!!app.proposal.mayAdvise}
              />
            )}

            {/* Who adopts it in this village, read on the server from who holds the power (E8). */}
            {app.status === "awaiting-holder" && app.whoAdopts && (
              <p className="text-sm text-foreground" data-who-adopts="">
                {app.whoAdopts}
              </p>
            )}

            {app.status === "voting" && app.ballotId && (
              <section className="rounded-xl border border-border bg-muted p-4">
                <p className="text-foreground">{app.carried ? `${app.statusWords}.` : i18n._(APPLICATION_WORDS.votingLine)}</p>
                <Link
                  href={`/governance/decisions/${app.ballotId}`}
                  className="mt-2 inline-flex min-h-[44px] items-center font-semibold text-notice hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {i18n._(APPLICATION_WORDS.readTheVote)}
                </Link>
              </section>
            )}
            {app.status === "adopted" && app.startsOn && <p className="text-foreground">{i18n._(APPLICATION_WORDS.laterLine)}</p>}

            <Suspense fallback={null}>
              {app.you?.isCandidate ? <OwnReferences applicationRef={app.id} version={version} /> : app.you && app.readsWalkthrough ? <Walkthrough applicationRef={app.id} version={version} outcome={app.status === "awaiting-holder" || app.status === "voting" ? null : app.statusWords} decideHref="#sa-holder-card" onChanged={() => void load()} /> : null}
            </Suspense>

            {app.you && app.status === "awaiting-holder" && app.you.holdsThePower && (
              <section id="sa-holder-card" aria-labelledby="sa-holder" className={`${CARD_FEATURED} scroll-mt-24 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring`}>
                <h2 id="sa-holder" className="text-lg font-bold text-foreground">
                  {i18n._(APPLICATION_WORDS.holderHeading)}
                </h2>
                {app.you.isCandidate ? (
                  <p className="mt-1 text-foreground">{i18n._(APPLICATION_WORDS.ownTerms)}</p>
                ) : (
                  <p className="mt-1 text-foreground">
                    {record ? consentWords().recordLine : app.proposal?.changesRoles ? i18n._(APPLICATION_WORDS.powerLine) : i18n._(APPLICATION_WORDS.holderLine)}
                  </p>
                )}
                {app.you.mayAdopt && app.offer && <div className="mt-3"><OpenTalksWarning settings={app.offer.openTalks} confirmed={knowsOpenTalks} onConfirm={setKnowsOpenTalks} /></div>}
                {app.you.mayAdopt && <div className="mt-3"><OverLimitWarning over={(app as { overLimit?: ServedOverLimit }).overLimit} confirmed={aboveLimit} onConfirm={setAboveLimit} /></div>}
                <div className="mt-4 flex flex-wrap gap-2">
                  {app.you.mayAdopt && (
                    // The holder's adopt click IS the village's alignment. Money terms may ask the re-confirm first.
                    // Once the circle has consented, the same click records the adoption (role proposals PR D).
                    <AlignButton
                      label={record ?? ALIGN_WORDS.forTheVillage}
                      sentence={intentSentence(app.seats.map((x) => x.name), true)}
                      asksAfter={!!app.renewal}
                      disabled={busy || (!!app.offer?.openTalks.length && !knowsOpenTalks) || (!!(app as { overLimit?: ServedOverLimit }).overLimit?.roles.length && !aboveLimit)}
                      onAlign={() => press("adopt", { ...(knowsOpenTalks ? { confirmOpenTalks: true } : {}), ...(aboveLimit ? { confirmOverLimit: true } : {}) })}
                      onDone={(data) => {
                        // A role proposal answers with its decision record, which names a role, never a person.
                        const text = typeof data?.decided === "string" ? data.decided : typeof data?.message === "string" ? data.message : t({ message: "Adopted for the village.", context: "role application page, confirmation after adopting" });
                        setSaid({ ok: true, text });
                        void load();
                      }}
                    />
                  )}
                  {app.you.mayPutToVillage && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void act(() => press("put-to-village"), t({ message: "The village is voting on it now.", context: "role application page, confirmation after putting it to the village" }))}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border px-5 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                      {i18n._(APPLICATION_WORDS.putToVillage)}
                    </button>
                  )}
                </div>
                {renewal.asked && (
                  <div ref={meetQuestion} tabIndex={-1} role="group" aria-labelledby="sa-renewal" className="mt-4 rounded-xl border-2 border-notice/60 bg-card p-4 focus:outline-none" data-renewal-ask="">
                    <p id="sa-renewal" className="text-foreground">{renewal.asked.text}</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" className={BTN_PRIMARY} onClick={() => renewal.asked?.answer(false)} data-renewal-wait="">{renewal.asked.wait}</button>
                      <button type="button" className={BTN_SECONDARY} onClick={() => renewal.asked?.answer(true)} data-renewal-anyway="">{renewal.asked.anyway}</button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {app.you?.mayWithdraw && !asking && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setAsking(true)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 text-sm font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <Undo2 className="w-4 h-4" aria-hidden="true" />
                {i18n._(APPLICATION_WORDS.withdraw)}
              </button>
            )}
            {app.you?.mayWithdraw && asking && (
              <div role="group" aria-label={i18n._(APPLICATION_WORDS.withdraw)} className="rounded-xl border border-border bg-card p-4">
                <p className="text-foreground">{i18n._(APPLICATION_WORDS.withdrawAsk)}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setAsking(false);
                      void act(() => withdrawApplication(app.id), "Withdrawn.");
                    }}
                    className="inline-flex min-h-[44px] items-center rounded-lg bg-destructive px-4 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  >
                    {i18n._(APPLICATION_WORDS.withdrawYes)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAsking(false)}
                    className="inline-flex min-h-[44px] items-center rounded-lg border border-border px-4 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {i18n._(APPLICATION_WORDS.withdrawNo)}
                  </button>
                </div>
              </div>
            )}

            {said && (
              <p role={said.ok ? "status" : "alert"} className={`text-sm font-medium ${said.ok ? "text-open" : "text-destructive"}`}>
                {said.text}
              </p>
            )}
            </aside>
          </article>
        )}
      </div>
      </div>
    </Layout>
  );
}

// THE ADMIN GARDEN: a person in the garden opens this page inside its place; everybody else gets the page itself
// (client/src/lib/gardenGate.ts; shared/gardenOutsideGate.ts says why every gardened page ends this way).
export default gardenGate(SeatApplication);
