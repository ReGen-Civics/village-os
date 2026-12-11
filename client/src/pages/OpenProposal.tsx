/**
 * `/open-proposals/:id`: ONE ROLE PROPOSAL FROM SOMEBODY WITH NO ACCOUNT YET
 * (open proposals part B). The server is server/routes/openProposalDecide.ts
 * and every sentence is shared/openProposalDecide.ts.
 *
 * Members only, as an application's page is: the read answers 401 to a visitor
 * and to a signed-in guest, and this page says so in a sentence. It reaches
 * members from the task board ("Waiting on you" and "Asked to consent"), from
 * the bell, and from the admin desk's list of confirmed proposals.
 *
 * What a member reads, in the order they ask it:
 *
 *   WHO AND WHICH ROLES   the proposer by first name (never their address),
 *                         the roles with their circles, and what the person
 *                         brings to each
 *   IN THEIR WORDS        why them, and their aim for the season
 *   THE CIRCLE'S ANSWER   where consent stands, and an asked holder's Consent
 *                         or Object (CircleConsent.tsx, the member proposals'
 *                         own panel, posting to this proposal's route)
 *   FOR THE VILLAGE       a live holder of the power that seats people adopts
 *                         it or declines it. After an adoption with no account
 *                         behind the address, the invitation's link is shown
 *                         with whether it went, and can be made again while
 *                         nobody has used it. Once the village holds the power,
 *                         or nobody holds it, the card says so and offers nothing.
 */
import { gardenGate } from "@/lib/gardenGate";
import { AboutYouView, type ServedAboutYou } from "@/components/openProposal/AboutYou";
import { AttachedView, type ServedAttachments } from "@/components/openProposal/AttachedView";
import { FacesView, type ServedFaces } from "@/components/openProposal/ApplicantFaces";
import { VoiceHeard, type ServedVoice } from "@/components/voice/VoiceHeard";
import { useLingui, Trans } from "@lingui/react/macro";
import { msg } from "@lingui/core/macro";
import { i18n as appI18n } from "@lingui/core";
import { APPLICANT_NOTE_MAX, type ApplicantLanguage } from "@shared/applicantWords";
import GoodbyeLanguage, { NoteCount } from "@/components/openProposal/GoodbyeLanguage";
import { CardSideBySide } from "@/components/openProposal/RoleCardBridge";
import PieceSuggestionsReview from "@/components/roleCard/PieceSuggestionsReview";
import CommitmentReview, { type CommitmentReviewData } from "@/components/openProposal/CommitmentReview";
import ContractPrice, { type ContractPriceData } from "@/components/openProposal/ContractPrice";
import type { PieceSuggestion } from "@shared/pieceSuggestions";
import DecideDock from "@/components/openProposal/DecideDock";
import RoleArtBeside from "@/components/roleCard/RoleArtBeside";
import BuddyPicker from "@/components/openProposal/BuddyPicker";
import TermsWeOffer, { HeldByThem, OpenTalksWarning, OverLimitWarning, prefillFromSearch, type ServedDeciderOffer, type ServedOverLimit } from "@/components/openProposal/TermsWeOffer";
import { useCallback, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Link, useParams } from "wouter";
import { ArrowLeft, Check, Copy, Mail, X } from "lucide-react";
import { toast } from "sonner";
import Layout from "@/components/Layout";
import ModuleGate, { SignInDoors } from "@/components/modules/ModuleGate";
import { PAGE_GATE_LINES } from "@/components/modules/gateCopy";
import { useModule, useModules } from "@/modules/ModuleProvider";
import { useAuth } from "@/contexts/AuthContext";
import { BreathingLoader } from "@/components/natural";
import CircleConsent from "@/components/roleProposal/CircleConsent";
import YourTurn from "@/components/governance/YourTurn";
import ConsentSeal from "@/components/governance/ConsentSeal";

/** Decider calm: the one lit door, when the circle asked the reader and the answer is still open. */
const TURN_WORDS = {
  consent: msg({ message: "Go to the circle's answer", context: "open proposal, the lit door for a holder the circle asked" }),
  consentLine: msg({ message: "The circle asked you, and your answer is still open.", context: "open proposal, the line under the lit door" }),
} as const;
import ReviewPanel from "@/components/review/ReviewPanel";
import Walkthrough from "@/components/openProposal/Walkthrough";
import { WayInNote } from "@/components/openProposal/WayInNote";
import type { ConsentAnswerOut, ConsentOut } from "@/components/roleProposal/proposalApi";
import { gameFetch } from "@/lib/gameApi";
import { DOOR, type DoorReason } from "@shared/openProposalDecide";
import { type ConsentAnswer } from "@shared/roleProposalConsent";
import { consentWords } from "@/components/roleProposal/consentWords";
import { civilDayWords } from "@shared/seasonPlans";
import { BTN_PRIMARY, BTN_SECONDARY, CHIP_SOFT, EYEBROW, H2, HINT, LABEL, NOTE, QUIET, WORLD } from "@/components/journey/look";

import { decideWords, useDecideWords } from "@/components/openProposal/decideWords";
import GrowingTextField from "@/components/form/GrowingTextField";
import TeamNotes, { type TeamNotesClasses } from "@/components/openProposal/TeamNotes";
import FactualNote, { type FactualNoteClasses } from "@/components/openProposal/FactualNote";
import ConversationOrder, { type OrderRow } from "@/components/openProposal/ConversationOrder";
import { movableRoles, orderChanged } from "@shared/conversationOrder";
import { noteLetterAnswer } from "@/lib/letterAnswers";

/** The team's notes in the member look (4b): the same box as the Gate's card, in this page's own classes. */
const NOTES: TeamNotesClasses = {
  details: `mt-3 ${QUIET}`,
  summary: `cursor-pointer ${LABEL}`,
  body: "mt-3 grid gap-3",
  list: "grid gap-2",
  item: "grid gap-1 rounded-lg border border-border/60 p-3",
  line: HINT,
  text: "whitespace-pre-wrap break-words text-foreground",
  field: "grid gap-1",
  button: BTN_SECONDARY,
  alert: NOTE,
  live: HINT,
};

