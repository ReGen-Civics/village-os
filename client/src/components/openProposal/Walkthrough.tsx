/**
 * THE WALKTHROUGH on an application's page: one place to walk an applicant
 * from "proposal received" to a decision. The stage track (received, our
 * review with its shortlist and first conversation, references and proposal with the follow-ups and the next
 * conversation, the final conversation, the agreement, the start), who acts next (a role, never a person),
 * the one obvious act for the stage, the references with their follow-up
 * owners and notes, and everything gathered for the role that makes the final
 * call.
 *
 * The rules are shared/applicantOnboarding.ts and the doors
 * server/routes/applicantOnboarding.ts. The door answers 404 to anybody who is
 * not part of this application, and to the applicant, and the panel then
 * renders nothing. A member's own application for a first long-term role
 * (pages/SeatApplication.tsx) gets the same panel with its shorter track: the
 * references, the follow-ups and the decision. Nothing here ranks, scores or judges the applicant: the
 * scorecards are shown as written, untotalled.
 */
import { useCallback, useEffect, useRef, useState } from "react";
// A value import of the runtime: the build compiles the English of a file that imports it.
import { i18n } from "@lingui/core";
import { msg, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { Check } from "lucide-react";
import { gameFetch } from "@/lib/gameApi";
import { readerLanguage } from "@/lib/readerLanguage";
import { BTN_NOTICE, BTN_PRIMARY, BTN_SECONDARY, CARD, CHIP_SOFT, EYEBROW, FIELD, H2, HINT, LABEL, TILE } from "@/components/journey/look";
import { FOLLOWUP_NOTE_MAX, type PrimaryAction, type ShortlistAnswer, type TrackStage, type TrackState } from "@shared/applicantOnboarding";
import { trackStageWords } from "./trackStageWords";
import ConversationGuide, { GuideClosed } from "@/components/openProposal/ConversationGuide";
import ConversationNotes from "@/components/openProposal/ConversationNotes";
import { useScoreWords } from "@/components/review/scoreWords";
import DidNotLoad from "@/components/openProposal/DidNotLoad";
import FoldHeading from "@/components/openProposal/FoldHeading";
import ProposalVersions from "@/components/openProposal/ProposalVersions";
import ProposalEdits, { ChangedSinceRead } from "@/components/openProposal/ProposalEdits";
import Reflections, { type Reflection } from "@/components/openProposal/Reflections";
import SendToCircle from "@/components/openProposal/SendToCircle";
import PrivacyNote from "@/components/openProposal/PrivacyNote";
import { useDayWords } from "@/components/openProposal/ConversationNotes";
import type { ProposalVersion } from "@shared/proposalRefine";
import type { EditKey, ProposalEdit } from "@shared/proposalEdits";
import type { GuideView } from "@shared/conversationGuide";
import type { ConversationNotesView } from "@shared/conversationNotes";
import { type GutAnswer, type InterviewState, type ScoreLevel } from "@shared/applicationReview";
import { sayFrom } from "@shared/said";
import { onboardingWords, useOnboardingWords } from "@/components/openProposal/onboardingWords";
import GrowingTextField from "@/components/form/GrowingTextField";
import { useKept } from "@/components/form/useKept";
import { noteLetterAnswer } from "@/lib/letterAnswers";
import YourNextSteps from "@/components/openProposal/YourNextSteps";
import { stepSays, type MyAct, type WaitingAct } from "@shared/myNextStep";

interface ServedReference {
  id: number;
  position: number;
  name: string;
  contact: string;
  how: string;
  ally: string;
  owner: { roleId: string; roleName: string | null; userId: string | null; userName: string | null; isDefault: boolean };
  notes: string | null;
  notesOn: string | null;
  followedUp: boolean;
  mine: boolean;
}

interface ServedWalkthrough {
  track: { stages: Array<{ key: TrackStage; label: string; state: TrackState }>; now: TrackStage; who: string; next: string; primary: PrimaryAction };
  shortlist: ShortlistAnswer | null;
  references: { asked: boolean; given: boolean; list: ServedReference[]; total: number; mayAssign: boolean; questions?: string; mayClaim?: boolean };
  /** Before your call: the earlier holders' voice reflections (the lead, 27 Nov 2026). */
  reflections?: Reflection[];
  roles: Array<{ id: string; name: string }>;
  members: Array<{ id: string; name: string }>;
  scorecards: {
    criteria: Array<{ id: string; text: string }>;
    mayRead: boolean;
    interviews: Array<{ position: number; roleName: string; minutes: number; final: boolean; state: InterviewState; entries: Array<{ criterionId: string; level: string; evidence: string }> | null; gut: { answer: GutAnswer; note: string } | null }>;
  } | null;
  roleNames: { followup: string | null; finalCall: string | null; anchorCircle?: string | null };
  guide?: GuideView | null;
  /** Each conversation's private notes and files this reader may read (0444). Never served to the applicant. */
  conversations?: ConversationNotesView[];
  /** The proposal's earlier versions, when the applicant refined it (shared/proposalRefine.ts), and its words now. */
  proposalVersions?: ProposalVersion[];
  proposalNow?: { why: string; aim: string } | null;
  /** Every edit the applicant made, and what changed since this reader last read it (shared/proposalEdits.ts). */
  proposalEdits?: ProposalEdit[];
  changedSinceRead?: EditKey[];
  /** The acts waiting on this reader (shared/myNextStep.ts), shown first; the conversation they write up, by role. */
  yourSteps?: MyAct[];
  /** The part that is due now (shared/myNextStep.ts `waitingOf`): the Gate's line above this panel says the first of them. */
  waiting?: WaitingAct[];
  scoreRole?: string | null;
  you: { mayFirstReply?: boolean; mayShortlist: boolean; mayAskReferences: boolean; mayAddFinal: boolean; maySendToCircle?: boolean; mayStartNow?: boolean; startNow?: boolean; isFinalCall: boolean; holdsPower: boolean; mayReopenShortlist?: boolean };
}

/**
 * The track as the applicant page's trail stones (QA round 3: bordered numbered squares read like pagination): the
 * stone you stand on gold, a passed one green, the rest plain. The stage's name beside it from sm up, and always for
 * a screen reader.
 */
const STONE_STATE: Record<TrackState, "done" | "here" | "ahead"> = { done: "done", now: "here", later: "ahead", skipped: "ahead" };
const STONE_FACE: Record<TrackState, string> = {
  done: "!border-open !text-open",
  now: "",
  later: "",
  skipped: "opacity-60",
};
const STONE_LABEL: Record<TrackState, string> = {
  done: "font-medium text-foreground",
  now: "font-bold text-foreground",
  later: "text-muted-foreground",
  skipped: "text-muted-foreground line-through",
};

/** `lang`: the reader's language, for a read whose words the server says (who acts next and what happens next, shared/trackSays.ts). */
async function call(path: string, method: "GET" | "POST", body?: unknown, lang = ""): Promise<{ ok: boolean; status: number; data: any }> {
  try {
    const res = await gameFetch(path, { method, cache: "no-store", ...readerLanguage(lang), ...(method === "POST" ? { body: JSON.stringify(body ?? {}) } : {}) });
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

export interface WalkthroughProps {
  applicationRef: string;
  /**
   * Raised by the page each time it has read the application again. An act made anywhere on the page is then told here too:
   * the panel asks again, and never stands on what was true before the press. A page that raises it also reads after this
   * panel's own acts (`onChanged`), so the panel asks once.
   */
  version?: number;
  /** The acts waiting on this reader are already said above this panel (the Gate's Next act), so they are not said again here. */
  stepsAbove?: boolean;
  /** Our yes sends the proposal straight to the circle (`goesToCircle`, OurReview.tsx). */
  toCircle?: boolean;
  /** The circle asked this reader and waits for their answer: one more of their next steps. */
  circleAsks?: boolean;
  /** What was decided, in the page's own words, once it is. */
  outcome?: string | null;
  /** The members who may be an accepted person's buddy, each time they are read: the accept card draws them (BuddyPicker). */
  onMembers?: (members: Array<{ id: string; name: string }>) => void;
  /** The page reloads its own data after an act here (the decision panel reads the same steps). */
  onChanged?: () => void;
  /** Where "Go to the decision" leads on this page: the open proposal's decide panel, or a member application's holder card. */
  decideHref?: string;
  /** Tells the page the stage it stands at, so the phone's adopt row floats only at Agreement (QA round 1), or null once this panel is not there. */
  onStage?: (stage: TrackStage | null) => void;
  /**
   * The decide panel with its own gold act (Adopt, or the invitation) is on this page: "Go to the decision" is then
   * gold-edged, so the page keeps one gold act (QA round 3).
   */
  decideOnPage?: boolean;
  /** Draw only the references, for the team's own references page (pages/ApplicationReferences.tsx). */
  only?: "references";
  /** The reader may not read what `only` asks for. */
  onRefused?: () => void;
}

export default function Walkthrough({ applicationRef, version, stepsAbove = false, toCircle = false, circleAsks = false, outcome = null, onMembers, onChanged, decideHref = "#op-decide-panel", onStage, decideOnPage = false, only, onRefused }: WalkthroughProps) {
  const OW = useOnboardingWords();
  const [w, setW] = useState<ServedWalkthrough | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const base = `/api/governance/applications/${encodeURIComponent(applicationRef)}`;

  const lang = i18n.locale;
  const asked = useRef(0);
  const load = useCallback(async () => {
    const mine = ++asked.current;
    const a = await call(`${base}/walkthrough`, "GET", undefined, lang);
    // Two acts close together ask twice and may be answered in either order: only the last question counts.
    if (mine !== asked.current) return;
    const got = a.ok ? (a.data.walkthrough as ServedWalkthrough) : null;
    // A refusal means this is not the reader's, and nothing is drawn. Any other failure is said: an old line would be untrue.
    const broke = !a.ok && ![401, 403, 404].includes(a.status);
    setFailed(broke);
    if (!got) onStage?.(null);
    // The first read of a visit marks the application read. What had changed until then stays said for the whole visit.
    setW((was) => (got && was?.changedSinceRead?.length ? { ...got, changedSinceRead: Array.from(new Set([...was.changedSinceRead, ...(got.changedSinceRead ?? [])])) } : got));
    // The references page for somebody who may not read them: the caller draws "Off the trail" (QA round 5).
    if (only === "references" && !broke && (!got || (!got.references.mayClaim && got.references.list.length === 0))) onRefused?.();
  }, [base, lang, only, onRefused, onStage]);

  useEffect(() => {
    void load();
  }, [load, version]);

  useEffect(() => {
    if (!w) return;
    onStage?.(w.track.now);
    onMembers?.(w.members ?? []);
  }, [w, onStage, onMembers]);

  // A bell's link lands on a part this card draws (#conversation-notes): the browser looked for it before the card
  // had loaded, so once it has, go there once (QA round 2).
  const landed = useRef(false);
  useEffect(() => {
    if (!w || landed.current || typeof window === "undefined") return;
    landed.current = true;
    const hash = window.location.hash.slice(1);
    if (!hash) return;
    const land = () => {
      const el = document.getElementById(decodeURIComponent(hash));
      if (el && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "start" });
    };
    land();
    // The page grows after the jump (art, the decide panel, the scorecards), which once left the notes 1000px off
    // (QA round 4). Land again after it settles, unless the reader has moved the page themselves.
    let moved = false;
    const mine = () => {
      moved = true;
    };
    const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    for (const e of events) window.addEventListener(e, mine, { passive: true, once: true });
    const timers = [350, 1000, 2000].map((ms) => window.setTimeout(() => !moved && land(), ms));
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      for (const e of events) window.removeEventListener(e, mine);
    };
  }, [w]);

  /** After any answer, a refusal too: a page that raises `version` reads everything again; for one that does not, this panel does. */
  const again = async (ok: boolean) => {
    if (version !== undefined && onChanged) return onChanged();
    await load();
    if (ok) onChanged?.();
  };

  const act = async (path: string, body?: unknown) => {
    setBusy(true);
    setSaid(null);
    const a = await call(`${base}${path}`, "POST", body);
    // What really became of the letter, for the Gate's Next act (QA P4-3).
    if (a.ok) noteLetterAnswer(applicationRef, a.data);
    setBusy(false);
    setSaid({ ok: a.ok, text: (a.ok && sayFrom(OW, a.data?.said, String)) || String(a.data?.message ?? (a.ok ? "" : i18n._(msg({ message: "That did not go through. Try again.", context: "role application walkthrough, a step failed" })))) });
    await again(a.ok);
    return a.ok;
  };

  if (failed) {
    return (
      <section className={CARD} data-walkthrough="failed">
        <DidNotLoad onRetry={() => void load()} />
      </section>
    );
  }
  if (!w) return null;
  const t = w.track;
  const stageWords = trackStageWords();
  // Decided: the server takes no note, date or answer from here on, so nothing below asks for one. What was written stays to read.
  const decided = t.primary === "welcome" || t.primary === "none";
  // "Your next step" leads straight to the act, so a second link to the same place is one hop too many (23 Dec 2026).
  const saidAsStep = stepSays(t.primary, w.yourSteps ?? []);
  // A question about a conversation waits until one is open or written up. A role with none has them once our review is over.
  const talks = w.scorecards?.interviews ?? [];
  const talked = !!w.guide?.notes.length || !!w.conversations?.some((c) => c.state !== "waiting" || c.notes.length > 0) || (talks.length ? talks.some((i) => i.state === "open" || i.state === "scored") : t.now !== "received" && t.now !== "review");

  /** The one obvious act for the stage: a button where this reader may act here, a link to the panel that holds it otherwise. */
  const primary = (() => {
    const label = OW.primary[t.primary];
    switch (t.primary) {
      case "first_reply":
        // D1: the first reply's own button, for whoever its route lets through; what it does and who is told comes first.
        return w.you.mayFirstReply ? (
          <div className="grid gap-2">
            <p className={HINT} data-walk-first-reply-tells="">{OW.firstReplyTells}</p>
            <button type="button" className={`${BTN_PRIMARY} justify-self-start`} disabled={busy} onClick={() => void act("/first-reply")} data-walk-first-reply="">{label}</button>
          </div>
        ) : null;
      case "shortlist":
        return w.you.mayShortlist ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void act("/shortlist", { answer: "yes" })} data-walk-shortlist="yes">{label}</button>
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void act("/shortlist", { answer: "no" })} data-walk-shortlist="no">{OW.notShortlist}</button>
          </div>
        ) : null;
      case "ask_references":
        return w.you.mayAskReferences ? <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void act("/references/ask")} data-walk-ask="">{label}</button> : null;
      case "add_final":
        return w.you.mayAddFinal ? <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void act("/final-conversation")} data-walk-final="">{label}</button> : null;
      case "send_to_circle":
        // Ruling 7: the applicant sends it, or Ops or the Visionary from here; it asks once, the proposal is fixed after.
        return w.you.maySendToCircle ? (
          <SendToCircle url={`${base}/to-circle`} words={{ button: namedCircle(label, w.roleNames.anchorCircle), ask: namedCircle(OW.sendToCircle.ask, w.roleNames.anchorCircle), yes: OW.sendToCircle.yes, keep: OW.sendToCircle.keep, failed: OW.sendToCircle.failed }} onDone={(answer) => { noteLetterAnswer(applicationRef, answer); void again(true); }} />
        ) : (
          <p className={HINT}>{OW.primary.wait_applicant}</p>
        );
      case "welcome":
      case "wait_applicant":
      case "none":
        return <p className={HINT}>{label}</p>;
      case "follow_up":
        return saidAsStep ? null : <a className={BTN_PRIMARY} href="#walk-references">{label}</a>;
      case "conversation":
      case "final_conversation":
        return saidAsStep ? null : <a className={BTN_PRIMARY} href="#scorecards">{label}</a>;
      case "review":
        if (saidAsStep) return null;
        // "Go to our review" shows at every width (QA round 5): our review card holds no floating bar, so this link is
        // how a phone reaches it. Gold-edged while the decide panel's own gold act is on the page.
        return (
          <a className={decideOnPage ? BTN_NOTICE : BTN_PRIMARY} href={decideHref} data-walk-decide={decideOnPage ? "edged" : "gold"}>
            {label}
          </a>
        );
      case "decide":
        // A SHORTLIST "NO" MAY BE REOPENED (the lead, 30 Nov 2026), as a recorded act, beside the decision.
        if (w.you.mayReopenShortlist) {
          return (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void act("/shortlist/reopen")} data-walk-reopen="">{OW.reopenShortlist}</button>
              <a className={BTN_NOTICE} href={decideHref} data-walk-decide="edged">{label}</a>
            </div>
          );
        }
        if (saidAsStep) return null;
        // Below md the decide panel floats its own Adopt and Decline (DecideDock), so a second door to the same choice
        // only covered the track (QA round 4): there the words point below. From md up there is no floating bar, so
        // the link stays, gold-edged (QA round 5).
        return decideOnPage ? (
          <>
            <p className={`md:hidden ${HINT}`} data-walk-decide-below="">{OW.decideBelow}</p>
            <span className="hidden md:block">
              <a className={BTN_NOTICE} href={decideHref} data-walk-decide="edged">{label}</a>
            </span>
          </>
        ) : (
          <a className={BTN_PRIMARY} href={decideHref} data-walk-decide="gold">{label}</a>
        );
    }
  })();

  // Written is written, also while a scorecard is kept from this reader until theirs is in. With nothing written there is
  // nothing to open, so the part is not there.
  const gathered = w.you.isFinalCall || w.you.holdsPower ? w.references.list.filter((r) => r.notes).length + talks.filter((iv) => iv.state === "scored").length : 0;

  // The team's references page: the references alone, at a link the team can share (the lead, 27 Nov 2026).
  if (only === "references") {
    return (
      <section aria-labelledby="walk-references-page" className={CARD} data-walkthrough-references="">
        <p className={EYEBROW}>{OW.referencesKicker}</p>
        <h1 id="walk-references-page" className={H2}>{OW.referencesHeading}</h1>
        <References w={w} busy={busy} act={act} page closed={decided} />
        {said?.text && <p role={said.ok ? "status" : "alert"} className={`mt-2 text-sm ${said.ok ? "text-foreground" : "text-destructive"}`}>{said.text}</p>}
      </section>
    );
  }

  return (
    <section id="walkthrough" aria-labelledby="walk-heading" className={`scroll-mt-24 ${CARD}`} data-walkthrough={t.now}>
      <p className={EYEBROW}>{decided ? i18n._(msg({ message: "Decided", context: "role application walkthrough, the word above the heading once the proposal is accepted or declined" })) : stageWords[t.now]}</p>
      <h2 id="walk-heading" className={H2}>{OW.heading}</h2>
      {/* Below sm the intro waits: the act comes first on a phone's first screen (QA round 3). */}
      {!decided && <p className={`mt-1 hidden sm:block ${HINT}`}>{OW.intro}</p>}
      <ChangedSinceRead keys={w.changedSinceRead ?? []} />
      {/* What waits on this reader, first (14 Dec 2026). The shortlist's own buttons ride here while the stage's act is another. */}
      <YourNextSteps
        // Said above already, the box is drawn only for what is pressed in it: the shortlist, while the stage's act is another.
        steps={stepsAbove ? (w.yourSteps ?? []).filter((a) => a === "shortlist" && t.primary !== "shortlist") : (w.yourSteps ?? [])}
        scoreRole={w.scoreRole ?? null}
        toCircle={toCircle}
        circleAsks={circleAsks && !(stepsAbove && w.waiting?.[0] === "consent")}
        shortlist={t.primary !== "shortlist" && w.you.mayShortlist ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_PRIMARY} disabled={busy} onClick={() => void act("/shortlist", { answer: "yes" })} data-walk-shortlist-early="yes">{OW.primary.shortlist}</button>
            <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={() => void act("/shortlist", { answer: "no" })} data-walk-shortlist-early="no">{OW.notShortlist}</button>
          </div>
        ) : undefined}
      />

      {/* Who acts next, then the act, then what happens next (QA round 3): the act on a phone's first screen. */}
      {/* Decided: what happened, then what is next, and no act (23 Dec 2026). Somebody welcomes a person who was accepted. */}
      <div className={`mt-4 ${TILE}`} data-walk-next="" data-walk-decided={decided ? t.primary : undefined}>
        {decided && outcome && <p className="font-semibold text-foreground" data-walk-outcome="">{outcome}</p>}
        {t.primary !== "none" && (
          <>
            <p className={decided && outcome ? `mt-3 ${LABEL}` : LABEL}>{OW.whoActs}</p>
            <p className="text-foreground" data-walk-who="">{t.who}</p>
          </>
        )}
        {!decided && primary && <div id="walk-act" className="mt-3 scroll-mt-24" data-walk-act="">{primary}</div>}
        {said?.text && <p role={said.ok ? "status" : "alert"} className={`mt-2 text-sm ${said.ok ? "text-foreground" : "text-destructive"}`}>{said.text}</p>}
        {/* At our review and at the first reply the step above is this sentence; later ones add what follows from the act. */}
        {!(saidAsStep && (t.primary === "review" || t.primary === "first_reply")) && (
          <>
            {t.primary !== "none" && <p className={`mt-3 ${LABEL}`}>{OW.whatNext}</p>}
            <p className="text-foreground" data-walk-what="">{t.next}</p>
          </>
        )}
      </div>

      {/* The stage track as trail stones: one row of six on a phone, with no name between them (the stage's name is the eyebrow
          above; "References and proposal" pushed the stones over each other). From sm up each carries its name and the row wraps. */}
      <ol className="mt-4 flex items-center gap-2 sm:flex-wrap sm:gap-x-4 sm:gap-y-2" data-walk-track="">
        {t.stages.map((s, i) => (
          <li key={s.key} className="flex items-center gap-2 text-sm" data-walk-stage={s.key} data-walk-state={s.state} aria-current={s.state === "now" ? "step" : undefined}>
            <span className="jw-stone flex shrink-0" data-state={STONE_STATE[s.state]} aria-hidden="true">
              {/* The gold fill says "you are here"; no number on it (QA round 4: dark on gold read at 2.35:1). */}
              <span className={`jw-stone-face !size-8 !text-xs ${STONE_FACE[s.state]}`}>{s.state === "done" ? <Check className="size-3.5" /> : ""}</span>
            </span>
            <span className={`sr-only sm:not-sr-only ${STONE_LABEL[s.state]}`}>{stageWords[s.key] ?? s.label}</span>
            <span className="sr-only">{OW.stateWords[s.state]}</span>
          </li>
        ))}
      </ol>

      {/* QA pass 2: past stages fold to one line each, the current one opens. */}
      {(w.references.list.length > 0 || (w.references.asked && !decided)) && (
        <References w={w} busy={busy} act={act} open={!decided && t.now === "references"} closed={decided} />
      )}

      {w.reflections && w.reflections.length > 0 && <Reflections items={w.reflections} />}
      {/* One place for notes (QA round 1): the guide's questions fold into each conversation; alone only when there is none. */}
      {talked && <GuideClosed.Provider value={decided}>
      {w.conversations && w.conversations.length > 0 ? (
        <ConversationNotes base={base} conversations={w.conversations} guide={w.guide ?? null} onSaved={() => void load()} />
      ) : (
        w.guide && <ConversationGuide base={base} guide={w.guide} onSaved={() => void load()} />
      )}
      </GuideClosed.Provider>}
      {w.proposalVersions && w.proposalVersions.length > 0 && <ProposalVersions versions={w.proposalVersions} current={w.proposalNow ?? null} />}
      {w.proposalEdits && w.proposalEdits.length > 0 && <ProposalEdits edits={w.proposalEdits} />}
      {gathered > 0 && <Gathered w={w} notes={gathered} open={!decided && (t.now === "final_interview" || t.now === "agreement")} />}
      {/* Ruling 8: Ops's own choice of the day they start, with a confirm; once chosen, it is said. At the foot and edged: it
          records something for later, and is never the step this proposal waits for. Once they are accepted it says "Start now". */}
      {(w.you.mayStartNow || w.you.startNow) && (
        <div className="mt-6 border-t border-border pt-4" data-walk-start-now="">
          {w.you.startNow ? (
            <p className={HINT} data-walk-start-now-chosen="">{OW.startNow.chosen}</p>
          ) : (
            <SendToCircle quiet url={`${base}/start-now`} words={{ button: decided ? OW.startNow.yes : OW.startNow.button, ask: OW.startNow.ask, yes: OW.startNow.yes, keep: OW.startNow.keep, failed: OW.sendToCircle.failed }} onDone={() => void again(true)} />
          )}
        </div>
      )}
    </section>
  );
}