/** The factual note inside the team's notes (the lead, 9 Dec 2026), in the member look: one per role proposed for. */
const FACTUAL: FactualNoteClasses = {
  box: "grid gap-2 rounded-lg border border-dashed border-border p-3",
  head: `flex flex-wrap items-center gap-2 ${LABEL}`,
  ai: CHIP_SOFT,
  line: HINT,
  section: `mt-2 ${LABEL}`,
  facts: "grid gap-1.5 text-sm",
  fact: "font-semibold",
  status: CHIP_SOFT,
  words: "block break-words text-muted-foreground",
  list: "grid list-disc gap-1.5 pl-5 text-sm",
  tableWrap: "max-w-full overflow-x-auto rounded-xl border border-border",
  table: "w-full min-w-[36rem] border-collapse text-left text-sm [&_td]:border-b [&_td]:border-border [&_td]:px-2 [&_td]:py-1.5 [&_th]:border-b [&_th]:border-border [&_th]:px-2 [&_th]:py-1.5",
  alert: NOTE,
};

/** One proposal as the page reads it (`GET /api/governance/open-proposals/:id`). */
export interface ServedOpenProposal {
  id: string;
  href: string;
  status: "confirmed" | "adopted" | "declined" | "withdrawn";
  statusWords: string;
  proposer: string | null;
  season: { id: string; name: string | null; startsOn: string } | null;
  /** Set when the proposal is for a moon (shared/openProposalTerm.ts). */
  term?: { kind: "moon"; startsOn: string; endsOn: string } | null;
  roles: Array<{ id: string; name: string | null; circle: string | null; note: string; accountabilities?: string[]; commitmentPct?: number | null; early?: boolean }>;
  /** The applicant's own role card (shared/openProposalCard.ts); null on a proposal sent before cards. */
  card?: Parameters<typeof CardSideBySide>[0]["card"];
  /** The membership letter, aligned with at application or from their account (Rye's answer 8). */
  membership?: { aligned: boolean };
  /** What the applicant would make of each role card's pieces (shared/pieceSuggestions.ts): deciders only, else null. */
  pieceSuggestions?: PieceSuggestion[] | null;
  /** The commitment, what the role pays at it, the optional ask and the coverage (Rye, 14 Nov 2026): deciders only, else null. */
  commitment?: CommitmentReviewData | null;
  /** The pay adopting would write (QA-1115 P0-1); absent for a reader who does not decide. */
  contractPrice?: ContractPriceData | null;
  /** Each role's own contract price, when the proposal names several roles with a commitment for each. */
  contractPrices?: Array<{ roleId: string; price: ContractPriceData | null }>;
  /** "Start a conversation" (the lead, 20 Nov 2026): the short way in, invited to the full proposal later. */
  kind?: "conversation" | null;
  why: string;
  aim: string;
  confirmedOn: string | null;
  /** Kept although our confirmation email failed (server/lib/openProposalKept.ts): the words, and what it means for an account with the address. */
  addressUnconfirmed?: { words: string; account: string | null } | null;
  decidedOn: string | null;
  decided: string | null;
  consent: ConsentOut;
  door: { because: DoorReason; words: string };
  invitation: { state: "open" | "used" | "closed"; sentAt?: string | null; emailed?: boolean | null; askedAt?: string | null } | null;
  /** Links and files, sent to the people who decide it and nobody else (Rye, 10 Nov 2026). */
  attached?: ServedAttachments | null;
  /** Their photo and social links (the lead, 8 Dec 2026), for the people deciding only. */
  faces?: ServedFaces | null;
  /** Their voice note, kept with their tick, for the people who decide it (shared/voiceNotes.ts). */
  voice?: ServedVoice | null;
  /** About you: references, facts and the check, for the deciders only. */
  aboutYou?: ServedAboutYou | null;
  /** The founding application's own answers, for the deciders only: the ways they got to know us, and a ramp-up asked for. */
  founding?: { knowUs: string[]; rampUp: boolean } | null;
  /** The terms we offer, with the history: deciders only. */
  offer?: ServedDeciderOffer | null;
  /** What is left before Adopt, for a decider (audit M10, B3): conversations not written up, roles with every seat taken. */
  beforeAdopt?: {
    /** The steps it has not been through (the lead, 30 Nov 2026: accepted at any step), and their sentences. */
    skipped?: string[];
    skippedWords?: string[];
    conversations: Array<{ roleId: string; role: string; unheld: boolean; words: string }>;
    seatsFull: Array<{ name: string; seats: number; taken: number }>;
    seatsWords: string | null;
    /** Above the role's commitment limit (the lead, 20 Nov 2026): a confirm step before Adopt. */
    overLimit?: ServedOverLimit | null;
  } | null;
  /** An agent proposed by its keeper (0374): what it is, who keeps it, its reach and how to switch it off. */
  agent?: ServedAgent | null;
  /** Our review (Phase A): where it stands, and the conversations an invitation opens, in order (deciders only). */
  /** The applicant's own language: where the goodbye letter's language choice starts. */
  letterLanguage?: ApplicantLanguage;
  review?: { stage: "review" | "invited" | "not_invited"; conversations: Array<{ roleId?: string; role: string; minutes: number; booking?: boolean; final?: boolean }> } | null;
  you: { mayEditTerms?: boolean; holdsThePower: boolean; own: boolean; mayAdopt: boolean; mayDecline: boolean; mayReview?: boolean; mayReissue: boolean; formerMember?: boolean; readsSavedSplit?: boolean; readsTeamNotes?: boolean };
}

export interface ServedAgent {
  name: string;
  what: string;
  keeper: string | null;
  reach: Array<{ scope: string; words: string }>;
  stillAnAgent: boolean;
  switchOff: string;
  switchOffPlatform: string;
}

/** The page's heading for an agent's proposal: the agent never proposes itself, its keeper does. */
/**
 * ONE PART OF THE REVIEWER'S PAGE, folded or open (rehearsal village, finding 11, 10 Dec 2026). The page was 12,484 px
 * at 1280: questions, every conversation's notes, both cards, the eight settings and the comments on one scroll. Each
 * long part folds under its own name; the walkthrough's act stays first, and the decision panel beside it. The
 * browser's own disclosure, so it costs no script and no icon, and a link to a part opens it.
 */
function Part({ id, title, open, children }: { id: string; title: string; open: boolean; children: ReactNode }) {
  return (
    <details id={id} open={open} className="scroll-mt-24 rounded-2xl border border-border" data-op-part={id}>
      <summary className="min-h-11 cursor-pointer px-4 py-3 font-display text-lg font-bold text-foreground">{title}</summary>
      <div className="grid gap-6 border-t border-border p-4">{children}</div>
    </details>
  );
}

/** Opens the part a jump link names, then lets the browser scroll to it. */
const openPart = (id: string) => {
  const el = document.getElementById(id);
  if (el instanceof HTMLDetailsElement) el.open = true;
};