function References({ w, busy, act, page = false, open = true, closed = false }: { w: ServedWalkthrough; busy: boolean; act: (path: string, body?: unknown) => Promise<boolean>; page?: boolean; open?: boolean; closed?: boolean }) {
  const OW = useOnboardingWords();
  // Folded to its heading when its stage is past (QA pass 2); its own page always open.
  const Box = page ? "div" : "details";
  const { t } = useLingui();
  const all = w.references.list.length;
  const followed = w.references.list.filter((r) => r.followedUp).length;
  const inside = all ? t({ message: `${followed} of ${all} followed up`, context: "role application walkthrough, beside the references' folded heading" }) : null;
  return (
    <Box id="walk-references" className="mt-6 scroll-mt-24" data-walk-references="" {...(page ? {} : { open })}>
      {!page && <FoldHeading inside={inside}>{OW.referencesHeading}</FoldHeading>}
      {!page && <p className={EYEBROW}>{OW.referencesKicker}</p>}
      <PrivacyNote line={OW.referencesShort} label={OW.whoReads} more={OW.referencesPrivate} />
      {/* The team's own page for the references, to share among the team; never in an applicant's email. */}
      {!page && typeof window !== "undefined" && window.location.pathname.startsWith("/open-proposals/") && (
        <a className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-foreground underline underline-offset-4" href={`${window.location.pathname.replace(/\/references$/, "")}/references`} data-walk-references-page="">
          {OW.referencesPage}
        </a>
      )}
      {!w.references.given && <p className="mt-2 text-foreground">{OW.referencesAsked}</p>}
      {w.references.given && w.references.list.length === 0 && <p className="mt-2 text-foreground">{OW.referencesNone}</p>}
      <ul className="mt-3 grid gap-3">
        {w.references.list.map((r) => (
          <ReferenceTile key={r.id} r={r} w={w} busy={busy} act={act} closed={closed} />
        ))}
      </ul>
    </Box>
  );
}