function AgentHeading({ name, roles }: { name: string; roles: string }) {
  const { t } = useLingui();
  return <>{t({ message: `${name}, an agent, proposed by its keeper for ${roles}`, context: "open proposal: an agent's proposal heading" })}</>;
}

/** The agent's own parts, in place of a person's About you (0374). Read from the proposal and the agent's live tokens. */
function AgentView({ agent }: { agent: ServedAgent }) {
  const { t } = useLingui();
  return (
    <section aria-labelledby="op-agent" className="rounded-xl border border-border bg-card p-4" data-testid="op-agent">
      <h2 id="op-agent" className="text-lg font-bold text-foreground">
        {t({ message: "The agent", context: "open proposal: an agent's proposal" })}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {t({ message: "Proposed by the member who keeps it. The circle decides by consent, as for a person.", context: "open proposal: an agent's proposal" })}
      </p>
      <dl className="mt-3 space-y-4">
        <div>
          <dt className="text-sm font-semibold text-muted-foreground">{t({ message: "What it is", context: "open proposal: an agent's proposal" })}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words text-foreground">{agent.what}</dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-muted-foreground">{t({ message: "Who keeps it", context: "open proposal: an agent's proposal" })}</dt>
          <dd className="mt-1 text-foreground">{agent.keeper ?? t({ message: "A member", context: "open proposal: an agent's keeper with no name" })}</dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-muted-foreground">{t({ message: "What it can reach", context: "open proposal: an agent's proposal" })}</dt>
          <dd className="mt-1 text-foreground">
            {!agent.stillAnAgent ? (
              t({ message: "This account is no longer marked as an agent's, so it cannot be seated.", context: "open proposal: an agent's proposal" })
            ) : agent.reach.length ? (
              <ul className="list-disc space-y-0.5 pl-5">
                {agent.reach.map((x) => (
                  <li key={x.scope}>{x.words}</li>
                ))}
              </ul>
            ) : (
              t({ message: "It holds no live access token, so it reaches nothing through the village's connector today.", context: "open proposal: an agent's proposal" })
            )}
          </dd>
        </div>
        <div>
          <dt className="text-sm font-semibold text-muted-foreground">{t({ message: "How to switch it off", context: "open proposal: an agent's proposal" })}</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words text-foreground">{agent.switchOff}</dd>
          <dd className="mt-1 text-sm text-muted-foreground">{agent.switchOffPlatform}</dd>
        </div>
      </dl>
    </section>
  );
}

type Answer<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

const base = (id: string) => `/api/governance/open-proposals/${encodeURIComponent(id)}`;

/** One call with the member's token, answering the server's own sentence when it refuses. */
async function ask<T>(path: string, method: "GET" | "POST" = "GET", body?: unknown): Promise<Answer<T>> {
  try {
    const res = await gameFetch(path, { method, cache: "no-store", ...(method === "POST" ? { body: JSON.stringify(body ?? {}) } : {}) });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, status: res.status, error: String(data?.message ?? data?.error ?? decideWords().failed) };
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 0, error: decideWords().failed };
  }
}

/** The decider's one main act is gold, as on every page in the profile's look (D-08). */
const PRIMARY = BTN_PRIMARY;
const SECONDARY =
  "inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border px-5 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

/** What a decision answered: its sentence, and the invitation's link when there is one to hand on. */
interface Said {
  ok: boolean;
  text: string;
  link?: string | null;
}

/** The page as a member route draws it: the member layout around the proposal named in the address. */
function OpenProposal() {
  const params = useParams<{ id: string }>();
  return <OpenProposalBody id={String(params.id ?? "")} />;
}

/**
 * THE PAGE'S BODY, split from its frame (the Gate, step 2 of design/GATE.md 5.3): the same reads, the same acts and the
 * same words, drawn in whatever frame it is handed. A member route draws it in the member layout with a way back to the
 * profile, exactly as before; the Gate's path draws it inside its own page (no layout, no back link, no second world).
 * Nothing here imports the Gate: a member route must never reach `components/admin/`.
 */
export function OpenProposalBody({ id, Frame = Layout, back: backLink, bare = false, onChanged }: {
  id: string;
  Frame?: ComponentType<{ children: ReactNode }>;
  /** The way back above the page. Left out: "Your profile". `null`: none. */
  back?: ReactNode | null;
  /** Draw without the profile's world: for a frame that draws its own ground. Left out: the page as members see it. */
  bare?: boolean;
  /** Told after the page has read again following an act, for a frame that shows something about the same application. */
  onChanged?: () => void;
}) {
  const DW = useDecideWords();
  const { t } = useLingui();
  const { user } = useAuth();
  const modules = useModules();
  const governance = useModule("governance");
  const [p, setP] = useState<ServedOpenProposal | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "members" | "missing" | "error">("loading");
  /** The walkthrough's stage, when this reader has one: the phone's adopt row floats only at Agreement (QA round 1). */
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  // Decline asks once before it acts.
  const [declining, setDeclining] = useState(false);
  // The not-invited letter asks once before it goes.
  const [notInviting, setNotInviting] = useState(false);
  // A note for the applicant, sent with an adoption or a decline.
  const [note, setNote] = useState("");
  /** The goodbye letter's language, when the decider chose one (GoodbyeLanguage); else the applicant's own. */
  const [goodbyeLang, setGoodbyeLang] = useState<ApplicantLanguage | null>(null);
  // Adopting while a setting is still being talked about asks once more (joining lane PR 4).
  const [knowsOpenTalks, setKnowsOpenTalks] = useState(false);
  // Every seat taken: adopting is for when a seat opens, chosen on purpose (audit B3).
  const [forASeat, setForASeat] = useState(false);
  // Accepted before every step (the lead, 30 Nov 2026): a deliberate tick, never a default.
  const [anyway, setAnyway] = useState(false);
  // The newcomer's buddy, when the adopter picks one (the lead, 27 Nov 2026); empty is the welcoming role's holder.
  const [buddy, setBuddy] = useState("");
  const [aboveLimit, setAboveLimit] = useState(false);

  const load = useCallback(async () => {
    const answer = await ask<{ proposal: ServedOpenProposal }>(base(id));
    if (answer.ok) {
      setP(answer.data.proposal);
      setState("ready");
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

  const act = async (path: string, body?: Record<string, unknown>, withNote = false) => {
    setBusy(true);
    setSaid(null);
    // The two goodbyes (decline, not invited) go in the language chosen beside them (GoodbyeLanguage), else the applicant's.
    const goodbye = /\/(decline|not-invited)$/.test(path) && goodbyeLang ? { lang: goodbyeLang } : {};
    const payload = { ...(body ?? {}), ...(withNote && note.trim() ? { note: note.trim() } : {}), ...goodbye };
    const answer = await ask<{ message?: string; invitation?: { link: string } | null; link?: string }>(path, "POST", Object.keys(payload).length ? payload : undefined);
    // What really became of the letter, for the Gate's Next act (QA P4-3).
    if (answer.ok) noteLetterAnswer(id, answer.data);
    setBusy(false);
    if (!answer.ok) {
      setSaid({ ok: false, text: answer.error });
      return;
    }
    const link = answer.data.invitation?.link ?? answer.data.link ?? null;
    setSaid({ ok: true, text: String(answer.data.message ?? ""), link });
    await load();
    onChanged?.();
  };

  const answerConsent = async (answer: ConsentAnswer, reason?: string) => {
    const out = await ask<ConsentAnswerOut>(`${base(id)}/consent`, "POST", answer === "object" ? { answer, reason } : { answer });
    return out.ok ? out : { ok: false as const, error: out.error };
  };

  if (modules.loaded && !governance) {
    return <ModuleGate moduleId="governance" name="Role proposals" behind={PAGE_GATE_LINES.propose} />;
  }

  const back = backLink !== undefined ? backLink : (
    <Link
      href="/profile"
      className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-notice focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Trans context="OpenProposal, Link"><ArrowLeft className="w-4 h-4" aria-hidden="true" />
      Your profile
    </Trans></Link>
  );

  if (!user || state === "members") {
    return (
      <Frame><div className={bare ? undefined : `${WORLD}`}>
        <div className="container max-w-3xl px-4 py-8">
          {back}
          <div className="mt-6 rounded-xl border border-border bg-card p-8 text-center">
            <h1 className="font-display text-2xl font-bold text-foreground">{DW.membersOnly}</h1>
            <p className="mx-auto mt-2 max-w-md leading-relaxed text-muted-foreground">{DW.membersOnlyLine}</p>
            {!user && (
              <div className="mt-5">
                <SignInDoors next={`/open-proposals/${encodeURIComponent(id)}`} />
              </div>
            )}
          </div>
        </div>
      </div></Frame>
    );
  }

  const record = p?.consent.record ?? null;
  // Adopt waits on open talks not yet acknowledged, conversations still open, or a full role not chosen on purpose.
  const adoptWaits = !!p && ((!!p.offer?.openTalks.length && !knowsOpenTalks && !p.agent) || (!!p.beforeAdopt?.skipped?.length && !anyway) || (!!p.beforeAdopt?.seatsFull.length && !forASeat) || (!!p.beforeAdopt?.overLimit?.roles.length && !aboveLimit));
  // On a wide screen the decision sits in a panel beside the proposal, held in view while the steward reads (lead, 11 Nov 2026).
  // After the decision the two columns stay (D-08): the panel then says what was decided.
  const side = state === "ready" && !!p && (p.status === "confirmed" || p.status === "adopted" || p.status === "declined" || !!said);
  /** A founding application: our review comes before the conversations, and it applies for one role (Phase A). */
  const founding = !!p && (!!p.review || !!p.founding);

  return (
    <Frame><div className={bare ? undefined : `${WORLD}`}>
      <div className={`container max-w-3xl px-4 py-8${side ? " lg:max-w-6xl" : ""}`}>
        {back}
        {state === "loading" && (
          <div className="flex justify-center py-16">
            <BreathingLoader label={DW.loading} />
          </div>
        )}
        {state === "missing" && <p className="mt-6 text-foreground">{DW.missing}</p>}
        {state === "error" && (
          <p role="alert" className="mt-6 text-destructive">
            {error || DW.loadFailed}
          </p>
        )}
        {state === "ready" && p && (
          <article className={`mt-3${side ? " lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-10" : ""}`} data-open-proposal={p.status}>
            <div className="min-w-0 space-y-8">
            <header>
              <p className="text-sm font-semibold text-notice">{p.statusWords}</p>
              {p.addressUnconfirmed && (
                <p role="note" className="mt-2 rounded-xl border-2 border-notice/40 bg-card px-4 py-3 text-sm font-medium text-foreground" data-address-unconfirmed="">
                  {p.addressUnconfirmed.words}
                  {p.addressUnconfirmed.account ? ` ${p.addressUnconfirmed.account}` : ""}
                </p>
              )}
              <WayInNote id={p.id} conversation={p.kind === "conversation"} early={p.roles.filter((r) => r.early).map((r) => r.name ?? DW.roleGone)} mayInvite={p.status === "confirmed" && p.you.mayDecline} />
              {/* The role's own painting beside the heading, the same piece the applicant's page shows (QA round 4). */}
              <div className="mt-1 flex items-start gap-3" data-open-proposal-heading="">
              {!p.agent && <RoleArtBeside roleId={p.roles[0]?.id ?? null} size="md" />}
              <h1 className="min-w-0 font-display text-3xl font-bold text-foreground">
                {p.agent
                  ? <AgentHeading name={p.agent.name} roles={p.roles.map((r) => r.name ?? DW.roleGone).join(", ")} />
                  : founding
                    ? DW.applies(p.proposer, p.roles.map((r) => r.name ?? DW.roleGone))
                    : DW.heading(p.proposer, p.roles.map((r) => r.name ?? DW.roleGone), !!p.term)}
              </h1>
              </div>
              {/* Below sm the lede waits, so the walkthrough's act reaches a phone's first screen (QA round 3). */}
              <p className="mt-2 hidden leading-relaxed text-muted-foreground sm:block" data-open-proposal-lede="">
                {p.agent ? (
                  t({ message: "An agent, proposed by the member who keeps it. Adopted, it is seated on these roles at once, marked as an agent, with its keeper beside it.", context: "open proposal: an agent's proposal" })
                ) : founding ? (
                  DW.appliedFromOutside
                ) : p.term ? (
                  DW.fromOutsideMoon(civilDayWords(p.term.startsOn), civilDayWords(p.term.endsOn))
                ) : (
                  <>
                    {DW.fromOutside}
                    {p.season ? ` ${p.season.name ?? t({ message: "The season", context: "open proposal, the season's name when it has none" })} starts on ${civilDayWords(p.season.startsOn)}.` : ""}
                  </>
                )}
              </p>
            </header>

            {/* The walkthrough (shared/applicantOnboarding.ts): where this application stands, who acts next and the one act that moves it.
                The door answers 404 to anybody who is not part of this application, and then nothing renders. */}
            <Walkthrough
              applicationRef={p.id}
              onChanged={() => void load().then(() => onChanged?.())}
              onStage={setStage}
              decideOnPage={!!side && p.status === "confirmed" && (p.you.mayAdopt || p.you.mayDecline || (!!p.you.mayReview && !!p.review))}
            />

            {/* The page's parts by name, under the act (rehearsal finding 11): one press reaches each. */}
            {!p.agent && (
              <nav aria-label={t({ message: "Parts of this proposal", context: "open proposal: the list of the page's parts" })} className="flex flex-wrap gap-x-4 gap-y-2 text-sm" data-op-parts="">
                {[
                  { id: "op-part-words", label: t({ message: "Their words", context: "open proposal: a part of the page" }) },
                  { id: "op-part-terms", label: t({ message: "Cards and terms", context: "open proposal: a part of the page" }) },
                  ...(p.status === "confirmed" || p.status === "adopted" ? [{ id: "op-round", label: t({ message: "The circle", context: "open proposal: a part of the page" }) }] : []),
                  ...(p.you.readsTeamNotes ? [{ id: "op-team-notes", label: t({ message: "The team's notes", context: "open proposal: the Gate card's comments on this page" }) }] : []),
                  ...(side ? [{ id: "op-decide-panel", label: t({ message: "Decide", context: "open proposal: a part of the page" }) }] : []),
                ].map((part) => (
                  <a key={part.id} href={`#${part.id}`} onClick={() => openPart(part.id)} className="font-semibold text-foreground underline underline-offset-4" data-op-part-link={part.id}>
                    {part.label}
                  </a>
                ))}
              </nav>
            )}

            {p.agent && <AgentView agent={p.agent} />}

            <section aria-labelledby="op-roles">
              <p className={EYEBROW}>{t({ message: "What they ask to hold", context: "open proposal: the kicker above the roles asked for" })}</p>
              <h2 id="op-roles" className={`mt-1 ${H2}`}>
                {DW.rolesHeading}
              </h2>
              <ul className="mt-3 space-y-3">
                {p.roles.map((r) => (
                  <li key={r.id} className="rounded-xl border border-border bg-card p-4">
                    <p className="font-semibold text-foreground">
                      {r.name ?? DW.roleGone}
                      {r.circle && <span className="font-normal text-muted-foreground"> · {r.circle}</span>}
                    </p>
                    {r.note && <p className="mt-1 whitespace-pre-wrap break-words text-foreground">{r.note}</p>}
                  </li>
                ))}
              </ul>
            </section>
            {!p.agent && (
            <Part id="op-part-terms" title={t({ message: "Cards and terms", context: "open proposal: a part of the page" })} open={!!prefillFromSearch(window.location.search)}>
            {/* The two cards side by side, gaps named (Rye, 9 Nov 2026; components/openProposal/RoleCardBridge.tsx). */}
            <section aria-labelledby="op-cards" className="grid gap-3">
              <div>
              <p className={EYEBROW}>{t({ message: "The cards", context: "open proposal: the kicker above the two cards side by side" })}</p>
              <h2 id="op-cards" className={`mt-1 ${H2}`}>
                {t({ message: "Their card beside the open card", context: "open proposal side by side" })}
              </h2>
              </div>
              <CardSideBySide roles={p.roles} card={p.card ?? null} membershipAligned={!!p.membership?.aligned} />
            </section>
            {/* Beside each piece of the role card, what they would change, find missing or deliver (Rye, 14 Nov 2026). */}
            <PieceSuggestionsReview suggestions={p.pieceSuggestions} roles={p.roles} />
            <CommitmentReview data={p.commitment} roles={p.roles} />
            {/* One agreement per role when it names several (the lead, 17 Nov 2026): each priced on its own. */}
            {p.contractPrices?.length
              ? p.contractPrices.map((c) => <ContractPrice key={c.roleId} data={c.price} role={p.roles.find((r) => r.id === c.roleId)?.name ?? c.roleId} />)
              : <ContractPrice data={p.contractPrice} />}

            {/* An agent is offered no pay, allowance or commitment (verify B153, B8): a person's terms never show for one. */}
            {p.you.readsSavedSplit && <HeldByThem applicationRef={p.id} />}
            {p.offer && <TermsWeOffer offer={p.offer} mayEdit={!!p.you.mayEditTerms} savePath={`${base(p.id)}/terms`} onSaved={() => void load()} prefill={prefillFromSearch(window.location.search)} />}
            </Part>
            )}

            <Part id="op-part-words" title={t({ message: "Their words", context: "open proposal: a part of the page" })} open>
            <section aria-labelledby="op-words">
              <p className={EYEBROW}>{t({ message: "Why they propose", context: "open proposal: the kicker above why and what they would do" })}</p>
              <h2 id="op-words" className={`mt-1 ${H2}`}>
                {DW.wordsHeading}
              </h2>
              <dl className="mt-3 space-y-4">
                <div>
                  <dt className="text-sm font-semibold text-foreground">{p.agent ? t({ message: "Why this agent, in its keeper's words", context: "open proposal: an agent's proposal" }) : DW.why}</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words text-foreground">{p.why}</dd>
                </div>
                {p.aim && (
                  <div>
                    <dt className="text-sm font-semibold text-foreground">{DW.aim}</dt>
                    <dd className="mt-1 whitespace-pre-wrap break-words text-foreground">{p.aim}</dd>
                  </div>
                )}
                {p.founding && (
                  <div data-founding-know-us="">
                    <dt className="text-sm font-semibold text-foreground">{t({ message: "How they got to know us", context: "open proposal, founding application" })}</dt>
                    <dd className="mt-1 break-words text-foreground">
                      {p.founding.knowUs.length
                        ? p.founding.knowUs.join(", ")
                        : t({ message: "None ticked yet.", context: "open proposal, founding application" })}
                    </dd>
                    {/* The applicant was told these are optional (step 1), so the deciders are told the same (steelman QA, 15 Nov 2026). */}
                    <dd className="mt-1 text-sm text-muted-foreground" data-founding-know-us-optional="">
                      {t({ message: "These are optional. Someone who lives far away may not have been able to come yet.", context: "open proposal, founding application" })}
                    </dd>
                  </div>
                )}
                {p.founding && (
                  <div data-founding-ramp-up="">
                    <dt className="text-sm font-semibold text-foreground">{t({ message: "Ramp-up", context: "open proposal, founding application" })}</dt>
                    <dd className="mt-1 text-foreground">
                      {p.founding.rampUp
                        ? t({ message: "Asked for a ramp-up: partial pay while they build to their full commitment.", context: "open proposal, founding application" })
                        : t({ message: "No ramp-up asked for.", context: "open proposal, founding application" })}
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            <VoiceHeard voice={p.voice} />
            <FacesView faces={p.faces} name={p.proposer ?? ""} />
            <AttachedView attached={p.attached} />
            <AboutYouView about={p.aboutYou} />
            </Part>

            {/* The circle's answer while it waits and once adopted. A declined one has no adoption to record, and its line says so above. */}
            {/* Decider calm: the one lit door, for a holder the circle asked who has not answered.
                It leads to the round and chooses nothing in it. */}
            {p.status === "confirmed" && p.consent.you.mayAnswer && (
              <YourTurn shape="sticky" to="#op-round" label={appI18n._(TURN_WORDS.consent)} line={appI18n._(TURN_WORDS.consentLine)} />
            )}
            {(p.status === "confirmed" || p.status === "adopted") && (
              <div id="op-round" className="scroll-mt-24 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <CircleConsent
                applicationId={p.id}
                consent={p.consent}
                decided={p.status === "adopted" ? p.decided : null}
                waiting={p.status === "confirmed"}
                onAnswered={() => void load()}
                answer={answerConsent}
                seal={ConsentSeal}
              />
              </div>
            )}

            {p.status === "confirmed" && (
              <ReviewPanel
                applicationRef={p.id}
                onChanged={() => void load().then(() => onChanged?.())}
                moonEnded={!!p.term && new Date().toISOString().slice(0, 10) > p.term.endsOn}
                mayAdopt={p.you.mayAdopt}
                nobodyAtTheDoor={p.door.because !== DOOR.aRoleHolds}
              />
            )}

            {/* The team's notes, the Gate card's comments, at every step (4b, the lead's upgrade of 30 Nov 2026): the same
                readers as the card, and nothing at all for anyone else. Never sent to the applicant. */}
            {!p.agent && p.you.readsTeamNotes && (
              <div id="op-team-notes" className="scroll-mt-24" data-op-team-notes="">
                <TeamNotes
                  cls={NOTES}
                  cardRef={p.id}
                  first={(p.proposer ?? "").trim().split(/\s+/)[0] || t({ message: "The applicant", context: "open proposal: the team's notes, the applicant unnamed" })}
                  quietWhenRefused
                  lead={p.id.startsWith("op-") ? p.roles.map((r) => <FactualNote key={r.id} cardRef={p.id} roleId={r.id} cls={FACTUAL} />) : null}
                  title={<h2 className={H2}>{t({ message: "The team's notes", context: "open proposal: the Gate card's comments on this page" })}</h2>}
                />
              </div>
            )}
            </div>

            {side && (
            <aside
              aria-label={DW.deciderHeading}
              className="mt-8 space-y-6 lg:sticky lg:top-28 lg:mt-0 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto lg:pb-1"
              id="op-decide-panel"
              data-decide-panel=""
            >

            {p.status === "confirmed" && (
              <section aria-labelledby="op-decide" className="rounded-xl border-2 border-notice/40 bg-card p-5" data-decider-card="">
                <h2 id="op-decide" className="text-lg font-bold text-foreground">
                  {DW.deciderHeading}
                </h2>
                {/* Beside the read on a wide screen: who and which roles, so the panel stands on its own once the heading has scrolled away. */}
                <p className="hidden text-sm text-muted-foreground lg:block" data-decide-summary="">
                  <span className="font-semibold text-foreground">{p.agent ? p.agent.name : (p.proposer ?? t({ message: "Somebody from outside the village", context: "open proposal: the side panel when the proposer has no name" }))}</span>
                  {" · "}
                  {p.roles.map((r) => r.name ?? DW.roleGone).join(", ")}
                </p>
                {p.you.mayReview && p.review ? (
                  <OurReview
                    review={p.review}
                    note={note}
                    onNote={setNote}
                    busy={busy}
                    asking={notInviting}
                    onAsk={setNotInviting}
                    lang={goodbyeLang ?? p.letterLanguage ?? "en"}
                    onLang={setGoodbyeLang}
                    onInvite={(order) => void act(`${base(p.id)}/invite`, order ? { order } : undefined, true)}
                    onNotInvite={() => {
                      setNotInviting(false);
                      void act(`${base(p.id)}/not-invited`, undefined, true);
                    }}
                  />
                ) : p.you.mayAdopt || p.you.mayDecline ? (
                  <>
                    <p className="mt-1 text-foreground">{p.you.formerMember ? DW.formerMember : record ? DW.consentedLine : DW.deciderLine}</p>
                    <div className="mt-4" data-applicant-note-field="">
                      <label htmlFor="op-note" className="mb-2 block text-sm font-semibold text-card-foreground">
                        {t`A note for the applicant (they will see this)`}
                      </label>
                      <GrowingTextField
                        id="op-note"
                        rows={3}
                        maxLength={APPLICANT_NOTE_MAX}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        aria-describedby="op-note-help"
                        className="w-full rounded-lg border border-border bg-background px-4 py-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                      <NoteCount length={note.length} max={APPLICANT_NOTE_MAX} />
                      <p id="op-note-help" className="mt-1 text-sm text-muted-foreground">
                        {t`Optional. Plain text. They read it on their status page and in our email. It is part of their own proposal, and nobody else sees it.`}
                      </p>
                    </div>
                    {p.you.mayAdopt && p.offer && !p.agent && <div className="mt-3"><OpenTalksWarning settings={p.offer.openTalks} confirmed={knowsOpenTalks} onConfirm={setKnowsOpenTalks} /></div>}
                    {p.you.mayAdopt && <BeforeAdopt left={p.beforeAdopt ?? null} forASeat={forASeat} onForASeat={setForASeat} anyway={anyway} onAnyway={setAnyway} />}
                    {p.you.mayAdopt && !p.agent && <BuddyPicker applicationRef={p.id} value={buddy} onChange={setBuddy} />}
                    {p.you.mayAdopt && <div className="mt-3"><OverLimitWarning over={p.beforeAdopt?.overLimit} confirmed={aboveLimit} onConfirm={setAboveLimit} /></div>}
                    {!declining ? (
                      // On a wide screen the row stays at the foot of the side panel while its note and checks scroll above it.
                      <div className="mt-4 lg:sticky lg:bottom-0 lg:-mx-5 lg:-mb-5 lg:rounded-b-xl lg:bg-card lg:px-5 lg:py-4">
                      <DecideDock
                        float={stage === null || stage === "agreement"}
                        label={DW.deciderHeading}
                        note={adoptWaits ? t({ message: "Something waits before you can accept the proposal. It is in the card further down.", context: "open proposal: the floating decision row on a phone" }) : undefined}
                      >
                      <div className="flex flex-wrap gap-2">
                        {p.you.mayAdopt && (
                          <button
                            type="button"
                            disabled={busy || adoptWaits}
                            aria-describedby={p.beforeAdopt && (p.beforeAdopt.conversations.length || p.beforeAdopt.seatsFull.length) ? "op-before-adopt" : undefined}
                            onClick={() => void act(`${base(p.id)}/adopt`, { ...(knowsOpenTalks ? { confirmOpenTalks: true } : {}), ...(forASeat ? { whenASeatOpens: true } : {}), ...(anyway ? { confirmSkipped: true } : {}), ...(aboveLimit ? { confirmOverLimit: true } : {}), ...(buddy ? { buddyUserId: buddy } : {}) }, true)}
                            // One gold act on the page (QA round 2): before Agreement, adopting is not the act, so it stays plain.
                            className={stage === null || stage === "agreement" ? PRIMARY : SECONDARY}
                            data-adopt-gold={stage === null || stage === "agreement" ? "" : undefined}
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                            {p.beforeAdopt?.seatsFull.length ? DW.adoptWhenASeatOpens : DW.adopt}
                          </button>
                        )}
                        {p.you.mayDecline && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setDeclining(true);
                              // From the floating row on a phone, the question opens in the card.
                              document.getElementById("op-decide")?.scrollIntoView?.({ block: "start", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
                            }}
                            className={SECONDARY}
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                            {DW.decline}
                          </button>
                        )}
                      </div>
                      </DecideDock>
                      </div>
                    ) : (
                      <div role="group" aria-label={DW.decline} className="mt-4 rounded-xl border border-border bg-card p-4">
                        <p className="text-foreground">{DW.declineAsk}</p>
                        <div className="mt-3"><GoodbyeLanguage name="op-decline-lang" value={goodbyeLang ?? p.letterLanguage ?? "en"} onChange={setGoodbyeLang} /></div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setDeclining(false);
                              void act(`${base(p.id)}/decline`, undefined, true);
                            }}
                            className="inline-flex min-h-[44px] items-center rounded-lg bg-destructive px-4 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                          >
                            {DW.declineYes}
                          </button>
                          <button type="button" onClick={() => setDeclining(false)} className={SECONDARY}>
                            {DW.declineNo}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="mt-1 text-foreground" data-door={p.door.because}>
                    {p.you.own
                      ? p.agent
                        ? t({ message: "You keep this agent, so another holder of the power to place people in roles decides it.", context: "open proposal: the keeper reads their own agent's proposal" })
                        : DW.ownProposal
                      : p.door.words}
                  </p>
                )}
              </section>
            )}

            {(p.status === "declined" || (p.status === "adopted" && !p.invitation)) && (
              <section aria-labelledby="op-outcome" className="rounded-xl border border-border bg-card p-5" data-decision-outcome={p.status}>
                <h2 id="op-outcome" className="text-lg font-bold text-foreground">
                  {DW.deciderHeading}
                </h2>
                <p className="mt-1 text-foreground">{p.statusWords}</p>
              </section>
            )}

            {p.status === "adopted" && p.invitation && (
              <section aria-labelledby="op-invitation" className="rounded-xl border border-border bg-card p-5" data-invitation={p.invitation.state}>
                <h2 id="op-invitation" className="text-lg font-bold text-foreground">
                  {DW.deciderHeading}
                </h2>
                {p.invitation.state === "used" ? (
                  <p className="mt-1 text-foreground">{DW.invitationUsed}</p>
                ) : (
                  <>
                    {p.invitation.sentAt && (
                      <p className="mt-1 text-foreground" data-invitation-sent="">
                        {DW.invitationSent(new Date(p.invitation.sentAt).toLocaleString(), p.invitation.emailed !== false)}
                      </p>
                    )}
                    {p.invitation.askedAt && (
                      <p className="mt-1 font-medium text-foreground" data-new-invitation-asked="">
                        {DW.newInvitationAsked}
                      </p>
                    )}
                    <p className="mt-1 text-foreground">{DW.reissueLine}</p>
                    {p.you.mayReissue && (
                      <button type="button" disabled={busy} onClick={() => void act(`${base(p.id)}/invitation`)} className={`${SECONDARY} mt-3`}>
                        <Mail className="h-4 w-4" aria-hidden="true" />
                        {DW.reissue}
                      </button>
                    )}
                  </>
                )}
              </section>
            )}

            {said && (
              <div role={said.ok ? "status" : "alert"} className="space-y-2" data-decision-said="">
                <p className={`text-sm font-medium ${said.ok ? "text-open" : "text-destructive"}`}>{said.text}</p>
                {said.link && (
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="min-w-0 break-all rounded bg-muted px-2 py-1 text-sm text-foreground">{said.link}</code>
                    <button
                      type="button"
                      className={SECONDARY}
                      onClick={() =>
                        void navigator.clipboard?.writeText(said.link as string).then(
                          () => toast.success(DW.copied),
                          () => toast.error(DW.failed),
                        )
                      }
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                      {DW.copy}
                    </button>
                  </div>
                )}
              </div>
            )}
            </aside>
            )}
          </article>
        )}
      </div>
    </div></Frame>
  );
}

/**
 * OUR REVIEW (Phase A), in the founding register: quiet, a gold rule, one
 * primary act. A decider invites the applicant to the conversations, which
 * open in the order the role names them, or sends the not-invited letter,
 * which asks once before it goes. The note rides with either answer.
 */
function OurReview({ review, note, onNote, busy, asking, onAsk, onInvite, onNotInvite, lang, onLang }: {
  /** The not-invited letter's language (GoodbyeLanguage). */
  lang: ApplicantLanguage;
  onLang: (v: ApplicantLanguage) => void;
  review: NonNullable<ServedOpenProposal["review"]>;
  note: string;
  onNote: (v: string) => void;
  busy: boolean;
  asking: boolean;
  onAsk: (v: boolean) => void;
  /** The inviter's order of the conversations, by role, when it is not the role card's (shared/conversationOrder.ts). */
  onInvite: (order: string[] | null) => void;
  onNotInvite: () => void;
}) {
  const DW = useDecideWords();
  const { t } = useLingui();
  // The role card's order to begin with; the inviter may put another first for this applicant (ConversationOrder).
  const rows: OrderRow[] = review.conversations.map((c, i) => ({ ...c, roleId: c.roleId ?? String(i) }));
  const cardOrder = movableRoles(rows);
  const [order, setOrder] = useState<OrderRow[]>(rows);
  const total = review.conversations.reduce((n, c) => n + c.minutes, 0);
  const mayOrder = review.stage === "review" && review.conversations.every((c) => !!c.roleId);
  return (
    <div className="mt-3 space-y-5" data-our-review={review.stage}>
      <p className="font-display text-xl leading-snug text-foreground">{DW.review.heading}</p>
      <p className="leading-relaxed text-muted-foreground">{DW.review.line}</p>
      <div className="border-t border-notice/40 pt-4">
        <p className="text-sm font-semibold text-foreground">{DW.review.conversations}</p>
        {review.conversations.length ? (
          mayOrder ? (
            <ConversationOrder list={order} cardOrder={cardOrder} onChange={setOrder} busy={busy} />
          ) : (
            <ol className="mt-2 grid gap-1.5 text-foreground" data-review-conversations="">
              {review.conversations.map((c, i) => (
                <li key={i} className="flex items-baseline justify-between gap-3">
                  <span>{i + 1}. {c.role}</span>
                  <span className="shrink-0 text-sm text-muted-foreground">{t({ message: `${c.minutes} minutes`, context: "open proposal: our review, a conversation's length" })}</span>
                </li>
              ))}
              <li className="text-sm text-muted-foreground">{t({ message: `${total} minutes in all`, context: "open proposal: our review, the conversations' total" })}</li>
            </ol>
          )
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">{DW.review.noConversations}</p>
        )}
      </div>
      <div className="border-t border-notice/40 pt-4" data-applicant-note-field="">
        <label htmlFor="op-review-note" className="mb-2 block text-sm font-semibold text-card-foreground">
          {t`A note for the applicant (they will see this)`}
        </label>
        <GrowingTextField
          id="op-review-note"
          rows={3}
          maxLength={APPLICANT_NOTE_MAX}
          value={note}
          onChange={(e) => onNote(e.target.value)}
          className="w-full rounded-lg border border-border bg-background px-4 py-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <NoteCount length={note.length} max={APPLICANT_NOTE_MAX} />
      </div>
      {!asking ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => onInvite(mayOrder && orderChanged(order, cardOrder) ? movableRoles(order) : null)} className={BTN_PRIMARY} data-review-invite="">
            <Mail className="h-4 w-4" aria-hidden="true" />
            {DW.review.invite}
          </button>
          <button type="button" disabled={busy} onClick={() => onAsk(true)} className={BTN_SECONDARY} data-review-not-invite="">
            {DW.review.notInvite}
          </button>
        </div>
      ) : (
        <div role="group" aria-label={DW.review.notInvite} className="rounded-xl border border-border bg-card p-4">
          <p className="text-foreground">{DW.review.notInviteAsk}</p>
          <div className="mt-3"><GoodbyeLanguage name="op-not-invite-lang" value={lang} onChange={onLang} /></div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={onNotInvite} className={PRIMARY} data-review-not-invite-yes="">
              {DW.review.notInviteYes}
            </button>
            <button type="button" onClick={() => onAsk(false)} className={SECONDARY}>
              {DW.review.notInviteNo}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * WHAT IS LEFT BEFORE YOU ACCEPT (audit M10, B3; the lead, 30 Nov 2026): the steps it has not been through, each
 * named, with the deliberate tick to accept it anyway ("we can accept a proposal at any step (it's up to us)"); each
 * conversation not written up, by role, with a door to the chart when nobody holds that role; and, when every seat of
 * a role is taken, the seat count and the deliberate choice to accept for when a seat opens. Accept stays disabled
 * until each is ticked, so it never answers a refusal the page could have shown.
 */
function BeforeAdopt({ left, forASeat, onForASeat, anyway, onAnyway }: { left: ServedOpenProposal["beforeAdopt"] | null; forASeat: boolean; onForASeat: (v: boolean) => void; anyway: boolean; onAnyway: (v: boolean) => void }) {
  const DW = useDecideWords();
  const { t } = useLingui();
  const skipped = left?.skippedWords ?? [];
  if (!left || (!skipped.length && !left.conversations.length && !left.seatsFull.length)) return null;
  return (
    <div id="op-before-adopt" className="mt-3 rounded-xl border-2 border-notice/60 bg-card p-4" data-before-adopt="">
      <p className="font-semibold text-foreground">{DW.leftHeading}</p>
      {skipped.length > 0 && (
        <div className="mt-2" data-skipped-steps={(left.skipped ?? []).join(" ")}>
          {skipped.map((line) => (
            <p key={line} className="text-sm text-foreground">{line}</p>
          ))}
          <p className="mt-1 text-sm text-foreground">{DW.skipsAsk}</p>
          <label className="mt-2 flex min-h-11 items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={anyway} onChange={(e) => onAnyway(e.target.checked)} className="size-5" data-accept-anyway="" />
            {DW.skipsYes}
          </label>
        </div>
      )}
      {left.conversations.length > 0 && (
        <ul className="mt-2 grid gap-2 text-sm text-foreground">
          {left.conversations.map((c) => (
            <li key={c.roleId} data-conversation-left={c.unheld ? "unheld" : "missing"}>
              {c.words}
              {c.unheld && (
                <>
                  {" "}
                  <Link href="/map/circles" className="font-semibold text-notice underline underline-offset-2">
                    {DW.chartLink}
                  </Link>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {left.seatsWords && (
        <div className="mt-2" data-seats-full="">
          <p className="text-sm text-foreground">{left.seatsWords}</p>
          <label className="mt-2 flex min-h-11 items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={forASeat} onChange={(e) => onForASeat(e.target.checked)} className="size-5" />
            {t`Accept them for when a place opens`}
          </label>
        </div>
      )}
    </div>
  );
}

// THE ADMIN GARDEN: a person in the garden opens this page inside its place; everybody else gets the page itself
// (client/src/lib/gardenGate.ts; shared/gardenOutsideGate.ts says why every gardened page ends this way).
export default gardenGate(OpenProposal);