/** A team line written with "the anchor circle", said with the village's own name for it ("the Anchor Circle"), one form everywhere (QA round 5). */
function namedCircle(text: string, name: string | null | undefined): string {
  if (!name) return text;
  return text.replace(/the anchor circle/gi, /^the\s/i.test(name) ? name : `the ${name}`).replace(/círculo ancla/gi, name);
}

function ownerWords(r: ServedReference): string {
  if (r.owner.userId) return r.owner.userName ?? onboardingWords().ownerMember;
  if (r.owner.roleName) return r.owner.isDefault ? onboardingWords().ownerDefault(r.owner.roleName) : r.owner.roleName;
  return onboardingWords().ownerNobody;
}

/** `closed`: decided, so what was written is read and nothing more is asked. */
function ReferenceTile({ r, w, busy, act, closed = false }: { r: ServedReference; w: ServedWalkthrough; busy: boolean; act: (path: string, body?: unknown) => Promise<boolean>; closed?: boolean }) {
  const OW = useOnboardingWords();
  const day = useDayWords();
  // The village's standard questions open in an empty notes box (the lead, 27 Nov 2026).
  // Changed and not saved, the notes wait for this reference alone (useKept).
  const [notes, setNotes, forget] = useKept(`reference:${r.id}`, r.notes ?? (w.references.questions || ""));
  const [done, setDone] = useState(r.followedUp);
  const [pick, setPick] = useState("");
  return (
    <li className={TILE} data-walk-reference={r.position}>
      {/* Folded to its one line (QA round 5); open while it is this reader's to follow up. */}
      <details open={r.mine && !r.followedUp && !closed} data-walk-reference-fold="">
      <FoldHeading className="font-semibold" end={<span className={CHIP_SOFT}>{r.followedUp ? OW.followedUp : OW.notFollowedUp}</span>}>{r.name}</FoldHeading>
      <dl className="mt-2 grid gap-1 text-sm">
        <div><dt className="inline font-semibold text-foreground">{OW.contact}: </dt><dd className="inline break-words text-foreground">{r.contact}</dd></div>
        <div><dt className="inline font-semibold text-foreground">{OW.howKnown}: </dt><dd className="inline break-words text-foreground">{r.how}</dd></div>
        {r.ally && <div><dt className="inline font-semibold text-foreground">{OW.ally}: </dt><dd className="inline break-words text-foreground">{r.ally}</dd></div>}
        <div><dt className="inline font-semibold text-foreground">{OW.owner}: </dt><dd className="inline text-foreground" data-walk-owner="">{ownerWords(r)}</dd></div>
      </dl>
      {/* "I'll follow up": any team member who may read the application takes one for themselves (the lead, 27 Nov 2026). */}
      {!r.mine && w.references.mayClaim && !r.owner.userId && (
        <button type="button" className={`mt-3 ${BTN_NOTICE}`} disabled={busy} onClick={() => void act(`/references/${r.id}/claim`)} data-walk-claim="">
          {OW.claim}
        </button>
      )}
      {r.mine && !closed ? (
        <div className="mt-3">
          <label className="block">
            <span className={LABEL}>{OW.notes}</span>
            <GrowingTextField rows={3} className={`mt-1 ${FIELD}`} value={notes} maxLength={FOLLOWUP_NOTE_MAX} onChange={(e) => setNotes(e.target.value)} data-walk-notes="" />
          </label>
          <label className="mt-2 flex min-h-11 items-center gap-2 text-foreground">
            <input type="checkbox" className="size-5" checked={done} onChange={(e) => setDone(e.target.checked)} />
            {OW.followedUp}
          </label>
          <button type="button" className={`mt-2 ${BTN_PRIMARY}`} disabled={busy} onClick={() => void act(`/references/${r.id}/notes`, { notes, followedUp: done }).then((ok) => ok && forget())} data-walk-notes-save="">
            {OW.notesSave}
          </button>
        </div>
      ) : (
        r.notes && (
          <div className="mt-3">
            {/* The day said like the note dates (QA round 4), never a raw 2026-11-27. */}
            <p className={LABEL}>{OW.notes}{r.notesOn ? ` · ${day(r.notesOn)}` : ""}</p>
            <p className="whitespace-pre-wrap break-words text-foreground">{r.notes}</p>
          </div>
        )
      )}
      </details>
    </li>
  );
}

/** Everything the final call reads, in one place: each reference's notes and each conversation's scorecard, as written. */
function Gathered({ w, notes, open = true }: { w: ServedWalkthrough; notes: number; open?: boolean }) {
  const OW = useOnboardingWords();
  const { t } = useLingui();
  const SW = useScoreWords();
  const role = w.roleNames.finalCall ?? t({ message: "the role that makes the final call", context: "role application walkthrough, that role when it has no name here" });
  const cards = w.scorecards;
  const criterion = (id: string) => cards?.criteria.find((c) => c.id === id)?.text ?? id;
  return (
    <details className="mt-6" data-walk-gathered="" open={open}>
      <FoldHeading inside={t({ message: plural(notes, { one: "# note", other: "# notes" }), context: "role application walkthrough, how many notes are gathered under the folded heading" })}>{OW.gatheredHeading}</FoldHeading>
      <p className={EYEBROW}>{OW.gatheredKicker}</p>
      <PrivacyNote line={OW.gatheredShort(role)} label={OW.gatheredMore} more={OW.gatheredIntro(role)} />
      {w.references.list.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {w.references.list.map((r) => (
            <li key={r.id} className={TILE}>
              <p className="font-semibold text-foreground">{r.name} <span className="font-normal text-muted-foreground">· {ownerWords(r)}</span></p>
              <p className="mt-1 whitespace-pre-wrap break-words text-foreground">{r.notes || OW.notFollowedUp}</p>
            </li>
          ))}
        </ul>
      )}
      {cards && (
        <div className="mt-3 grid gap-2">
          {!cards.mayRead && <p className={HINT}>{OW.scorecardsHidden}</p>}
          {cards.interviews.map((iv) => (
            <div key={iv.position} className={TILE} data-walk-card={iv.position}>
              <p className="font-semibold text-foreground">
                {iv.roleName}
                {iv.final ? ` · ${trackStageWords().final_interview}` : ""}
                <span className="font-normal text-muted-foreground"> · {SW.state[iv.state] ?? iv.state}</span>
              </p>
              {iv.gut && <p className="mt-1 text-foreground">{SW.gutRead}: {SW.gut[iv.gut.answer]}{iv.gut.note ? `, ${iv.gut.note}` : ""}</p>}
              {iv.entries && (
                <ul className="mt-1 grid gap-1 text-sm">
                  {iv.entries.map((e) => (
                    <li key={e.criterionId} className="text-foreground">
                      <span className="font-semibold">{criterion(e.criterionId)}</span>: {SW.level[e.level as ScoreLevel] ?? e.level}. {e.evidence}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </details>
  );
}
